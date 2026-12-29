import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type { WsServerEvent } from './src/types/flow.ts';
import { generateReferenceManualHtml } from './src/utils/referenceManual.ts';
import { runAiChat } from './server/ai-chat.ts';
import { FlowEngine } from './server/engine.ts';
import {
  getMediaMimeType,
  listDataFiles,
  listMediaFiles,
  loadDashboardLayoutFromDisk,
  resolveSafeDataPath,
  resolveSafeMediaPath,
  saveDashboardLayoutToDisk,
  saveUploadedMedia,
} from './server/persistence.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.use(
    '/api/media/upload',
    express.json({ limit: '40mb' }),
  );
  app.use(
    express.json({
      limit: '10mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    }),
  );
  app.use(express.text({ type: 'text/*', limit: '5mb' }));

  const httpNodeRouter = express.Router();
  const httpAdminRouter = express.Router();

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const editorClients = new Set<WebSocket>();
  const flowWsClients = new Map<string, Set<WebSocket>>();

  const broadcast = (event: WsServerEvent) => {
    const serialized = JSON.stringify(event);
    for (const ws of editorClients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  };

  const wsFlowBroadcast = (wsPath: string, payload: unknown) => {
    const set = flowWsClients.get(wsPath);
    if (!set) return;
    const msg = typeof payload === 'string' ? payload : JSON.stringify(payload);
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) ws.send(msg);
    }
  };

  const engine = new FlowEngine(httpNodeRouter, httpAdminRouter, broadcast, wsFlowBroadcast);
  engine.init();

  server.on('upgrade', (req, socket, head) => {
    let url: URL;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    } catch {
      socket.destroy();
      return;
    }
    if (url.pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        editorClients.add(ws);
        ws.on('error', () => {
          editorClients.delete(ws);
        });
        ws.on('close', () => editorClients.delete(ws));
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'snapshot', data: engine.getSnapshot() }));
        }
      });
    } else if (url.pathname.startsWith('/ws/flow') || engine.hasWsServerPath(url.pathname)) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        const key = url.pathname;
        if (!flowWsClients.has(key)) flowWsClients.set(key, new Set());
        flowWsClients.get(key)!.add(ws);
        ws.on('error', () => {
          flowWsClients.get(key)?.delete(ws);
        });
        ws.on('message', (raw) => {
          const text = raw.toString('utf8');
          let parsed: unknown = text;
          try {
            parsed = JSON.parse(text);
          } catch {
            // keep text
          }
          engine.handleWsFlowMessage(key, parsed);
        });
        ws.on('close', () => {
          flowWsClients.get(key)?.delete(ws);
        });
      });
    } else {
      // Let Vite handle any other upgrades (ignore cleanly if disabled)
      socket.destroy();
    }
  });

  // Live flow HTTP endpoints
  app.use('/http', (req, res) => {
    engine.handleHttpRequest(req, res);
  });

  // Live inbound Webhook endpoints (/webhook/<path>)
  app.use('/webhook', (req, res) => {
    engine.handleWebhookRequest(req as express.Request & { rawBody?: string }, res);
  });

  // Live MCP Streamable HTTP JSON-RPC 2.0 Server endpoints (/mcp/<path>)
  app.use('/mcp', (req, res) => {
    engine.handleMcpRequest(req, res).catch((err) => {
      if (!res.headersSent) {
        res.status(500).json({ error: (err as Error).message || 'MCP request failed' });
      }
    });
  });

  // Custom npm node mounted Express routers
  app.use('/api/http-node', httpNodeRouter);
  app.use('/api/red-admin', httpAdminRouter);

  // ================= Core Flow API =================
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, running: engine.getSnapshot().running, ts: Date.now() });
  });

  app.get('/api/bootstrap', (_req, res) => {
    res.json({
      flows: engine.getFlows(),
      palette: engine.getPalette(),
      snapshot: engine.getSnapshot(),
      debug: engine.getDebugHistory(),
      packages: engine.npmManager.getInstalledPackages(),
      context: engine.getContextSnapshot(),
    });
  });

  app.get('/api/reference-manual', (_req, res) => {
    const snap = engine.getSnapshot();
    const html = generateReferenceManualHtml({
      palette: engine.getPalette(),
      packages: engine.npmManager.getInstalledPackages(),
      flowsCount: snap.flowCount,
      activeNodesCount: snap.nodeCount,
    });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(html);
  });

  app.get('/api/flows', (_req, res) => {
    res.json(engine.getFlows());
  });

  app.post('/api/flows/deploy', (req, res) => {
    try {
      const flows = req.body?.flows ?? req.body;
      if (!Array.isArray(flows)) {
        res.status(400).json({ error: 'Expected flows array' });
        return;
      }
      const snapshot = engine.deploy(flows, true, false);
      res.json({ ok: true, snapshot, palette: engine.getPalette() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/runtime/start', (_req, res) => {
    try {
      engine.start();
      res.json({ ok: true, snapshot: engine.getSnapshot() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || 'Failed to start runtime' });
    }
  });

  app.post('/api/runtime/stop', (_req, res) => {
    try {
      engine.stop();
      res.json({ ok: true, snapshot: engine.getSnapshot() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || 'Failed to stop runtime' });
    }
  });

  app.post('/api/runtime/restart', (_req, res) => {
    try {
      const snapshot = engine.deploy(engine.getFlows(), false);
      res.json({ ok: true, snapshot });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || 'Failed to restart runtime' });
    }
  });

  app.post('/api/inject/:nodeId', (req, res) => {
    const ok = engine.triggerInject(req.params.nodeId, req.body?.payload);
    res.json({ ok });
  });

  app.post('/api/debug/:nodeId/toggle', (req, res) => {
    const active = engine.toggleDebugActive(req.params.nodeId);
    res.json({ ok: true, active });
  });

  app.post('/api/debug/clear', (_req, res) => {
    engine.clearDebugHistory();
    res.json({ ok: true });
  });

  app.post('/api/dashboard/switch/:nodeId', (req, res) => {
    const ok = engine.triggerDashboardSwitch(req.params.nodeId, Boolean(req.body?.value));
    res.json({ ok });
  });

  app.post('/api/dashboard/template/:nodeId', (req, res) => {
    const ok = engine.triggerDashboardTemplate(req.params.nodeId, req.body?.payload);
    res.json({ ok });
  });

  app.post('/api/dashboard/action/:nodeId', (req, res) => {
    const ok = engine.triggerDashboardAction(
      req.params.nodeId,
      req.body?.payload,
      typeof req.body?.event === 'string' ? req.body.event : undefined,
    );
    res.json({ ok });
  });

  app.get('/api/dashboard/layout', (_req, res) => {
    res.json({ layout: loadDashboardLayoutFromDisk() });
  });

  app.put('/api/dashboard/layout', (req, res) => {
    try {
      const saved = saveDashboardLayoutToDisk(req.body?.layout);
      res.json({ ok: true, layout: saved });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || 'Invalid dashboard layout' });
    }
  });

  // ================= Context Store API =================
  app.get('/api/context', (_req, res) => {
    res.json(engine.getContextSnapshot());
  });

  app.post('/api/context/clear', (req, res) => {
    const scope = req.body?.scope as 'global' | 'flow' | 'node';
    const id = typeof req.body?.id === 'string' ? req.body.id : undefined;
    if (scope !== 'global' && scope !== 'flow' && scope !== 'node') {
      res.status(400).json({ error: 'Invalid scope' });
      return;
    }
    engine.clearContext(scope, id);
    res.json({ ok: true, context: engine.getContextSnapshot() });
  });

  app.post('/api/context/set', (req, res) => {
    const scope = req.body?.scope as 'global' | 'flow';
    const key = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
    const flowId = typeof req.body?.flowId === 'string' ? req.body.flowId.trim() : undefined;
    if (scope !== 'global' && scope !== 'flow') {
      res.status(400).json({ error: 'Scope must be global or flow' });
      return;
    }
    if (!key) {
      res.status(400).json({ error: 'Variable key is required' });
      return;
    }
    const ok = engine.setContextValue(scope, key, req.body?.value, flowId);
    if (!ok) {
      res.status(400).json({ error: 'Invalid variable key or flow tab' });
      return;
    }
    res.json({ ok: true, context: engine.getContextSnapshot() });
  });

  // ================= Workspace Data Files API =================
  app.get('/api/files', (_req, res) => {
    res.json({ files: listDataFiles() });
  });

  app.get('/api/files/:name', (req, res) => {
    try {
      const resolved = resolveSafeDataPath(req.params.name);
      if (!fs.existsSync(resolved)) {
        res.status(404).json({ error: 'File not found' });
        return;
      }
      const content = fs.readFileSync(resolved, 'utf8');
      res.json({ name: req.params.name, content });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ================= Media Library API (images, GIFs, videos, audio, graphics) =================
  app.get('/api/media', (_req, res) => {
    res.json({ files: listMediaFiles() });
  });

  app.post('/api/media/upload', (req, res) => {
    try {
      const filename = typeof req.body?.filename === 'string' ? req.body.filename : '';
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : undefined;
      if (!dataUrl) {
        res.status(400).json({ error: 'Missing media data' });
        return;
      }
      const saved = saveUploadedMedia(filename, dataUrl, mimeType);
      res.json({ ok: true, file: saved });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || 'Upload failed' });
    }
  });

  app.get('/api/media/:name', (req, res) => {
    try {
      const rawName = String(req.params.name || '');
      if (rawName.includes('/') || rawName.includes('\\') || rawName.includes('..')) {
        res.status(400).json({ error: 'Invalid media filename' });
        return;
      }
      const resolved = resolveSafeMediaPath(rawName);
      if (!fs.existsSync(resolved)) {
        res.status(404).json({ error: 'Media file not found' });
        return;
      }
      const mime = getMediaMimeType(resolved);
      res.setHeader('Content-Type', mime);
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (mime === 'image/svg+xml') {
        res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
      }
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.sendFile(resolved);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/media/:name', (req, res) => {
    try {
      const rawName = String(req.params.name || '');
      if (rawName.includes('/') || rawName.includes('\\') || rawName.includes('..')) {
        res.status(400).json({ error: 'Invalid media filename' });
        return;
      }
      const resolved = resolveSafeMediaPath(rawName);
      if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // ================= NPM Node-RED Package Manager API =================
  app.get('/api/npm/installed', (_req, res) => {
    res.json({ packages: engine.npmManager.getInstalledPackages() });
  });

  app.get('/api/npm/search', async (req, res) => {
    try {
      const q = String(req.query.q || '');
      const results = await engine.npmManager.searchRegistry(q);
      res.json({ results });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message, results: [] });
    }
  });

  app.post('/api/npm/install', async (req, res) => {
    try {
      const pkgName = String(req.body?.packageName || '');
      const result = await engine.npmManager.installPackage(pkgName);
      res.status(result.ok ? 200 : 400).json({
        ...result,
        packages: engine.npmManager.getInstalledPackages(),
        palette: engine.getPalette(),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: (err as Error).message || 'Package installation failed',
        packages: engine.npmManager.getInstalledPackages(),
        palette: engine.getPalette(),
      });
    }
  });

  app.post('/api/npm/uninstall', async (req, res) => {
    try {
      const pkgName = String(req.body?.packageName || '');
      const result = await engine.npmManager.uninstallPackage(pkgName);
      res.status(result.ok ? 200 : 400).json({
        ...result,
        packages: engine.npmManager.getInstalledPackages(),
        palette: engine.getPalette(),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: (err as Error).message || 'Package uninstall failed',
        packages: engine.npmManager.getInstalledPackages(),
        palette: engine.getPalette(),
      });
    }
  });

  // ================= AI Chat API (server-side Gemini) =================
  app.post('/api/ai/chat', async (req, res) => {
    try {
      const result = await runAiChat(req.body?.messages, req.body?.context);
      res.json(result);
    } catch (err) {
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: (err as Error).message || 'AI chat request failed',
      });
    }
  });

  // Clean JSON error handler for malformed request bodies / payload-too-large
  app.use((err: Error & { status?: number; type?: string }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 400;
    const message =
      err.type === 'entity.parse.failed'
        ? 'Invalid JSON request body'
        : err.type === 'entity.too.large'
          ? 'Request payload is too large'
          : err.message || 'Bad request';
    res.status(status).json({ error: message });
  });

  // ================= Vite / Static Frontend =================
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[NodeSyntaX] Server listening on http://localhost:${PORT}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[NodeSyntaX] Unhandled promise rejection:', reason);
});

startServer().catch((err) => {
  console.error('[NodeSyntaX] Failed to start server:', err);
  process.exit(1);
});
