import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Keyboard,
  LayoutGrid,
  Palette,
  Play,
  Redo2,
  RotateCw,
  Square,
  Terminal,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { NODE_STYLES, type NodeStyleName } from './components/CompactNodeBody';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DashboardEditorView } from './components/DashboardEditorView';
import { DashboardView } from './components/DashboardView';
import { FloatingConsole } from './components/FloatingConsole';
import type { CableTie } from './types/flow';
import { pruneCableTies } from './utils/cableTies';
import { NodeSyntaXCanvas, type SubflowWireRef } from './components/NodeSyntaXCanvas';
import { NodeSyntaXLogo } from './components/NodeSyntaXLogo';
import { FlowMenuDropdown, type AlignMode } from './components/FlowMenuDropdown';
import { FlowTabBar } from './components/FlowTabBar';
import { ImportExportModal } from './components/ImportExportModal';
import {
  ConfigNodesModal,
  SearchFlowsModal,
  SettingsModal,
} from './components/MenuUtilityModals';
import { NodeEditorDrawer } from './components/NodeEditorDrawer';
import { PaletteManagerModal } from './components/PaletteManagerModal';
import { PaletteSidebar } from './components/PaletteSidebar';
import { RightSidebar, type TrafficEvent } from './components/RightSidebar';
import { ShortcutsModal } from './components/ShortcutsModal';
import { SubflowPropertiesModal } from './components/SubflowPropertiesModal';
import { SubflowToolbar } from './components/SubflowToolbar';
import type {
  ContextSnapshot,
  DashboardLayoutConfig,
  DashboardWidgetState,
  DebugMessage,
  FlowNode,
  InstalledPackage,
  NodeDefinition,
  NodeStatus,
  RuntimeSnapshot,
  WsServerEvent,
} from './types/flow';
import { arrangeNodesNeatly } from './utils/autoArrange';
import { createDefaultLayout, createOperationsHubLayout } from './utils/dashboardLayout';
import { saveJsonFileDialog } from './utils/fileDialog';

type ThemeId = 'classic-dark' | 'graphite' | 'light' | 'dark-graphite';

function newId(): string {
  return Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10);
}

const EMPTY_SNAPSHOT: RuntimeSnapshot = {
  running: true,
  deployedAt: null,
  flowCount: 0,
  nodeCount: 0,
  activeTimers: 0,
  httpEndpoints: [],
  mqttTopics: [],
  npmPackageCount: 0,
  nodeStatuses: {},
  dashboardWidgets: [],
  files: [],
};

export default function App() {
  const [theme, setTheme] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem('wf-theme') as ThemeId | null;
      if (
        saved === 'classic-dark' ||
        saved === 'graphite' ||
        saved === 'light' ||
        saved === 'dark-graphite'
      ) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'classic-dark';
  });
  const [showParams, setShowParams] = useState(false);
  const [nodeStyle, setNodeStyle] = useState<NodeStyleName>(() => {
    try {
      const saved = localStorage.getItem('nodesyntax.nodeStyle');
      return NODE_STYLES.find((s) => s.id === saved)?.id ?? 'underline';
    } catch {
      return 'underline';
    }
  });
  const chooseNodeStyle = (next: NodeStyleName) => {
    setNodeStyle(next);
    try {
      localStorage.setItem('nodesyntax.nodeStyle', next);
    } catch {
      /* storage unavailable: keep the choice for this session */
    }
  };
  const uiMode: 'nodered' | 'card' =
    theme === 'graphite' || theme === 'dark-graphite' ? 'card' : 'nodered';
  const [showFloatingConsole, setShowFloatingConsole] = useState(false);
  const [view, setView] = useState<'editor' | 'dashboard' | 'dashboard-edit'>('editor');
  const [rightPanel, setRightPanel] = useState<'properties' | 'debug' | 'traffic' | 'ai'>('properties');
  const [dashboardLayout, setDashboardLayout] = useState<DashboardLayoutConfig>(() =>
    createDefaultLayout([]),
  );
  const [dashboardDirty, setDashboardDirty] = useState(false);
  const [dashboardSaving, setDashboardSaving] = useState(false);
  const [dashboardLoaded, setDashboardLoaded] = useState(false);

  const [flows, setFlows] = useState<FlowNode[]>([]);
  const [history, setHistory] = useState<FlowNode[][]>([]);
  const [future, setFuture] = useState<FlowNode[][]>([]);
  const [dirty, setDirty] = useState(false);

  const [palette, setPalette] = useState<NodeDefinition[]>([]);
  const [packages, setPackages] = useState<InstalledPackage[]>([]);
  const [snapshot, setSnapshot] = useState<RuntimeSnapshot>(EMPTY_SNAPSHOT);
  const [statuses, setStatuses] = useState<Record<string, NodeStatus>>({});
  const [debugMessages, setDebugMessages] = useState<DebugMessage[]>([]);
  const [trafficEvents, setTrafficEvents] = useState<TrafficEvent[]>([]);
  const [context, setContext] = useState<ContextSnapshot>({ global: {}, flow: {}, node: {} });
  const [installLogs, setInstallLogs] = useState<string[]>([]);
  const [activePulses, setActivePulses] = useState<Record<string, number>>({});
  const [nodePulses, setNodePulses] = useState<Record<string, number>>({});

  const [activeTabId, setActiveTabId] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedWire, setSelectedWire] = useState<{ from: string; port: number; to: string } | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [showPaletteMgr, setShowPaletteMgr] = useState(false);
  const [ioModal, setIoModal] = useState<'import' | 'export' | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [openSubflowIds, setOpenSubflowIds] = useState<string[]>([]);
  const [editingSubflowId, setEditingSubflowId] = useState<string | null>(null);
  const [gridMode, setGridMode] = useState<'lines' | 'dots' | 'empty'>('lines');
  const [loading, setLoading] = useState(true);
  const [deploying, setDeploying] = useState(false);
  const [justDeployed, setJustDeployed] = useState(false);
  const [showLeftPalette, setShowLeftPalette] = useState(true);
  const [showRightSidebar, setShowRightSidebar] = useState(true);
  const [serverDown, setServerDown] = useState(false);
  const [checkingServer, setCheckingServer] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone?: 'info' | 'error' } | null>(null);

  const clipboardRef = useRef<FlowNode[]>([]);
  const toastTimer = useRef<number | null>(null);
  const injectRef = useRef<((nodeId: string, customPayload?: unknown) => Promise<void>) | null>(null);

  const showToast = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    setToast({ text, tone });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  // Theme application
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', theme !== 'light');
    try {
      localStorage.setItem('wf-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-ui-mode', uiMode);
  }, [uiMode]);

  const [loadProgress, setLoadProgress] = useState(30);
  const [loadStage, setLoadStage] = useState('Connecting to runtime...');
  const [splashFading, setSplashFading] = useState(false);

  // Initial bootstrap with Node-RED-style staged progress
  useEffect(() => {
    let cancelled = false;
    let t1: number | undefined;
    let t2: number | undefined;

    const loadAll = async () => {
      setLoadProgress(38);
      setLoadStage('Connecting to runtime...');

      let loadedWidgets: RuntimeSnapshot['dashboardWidgets'] = [];
      let loadedLayout: DashboardLayoutConfig | null = null;

      const bootstrapPromise = fetch('/api/bootstrap')
        .then((r) => r.json())
        .then((data) => {
          if (cancelled) return;
          setLoadProgress(68);
          setLoadStage('Loading palette & nodes...');
          const loadedFlows: FlowNode[] = data.flows || [];
          loadedWidgets = data.snapshot?.dashboardWidgets || [];
          setFlows(loadedFlows);
          setPalette(data.palette || []);
          setPackages(data.packages || []);
          setSnapshot(data.snapshot || EMPTY_SNAPSHOT);
          setStatuses(data.snapshot?.nodeStatuses || {});
          setDebugMessages(data.debug || []);
          setContext(data.context || { global: {}, flow: {}, node: {} });
          const firstTab = loadedFlows.find((n) => n.type === 'tab');
          if (firstTab) setActiveTabId(firstTab.id);
          setLoadProgress(85);
          setLoadStage('Loading flows & context...');
        })
        .catch(() => {
          if (!cancelled) showToast('Failed to connect to flow runtime', 'error');
        });

      const layoutPromise = fetch('/api/dashboard/layout')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (cancelled) return;
          if (data?.layout) {
            loadedLayout = data.layout as DashboardLayoutConfig;
            setDashboardLayout(loadedLayout);
            setDashboardDirty(false);
          }
          setLoadProgress((p) => Math.max(p, 92));
          setLoadStage('Loading dashboard layout...');
        })
        .catch(() => {
          // fallback to default empty layout if unavailable
        });

      await Promise.allSettled([bootstrapPromise, layoutPromise]);
      if (cancelled) return;

      const baseLayout = loadedLayout ?? createDefaultLayout([]);
      const hasSavedContent =
        (baseLayout.elements?.length ?? 0) > 0 || baseLayout.groups.length > 0;
      if (!hasSavedContent) {
        const hubLayout = createOperationsHubLayout(baseLayout, loadedWidgets);
        setDashboardLayout(hubLayout);
        void fetch('/api/dashboard/layout', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ layout: hubLayout }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (!cancelled && data?.layout) {
              setDashboardLayout(data.layout as DashboardLayoutConfig);
              setDashboardDirty(false);
            }
          })
          .catch(() => {
            // keep local Operations Hub layout in state
          });
      }
      setDashboardLoaded(true);

      setLoadProgress(100);
      setLoadStage('Ready');
      t1 = window.setTimeout(() => {
        if (cancelled) return;
        setSplashFading(true);
        t2 = window.setTimeout(() => {
          if (!cancelled) setLoading(false);
        }, 220);
      }, 240);
    };

    void loadAll();
    return () => {
      cancelled = true;
      if (t1) window.clearTimeout(t1);
      if (t2) window.clearTimeout(t2);
    };
  }, [showToast]);

  const handleSaveDashboardLayout = useCallback(
    async (next: DashboardLayoutConfig, silent = false) => {
      setDashboardSaving(true);
      try {
        const res = await fetch('/api/dashboard/layout', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ layout: next }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save dashboard layout');
        if (data.layout) setDashboardLayout(data.layout as DashboardLayoutConfig);
        setDashboardDirty(false);
        if (!silent) showToast('Dashboard layout saved');
      } catch (err) {
        if (!silent) showToast((err as Error).message, 'error');
      } finally {
        setDashboardSaving(false);
      }
    },
    [showToast],
  );

  const effectiveDashboardLayout = useMemo(() => {
    const hasContent =
      (dashboardLayout.elements?.length ?? 0) > 0 || dashboardLayout.groups.length > 0;
    if (hasContent) return dashboardLayout;
    return createOperationsHubLayout(dashboardLayout, snapshot.dashboardWidgets);
  }, [dashboardLayout, snapshot.dashboardWidgets]);

  // Persist Operations Hub immediately if Dashboard opens while saved layout is still empty.
  useEffect(() => {
    if (view !== 'dashboard' || !dashboardLoaded) return;
    const hasContent =
      (dashboardLayout.elements?.length ?? 0) > 0 || dashboardLayout.groups.length > 0;
    if (!hasContent) {
      setDashboardLayout(effectiveDashboardLayout);
      void handleSaveDashboardLayout(effectiveDashboardLayout, true);
    }
  }, [
    view,
    dashboardLoaded,
    dashboardLayout,
    effectiveDashboardLayout,
    handleSaveDashboardLayout,
  ]);

  // Leave dashboard edit mode automatically when runtime starts.
  useEffect(() => {
    if (view === 'dashboard-edit' && snapshot.running) {
      setView('dashboard');
      showToast('Runtime started — stop runtime to edit layout');
    }
  }, [view, snapshot.running, showToast]);

  const checkServerHealth = useCallback(async (): Promise<boolean> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch('/api/health', { cache: 'no-store', signal: controller.signal });
      if (res.ok) {
        setServerDown(false);
        return true;
      }
      setServerDown(true);
      return false;
    } catch {
      setServerDown(true);
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  // Live WebSocket stream with auto-reconnect and server-down detection
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let healthTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      ws.onopen = () => {
        if (healthTimer) {
          window.clearTimeout(healthTimer);
          healthTimer = null;
        }
        setServerDown(false);
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as WsServerEvent;
          if (msg.type === 'snapshot' || msg.type === 'runtime:state' || msg.type === 'flows:deployed') {
            const snap = msg.data as RuntimeSnapshot;
            setSnapshot(snap);
            if (snap.nodeStatuses) setStatuses(snap.nodeStatuses);
          } else if (msg.type === 'debug') {
            const entry = msg.data as DebugMessage;
            setDebugMessages((prev) => {
              if (prev.some((d) => d.id === entry.id)) return prev;
              return [entry, ...prev].slice(0, 250);
            });
          } else if (msg.type === 'status') {
            const { nodeId, status } = msg.data as { nodeId: string; status: NodeStatus };
            setStatuses((prev) => {
              const next = { ...prev };
              if (!status || (status.text === undefined && status.fill === undefined)) {
                delete next[nodeId];
              } else {
                next[nodeId] = status;
              }
              return next;
            });
          } else if (msg.type === 'wire:pulse') {
            const { from, to, port } = msg.data as { from: string; to: string; port: number };
            const now = Date.now();
            setActivePulses((prev) => ({ ...prev, [`${from}:${to}`]: now }));
            setNodePulses((prev) => (now - (prev[to] || 0) < 80 ? prev : { ...prev, [to]: now }));
            setTrafficEvents((prev) => [
              { id: `${now}-${Math.random().toString(16).slice(2, 6)}`, from, to, port, ts: new Date().toISOString() },
              ...prev.slice(0, 80),
            ]);
          } else if (msg.type === 'node:pulse') {
            const { nodeId } = msg.data as { nodeId: string };
            const now = Date.now();
            setNodePulses((prev) => (now - (prev[nodeId] || 0) < 80 ? prev : { ...prev, [nodeId]: now }));
          } else if (msg.type === 'dashboard:update') {
            const updated = msg.data as DashboardWidgetState;
            setSnapshot((prev) => ({
              ...prev,
              dashboardWidgets: prev.dashboardWidgets.some((w) => w.nodeId === updated.nodeId)
                ? prev.dashboardWidgets.map((w) => (w.nodeId === updated.nodeId ? updated : w))
                : [...prev.dashboardWidgets, updated],
            }));
          } else if (msg.type === 'npm:log') {
            const { line } = msg.data as { line: string };
            setInstallLogs((prev) => [...prev.slice(-120), line]);
          } else if (msg.type === 'palette:updated') {
            setPalette(msg.data as NodeDefinition[]);
          } else if (msg.type === 'npm:updated') {
            setPackages(msg.data as InstalledPackage[]);
          } else if (msg.type === 'context:update') {
            setContext(msg.data as ContextSnapshot);
          }
        } catch {
          // ignore malformed frames
        }
      };
      ws.onclose = () => {
        if (disposed) return;
        if (healthTimer) window.clearTimeout(healthTimer);
        healthTimer = window.setTimeout(() => {
          if (!disposed) void checkServerHealth();
        }, 650);
        reconnectTimer = window.setTimeout(connect, 1800);
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (healthTimer) window.clearTimeout(healthTimer);
      ws?.close();
    };
  }, [checkServerHealth]);

  // Keep polling health while server is down so popup clears immediately on restart
  useEffect(() => {
    if (!serverDown) return;
    const id = window.setInterval(() => {
      void checkServerHealth();
    }, 2500);
    return () => window.clearInterval(id);
  }, [serverDown, checkServerHealth]);

  // Expire active pulses
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      setActivePulses((prev) => {
        let changed = false;
        const next: Record<string, number> = {};
        for (const [k, ts] of Object.entries(prev)) {
          if (now - ts < 700) next[k] = ts;
          else changed = true;
        }
        return changed ? next : prev;
      });
      setNodePulses((prev) => {
        let changed = false;
        const next: Record<string, number> = {};
        for (const [k, ts] of Object.entries(prev)) {
          if (now - ts < 350) next[k] = ts;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 150);
    return () => window.clearInterval(id);
  }, []);

  const tabs = useMemo(() => flows.filter((n) => n.type === 'tab'), [flows]);

  useEffect(() => {
    if (view === 'dashboard') {
      document.title = 'NodeSyntaX - Dashboard';
      return;
    }
    if (view === 'dashboard-edit') {
      document.title = 'NodeSyntaX - Edit Dashboard';
      return;
    }
    const activeTab = tabs.find((t) => t.id === activeTabId);
    const flowName = activeTab?.label?.trim();
    document.title = flowName ? `NodeSyntaX - ${flowName}` : 'NodeSyntaX';
  }, [tabs, activeTabId, view]);

  const paletteMap = useMemo(() => {
    const m = new Map<string, NodeDefinition>();
    for (const def of palette) m.set(def.type, def);
    return m;
  }, [palette]);

  const activeNodes = useMemo(
    () =>
      flows.filter(
        (n) => n.z === activeTabId && n.type !== 'tab' && n.type !== 'subflow' && n.type !== 'group',
      ),
    [flows, activeTabId],
  );

  const selectedNode = useMemo(
    () => (selectedIds.length === 1 ? flows.find((n) => n.id === selectedIds[0]) : undefined),
    [flows, selectedIds],
  );

  const subflows = useMemo(() => flows.filter((n) => n.type === 'subflow'), [flows]);
  const openSubflows = useMemo(
    () =>
      openSubflowIds
        .map((id) => subflows.find((s) => s.id === id))
        .filter((s): s is FlowNode => Boolean(s)),
    [openSubflowIds, subflows],
  );
  const activeSubflow = useMemo(
    () => subflows.find((s) => s.id === activeTabId),
    [subflows, activeTabId],
  );
  const activeGroups = useMemo(
    () => flows.filter((n) => n.type === 'group' && n.z === activeTabId),
    [flows, activeTabId],
  );
  const activeCableTies = useMemo<CableTie[]>(() => {
    const container = flows.find((n) => n.id === activeTabId);
    return Array.isArray(container?.cableTies) ? container.cableTies : [];
  }, [flows, activeTabId]);
  const configNodes = useMemo(
    () =>
      flows.filter(
        (n) => !n.z && n.type !== 'tab' && n.type !== 'subflow' && n.type !== 'group',
      ),
    [flows],
  );
  const latestDebugByNode = useMemo(() => {
    const map: Record<string, DebugMessage> = {};
    for (const m of debugMessages) {
      if (m.nodeId && !map[m.nodeId]) {
        map[m.nodeId] = m;
      }
    }
    return map;
  }, [debugMessages]);

  const editable = !snapshot.running;
  const isDeployed = !deploying && !dirty && justDeployed;
  const startBlocked = !snapshot.running && !isDeployed;

  const commitFlows = useCallback(
    (updater: (prev: FlowNode[]) => FlowNode[]) => {
      if (snapshot.running) {
        showToast('Press Stop to edit flows', 'error');
        return;
      }
      setFlows((prev) => {
        const next = updater(prev);
        setHistory((h) => [...h.slice(-40), prev]);
        setFuture([]);
        setDirty(true);
        setJustDeployed(false);
        return next;
      });
    },
    [snapshot.running, showToast],
  );

  const handleUndo = useCallback(() => {
    if (snapshot.running) {
      showToast('Press Stop to edit flows', 'error');
      return;
    }
    setHistory((h) => {
      if (h.length === 0) return h;
      const prev = h[h.length - 1];
      setFuture((f) => [flows, ...f.slice(0, 40)]);
      setFlows(prev);
      setDirty(true);
      setJustDeployed(false);
      return h.slice(0, -1);
    });
  }, [flows, snapshot.running, showToast]);

  const handleRedo = useCallback(() => {
    if (snapshot.running) {
      showToast('Press Stop to edit flows', 'error');
      return;
    }
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setHistory((h) => [...h.slice(-40), flows]);
      setFlows(next);
      setDirty(true);
      setJustDeployed(false);
      return f.slice(1);
    });
  }, [flows, snapshot.running, showToast]);

  const handleDeploy = useCallback(async () => {
    setDeploying(true);
    try {
      const res = await fetch('/api/flows/deploy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ flows }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Deploy failed');
      setDirty(false);
      setJustDeployed(true);
      setSnapshot(data.snapshot);
      if (data.palette) setPalette(data.palette);
      if (dashboardDirty) {
        try {
          const layoutRes = await fetch('/api/dashboard/layout', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ layout: dashboardLayout }),
          });
          if (layoutRes.ok) {
            const layoutData = await layoutRes.json();
            if (layoutData.layout) setDashboardLayout(layoutData.layout as DashboardLayoutConfig);
            setDashboardDirty(false);
          }
        } catch {
          // keep dashboardDirty so user can retry saving layout
        }
      }
      showToast('Flows deployed — press Run to execute');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setDeploying(false);
    }
  }, [flows, dashboardDirty, dashboardLayout, showToast]);

  const handleChangeCableTies = useCallback(
    (nextTies: CableTie[], commit = true) => {
      if (commit) {
        commitFlows((prev) =>
          prev.map((n) => (n.id === activeTabId ? { ...n, cableTies: nextTies } : n)),
        );
      } else {
        setFlows((prev) =>
          prev.map((n) => (n.id === activeTabId ? { ...n, cableTies: nextTies } : n)),
        );
      }
    },
    [activeTabId, commitFlows],
  );

  const handleDeleteWires = useCallback(
    (refs: Array<{ from: string; port: number; to: string }>) => {
      if (refs.length === 0) return;
      const removeKeys = new Set(refs.map((r) => `${r.from}:${r.port}:${r.to}`));
      commitFlows((prev) => {
        const updated = prev.map((n) => {
          if (!Array.isArray(n.wires)) return n;
          const nextWires = n.wires.map((portArr, idx) =>
            portArr.filter((t) => !removeKeys.has(`${n.id}:${idx}:${t}`)),
          );
          return { ...n, wires: nextWires };
        });
        const validKeys = new Set<string>();
        for (const n of updated) {
          if (!Array.isArray(n.wires)) continue;
          n.wires.forEach((arr, idx) => {
            for (const t of arr) validKeys.add(`${n.id}:${idx}:${t}`);
          });
        }
        return updated.map((n) =>
          n.id === activeTabId && Array.isArray(n.cableTies)
            ? { ...n, cableTies: pruneCableTies(n.cableTies, validKeys) }
            : n,
        );
      });
      setSelectedWire(null);
    },
    [activeTabId, commitFlows],
  );

  const handleDeleteSelection = useCallback(() => {
    if (selectedWire) {
      handleDeleteWires([selectedWire]);
      return;
    }
    if (selectedIds.length === 0) return;
    const removeSet = new Set(selectedIds);
    commitFlows((prev) => {
      const updated = prev
        .filter((n) => !removeSet.has(n.id))
        .map((n) =>
          Array.isArray(n.wires)
            ? { ...n, wires: n.wires.map((portArr) => portArr.filter((t) => !removeSet.has(t))) }
            : n,
        );
      const validKeys = new Set<string>();
      for (const n of updated) {
        if (!Array.isArray(n.wires)) continue;
        n.wires.forEach((arr, idx) => {
          for (const t of arr) validKeys.add(`${n.id}:${idx}:${t}`);
        });
      }
      return updated.map((n) =>
        n.id === activeTabId && Array.isArray(n.cableTies)
          ? { ...n, cableTies: pruneCableTies(n.cableTies, validKeys) }
          : n,
      );
    });
    setSelectedIds([]);
  }, [activeTabId, selectedIds, selectedWire, commitFlows, handleDeleteWires]);

  const handleArrangeNodes = useCallback(
    (forceAll = false, compact = false) => {
      if (!editable) {
        showToast('Press Stop to arrange nodes', 'error');
        return;
      }
      const targetIds =
        !forceAll && selectedIds.length >= 2
          ? selectedIds
          : activeNodes.map((n) => n.id);
      if (targetIds.length < 2) {
        showToast('Select 2+ nodes to arrange');
        return;
      }
      const positions = arrangeNodesNeatly(activeNodes, targetIds, paletteMap, showParams, {
        compact,
        uiMode,
        debugByNode: latestDebugByNode,
      });
      if (positions.length === 0) return;
      const posMap = new Map(positions.map((p) => [p.id, p]));
      commitFlows((prev) =>
        prev.map((n) => {
          const pos = posMap.get(n.id);
          return pos ? { ...n, x: pos.x, y: pos.y } : n;
        }),
      );
      showToast(
        compact
          ? `Arranged ${positions.length} nodes compactly`
          : !forceAll && selectedIds.length >= 2
          ? `Arranged ${positions.length} selected nodes neatly`
          : `Arranged ${positions.length} nodes neatly`,
      );
    },
    [activeNodes, commitFlows, editable, latestDebugByNode, paletteMap, selectedIds, showParams, showToast, uiMode],
  );

  const toggleShowParams = useCallback(() => {
    const next = !showParams;
    setShowParams(next);
    if (next) {
      const targetIds = activeNodes.map((n) => n.id);
      if (targetIds.length >= 2) {
        const positions = arrangeNodesNeatly(activeNodes, targetIds, paletteMap, true, {
          uiMode,
          debugByNode: latestDebugByNode,
        });
        if (positions.length > 0) {
          const posMap = new Map(positions.map((p) => [p.id, p]));
          setFlows((prev) =>
            prev.map((n) => {
              const pos = posMap.get(n.id);
              return pos ? { ...n, x: pos.x, y: pos.y } : n;
            }),
          );
          showToast('Parameters shown on nodes — auto-arranged');
          return;
        }
      }
      showToast('Parameters shown on nodes');
    } else {
      showToast('Parameters hidden (IN/OUT only)');
    }
  }, [activeNodes, latestDebugByNode, paletteMap, showParams, showToast, uiMode]);

  const handleExportFlows = useCallback(async () => {
    const hasSel = selectedIds.length > 0;
    const subset = hasSel
      ? flows.filter((n) => selectedIds.includes(n.id))
      : activeTabId
      ? flows.filter((n) => n.id === activeTabId || n.z === activeTabId)
      : flows;
    const tabName = tabs.find((t) => t.id === activeTabId)?.label || 'flows';
    const safeLabel =
      tabName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'flows';
    const defaultName = hasSel ? 'flows-selected.json' : `${safeLabel}.json`;
    const res = await saveJsonFileDialog(JSON.stringify(subset, null, 2), defaultName);
    if (res.saved) {
      showToast(res.method === 'picker' ? `Saved ${res.name}` : `Downloaded ${res.name}`);
    }
  }, [activeTabId, flows, selectedIds, showToast, tabs]);

  const handleCopySelection = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    clipboardRef.current = structuredClone(flows.filter((n) => set.has(n.id)));
    showToast(`Copied ${clipboardRef.current.length} node(s)`);
  }, [flows, selectedIds, showToast]);

  const handleCutSelection = useCallback(() => {
    if (selectedIds.length === 0 || !editable) return;
    const set = new Set(selectedIds);
    clipboardRef.current = structuredClone(flows.filter((n) => set.has(n.id)));
    const count = clipboardRef.current.length;
    handleDeleteSelection();
    showToast(`Cut ${count} node(s)`);
  }, [editable, flows, handleDeleteSelection, selectedIds, showToast]);

  const handlePasteClipboard = useCallback(() => {
    if (clipboardRef.current.length === 0) {
      showToast('Clipboard is empty');
      return;
    }
    if (!editable) {
      showToast('Press Stop to paste nodes', 'error');
      return;
    }
    const idMap = new Map<string, string>();
    for (const n of clipboardRef.current) idMap.set(n.id, newId());
    const clones = clipboardRef.current.map((n) => ({
      ...structuredClone(n),
      id: idMap.get(n.id)!,
      z: activeTabId,
      x: (n.x || 160) + 40,
      y: (n.y || 160) + 40,
      wires: (n.wires || []).map((p) =>
        p.filter((t) => idMap.has(t)).map((t) => idMap.get(t)!),
      ),
    }));
    commitFlows((prev) => [...prev, ...clones]);
    setSelectedIds(clones.map((c) => c.id));
    showToast(`Pasted ${clones.length} node(s)`);
  }, [activeTabId, commitFlows, editable, showToast]);

  const handleDuplicateSelection = useCallback(() => {
    if (selectedIds.length === 0 || !editable) return;
    const set = new Set(selectedIds);
    const subset = flows.filter((n) => set.has(n.id));
    const idMap = new Map<string, string>();
    for (const n of subset) idMap.set(n.id, newId());
    const clones = subset.map((n) => ({
      ...structuredClone(n),
      id: idMap.get(n.id)!,
      z: activeTabId,
      x: (n.x || 160) + 40,
      y: (n.y || 160) + 40,
      wires: (n.wires || []).map((p) =>
        p.filter((t) => idMap.has(t)).map((t) => idMap.get(t)!),
      ),
    }));
    commitFlows((prev) => [...prev, ...clones]);
    setSelectedIds(clones.map((c) => c.id));
    showToast(`Duplicated ${clones.length} node(s)`);
  }, [activeTabId, commitFlows, editable, flows, selectedIds, showToast]);

  const handleAlignNodes = useCallback(
    (mode: AlignMode) => {
      if (!editable) {
        showToast('Press Stop to align nodes', 'error');
        return;
      }
      if (selectedIds.length < 2) {
        showToast('Select 2+ nodes to align');
        return;
      }
      const selected = activeNodes.filter((n) => selectedIds.includes(n.id));
      if (selected.length < 2) return;
      const xs = selected.map((n) => n.x || 0);
      const ys = selected.map((n) => n.y || 0);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const midX = Math.round((minX + maxX) / 2);
      const midY = Math.round((minY + maxY) / 2);
      const selSet = new Set(selectedIds);

      commitFlows((prev) =>
        prev.map((n) => {
          if (!selSet.has(n.id)) return n;
          switch (mode) {
            case 'left':
              return { ...n, x: minX };
            case 'center':
              return { ...n, x: midX };
            case 'right':
              return { ...n, x: maxX };
            case 'top':
              return { ...n, y: minY };
            case 'middle':
              return { ...n, y: midY };
            case 'bottom':
              return { ...n, y: maxY };
          }
        }),
      );
      showToast(`Aligned ${selected.length} nodes (${mode})`);
    },
    [activeNodes, commitFlows, editable, selectedIds, showToast],
  );

  const handleSetGridMode = useCallback((mode: 'lines' | 'dots' | 'empty') => {
    setGridMode(mode);
    window.dispatchEvent(
      new CustomEvent('nodesyntax:zoom', {
        detail: mode === 'lines' ? 'grid-lines' : mode === 'dots' ? 'grid-dots' : 'grid-empty',
      }),
    );
  }, []);

  const handleAddTab = useCallback(() => {
    const id = newId();
    commitFlows((prev) => [
      ...prev,
      { id, type: 'tab', label: `Flow ${tabs.length + 1}`, disabled: false },
    ]);
    setActiveTabId(id);
    setView('editor');
  }, [commitFlows, tabs.length]);

  const handleToggleTabDisabled = useCallback(
    (id: string) => {
      commitFlows((prev) => prev.map((n) => (n.id === id ? { ...n, disabled: !n.disabled } : n)));
    },
    [commitFlows],
  );

  const handleDeleteTab = useCallback(
    (id: string) => {
      if (tabs.length <= 1) return;
      const nextTabs = tabs.filter((t) => t.id !== id);
      commitFlows((prev) => prev.filter((n) => n.id !== id && n.z !== id));
      if (activeTabId === id && nextTabs[0]) setActiveTabId(nextTabs[0].id);
    },
    [activeTabId, commitFlows, tabs],
  );

  const handleDuplicateTab = useCallback(
    (id: string) => {
      const sourceTab = flows.find((n) => n.id === id && n.type === 'tab');
      if (!sourceTab) return;
      const items = flows.filter((n) => n.id === id || n.z === id);
      const idMap = new Map<string, string>();
      for (const item of items) idMap.set(item.id, newId());
      const cloned = items.map((item) => {
        const copy = structuredClone(item);
        copy.id = idMap.get(item.id)!;
        if (copy.type === 'tab') {
          copy.label = `${String(sourceTab.label || 'Flow')} (copy)`;
        } else {
          copy.z = idMap.get(id)!;
        }
        if (copy.g && idMap.has(String(copy.g))) copy.g = idMap.get(String(copy.g));
        if (Array.isArray(copy.nodes)) {
          copy.nodes = (copy.nodes as string[])
            .filter((nid) => idMap.has(nid))
            .map((nid) => idMap.get(nid)!);
        }
        if (Array.isArray(copy.wires)) {
          copy.wires = copy.wires.map((p) =>
            p.filter((t) => idMap.has(t)).map((t) => idMap.get(t)!),
          );
        }
        return copy;
      });
      commitFlows((prev) => [...prev, ...cloned]);
      setActiveTabId(idMap.get(id)!);
      setView('editor');
      showToast(`Duplicated "${String(sourceTab.label || 'Flow')}"`);
    },
    [commitFlows, flows, showToast],
  );

  const handleExportTab = useCallback(
    async (id: string) => {
      const tab = flows.find((n) => n.id === id && n.type === 'tab');
      const subset = flows.filter((n) => n.id === id || n.z === id);
      const tabName = String(tab?.label || 'flow');
      const safeLabel =
        tabName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'flow';
      const res = await saveJsonFileDialog(JSON.stringify(subset, null, 2), `${safeLabel}.json`);
      if (res.saved) {
        showToast(res.method === 'picker' ? `Saved ${res.name}` : `Downloaded ${res.name}`);
      }
    },
    [flows, showToast],
  );

  const handleArrangeTab = useCallback(
    (id: string) => {
      if (!editable) {
        showToast('Press Stop to arrange nodes', 'error');
        return;
      }
      setActiveTabId(id);
      const tabNodes = flows.filter(
        (n) => n.z === id && n.type !== 'group' && n.type !== 'tab' && n.type !== 'subflow',
      );
      if (tabNodes.length < 2) {
        showToast('Need 2+ nodes in this flow to arrange');
        return;
      }
      const positions = arrangeNodesNeatly(
        tabNodes,
        tabNodes.map((n) => n.id),
        paletteMap,
        showParams,
      );
      if (positions.length === 0) return;
      const posMap = new Map(positions.map((p) => [p.id, p]));
      commitFlows((prev) =>
        prev.map((n) => {
          const pos = posMap.get(n.id);
          return pos ? { ...n, x: pos.x, y: pos.y } : n;
        }),
      );
      showToast(`Arranged ${positions.length} nodes neatly`);
    },
    [commitFlows, editable, flows, paletteMap, showParams, showToast],
  );

  const handleCreateSubflow = useCallback(() => {
    const id = newId();
    const name = `Subflow ${subflows.length + 1}`;
    const newSf: FlowNode = {
      id,
      type: 'subflow',
      name,
      info: '',
      category: 'subflows',
      color: '#DDAA99',
      in: [{ x: 100, y: 180, wires: [] }],
      out: [{ x: 580, y: 180, wires: [] }],
      env: [],
    };
    commitFlows((prev) => [...prev, newSf]);
    setOpenSubflowIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setActiveTabId(id);
    setView('editor');
    showToast(`Created ${name} — edit template & click Deploy`);
  }, [commitFlows, showToast, subflows.length]);

  const handleOpenSubflowTab = useCallback((id: string) => {
    setOpenSubflowIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setActiveTabId(id);
    setView('editor');
    setSelectedIds([]);
    setSelectedWire(null);
  }, []);

  const handleCloseSubflowTab = useCallback(
    (id: string) => {
      setOpenSubflowIds((prev) => prev.filter((sid) => sid !== id));
      if (activeTabId === id) {
        const fallback = tabs[0]?.id || '';
        setActiveTabId(fallback);
      }
    },
    [activeTabId, tabs],
  );

  const handleDeleteSubflow = useCallback(
    (id: string) => {
      const targetType = `subflow:${id}`;
      commitFlows((prev) =>
        prev
          .filter((n) => n.id !== id && n.z !== id && n.type !== targetType)
          .map((n) =>
            Array.isArray(n.wires)
              ? { ...n, wires: n.wires.map((p) => p.filter((t) => prev.find((x) => x.id === t)?.type !== targetType)) }
              : n,
          ),
      );
      setOpenSubflowIds((prev) => prev.filter((sid) => sid !== id));
      if (activeTabId === id && tabs[0]) setActiveTabId(tabs[0].id);
      showToast('Subflow deleted');
    },
    [activeTabId, commitFlows, showToast, tabs],
  );

  const handleSubflowMovePort = useCallback(
    (kind: 'in' | 'out' | 'status', index: number, x: number, y: number) => {
      if (!activeSubflow) return;
      setDirty(true);
      setJustDeployed(false);
      setFlows((prev) =>
        prev.map((n) => {
          if (n.id !== activeSubflow.id) return n;
          if (kind === 'in') {
            const nextIn = (n.in || []).map((p, i) => (i === index ? { ...p, x, y } : p));
            return { ...n, in: nextIn };
          }
          if (kind === 'out') {
            const nextOut = (n.out || []).map((p, i) => (i === index ? { ...p, x, y } : p));
            return { ...n, out: nextOut };
          }
          return n.status ? { ...n, status: { ...n.status, x, y } } : n;
        }),
      );
    },
    [activeSubflow],
  );

  const handleSubflowConnectInput = useCallback(
    (targetNodeId: string) => {
      if (!activeSubflow || !editable) return;
      commitFlows((prev) =>
        prev.map((n) => {
          if (n.id !== activeSubflow.id) return n;
          const nextIn = (n.in || []).map((p, i) => {
            if (i !== 0) return p;
            const wires = p.wires || [];
            if (wires.some((w) => w.id === targetNodeId)) return p;
            return { ...p, wires: [...wires, { id: targetNodeId }] };
          });
          return { ...n, in: nextIn };
        }),
      );
    },
    [activeSubflow, commitFlows, editable],
  );

  const handleSubflowConnectOutput = useCallback(
    (outIndex: number, fromNodeId: string, port: number) => {
      if (!activeSubflow || !editable) return;
      commitFlows((prev) =>
        prev.map((n) => {
          if (n.id !== activeSubflow.id) return n;
          const nextOut = (n.out || []).map((p, i) => {
            if (i !== outIndex) return p;
            const wires = p.wires || [];
            if (wires.some((w) => w.id === fromNodeId && (w.port ?? 0) === port)) return p;
            return { ...p, wires: [...wires, { id: fromNodeId, port }] };
          });
          return { ...n, out: nextOut };
        }),
      );
    },
    [activeSubflow, commitFlows, editable],
  );

  const handleSubflowConnectStatus = useCallback(
    (fromNodeId: string, port: number) => {
      if (!activeSubflow || !editable) return;
      commitFlows((prev) =>
        prev.map((n) => {
          if (n.id !== activeSubflow.id || !n.status) return n;
          const wires = n.status.wires || [];
          if (wires.some((w) => w.id === fromNodeId && (w.port ?? 0) === port)) return n;
          return { ...n, status: { ...n.status, wires: [...wires, { id: fromNodeId, port }] } };
        }),
      );
    },
    [activeSubflow, commitFlows, editable],
  );

  const handleSubflowRemoveWire = useCallback(
    (ref: SubflowWireRef) => {
      if (!activeSubflow || !editable) return;
      commitFlows((prev) =>
        prev.map((n) => {
          if (n.id !== activeSubflow.id) return n;
          if (ref.kind === 'in') {
            return {
              ...n,
              in: (n.in || []).map((p, i) =>
                i === ref.index ? { ...p, wires: (p.wires || []).filter((w) => w.id !== ref.nodeId) } : p,
              ),
            };
          }
          if (ref.kind === 'out') {
            return {
              ...n,
              out: (n.out || []).map((p, i) =>
                i === ref.index
                  ? {
                      ...p,
                      wires: (p.wires || []).filter(
                        (w) => !(w.id === ref.nodeId && (w.port ?? 0) === (ref.port ?? 0)),
                      ),
                    }
                  : p,
              ),
            };
          }
          return n.status
            ? {
                ...n,
                status: {
                  ...n.status,
                  wires: (n.status.wires || []).filter(
                    (w) => !(w.id === ref.nodeId && (w.port ?? 0) === (ref.port ?? 0)),
                  ),
                },
              }
            : n;
        }),
      );
    },
    [activeSubflow, commitFlows, editable],
  );

  const handleGroupSelection = useCallback(() => {
    if (!editable || selectedIds.length === 0) return;
    const targetNodes = activeNodes.filter((n) => selectedIds.includes(n.id));
    if (targetNodes.length === 0) return;
    const xs = targetNodes.map((n) => n.x || 0);
    const ys = targetNodes.map((n) => n.y || 0);
    const minX = Math.min(...xs) - 100;
    const minY = Math.min(...ys) - 55;
    const maxX = Math.max(...xs) + 100;
    const maxY = Math.max(...ys) + 55;
    const groupId = newId();
    const selSet = new Set(selectedIds);
    commitFlows((prev) => [
      ...prev.map((n) => (selSet.has(n.id) ? { ...n, g: groupId } : n)),
      {
        id: groupId,
        type: 'group',
        z: activeTabId,
        name: `Group ${activeGroups.length + 1}`,
        x: minX,
        y: minY,
        w: Math.max(220, maxX - minX),
        h: Math.max(120, maxY - minY),
        nodes: [...selSet],
      },
    ]);
    showToast(`Grouped ${selSet.size} node(s)`);
  }, [activeGroups.length, activeNodes, activeTabId, commitFlows, editable, selectedIds, showToast]);

  const handleUngroupSelection = useCallback(() => {
    if (!editable || selectedIds.length === 0) return;
    const selSet = new Set(selectedIds);
    const groupIds = new Set<string>();
    for (const n of flows) {
      if (selSet.has(n.id) && typeof n.g === 'string') groupIds.add(n.g);
    }
    if (groupIds.size === 0) {
      showToast('No selected nodes belong to a group');
      return;
    }
    commitFlows((prev) =>
      prev
        .filter((n) => !(n.type === 'group' && groupIds.has(n.id)))
        .map((n) => {
          if (typeof n.g === 'string' && groupIds.has(n.g)) {
            const copy = { ...n };
            delete copy.g;
            return copy;
          }
          return n;
        }),
    );
    showToast('Removed selection from group');
  }, [commitFlows, editable, flows, selectedIds, showToast]);

  // Global keyboard shortcuts (Ctrl+G arrange + full Ctrl+* IDE shortcuts)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      const inInput =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);
      const ctrl = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      // Help / Shortcuts guide
      if (e.key === 'F1' || (ctrl && (e.key === '/' || e.key === '?'))) {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }

      // Close modals or clear selection
      if (e.key === 'Escape') {
        if (showSearchModal) {
          setShowSearchModal(false);
          return;
        }
        if (showConfigModal) {
          setShowConfigModal(false);
          return;
        }
        if (showSettingsModal) {
          setShowSettingsModal(false);
          return;
        }
        if (showShortcuts) {
          setShowShortcuts(false);
          return;
        }
        if (ioModal) {
          setIoModal(null);
          return;
        }
        if (showPaletteMgr) {
          setShowPaletteMgr(false);
          return;
        }
        if (!inInput) {
          setSelectedIds([]);
          setSelectedWire(null);
        }
        return;
      }

      // Shortcuts allowed even while focused inside an input
      if (e.altKey && e.shiftKey && key === 'p') {
        e.preventDefault();
        setShowPaletteMgr(true);
        return;
      }
      if (ctrl && e.key === ',') {
        e.preventDefault();
        setShowSettingsModal((v) => !v);
        return;
      }
      if (ctrl && (key === 'd' || key === 's')) {
        e.preventDefault();
        handleDeploy();
        return;
      }
      if (ctrl && key === 'f') {
        e.preventDefault();
        setShowSearchModal(true);
        return;
      }
      if (ctrl && key === 'k') {
        e.preventDefault();
        if (view !== 'editor') setView('editor');
        requestAnimationFrame(() => {
          const el = document.getElementById('palette-filter-input') as HTMLInputElement | null;
          el?.focus();
          el?.select();
        });
        return;
      }

      if (inInput) return;

      // Editor canvas shortcuts
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelection();
        return;
      }
      // Arrow keys move selected nodes one step (without requiring Ctrl).
      if (
        selectedIds.length > 0 &&
        editable &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight')
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 60 : 20;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const set = new Set(selectedIds);
        commitFlows((prev) =>
          prev.map((n) =>
            set.has(n.id) ? { ...n, x: (n.x || 0) + dx, y: (n.y || 0) + dy } : n,
          ),
        );
        return;
      }

      if (!ctrl) return;

      if (key === 'g') {
        e.preventDefault();
        handleArrangeNodes(e.shiftKey);
      } else if (key === 'h') {
        e.preventDefault();
        handleArrangeNodes(e.shiftKey, true);
      } else if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      } else if (key === 'a') {
        e.preventDefault();
        setSelectedIds(activeNodes.map((n) => n.id));
      } else if (key === 'c') {
        if (selectedIds.length > 0) {
          e.preventDefault();
          const set = new Set(selectedIds);
          clipboardRef.current = structuredClone(flows.filter((n) => set.has(n.id)));
          showToast(`Copied ${clipboardRef.current.length} node(s)`);
        }
      } else if (key === 'x') {
        if (selectedIds.length > 0 && editable) {
          e.preventDefault();
          const set = new Set(selectedIds);
          clipboardRef.current = structuredClone(flows.filter((n) => set.has(n.id)));
          const count = clipboardRef.current.length;
          handleDeleteSelection();
          showToast(`Cut ${count} node(s)`);
        }
      } else if (key === 'v') {
        if (clipboardRef.current.length > 0 && editable) {
          e.preventDefault();
          const idMap = new Map<string, string>();
          for (const n of clipboardRef.current) idMap.set(n.id, newId());
          const clones = clipboardRef.current.map((n) => ({
            ...structuredClone(n),
            id: idMap.get(n.id)!,
            z: activeTabId,
            x: (n.x || 160) + 40,
            y: (n.y || 160) + 40,
            wires: (n.wires || []).map((p) =>
              p.filter((t) => idMap.has(t)).map((t) => idMap.get(t)!),
            ),
          }));
          commitFlows((prev) => [...prev, ...clones]);
          setSelectedIds(clones.map((c) => c.id));
          showToast(`Pasted ${clones.length} node(s)`);
        }
      } else if (key === 'j') {
        if (selectedIds.length > 0 && editable) {
          e.preventDefault();
          const set = new Set(selectedIds);
          const subset = flows.filter((n) => set.has(n.id));
          const idMap = new Map<string, string>();
          for (const n of subset) idMap.set(n.id, newId());
          const clones = subset.map((n) => ({
            ...structuredClone(n),
            id: idMap.get(n.id)!,
            z: activeTabId,
            x: (n.x || 160) + 40,
            y: (n.y || 160) + 40,
            wires: (n.wires || []).map((p) =>
              p.filter((t) => idMap.has(t)).map((t) => idMap.get(t)!),
            ),
          }));
          commitFlows((prev) => [...prev, ...clones]);
          setSelectedIds(clones.map((c) => c.id));
          showToast(`Duplicated ${clones.length} node(s)`);
        }
      } else if (key === 'i') {
        if (editable) {
          e.preventDefault();
          setIoModal('import');
        }
      } else if (key === 'e') {
        e.preventDefault();
        setIoModal('export');
      } else if (key === 'p') {
        e.preventDefault();
        toggleShowParams();
      } else if (key === 'l') {
        e.preventDefault();
        setDebugMessages([]);
        fetch('/api/debug/clear', { method: 'POST' });
        showToast('Debug log cleared');
      } else if (key === 'b') {
        e.preventDefault();
        setRightPanel((p) => (p === 'debug' ? 'properties' : 'debug'));
      } else if (key === '=' || key === '+') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('nodesyntax:zoom', { detail: 'in' }));
      } else if (key === '-') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('nodesyntax:zoom', { detail: 'out' }));
      } else if (key === '0') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('nodesyntax:zoom', { detail: 'reset' }));
      } else if (key === 'enter') {
        const injectNode =
          selectedIds.length === 1
            ? flows.find((n) => n.id === selectedIds[0] && n.type === 'inject')
            : undefined;
        if (injectNode && injectRef.current) {
          e.preventDefault();
          void injectRef.current(injectNode.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeNodes,
    activeTabId,
    commitFlows,
    editable,
    flows,
    handleArrangeNodes,
    handleDeleteSelection,
    handleDeploy,
    handleExportFlows,
    handleRedo,
    handleUndo,
    ioModal,
    selectedIds,
    showConfigModal,
    showPaletteMgr,
    showSearchModal,
    showSettingsModal,
    showShortcuts,
    showToast,
    toggleShowParams,
    view,
  ]);

  const handleDropNewNode = useCallback(
    (type: string, x: number, y: number) => {
      const def = paletteMap.get(type);
      const id = newId();
      const outputs = def?.outputs ?? 1;
      const node: FlowNode = {
        id,
        type,
        z: activeTabId,
        x,
        y,
        ...(def?.defaultProps ? structuredClone(def.defaultProps) : { name: '' }),
        wires: Array.from({ length: outputs }, () => []),
      };
      commitFlows((prev) => [...prev, node]);
      setSelectedIds([id]);
      setRightPanel('properties');
    },
    [activeTabId, commitFlows, paletteMap],
  );

  const handleMoveNodes = useCallback(
    (deltas: Array<{ id: string; x: number; y: number }>, commit: boolean) => {
      if (snapshot.running) return;
      if (deltas.length > 0) {
        const map = new Map(deltas.map((d) => [d.id, d]));
        setFlows((prev) =>
          prev.map((n) => {
            const upd = map.get(n.id);
            return upd ? { ...n, x: upd.x, y: upd.y } : n;
          }),
        );
      }
      if (commit) {
        setDirty(true);
      }
    },
    [snapshot.running],
  );

  const handleInlineParamChange = useCallback(
    (nodeId: string, key: string, value: string) => {
      if (snapshot.running) {
        showToast('Press Stop to edit flows', 'error');
        return;
      }
      setDirty(true);
      setFlows((prev) =>
        prev.map((n) => {
          if (n.id !== nodeId) return n;
          if (n.type === 'debug' && key === 'complete') {
            return { ...n, targetType: value === 'msg' ? 'full' : 'msg', complete: value };
          }
          if (n.type === 'inject' && key === 'payload') {
            return { ...n, payload: value, payloadType: value.trim() === '' ? 'date' : 'str' };
          }
          return { ...n, [key]: value };
        }),
      );
    },
    [snapshot.running, showToast],
  );

  const handleConnect = useCallback(
    (fromId: string, port: number, toId: string) => {
      commitFlows((prev) =>
        prev.map((n) => {
          if (n.id !== fromId) return n;
          const nextWires = Array.isArray(n.wires) ? n.wires.map((a) => [...a]) : [];
          while (nextWires.length <= port) nextWires.push([]);
          if (!nextWires[port].includes(toId)) nextWires[port].push(toId);
          return { ...n, wires: nextWires };
        }),
      );
    },
    [commitFlows],
  );

  const handleInject = useCallback(
    async (nodeId: string, customPayload?: unknown) => {
      if (dirty) {
        showToast('Click Deploy first to run updated nodes', 'error');
        return;
      }
      try {
        const res = await fetch(`/api/inject/${encodeURIComponent(nodeId)}`, {
          method: 'POST',
          headers: customPayload !== undefined ? { 'Content-Type': 'application/json' } : undefined,
          body: customPayload !== undefined ? JSON.stringify({ payload: customPayload }) : undefined,
        });
        const data = await res.json();
        if (!res.ok || !data.ok) showToast(data.error || 'Node is not active in runtime', 'error');
      } catch (err) {
        showToast((err as Error).message || 'Failed to reach server', 'error');
      }
    },
    [dirty, showToast],
  );
  injectRef.current = handleInject;

  const handleSetContext = useCallback(
    async (scope: 'global' | 'flow', key: string, value: unknown, flowId?: string) => {
      try {
        const res = await fetch('/api/context/set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scope, key, value, flowId }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update variable');
        if (data.context) setContext(data.context as ContextSnapshot);
      } catch (err) {
        showToast((err as Error).message, 'error');
      }
    },
    [showToast],
  );

  const handleToggleDebug = useCallback(
    async (nodeId: string) => {
      try {
        const res = await fetch(`/api/debug/${encodeURIComponent(nodeId)}/toggle`, { method: 'POST' });
        const data = await res.json();
        if (res.ok && data.ok) {
          setFlows((prev) => prev.map((n) => (n.id === nodeId ? { ...n, active: data.active } : n)));
        }
      } catch (err) {
        showToast((err as Error).message || 'Failed to toggle debug node', 'error');
      }
    },
    [showToast],
  );

  const handleImport = useCallback(
    (nodes: FlowNode[], replaceAll: boolean) => {
      if (replaceAll) {
        commitFlows(() => nodes);
        const tab = nodes.find((n) => n.type === 'tab');
        if (tab) setActiveTabId(tab.id);
      } else {
        const idMap = new Map<string, string>();
        const hasTabs = nodes.some((n) => n.type === 'tab');
        for (const n of nodes) idMap.set(n.id, newId());
        const imported = nodes.map((n) => {
          const copy = structuredClone(n);
          copy.id = idMap.get(n.id)!;
          const isConfigNode =
            copy.type !== 'tab' &&
            copy.type !== 'subflow' &&
            copy.type !== 'group' &&
            !copy.z &&
            (paletteMap.get(copy.type)?.category === 'config' ||
              (copy.x === undefined && copy.y === undefined));
          if (copy.type !== 'tab' && copy.type !== 'subflow' && !isConfigNode) {
            copy.z = hasTabs && copy.z && idMap.has(copy.z) ? idMap.get(copy.z) : activeTabId;
          }
          // Remap cross-node ID references (e.g., mqtt-broker config, group membership)
          for (const [key, val] of Object.entries(copy)) {
            if (key === 'id' || key === 'z' || key === 'type') continue;
            if (typeof val === 'string' && idMap.has(val)) {
              (copy as Record<string, unknown>)[key] = idMap.get(val)!;
            }
          }
          if (Array.isArray(copy.nodes)) {
            copy.nodes = (copy.nodes as string[])
              .filter((nid) => idMap.has(nid))
              .map((nid) => idMap.get(nid)!);
          }
          if (Array.isArray(copy.wires)) {
            copy.wires = copy.wires.map((p) =>
              p.filter((t) => idMap.has(t)).map((t) => idMap.get(t)!),
            );
          }
          return copy;
        });
        commitFlows((prev) => [...prev, ...imported]);
        const newTab = imported.find((n) => n.type === 'tab');
        if (newTab) setActiveTabId(newTab.id);
        setSelectedIds(
          imported
            .filter(
              (n) =>
                n.type !== 'tab' &&
                n.type !== 'subflow' &&
                n.z === (newTab ? newTab.id : activeTabId),
            )
            .map((n) => n.id),
        );
      }
      showToast(`Imported ${nodes.length} item(s). Click Deploy to run.`);
    },
    [activeTabId, commitFlows, paletteMap, showToast],
  );

  if (loading) {
    return (
      <div
        className={`h-screen flex flex-col items-center justify-center gap-7 bg-black text-[#f3f4f6] select-none transition-opacity duration-200 ${
          splashFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="flex items-center gap-3">
          <NodeSyntaXLogo size={38} />
          <span className="text-[22px] font-bold tracking-tight">
            Node<span className="text-[var(--wf-terminal)]">SyntaX</span>
          </span>
        </div>
        <div className="w-[min(380px,86vw)] relative">
          <div className="wf-loader-condensed wf-loader-title font-semibold text-[19px] tracking-[0.06em] leading-none text-[var(--wf-terminal)] mb-[2px] -ml-[5px] uppercase">
            LOADING...
          </div>
          <div className="w-[22px] h-[7px] border-t-[1.5px] border-l-[1.5px] border-[var(--wf-terminal)] mb-2" />
          <div
            className="w-full wf-nr-progress-track"
            role="progressbar"
            aria-valuenow={loadProgress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Loading NodeSyntaX"
          >
            <div className="wf-nr-progress-fill" style={{ width: `${loadProgress}%` }} />
          </div>
          <div className="flex items-end justify-between mt-2">
            <span className="font-mono text-[10px] tracking-[0.08em] uppercase text-[var(--wf-text-muted)] pb-[3px] truncate pr-3">
              {loadStage}
            </span>
            <div className="flex flex-col items-end shrink-0">
              <div className="w-[22px] h-[7px] border-b-[1.5px] border-r-[1.5px] border-[var(--wf-terminal)] mb-[3px]" />
              <div className="wf-loader-condensed font-semibold text-[var(--wf-terminal)] leading-none tabular-nums">
                <span className="text-[24px] tracking-[0.02em]">{loadProgress}</span>
                <span className="text-[13px] ml-[1px]">%</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-[var(--wf-bg)] text-[var(--wf-text)] overflow-hidden">
      {/* Top Header Bar: Brand | Navigation Tabs | Deploy */}
      <header className="h-12 shrink-0 flex items-center justify-between gap-4 px-4 border-b border-[var(--wf-border)] bg-[var(--wf-panel)] select-none">
        {/* Left: Brand */}
        <div className="flex items-center gap-2 shrink-0">
          <NodeSyntaXLogo size={26} />
          <span className="text-[15px] font-bold tracking-tight text-[var(--wf-text)] whitespace-nowrap">
            Node<span className="text-[var(--wf-terminal)]">SyntaX</span>
          </span>
        </div>

        {/* Right group: Primary Navigation Tabs + Deploy button */}
        <div className="flex items-center gap-6 min-w-0">
          <nav className="flex items-center gap-5 overflow-x-auto" aria-label="Main navigation">
            <button
              type="button"
              onClick={() => setView('editor')}
              className={`h-12 flex items-center text-[12.5px] font-medium whitespace-nowrap border-b-2 transition-colors ${
                view === 'editor' && !showPaletteMgr && !ioModal
                  ? 'border-[var(--wf-terminal)] text-[var(--wf-text)]'
                  : 'border-transparent text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
              }`}
            >
              Flows
            </button>
            <button
              type="button"
              onClick={() => setView('dashboard')}
              className={`h-12 flex items-center text-[12.5px] font-medium whitespace-nowrap border-b-2 transition-colors ${
                (view === 'dashboard' || view === 'dashboard-edit') && !showPaletteMgr && !ioModal
                  ? 'border-[var(--wf-terminal)] text-[var(--wf-text)]'
                  : 'border-transparent text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
              }`}
            >
              {dashboardDirty ? 'Dashboard*' : 'Dashboard'}
            </button>
            <button
              type="button"
              onClick={() => setShowPaletteMgr(true)}
              className={`h-12 flex items-center text-[12.5px] font-medium whitespace-nowrap border-b-2 transition-colors ${
                showPaletteMgr
                  ? 'border-[var(--wf-terminal)] text-[var(--wf-text)]'
                  : 'border-transparent text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
              }`}
            >
              Packages
            </button>
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            {(() => {
              const showDeployedState = isDeployed;
              const isLight = theme === 'light';
              return (
                <button
                  type="button"
                  onClick={handleDeploy}
                  disabled={deploying}
                  className={`h-8 px-4 rounded-[3px] flex items-center gap-2 text-[12.5px] font-extrabold uppercase tracking-[0.06em] whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-70 border-0 ${
                    showDeployedState
                      ? isLight
                        ? 'bg-transparent text-[var(--wf-text)] hover:bg-black/5'
                        : 'bg-transparent text-white hover:bg-white/10'
                      : 'bg-[#dc2626] text-white hover:bg-[#ef4444]'
                  }`}
                >
                  <NodeSyntaXLogo size={16} variant={showDeployedState && isLight ? 'black' : 'white'} />
                  <span>
                    {deploying ? 'DEPLOYING...' : dirty ? 'DEPLOY' : justDeployed ? 'DEPLOYED' : 'DEPLOY'}
                  </span>
                </button>
              );
            })()}

            <FlowMenuDropdown
              editable={editable}
              canUndo={history.length > 0}
              canRedo={future.length > 0}
              hasSelection={selectedIds.length > 0 || Boolean(selectedWire)}
              hasMultiSelection={selectedIds.length >= 2}
              showParams={showParams}
              gridMode={gridMode}
              view={view}
              rightPanel={rightPanel}
              tabs={tabs}
              activeTabId={activeTabId}
              subflows={subflows}
              activeGroups={activeGroups}
              configNodeCount={configNodes.length}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onCut={handleCutSelection}
              onCopy={handleCopySelection}
              onPaste={handlePasteClipboard}
              onDuplicate={handleDuplicateSelection}
              onDelete={handleDeleteSelection}
              onSelectAll={() => setSelectedIds(activeNodes.map((n) => n.id))}
              onToggleParams={toggleShowParams}
              onSetGridMode={handleSetGridMode}
              onZoom={(action) => {
                if (view !== 'editor') setView('editor');
                window.dispatchEvent(new CustomEvent('nodesyntax:zoom', { detail: action }));
              }}
              onChangeView={setView}
              onChangeRightPanel={(panel) => {
                setView('editor');
                setRightPanel(panel);
              }}
              onArrange={handleArrangeNodes}
              onAlign={handleAlignNodes}
              onOpenImport={() => setIoModal('import')}
              onOpenExport={() => setIoModal('export')}
              onOpenSearch={() => setShowSearchModal(true)}
              onOpenConfigNodes={() => setShowConfigModal(true)}
              onAddTab={handleAddTab}
              onSelectTab={(id) => {
                const isSf = subflows.some((s) => s.id === id);
                if (isSf) {
                  handleOpenSubflowTab(id);
                  return;
                }
                setActiveTabId(id);
                setView('editor');
                setSelectedIds([]);
                setSelectedWire(null);
              }}
              onToggleTabDisabled={handleToggleTabDisabled}
              onDeleteTab={handleDeleteTab}
              onCreateSubflow={handleCreateSubflow}
              onGroupSelection={handleGroupSelection}
              onUngroupSelection={handleUngroupSelection}
              onSelectGroup={(groupId) => {
                const grp = activeGroups.find((g) => g.id === groupId);
                const memberIds = Array.isArray(grp?.nodes) ? (grp.nodes as string[]) : [];
                if (memberIds.length > 0) {
                  setSelectedIds(memberIds);
                  setView('editor');
                }
              }}
              onOpenPaletteMgr={() => setShowPaletteMgr(true)}
              onOpenSettings={() => setShowSettingsModal(true)}
              onOpenShortcuts={() => setShowShortcuts(true)}
            />
          </div>
        </div>
      </header>

      {/* Secondary Toolbar: Actions | Runtime Summary, Params & Theme */}
      <div className="h-9 shrink-0 flex items-center justify-between gap-3 px-3 border-b border-[var(--wf-border)] bg-[var(--wf-panel)] select-none overflow-x-auto">
        {/* Left: Undo/Redo/Delete | Stop/Restart | Import/Export */}
        <div className="flex items-center gap-1 shrink-0">
          {view === 'editor' && (
            <>
          <button
            type="button"
            onClick={handleUndo}
            disabled={!editable || history.length === 0}
            title={editable ? 'Undo (Ctrl+Z)' : 'Press Stop to edit flows'}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)] disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!editable || future.length === 0}
            title={editable ? 'Redo (Ctrl+Y)' : 'Press Stop to edit flows'}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)] disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDeleteSelection}
            disabled={!editable || (selectedIds.length === 0 && !selectedWire)}
            title={editable ? 'Delete selected (Del)' : 'Press Stop to edit flows'}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-red-400 hover:bg-[var(--wf-surface)] disabled:opacity-30 disabled:hover:text-[var(--wf-text-muted)] disabled:hover:bg-transparent transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <span className="h-4 w-px bg-[var(--wf-border)] mx-1.5" aria-hidden="true" />

          <button
            type="button"
            role="switch"
            aria-checked={showParams}
            onClick={toggleShowParams}
            className="flex items-center gap-1.5 h-7 px-1.5 rounded-[2px] hover:bg-[var(--wf-surface)] whitespace-nowrap shrink-0 transition-colors"
            title="Show/hide inline details on nodes"
          >
            <span
              className={`relative w-7 h-3.5 rounded-[2px] transition-colors flex items-center ${
                showParams ? 'bg-[var(--wf-terminal)]' : 'bg-[var(--wf-border-strong)]'
              }`}
            >
              <span
                className={`w-2.5 h-2.5 rounded-[1px] bg-white shadow-xs transition-transform ${
                  showParams ? 'translate-x-[15px]' : 'translate-x-[2px]'
                }`}
              />
            </span>
            <span className="text-[11px] font-medium text-[var(--wf-text-muted)]">Show Details</span>
          </button>

          <span className="h-4 w-px bg-[var(--wf-border)] mx-1.5" aria-hidden="true" />

            </>
          )}
          <button
            type="button"
            disabled={startBlocked}
            title={
              startBlocked
                ? 'Deploy first to run flows'
                : snapshot.running
                  ? 'Stop runtime'
                  : 'Run flows'
            }
            onClick={async () => {
              const wasRunning = snapshot.running;
              if (!wasRunning && !isDeployed) {
                showToast('Click Deploy first to run flows', 'error');
                return;
              }
              const endpoint = wasRunning ? '/api/runtime/stop' : '/api/runtime/start';
              try {
                const res = await fetch(endpoint, { method: 'POST' });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Runtime action failed');
                if (data.snapshot) setSnapshot(data.snapshot);
                showToast(wasRunning ? 'Runtime stopped' : 'Runtime running');
              } catch (err) {
                showToast((err as Error).message || 'Failed to reach server', 'error');
              }
            }}
            className="flex items-center gap-1.5 h-7 px-2 rounded-[2px] text-[11.5px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-surface)] whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
          >
            {snapshot.running ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{snapshot.running ? 'Stop' : 'Run'}</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                const res = await fetch('/api/runtime/restart', { method: 'POST' });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Failed to restart flows');
                if (data.snapshot) setSnapshot(data.snapshot);
                showToast('Flows restarted');
              } catch (err) {
                showToast((err as Error).message || 'Failed to reach server', 'error');
              }
            }}
            className="flex items-center gap-1.5 h-7 px-2 rounded-[2px] text-[11.5px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-surface)] whitespace-nowrap transition-colors"
          >
            <RotateCw className="w-3 h-3" />
            <span>Restart</span>
          </button>

          {view === 'editor' && (
            <>
          <span className="h-4 w-px bg-[var(--wf-border)] mx-1.5" aria-hidden="true" />

          <button
            type="button"
            disabled={!editable}
            onClick={() => setIoModal('import')}
            className="flex items-center gap-1.5 h-7 px-2 rounded-[2px] text-[11.5px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-surface)] disabled:opacity-35 disabled:hover:bg-transparent disabled:cursor-not-allowed whitespace-nowrap transition-colors"
            title={editable ? 'Import flow JSON by pasting or browsing a file' : 'Press Stop to import flows'}
          >
            <Upload className="w-3 h-3" />
            <span>Import</span>
          </button>
          <button
            type="button"
            onClick={() => setIoModal('export')}
            className="flex items-center gap-1.5 h-7 px-2 rounded-[2px] text-[11.5px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-surface)] whitespace-nowrap transition-colors"
            title="Export flows dialog (Ctrl+E)"
          >
            <Download className="w-3 h-3" />
            <span>Export</span>
          </button>

          <span className="h-4 w-px bg-[var(--wf-border)] mx-1.5" aria-hidden="true" />

          <button
            type="button"
            disabled={!editable}
            onClick={() => handleArrangeNodes(false)}
            className="flex items-center gap-1.5 h-7 px-2 rounded-[2px] text-[11.5px] font-medium text-[var(--wf-text)] hover:bg-[var(--wf-surface)] disabled:opacity-35 disabled:hover:bg-transparent disabled:cursor-not-allowed whitespace-nowrap transition-colors"
            title={editable ? 'Arrange selected nodes neatly (Ctrl+G)' : 'Press Stop to arrange nodes'}
          >
            <LayoutGrid className="w-3 h-3" />
            <span>Arrange</span>
          </button>
          <button
            type="button"
            onClick={() => setShowShortcuts(true)}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)] transition-colors"
            title="Keyboard Shortcuts (Ctrl+/)"
            aria-label="Keyboard Shortcuts"
          >
            <Keyboard className="w-3.5 h-3.5" />
          </button>
            </>
          )}
        </div>

        {/* Right: Runtime summary & Theme switcher */}
        <div className="flex items-center gap-3 shrink-0">

          <span className="hidden lg:inline text-[11px] font-mono text-[var(--wf-text-muted)] whitespace-nowrap">
            {snapshot.flowCount || tabs.length} flows ·{' '}
            {snapshot.nodeCount || flows.filter((n) => n.type !== 'tab' && n.type !== 'subflow' && n.type !== 'group' && !n.d).length} active nodes ·{' '}
            {snapshot.npmPackageCount ?? packages.length} npm pkgs
          </span>

          {serverDown ? (
            <button
              type="button"
              role="status"
              aria-live="assertive"
              disabled={checkingServer}
              onClick={async () => {
                setCheckingServer(true);
                const ok = await checkServerHealth();
                setCheckingServer(false);
                if (ok) showToast('Server connection restored');
              }}
              title="Server disconnected — click to retry now"
              className="wf-server-down-blink bg-transparent border-0 p-0 text-[10.5px] font-extrabold uppercase tracking-[0.08em] whitespace-nowrap cursor-pointer disabled:opacity-80"
            >
              {checkingServer ? 'CHECKING SERVER...' : 'SERVER NOT RUNNING'}
            </button>
          ) : (
            <span
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 text-[10.5px] font-extrabold uppercase tracking-[0.08em] whitespace-nowrap wf-server-running-text"
            >
              <span className="w-1.5 h-1.5 rounded-full wf-server-running-dot" />
              SERVER RUNNING
            </span>
          )}

          <div className="relative flex items-center h-6 px-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)]">
            <Palette className="w-3 h-3 text-[var(--wf-text-muted)] mr-1 shrink-0" />
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as ThemeId)}
              aria-label="Theme"
              className="bg-transparent text-[11px] font-medium text-[var(--wf-text)] focus:outline-none cursor-pointer pr-0.5"
            >
              <option value="classic-dark" className="bg-[#111316] text-white">Classic dark</option>
              <option value="graphite" className="bg-[#1b202b] text-white">Graphite</option>
              <option value="light" className="bg-white text-black">Light</option>
              <option value="dark-graphite" className="bg-[#050506] text-white">Dark Graphite</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main IDE Workspace */}
      {view === 'editor' ? (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {showLeftPalette && (
            <PaletteSidebar
              palette={palette}
              installedCount={packages.length}
              editable={editable}
              uiMode={uiMode}
              nodeStyle={nodeStyle}
              onQuickAdd={(def) =>
                handleDropNewNode(def.type, 260 + Math.round(Math.random() * 60), 160 + Math.round(Math.random() * 60))
              }
              onOpenPaletteManager={() => setShowPaletteMgr(true)}
            />
          )}

          <button
            type="button"
            onClick={() => setShowLeftPalette((v) => !v)}
            title={showLeftPalette ? 'Collapse node palette' : 'Expand node palette'}
            aria-label={showLeftPalette ? 'Collapse node palette' : 'Expand node palette'}
            className="w-3.5 shrink-0 flex items-center justify-center bg-[var(--wf-panel)] border-r border-[var(--wf-border)] text-[var(--wf-text-muted)] hover:text-[var(--wf-terminal)] hover:bg-[var(--wf-panel-hover)] transition-colors cursor-pointer"
          >
            {showLeftPalette ? (
              <ChevronLeft className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>

          <div className="flex-1 flex flex-col min-w-0">
            <FlowTabBar
              tabs={tabs}
              openSubflows={openSubflows}
              activeTabId={activeTabId}
              editable={editable}
              onSelectTab={(id) => {
                setActiveTabId(id);
                setSelectedIds([]);
                setSelectedWire(null);
              }}
              onAddTab={handleAddTab}
              onRenameTab={(id, label) => {
                commitFlows((prev) =>
                  prev.map((n) =>
                    n.id === id
                      ? n.type === 'subflow'
                        ? { ...n, name: label }
                        : { ...n, label }
                      : n,
                  ),
                );
              }}
              onToggleTabDisabled={handleToggleTabDisabled}
              onDeleteTab={handleDeleteTab}
              onDuplicateTab={handleDuplicateTab}
              onExportTab={handleExportTab}
              onArrangeTab={handleArrangeTab}
              onCloseSubflow={handleCloseSubflowTab}
              onEditSubflowProps={(id) => setEditingSubflowId(id)}
              onDeleteSubflow={handleDeleteSubflow}
            />

            {activeSubflow && (
              <SubflowToolbar
                subflow={activeSubflow}
                editable={editable}
                onEditProperties={() => setEditingSubflowId(activeSubflow.id)}
                onSetInputCount={(count) => {
                  commitFlows((prev) =>
                    prev.map((n) => {
                      if (n.id !== activeSubflow.id) return n;
                      return {
                        ...n,
                        in: count === 1 ? (n.in?.length ? n.in : [{ x: 100, y: 180, wires: [] }]) : [],
                      };
                    }),
                  );
                }}
                onChangeOutputCount={(delta) => {
                  commitFlows((prev) =>
                    prev.map((n) => {
                      if (n.id !== activeSubflow.id) return n;
                      const current = n.out || [];
                      if (delta > 0) {
                        return {
                          ...n,
                          out: [
                            ...current,
                            { x: 580, y: 140 + current.length * 60, wires: [] },
                          ],
                        };
                      }
                      return { ...n, out: current.slice(0, Math.max(0, current.length - 1)) };
                    }),
                  );
                }}
                onToggleStatus={() => {
                  commitFlows((prev) =>
                    prev.map((n) => {
                      if (n.id !== activeSubflow.id) return n;
                      return n.status
                        ? { ...n, status: undefined }
                        : { ...n, status: { x: 580, y: 320, wires: [] } };
                    }),
                  );
                }}
                onDeleteSubflow={() => handleDeleteSubflow(activeSubflow.id)}
              />
            )}

            <NodeSyntaXCanvas
              nodes={activeNodes}
              groups={activeGroups}
              activeSubflow={activeSubflow}
              paletteMap={paletteMap}
              statuses={statuses}
              readings={Object.fromEntries(
                snapshot.dashboardWidgets
                  .filter((w) => w.type !== 'ui_button')
                  .flatMap((w) => {
                    const v = w.value;
                    const text =
                      typeof v === 'number'
                        ? `${Math.round(v * 10) / 10}${w.unit ? ` ${w.unit}` : ''}`
                        : typeof v === 'boolean'
                        ? v ? 'On' : 'Off'
                        : typeof v === 'string'
                        ? v
                        : '';
                    return text ? [[w.nodeId, text]] : [];
                  }),
              )}
              selectedIds={selectedIds}
              selectedWire={selectedWire}
              cableTies={activeCableTies}
              onChangeCableTies={handleChangeCableTies}
              onDeleteWires={handleDeleteWires}
              activePulses={activePulses}
              nodePulses={nodePulses}
              runtimeRunning={snapshot.running}
              editable={editable}
              showInlineParams={showParams}
              onSelectNodes={(ids) => {
                setSelectedIds(ids);
                if (ids.length === 1) {
                  setRightPanel('properties');
                  setShowRightSidebar(true);
                }
              }}
              onSelectWire={setSelectedWire}
              onMoveNodes={handleMoveNodes}
              onInlineParamChange={handleInlineParamChange}
              onConnect={handleConnect}
              onDropNewNode={handleDropNewNode}
              onOpenEditor={(nodeId) => {
                setSelectedIds([nodeId]);
                setEditingNodeId(nodeId);
              }}
              onInject={handleInject}
              onToggleDebug={handleToggleDebug}
              onSubflowConnectInput={handleSubflowConnectInput}
              onSubflowConnectOutput={handleSubflowConnectOutput}
              onSubflowConnectStatus={handleSubflowConnectStatus}
              onSubflowRemoveWire={handleSubflowRemoveWire}
              onSubflowMovePort={handleSubflowMovePort}
              onRenameGroup={(groupId, name) =>
                commitFlows((prev) => prev.map((n) => (n.id === groupId ? { ...n, name } : n)))
              }
              uiMode={uiMode}
              debugByNode={latestDebugByNode}
              nodeStyle={nodeStyle}
              onClearNodeDebug={(nodeId) =>
                setDebugMessages((prev) => prev.filter((m) => m.nodeId !== nodeId))
              }
            />
            {uiMode === 'card' && (
              <div className="h-7 shrink-0 flex items-center justify-between px-3 border-t border-[var(--wf-border)] bg-[var(--wf-panel)] text-[10.5px] font-mono text-[var(--wf-text-muted)] select-none">
                <div className="flex items-center gap-4">
                  <span>Messages: <strong className="text-[var(--wf-text)]">{debugMessages.length}</strong></span>
                  <span>Traffic: <strong className="text-[var(--wf-text)]">{trafficEvents.length}</strong></span>
                  <span>Nodes: <strong className="text-[var(--wf-text)]">{snapshot.nodeCount || flows.filter((n) => n.type !== 'tab' && n.type !== 'subflow' && n.type !== 'group' && !n.d).length}</strong></span>
                  <span>Flows: <strong className="text-[var(--wf-text)]">{snapshot.flowCount || tabs.length}</strong></span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowFloatingConsole((v) => !v)}
                  className={`flex items-center gap-1.5 px-2 py-0.5 rounded-[3px] border text-[10px] font-mono cursor-pointer transition-colors ${
                    showFloatingConsole
                      ? 'border-[var(--wf-terminal)] bg-[var(--wf-terminal)]/15 text-[var(--wf-terminal)]'
                      : 'border-[var(--wf-border-strong)] bg-[var(--wf-surface)] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
                  }`}
                >
                  <Terminal className="w-3 h-3" />
                  <span>Console</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowRightSidebar((v) => !v)}
            title={showRightSidebar ? 'Collapse properties palette' : 'Expand properties palette'}
            aria-label={showRightSidebar ? 'Collapse properties palette' : 'Expand properties palette'}
            className="w-3.5 shrink-0 flex items-center justify-center bg-[var(--wf-panel)] border-l border-[var(--wf-border)] text-[var(--wf-text-muted)] hover:text-[var(--wf-terminal)] hover:bg-[var(--wf-panel-hover)] transition-colors cursor-pointer"
          >
            {showRightSidebar ? (
              <ChevronRight className="w-3 h-3" />
            ) : (
              <ChevronLeft className="w-3 h-3" />
            )}
          </button>

          {showRightSidebar && (
          <RightSidebar
            activePanel={rightPanel}
            onChangePanel={setRightPanel}
            selectedNode={selectedNode}
            selectedDef={selectedNode ? paletteMap.get(selectedNode.type) : undefined}
            palette={palette}
            allNodes={flows}
            editable={editable}
            debugMessages={debugMessages}
            trafficEvents={trafficEvents}
            activeTabId={activeTabId}
            snapshot={snapshot}
            context={context}
            onUpdateNode={(updated) => {
              commitFlows((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
            }}
            onUpsertConfigNode={(cfgNode) => {
              commitFlows((prev) =>
                prev.some((n) => n.id === cfgNode.id)
                  ? prev.map((n) => (n.id === cfgNode.id ? cfgNode : n))
                  : [...prev, cfgNode],
              );
            }}
            onDeleteNode={(nodeId) => {
              commitFlows((prev) =>
                prev
                  .filter((n) => n.id !== nodeId)
                  .map((n) =>
                    Array.isArray(n.wires)
                      ? { ...n, wires: n.wires.map((p) => p.filter((t) => t !== nodeId)) }
                      : n,
                  ),
              );
              setSelectedIds([]);
            }}
            onClearDebug={() => {
              setDebugMessages([]);
              fetch('/api/debug/clear', { method: 'POST' });
            }}
            onClearTraffic={() => setTrafficEvents([])}
            onJumpToNode={(nodeId, tabId) => {
              if (tabId) setActiveTabId(tabId);
              setSelectedIds([nodeId]);
              setRightPanel('properties');
            }}
            onRefreshContext={async () => {
              try {
                const res = await fetch('/api/context');
                if (!res.ok) throw new Error('Failed to refresh context');
                setContext(await res.json());
              } catch (err) {
                showToast((err as Error).message || 'Failed to refresh context', 'error');
              }
            }}
            onClearContext={async (scope, id) => {
              try {
                const res = await fetch('/api/context/clear', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ scope, id }),
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Failed to clear context');
                if (data.context) setContext(data.context);
              } catch (err) {
                showToast((err as Error).message || 'Failed to clear context', 'error');
              }
            }}
            onOpenFullEditor={(nodeId) => setEditingNodeId(nodeId)}
            onImportFlow={(nodes) => handleImport(nodes, false)}
          />
          )}
          {uiMode === 'card' && showFloatingConsole && (
            <FloatingConsole
              debugMessages={debugMessages}
              trafficEvents={trafficEvents}
              nodeCount={
                snapshot.nodeCount ||
                flows.filter(
                  (n) => n.type !== 'tab' && n.type !== 'subflow' && n.type !== 'group' && !n.d,
                ).length
              }
              flowCount={snapshot.flowCount || tabs.length}
              onClear={() => {
                setDebugMessages([]);
                setTrafficEvents([]);
                fetch('/api/debug/clear', { method: 'POST' });
              }}
              onClose={() => setShowFloatingConsole(false)}
            />
          )}
        </div>
      ) : view === 'dashboard' ? (
        <DashboardView
          widgets={snapshot.dashboardWidgets}
          layout={effectiveDashboardLayout}
          context={context}
          flows={flows}
          debugMessages={debugMessages}
          snapshot={snapshot}
          onButtonClick={handleInject}
          onSwitchToggle={async (nodeId, nextVal) => {
            await fetch(`/api/dashboard/switch/${encodeURIComponent(nodeId)}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ value: nextVal }),
            });
          }}
          onTemplateSend={async (nodeId, payload) => {
            await fetch(`/api/dashboard/template/${encodeURIComponent(nodeId)}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ payload }),
            });
          }}
          onWidgetAction={async (nodeId, payload, event) => {
            await fetch(`/api/dashboard/action/${encodeURIComponent(nodeId)}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ payload, event }),
            });
          }}
          onSetContext={handleSetContext}
          editable={editable}
          onOpenEditor={() => {
            if (!editable) return;
            setView('dashboard-edit');
          }}
          onSaveLayout={(next) => {
            if (!editable) return;
            setDashboardLayout(next);
            void handleSaveDashboardLayout(next);
          }}
        />
      ) : (
        <DashboardEditorView
          widgets={snapshot.dashboardWidgets}
          layout={effectiveDashboardLayout}
          context={context}
          flows={flows}
          onChangeLayout={(next) => {
            setDashboardLayout(next);
            setDashboardDirty(true);
          }}
          onSaveLayout={handleSaveDashboardLayout}
          onPreviewDashboard={() => setView('dashboard')}
          saving={dashboardSaving}
          dirty={dashboardDirty}
        />
      )}

      {/* Slide-over Properties Bar (full node editor drawer from previous version) */}
      {editingNodeId && (() => {
        const editingNode = flows.find((n) => n.id === editingNodeId);
        if (!editingNode) return null;
        return (
          <NodeEditorDrawer
            node={editingNode}
            def={paletteMap.get(editingNode.type)}
            allNodes={flows}
            editable={editable}
            onSave={(updated) => {
              commitFlows((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
              setEditingNodeId(null);
            }}
            onUpsertConfigNode={(cfgNode) => {
              commitFlows((prev) =>
                prev.some((n) => n.id === cfgNode.id)
                  ? prev.map((n) => (n.id === cfgNode.id ? cfgNode : n))
                  : [...prev, cfgNode],
              );
            }}
            onDelete={(nodeId) => {
              commitFlows((prev) =>
                prev
                  .filter((n) => n.id !== nodeId)
                  .map((n) =>
                    Array.isArray(n.wires)
                      ? { ...n, wires: n.wires.map((p) => p.filter((t) => t !== nodeId)) }
                      : n,
                  ),
              );
              setEditingNodeId(null);
              setSelectedIds([]);
            }}
            onClose={() => setEditingNodeId(null)}
          />
        );
      })()}

      {/* Palette Manager Modal (npm Node-RED packages) */}
      {showPaletteMgr && (
        <PaletteManagerModal
          installed={packages}
          installLogs={installLogs}
          onClose={() => setShowPaletteMgr(false)}
          onUpdated={(nextPkgs, nextPalette) => {
            setPackages(nextPkgs);
            setPalette(nextPalette);
          }}
          onClearLogs={() => setInstallLogs([])}
        />
      )}

      {/* Import / Export Modal */}
      {ioModal && (
        <ImportExportModal
          mode={ioModal}
          flows={flows}
          activeTabId={activeTabId}
          selectedIds={selectedIds}
          onImport={handleImport}
          onSaved={(name, method) =>
            showToast(method === 'picker' ? `Saved ${name}` : `Downloaded ${name}`)
          }
          onClose={() => setIoModal(null)}
        />
      )}

      {showSearchModal && (
        <SearchFlowsModal
          flows={flows}
          tabs={tabs}
          paletteMap={paletteMap}
          onJumpToNode={(nodeId, tabId) => {
            if (tabId) setActiveTabId(tabId);
            setView('editor');
            setSelectedIds([nodeId]);
            setRightPanel('properties');
          }}
          onClose={() => setShowSearchModal(false)}
        />
      )}

      {showConfigModal && (
        <ConfigNodesModal
          configNodes={configNodes}
          allNodes={flows}
          editable={editable}
          onEdit={(nodeId) => setEditingNodeId(nodeId)}
          onDelete={(nodeId) => {
            commitFlows((prev) => prev.filter((n) => n.id !== nodeId));
            showToast('Configuration node deleted');
          }}
          onClose={() => setShowConfigModal(false)}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          theme={theme}
          showParams={showParams}
          gridMode={gridMode}
          nodeStyle={nodeStyle}
          onChangeTheme={setTheme}
          onToggleParams={toggleShowParams}
          onChangeGridMode={handleSetGridMode}
          onChangeNodeStyle={chooseNodeStyle}
          onOpenPaletteMgr={() => setShowPaletteMgr(true)}
          onOpenShortcuts={() => setShowShortcuts(true)}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {editingSubflowId && (() => {
        const sf = subflows.find((s) => s.id === editingSubflowId);
        if (!sf) return null;
        return (
          <SubflowPropertiesModal
            subflow={sf}
            editable={editable}
            onSave={(updated) => {
              commitFlows((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
              showToast(`Updated ${updated.name || 'subflow'} — click Deploy to sync palette`);
            }}
            onClose={() => setEditingSubflowId(null)}
          />
        );
      })()}

      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-[2px] border text-[11.5px] font-medium shadow-xl ${
            toast.tone === 'error'
              ? 'bg-red-950 border-red-600 text-red-100'
              : 'bg-[var(--wf-surface)] border-[var(--wf-terminal)] text-[var(--wf-text)]'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
