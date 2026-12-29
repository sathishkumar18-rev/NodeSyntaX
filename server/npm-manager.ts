import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type express from 'express';
import type {
  InstalledPackage,
  NodeDefinition,
  NodeFieldDef,
  RegistryPackageResult,
} from '../src/types/flow.ts';
import { ensureWorkspaceDirs, NODES_DIR } from './persistence.ts';
import { inferFieldsFromJs, parseNodeRedHtmlFile } from './npm-html-parser.ts';
import {
  cloneMessage,
  compareObjects,
  deleteObjectProperty,
  ensureBuffer,
  ensureString,
  generateId,
  getObjectProperty,
  setObjectProperty,
} from './red-utils.ts';

export type NodeConstructor = (this: RedNodeInstance, config: Record<string, unknown>) => void;

export interface RedNodeInstance extends EventEmitter {
  id: string;
  type: string;
  name?: string;
  z?: string;
  wires?: string[][];
  send: (msg: unknown) => void;
  status: (status: unknown) => void;
  log: (msg: unknown) => void;
  warn: (msg: unknown) => void;
  error: (err: unknown, msg?: unknown) => void;
  debug: (msg: unknown) => void;
  trace: (msg: unknown) => void;
  context: () => {
    get: (key: string) => unknown;
    set: (key: string, value: unknown) => void;
    keys: () => string[];
    flow: {
      get: (key: string) => unknown;
      set: (key: string, value: unknown) => void;
      keys: () => string[];
    };
    global: {
      get: (key: string) => unknown;
      set: (key: string, value: unknown) => void;
      keys: () => string[];
    };
  };
  receive: (msg?: unknown) => void;
  close: (removed?: boolean) => Promise<void>;
}

const PACKAGE_NAME_RE =
  /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*(@[a-z0-9-._~^><=]+)?$/;

export interface NpmManagerCallbacks {
  onLog: (line: string, pkgName?: string) => void;
  onPaletteUpdated: () => void;
  onPackagesUpdated: () => void;
  getNodeInstance: (id: string) => RedNodeInstance | undefined;
  eachNodeConfig: (cb: (cfg: Record<string, unknown>) => void) => void;
  createNodeBase: (node: Record<string, unknown>, config: Record<string, unknown>) => void;
  evaluateProp: (value: string, type: string, node: unknown, msg: unknown) => unknown;
  httpNodeRouter: express.Router;
  httpAdminRouter: express.Router;
}

export class NpmNodeManager {
  private callbacks: NpmManagerCallbacks;
  private installed: InstalledPackage[] = [];
  private customDefinitions: Map<string, NodeDefinition> = new Map();
  private configDefinitions: Map<string, NodeDefinition> = new Map();
  private pendingConfigRefs: Map<string, Array<{ propKey: string; configType: string }>> = new Map();
  private constructors: Map<string, NodeConstructor> = new Map();
  private redEvents = new EventEmitter();
  private busy = false;

  constructor(callbacks: NpmManagerCallbacks) {
    this.callbacks = callbacks;
    ensureWorkspaceDirs();
  }

  getDefinitions(): NodeDefinition[] {
    return Array.from(this.customDefinitions.values());
  }

  getConstructor(type: string): NodeConstructor | undefined {
    return this.constructors.get(type);
  }

  isConfigNodeType(type: string): boolean {
    return this.configDefinitions.has(type);
  }

  getInstalledPackages(): InstalledPackage[] {
    return this.installed;
  }

  isBusy(): boolean {
    return this.busy;
  }

  private createRedApi(pkgName: string) {
    const self = this;
    const redApi = {
      version: () => '4.0.0-nodesyntax',
      events: self.redEvents,
      settings: {
        userDir: NODES_DIR,
        httpNodeRoot: '/http',
        httpAdminRoot: '/api/red-admin',
        functionGlobalContext: {},
        get: (key: string) => (redApi.settings as Record<string, unknown>)[key],
        available: () => true,
      },
      log: {
        info: (m: unknown) => self.callbacks.onLog(`[${pkgName}] ${String(m)}`, pkgName),
        warn: (m: unknown) => self.callbacks.onLog(`[${pkgName} WARN] ${String(m)}`, pkgName),
        error: (m: unknown) => self.callbacks.onLog(`[${pkgName} ERROR] ${String(m)}`, pkgName),
        debug: () => {},
        trace: () => {},
        metric: () => false,
        audit: () => {},
      },
      httpNode: self.callbacks.httpNodeRouter,
      httpAdmin: self.callbacks.httpAdminRouter,
      auth: {
        needsPermission: () => (_req: unknown, _res: unknown, next: () => void) => next(),
      },
      comms: {
        publish: () => {},
      },
      hooks: {
        add: () => {},
        remove: () => {},
        trigger: (_name: string, _payload: unknown, cb?: () => void) => cb?.(),
      },
      library: {
        register: () => {},
      },
      util: {
        generateId,
        cloneMessage,
        compareObjects,
        ensureString,
        ensureBuffer,
        getMessageProperty: getObjectProperty,
        setMessageProperty: setObjectProperty,
        getObjectProperty,
        setObjectProperty,
        deleteObjectProperty,
        normaliseNodeType: (t: string) => t,
        evaluateNodeProperty: (
          value: string,
          type: string,
          node: unknown,
          msg: unknown,
          cb?: (err: Error | null, res: unknown) => void,
        ) => {
          try {
            const res = self.callbacks.evaluateProp(value, type, node, msg);
            if (cb) cb(null, res);
            return res;
          } catch (err) {
            if (cb) cb(err as Error, undefined);
            return undefined;
          }
        },
        parseContextStore: (key: string) => ({ key, store: 'default' }),
      },
      nodes: {
        registerType: (type: string, ctor: NodeConstructor) => {
          self.constructors.set(type, ctor);
          // Skip creating palette entry for config nodes
          if (self.configDefinitions.has(type)) return;
          // Ensure a definition exists even if .html parsing missed metadata
          if (!self.customDefinitions.has(type)) {
            self.customDefinitions.set(type, {
              type,
              category: pkgName.replace(/^node-red-(contrib-|node-)?/, '') || 'community',
              color: '#D4D4D8',
              textColor: '#111827',
              icon: 'package',
              inputs: 1,
              outputs: 1,
              paletteLabel: type,
              labelField: 'name',
              defaultProps: { name: '' },
              fields: [{ key: 'name', label: 'Name', type: 'text' }],
              help: `Loaded from npm package "${pkgName}".`,
              source: 'npm',
              packageName: pkgName,
            });
          }
        },
        createNode: (node: Record<string, unknown>, config: Record<string, unknown>) => {
          self.callbacks.createNodeBase(node, config);
        },
        getNode: (id: string) => self.callbacks.getNodeInstance(id),
        eachNode: (cb: (cfg: Record<string, unknown>) => void) => self.callbacks.eachNodeConfig(cb),
        addCredentials: () => {},
        getCredentials: () => ({}),
      },
    };
    return redApi;
  }

  private collectHtmlFiles(dir: string, out: Set<string>, depth = 0): void {
    if (depth > 3 || !fs.existsSync(dir)) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'locales') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        this.collectHtmlFiles(full, out, depth + 1);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
        out.add(full);
      }
    }
  }

  private parseNodeHtml(htmlContent: string, pkgName: string): void {
    const parsedList = parseNodeRedHtmlFile(htmlContent, pkgName);
    for (const item of parsedList) {
      if (item.isConfig) {
        this.configDefinitions.set(item.def.type, item.def);
      } else {
        this.customDefinitions.set(item.def.type, item.def);
      }
      if (item.configRefs.length > 0) {
        this.pendingConfigRefs.set(item.def.type, item.configRefs);
      }
    }
  }

  private attachResolvedConfigFields(): void {
    for (const [nodeType, refs] of this.pendingConfigRefs.entries()) {
      const targetDef = this.customDefinitions.get(nodeType) || this.configDefinitions.get(nodeType);
      if (!targetDef) continue;
      for (const ref of refs) {
        const cfgDef = this.configDefinitions.get(ref.configType);
        if (!cfgDef) continue;
        const field = targetDef.fields.find((f) => f.key === ref.propKey);
        if (field) {
          field.configType = ref.configType;
          field.configFields = cfgDef.fields.map((cf) => ({ ...cf }));
        }
      }
    }
  }

  loadAllInstalled(): void {
    ensureWorkspaceDirs();
    this.installed = [];
    this.customDefinitions.clear();
    this.configDefinitions.clear();
    this.pendingConfigRefs.clear();
    this.constructors.clear();

    const pkgJsonPath = path.join(NODES_DIR, 'package.json');
    if (!fs.existsSync(pkgJsonPath)) return;

    let rootPkg: { dependencies?: Record<string, string> };
    try {
      rootPkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    } catch {
      return;
    }

    const deps = Object.keys(rootPkg.dependencies || {});
    const req = createRequire(path.join(NODES_DIR, 'package.json'));

    for (const pkgName of deps) {
      const pkgDir = path.resolve(NODES_DIR, 'node_modules', pkgName);
      if (!pkgDir.startsWith(path.join(NODES_DIR, 'node_modules') + path.sep)) continue;
      const nodePkgPath = path.join(pkgDir, 'package.json');
      if (!fs.existsSync(nodePkgPath)) continue;

      try {
        const nodePkg = JSON.parse(fs.readFileSync(nodePkgPath, 'utf8'));
        const nrNodes: Record<string, string> = nodePkg['node-red']?.nodes || {};
        const nodeFiles = Object.entries(nrNodes);
        const loadedTypes: string[] = [];

        if (nodeFiles.length === 0) {
          this.installed.push({
            name: pkgName,
            version: nodePkg.version || '0.0.0',
            description: nodePkg.description || '',
            nodes: [],
            loaded: false,
            error: 'Package does not declare a "node-red.nodes" manifest in package.json',
          });
          continue;
        }

        // 1. Pre-parse ALL companion .html files inside the package (catches config nodes,
        //    shared HTML files, and differently-cased filenames)
        const htmlFiles = new Set<string>();
        for (const [, relJsPath] of nodeFiles) {
          const jsPath = path.resolve(pkgDir, relJsPath);
          if (!jsPath.startsWith(pkgDir + path.sep)) continue;
          const directHtml = jsPath.replace(/\.js$/i, '.html');
          if (fs.existsSync(directHtml)) htmlFiles.add(directHtml);
          this.collectHtmlFiles(path.dirname(jsPath), htmlFiles, 0);
        }
        this.collectHtmlFiles(pkgDir, htmlFiles, 0);

        for (const htmlFile of htmlFiles) {
          try {
            const htmlContent = fs.readFileSync(htmlFile, 'utf8');
            this.parseNodeHtml(htmlContent, pkgName);
          } catch {
            // ignore unreadable html file
          }
        }

        // 2. Load JS node modules
        const beforeTypes = new Set(this.constructors.keys());
        const jsSourcesByFile: string[] = [];

        for (const [, relJsPath] of nodeFiles) {
          const jsPath = path.resolve(pkgDir, relJsPath);
          if (!jsPath.startsWith(pkgDir + path.sep)) continue;

          try {
            if (fs.existsSync(jsPath)) {
              jsSourcesByFile.push(fs.readFileSync(jsPath, 'utf8'));
            }
            const resolved = req.resolve(jsPath);
            delete req.cache[resolved];
            const mod = req(resolved);
            const initFn = typeof mod === 'function' ? mod : mod?.default;
            if (typeof initFn === 'function') {
              initFn(this.createRedApi(pkgName));
            }
          } catch (err) {
            throw new Error(`Failed loading ${relJsPath}: ${(err as Error).message}`);
          }
        }

        const combinedJs = jsSourcesByFile.join('\n');
        for (const t of this.constructors.keys()) {
          if (!beforeTypes.has(t)) {
            loadedTypes.push(t);
            const def = this.customDefinitions.get(t);
            // If HTML parsing didn't find any fields beyond "name", infer best-effort fields from JS
            if (def && def.fields.length <= 1 && combinedJs) {
              const inferred = inferFieldsFromJs(combinedJs);
              if (inferred.length > 1) {
                def.fields = inferred;
                for (const f of inferred) {
                  if (!(f.key in def.defaultProps)) {
                    def.defaultProps[f.key] = f.type === 'boolean' ? false : '';
                  }
                }
              }
            }
          }
        }

        this.installed.push({
          name: pkgName,
          version: nodePkg.version || '0.0.0',
          description: nodePkg.description || '',
          nodes: loadedTypes.filter((t) => !this.configDefinitions.has(t)),
          loaded: true,
        });
      } catch (err) {
        this.installed.push({
          name: pkgName,
          version: 'unknown',
          nodes: [],
          loaded: false,
          error: (err as Error).message,
        });
      }
    }

    // 3. Attach companion config node field definitions so users can configure server/broker/port
    //    settings directly inside any node referencing a config node!
    this.attachResolvedConfigFields();

    this.callbacks.onPaletteUpdated();
    this.callbacks.onPackagesUpdated();
  }

  async searchRegistry(query: string): Promise<RegistryPackageResult[]> {
    const q = (query || '').trim();
    const searchText = q ? `${q} keywords:node-red` : 'node-red-contrib';
    const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(searchText)}&size=24`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) {
      throw new Error(`npm registry returned status ${res.status}`);
    }
    const json = (await res.json()) as {
      objects?: Array<{
        package: {
          name: string;
          version: string;
          description?: string;
          date?: string;
          keywords?: string[];
          publisher?: { username?: string };
        };
        downloads?: { weekly?: number };
      }>;
    };
    const installedNames = new Set(this.installed.map((p) => p.name));
    return (json.objects || []).map((entry) => ({
      name: entry.package.name,
      version: entry.package.version,
      description: entry.package.description || '',
      author: entry.package.publisher?.username || '',
      updated: entry.package.date,
      keywords: entry.package.keywords || [],
      installed: installedNames.has(entry.package.name),
      weeklyDownloads: entry.downloads?.weekly || 0,
    }));
  }

  private spawnNpm(args: string[]) {
    if (process.platform === 'win32') {
      const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
      if (fs.existsSync(npmCli)) {
        return spawn(process.execPath, [npmCli, ...args], {
          shell: false,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      }
      return spawn('npm.cmd', args, {
        shell: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    }
    return spawn('npm', args, {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  async installPackage(rawPackageName: string): Promise<{ ok: boolean; error?: string }> {
    const pkgName = (rawPackageName || '').trim();
    if (!PACKAGE_NAME_RE.test(pkgName)) {
      return { ok: false, error: 'Invalid npm package name format.' };
    }
    if (this.busy) {
      return { ok: false, error: 'Another package operation is already running.' };
    }
    this.busy = true;
    ensureWorkspaceDirs();
    this.callbacks.onLog(`Installing ${pkgName} into NodeSyntaX/nodes ...`, pkgName);

    try {
      await new Promise<void>((resolve, reject) => {
        const proc = this.spawnNpm([
          'install',
          '--no-audit',
          '--no-fund',
          '--omit=dev',
          '--prefix',
          NODES_DIR,
          pkgName,
        ]);
        proc.stdout.on('data', (chunk: Buffer) => {
          for (const line of chunk.toString('utf8').split('\n')) {
            if (line.trim()) this.callbacks.onLog(line.trim(), pkgName);
          }
        });
        proc.stderr.on('data', (chunk: Buffer) => {
          for (const line of chunk.toString('utf8').split('\n')) {
            if (line.trim()) this.callbacks.onLog(line.trim(), pkgName);
          }
        });
        proc.on('error', (err) => reject(err));
        proc.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error(`npm install exited with code ${code}`));
        });
      });

      this.loadAllInstalled();
      this.callbacks.onLog(`Successfully installed and loaded ${pkgName}.`, pkgName);
      return { ok: true };
    } catch (err) {
      const msg = (err as Error).message;
      this.callbacks.onLog(`Failed to install ${pkgName}: ${msg}`, pkgName);
      return { ok: false, error: msg };
    } finally {
      this.busy = false;
    }
  }

  async uninstallPackage(rawPackageName: string): Promise<{ ok: boolean; error?: string }> {
    const pkgName = (rawPackageName || '').trim();
    if (!PACKAGE_NAME_RE.test(pkgName)) {
      return { ok: false, error: 'Invalid npm package name.' };
    }
    if (!this.installed.some((p) => p.name === pkgName)) {
      return { ok: false, error: 'Package is not installed.' };
    }
    if (this.busy) {
      return { ok: false, error: 'Another package operation is already running.' };
    }
    this.busy = true;
    this.callbacks.onLog(`Uninstalling ${pkgName} ...`, pkgName);

    try {
      await new Promise<void>((resolve, reject) => {
        const proc = this.spawnNpm([
          'uninstall',
          '--no-audit',
          '--no-fund',
          '--prefix',
          NODES_DIR,
          pkgName,
        ]);
        proc.stdout.on('data', (chunk: Buffer) => {
          for (const line of chunk.toString('utf8').split('\n')) {
            if (line.trim()) this.callbacks.onLog(line.trim(), pkgName);
          }
        });
        proc.stderr.on('data', (chunk: Buffer) => {
          for (const line of chunk.toString('utf8').split('\n')) {
            if (line.trim()) this.callbacks.onLog(line.trim(), pkgName);
          }
        });
        proc.on('error', (err) => reject(err));
        proc.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error(`npm uninstall exited with code ${code}`));
        });
      });

      this.loadAllInstalled();
      this.callbacks.onLog(`Uninstalled ${pkgName}.`, pkgName);
      return { ok: true };
    } catch (err) {
      const msg = (err as Error).message;
      this.callbacks.onLog(`Failed to uninstall ${pkgName}: ${msg}`, pkgName);
      return { ok: false, error: msg };
    } finally {
      this.busy = false;
    }
  }
}
