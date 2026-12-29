import { Download, Loader2, Package, Search, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { InstalledPackage, NodeDefinition, RegistryPackageResult } from '../types/flow';

interface PaletteManagerModalProps {
  installed: InstalledPackage[];
  installLogs: string[];
  onClose: () => void;
  onUpdated: (packages: InstalledPackage[], palette: NodeDefinition[]) => void;
  onClearLogs: () => void;
}

export function PaletteManagerModal({
  installed,
  installLogs,
  onClose,
  onUpdated,
  onClearLogs,
}: PaletteManagerModalProps) {
  const [tab, setTab] = useState<'installed' | 'install'>('installed');
  const [query, setQuery] = useState('node-red-node-random');
  const [directPkg, setDirectPkg] = useState('');
  const [results, setResults] = useState<RegistryPackageResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [workingPkg, setWorkingPkg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runSearch = async (searchQuery: string) => {
    setSearching(true);
    setError(null);
    try {
      const res = await fetch(`/api/npm/search?q=${encodeURIComponent(searchQuery)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Search failed');
      setResults(data.results || []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (tab === 'install' && results.length === 0) {
      runSearch('node-red-contrib');
    }
  }, [tab]);

  const handleInstall = async (pkgName: string) => {
    const clean = pkgName.trim();
    if (!clean) return;
    setWorkingPkg(clean);
    setError(null);
    onClearLogs();
    try {
      const res = await fetch('/api/npm/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageName: clean }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Installation failed');
      } else {
        onUpdated(data.packages, data.palette);
        setResults((prev) =>
          prev.map((r) => (r.name === clean ? { ...r, installed: true } : r)),
        );
        setDirectPkg('');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setWorkingPkg(null);
    }
  };

  const handleUninstall = async (pkgName: string) => {
    setWorkingPkg(pkgName);
    setError(null);
    onClearLogs();
    try {
      const res = await fetch('/api/npm/uninstall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageName: pkgName }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Uninstall failed');
      } else {
        onUpdated(data.packages, data.palette);
        setResults((prev) =>
          prev.map((r) => (r.name === pkgName ? { ...r, installed: false } : r)),
        );
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setWorkingPkg(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--wf-border)]">
          <div>
            <h2 className="text-sm font-semibold text-[var(--wf-text)]">Manage Palette (npm Node-RED Nodes)</h2>
            <p className="text-xs text-[var(--wf-text-subtle)] mt-0.5">
              Installs real npm packages declaring <span className="font-mono">node-red.nodes</span> into the runtime.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-md text-[var(--wf-text-muted)] hover:bg-[var(--wf-surface-subtle)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-6 px-5 border-b border-[var(--wf-border)] bg-[var(--wf-surface-subtle)]">
          <button
            type="button"
            onClick={() => setTab('installed')}
            className={`py-2.5 text-xs font-medium border-b-2 transition-colors ${
              tab === 'installed'
                ? 'border-[var(--wf-accent)] text-[var(--wf-text)]'
                : 'border-transparent text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
            }`}
          >
            Installed ({installed.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('install')}
            className={`py-2.5 text-xs font-medium border-b-2 transition-colors ${
              tab === 'install'
                ? 'border-[var(--wf-accent)] text-[var(--wf-text)]'
                : 'border-transparent text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
            }`}
          >
            Install from npm
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto wf-scroll p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {tab === 'installed' && (
            <div className="space-y-2.5">
              {installed.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Package className="w-8 h-8 mx-auto text-[var(--wf-text-subtle)] opacity-60" />
                  <p className="text-sm font-medium text-[var(--wf-text)]">No npm Node-RED packages installed</p>
                  <p className="text-xs text-[var(--wf-text-subtle)] max-w-sm mx-auto">
                    Switch to "Install from npm" to search community packages like <span className="font-mono">node-red-node-random</span> or <span className="font-mono">node-red-contrib-cron-plus</span>.
                  </p>
                </div>
              ) : (
                installed.map((pkg) => (
                  <div
                    key={pkg.name}
                    className="flex items-start justify-between gap-4 p-3.5 rounded-md border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)]"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold font-mono text-[var(--wf-text)]">{pkg.name}</span>
                        <span className="text-[11px] font-mono text-[var(--wf-text-subtle)]">v{pkg.version}</span>
                        <span className={`text-[10.5px] font-medium ${pkg.loaded ? 'text-emerald-600' : 'text-red-600'}`}>
                          {pkg.loaded ? 'Loaded' : 'Error'}
                        </span>
                      </div>
                      {pkg.description && (
                        <p className="text-xs text-[var(--wf-text-muted)]">{pkg.description}</p>
                      )}
                      {pkg.nodes.length > 0 && (
                        <p className="text-[11px] font-mono text-[var(--wf-text-subtle)]">
                          Nodes: {pkg.nodes.join(', ')}
                        </p>
                      )}
                      {pkg.error && (
                        <p className="text-[11px] font-mono text-red-600">{pkg.error}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={workingPkg === pkg.name}
                      onClick={() => handleUninstall(pkg.name)}
                      className="flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border border-[var(--wf-border)] bg-[var(--wf-surface)] text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 shrink-0"
                    >
                      {workingPkg === pkg.name ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'install' && (
            <div className="space-y-4">
              {/* Direct install */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleInstall(directPkg);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={directPkg}
                  onChange={(e) => setDirectPkg(e.target.value)}
                  placeholder="Exact npm package name (e.g. node-red-node-random)"
                  className="flex-1 h-9 px-3 text-xs font-mono rounded-md border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-border-strong)]"
                />
                <button
                  type="submit"
                  disabled={!directPkg.trim() || Boolean(workingPkg)}
                  className="flex items-center gap-1.5 h-9 px-4 rounded-md text-xs font-semibold text-white bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] disabled:opacity-50 shrink-0"
                >
                  {workingPkg === directPkg.trim() && directPkg.trim() ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Install
                </button>
              </form>

              {/* Registry search */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runSearch(query);
                }}
                className="flex gap-2 pt-2 border-t border-[var(--wf-border)]"
              >
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--wf-text-subtle)]" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search npm registry for Node-RED nodes..."
                    className="w-full h-9 pl-9 pr-3 text-xs rounded-md border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-border-strong)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching}
                  className="h-9 px-4 rounded-md text-xs font-medium border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[var(--wf-text)] hover:border-[var(--wf-border-strong)] shrink-0"
                >
                  {searching ? 'Searching...' : 'Search'}
                </button>
              </form>

              {/* Results */}
              <div className="divide-y divide-[var(--wf-border)] border border-[var(--wf-border)] rounded-md overflow-hidden">
                {searching ? (
                  <div className="p-6 text-center text-xs text-[var(--wf-text-subtle)]">
                    Querying npm registry...
                  </div>
                ) : results.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[var(--wf-text-subtle)]">
                    No packages matched your search.
                  </div>
                ) : (
                  results.map((pkg) => (
                    <div
                      key={pkg.name}
                      className="flex items-start justify-between gap-4 p-3 bg-[var(--wf-surface)] hover:bg-[var(--wf-surface-subtle)]/60"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold font-mono text-[var(--wf-text)] truncate">{pkg.name}</span>
                          <span className="font-mono text-[10.5px] text-[var(--wf-text-subtle)] shrink-0">
                            {pkg.version}
                          </span>
                        </div>
                        <p className="text-[11.5px] text-[var(--wf-text-muted)] line-clamp-2">
                          {pkg.description || 'No description provided.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={pkg.installed || Boolean(workingPkg)}
                        onClick={() => handleInstall(pkg.name)}
                        className={`h-8 px-3 rounded-md text-xs font-medium shrink-0 transition-colors ${
                          pkg.installed
                            ? 'bg-[var(--wf-surface-subtle)] text-[var(--wf-text-subtle)] border border-[var(--wf-border)] cursor-default'
                            : 'bg-[var(--wf-accent)] text-white hover:bg-[var(--wf-accent-hover)] disabled:opacity-50'
                        }`}
                      >
                        {workingPkg === pkg.name
                          ? 'Installing...'
                          : pkg.installed
                          ? 'Installed'
                          : 'Install'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Live npm console output */}
          {installLogs.length > 0 && (
            <div className="space-y-1.5 pt-2">
              <div className="flex items-center justify-between text-[11px] text-[var(--wf-text-subtle)]">
                <span>Runtime output</span>
                <button type="button" onClick={onClearLogs} className="hover:text-[var(--wf-text)]">
                  Clear
                </button>
              </div>
              <pre className="max-h-36 overflow-y-auto wf-scroll p-3 rounded-md bg-[#0f172a] text-[#cbd5e1] font-mono text-[10.5px] leading-relaxed">
                {installLogs.join('\n')}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
