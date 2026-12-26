import type {
  ContextSnapshot,
  DashboardElementConfig,
  DashboardElementType,
  DashboardLayoutConfig,
  DashboardLayoutGroupConfig,
  DashboardLayoutWidgetConfig,
  DashboardWidgetState,
} from '../types/flow';

export interface DashboardElementCatalogItem {
  type: DashboardElementType;
  label: string;
  category: 'Data & Monitoring' | 'Controls & Inputs' | 'Layout & Content';
  description: string;
  defaultColSpan: 1 | 2 | 3 | 4;
  defaultRowHeight: 'compact' | 'normal' | 'tall';
  supportsBinding: boolean;
  supportsAction: boolean;
}

export const DASHBOARD_ELEMENT_CATALOG: DashboardElementCatalogItem[] = [
  // Data & Monitoring
  {
    type: 'gauge',
    label: 'Gauge',
    category: 'Data & Monitoring',
    description: 'Dial gauge bound to a numeric variable',
    defaultColSpan: 1,
    defaultRowHeight: 'normal',
    supportsBinding: true,
    supportsAction: false,
  },
  {
    type: 'metric',
    label: 'Metric Card',
    category: 'Data & Monitoring',
    description: 'Large KPI value with label and unit',
    defaultColSpan: 1,
    defaultRowHeight: 'compact',
    supportsBinding: true,
    supportsAction: false,
  },
  {
    type: 'chart',
    label: 'Line Chart',
    category: 'Data & Monitoring',
    description: 'Live trend chart from variable updates',
    defaultColSpan: 2,
    defaultRowHeight: 'normal',
    supportsBinding: true,
    supportsAction: false,
  },
  {
    type: 'progress',
    label: 'Progress Bar',
    category: 'Data & Monitoring',
    description: 'Horizontal bar showing range percentage',
    defaultColSpan: 1,
    defaultRowHeight: 'compact',
    supportsBinding: true,
    supportsAction: false,
  },
  {
    type: 'led',
    label: 'Status LED',
    category: 'Data & Monitoring',
    description: 'On/off or truthy indicator light',
    defaultColSpan: 1,
    defaultRowHeight: 'compact',
    supportsBinding: true,
    supportsAction: false,
  },
  {
    type: 'text',
    label: 'Text Display',
    category: 'Data & Monitoring',
    description: 'Display a bound variable or static text',
    defaultColSpan: 1,
    defaultRowHeight: 'compact',
    supportsBinding: true,
    supportsAction: false,
  },
  {
    type: 'table',
    label: 'Data Table',
    category: 'Data & Monitoring',
    description: 'Sortable, searchable table with CSV export',
    defaultColSpan: 3,
    defaultRowHeight: 'tall',
    supportsBinding: true,
    supportsAction: true,
  },
  {
    type: 'notification',
    label: 'Notification',
    category: 'Data & Monitoring',
    description: 'Alert/status banner (info, success, warn, error)',
    defaultColSpan: 2,
    defaultRowHeight: 'compact',
    supportsBinding: true,
    supportsAction: false,
  },
  // Controls & Inputs
  {
    type: 'button',
    label: 'Button',
    category: 'Controls & Inputs',
    description: 'Set a variable or trigger a flow node',
    defaultColSpan: 1,
    defaultRowHeight: 'compact',
    supportsBinding: false,
    supportsAction: true,
  },
  {
    type: 'buttongroup',
    label: 'Button Group',
    category: 'Controls & Inputs',
    description: 'Segmented mode bar (AUTO / MANUAL / OFF)',
    defaultColSpan: 2,
    defaultRowHeight: 'compact',
    supportsBinding: true,
    supportsAction: true,
  },
  {
    type: 'switch',
    label: 'Toggle Switch',
    category: 'Controls & Inputs',
    description: 'Boolean toggle bound to a variable',
    defaultColSpan: 1,
    defaultRowHeight: 'compact',
    supportsBinding: true,
    supportsAction: true,
  },
  {
    type: 'slider',
    label: 'Slider',
    category: 'Controls & Inputs',
    description: 'Numeric setpoint slider control',
    defaultColSpan: 1,
    defaultRowHeight: 'compact',
    supportsBinding: true,
    supportsAction: true,
  },
  {
    type: 'numeric',
    label: 'Numeric Stepper',
    category: 'Controls & Inputs',
    description: 'Minus/Plus numeric setpoint control',
    defaultColSpan: 1,
    defaultRowHeight: 'compact',
    supportsBinding: true,
    supportsAction: true,
  },
  {
    type: 'dropdown',
    label: 'Dropdown',
    category: 'Controls & Inputs',
    description: 'Select menu with configurable options',
    defaultColSpan: 1,
    defaultRowHeight: 'compact',
    supportsBinding: true,
    supportsAction: true,
  },
  {
    type: 'input',
    label: 'Input Box',
    category: 'Controls & Inputs',
    description: 'Send text or numeric input to a variable',
    defaultColSpan: 1,
    defaultRowHeight: 'compact',
    supportsBinding: true,
    supportsAction: true,
  },
  {
    type: 'form',
    label: 'Form',
    category: 'Controls & Inputs',
    description: 'Multi-field operator form emitting JSON',
    defaultColSpan: 2,
    defaultRowHeight: 'tall',
    supportsBinding: true,
    supportsAction: true,
  },
  {
    type: 'date',
    label: 'Date Picker',
    category: 'Controls & Inputs',
    description: 'Calendar selector (YYYY-MM-DD)',
    defaultColSpan: 1,
    defaultRowHeight: 'compact',
    supportsBinding: true,
    supportsAction: true,
  },
  {
    type: 'color',
    label: 'Colour Picker',
    category: 'Controls & Inputs',
    description: 'Hex color selector (#rrggbb)',
    defaultColSpan: 1,
    defaultRowHeight: 'compact',
    supportsBinding: true,
    supportsAction: true,
  },
  // Layout & Content
  {
    type: 'heading',
    label: 'Heading',
    category: 'Layout & Content',
    description: 'Section title banner across columns',
    defaultColSpan: 3,
    defaultRowHeight: 'compact',
    supportsBinding: false,
    supportsAction: false,
  },
  {
    type: 'note',
    label: 'Note Block',
    category: 'Layout & Content',
    description: 'Multi-line operator notes or instructions',
    defaultColSpan: 2,
    defaultRowHeight: 'compact',
    supportsBinding: false,
    supportsAction: false,
  },
  {
    type: 'divider',
    label: 'Divider',
    category: 'Layout & Content',
    description: 'Horizontal separator line',
    defaultColSpan: 3,
    defaultRowHeight: 'compact',
    supportsBinding: false,
    supportsAction: false,
  },
  {
    type: 'image',
    label: 'Image',
    category: 'Layout & Content',
    description: 'Display an image or GIF from a URL or upload',
    defaultColSpan: 1,
    defaultRowHeight: 'normal',
    supportsBinding: false,
    supportsAction: false,
  },
  {
    type: 'media',
    label: 'Media (Img / Video / GIF)',
    category: 'Layout & Content',
    description: 'Display images, GIFs, videos, audio, SVGs, or PDFs',
    defaultColSpan: 2,
    defaultRowHeight: 'tall',
    supportsBinding: true,
    supportsAction: false,
  },
  {
    type: 'template',
    label: 'HTML Template',
    category: 'Layout & Content',
    description: 'Custom sandboxed HTML, CSS & JS card',
    defaultColSpan: 2,
    defaultRowHeight: 'tall',
    supportsBinding: true,
    supportsAction: true,
  },
];

export function getElementCatalogItem(type: DashboardElementType): DashboardElementCatalogItem {
  return (
    DASHBOARD_ELEMENT_CATALOG.find((item) => item.type === type) || DASHBOARD_ELEMENT_CATALOG[0]
  );
}

export function createElementConfig(
  type: DashboardElementType,
  groupId: string,
  order: number,
): DashboardElementConfig {
  const meta = getElementCatalogItem(type);
  const id = `el_${type}_${Math.random().toString(16).slice(2, 8)}`;
  const baseProps: DashboardElementConfig['props'] = {};

  if (type === 'gauge' || type === 'progress' || type === 'slider' || type === 'numeric') {
    baseProps.min = 0;
    baseProps.max = 100;
    baseProps.step = 1;
    baseProps.unit = '';
    baseProps.decimals = 1;
  } else if (type === 'metric') {
    baseProps.unit = '';
    baseProps.decimals = 1;
    baseProps.staticValue = '';
  } else if (type === 'chart') {
    baseProps.unit = '';
    baseProps.decimals = 1;
  } else if (type === 'led' || type === 'switch') {
    baseProps.onLabel = 'ON';
    baseProps.offLabel = 'OFF';
  } else if (type === 'button') {
    baseProps.buttonLabel = 'Trigger';
  } else if (type === 'dropdown') {
    baseProps.optionsText = 'Auto Mode:AUTO\nManual Mode:MANUAL\nStandby:OFF';
    baseProps.placeholder = 'Choose option...';
  } else if (type === 'buttongroup') {
    baseProps.optionsText = 'AUTO:AUTO\nMANUAL:MANUAL\nOFF:OFF';
  } else if (type === 'table') {
    baseProps.columnsText = '';
    baseProps.pageSize = 10;
    baseProps.searchable = true;
    baseProps.showExport = true;
    baseProps.height = 280;
    baseProps.sampleDataText = JSON.stringify(
      [
        { tag: 'TT-101', label: 'Reactor Temp', value: 74.2, unit: '°C', status: 'OK' },
        { tag: 'PT-204', label: 'Inlet Pressure', value: 3.4, unit: 'bar', status: 'OK' },
        { tag: 'FT-309', label: 'Feed Flow', value: 18.6, unit: 'L/min', status: 'WARN' },
      ],
      null,
      2,
    );
  } else if (type === 'form') {
    baseProps.submitLabel = 'Submit';
    baseProps.cancelLabel = 'Reset';
    baseProps.formFieldsText =
      'Device Name | device | text | true\nSetpoint | setpoint | number | true\nMode | mode | select | false | AUTO/MANUAL/OFF\nEnabled | enabled | checkbox | false';
  } else if (type === 'notification') {
    baseProps.severity = 'info';
    baseProps.content = 'System operating normally.';
  } else if (type === 'input') {
    baseProps.inputType = 'text';
    baseProps.placeholder = 'Enter value...';
  } else if (type === 'note') {
    baseProps.content = 'Add operator instructions or notes here.';
  } else if (type === 'image') {
    baseProps.imageUrl = '';
  } else if (type === 'media') {
    baseProps.mediaUrl = '';
    baseProps.mediaType = 'auto';
    baseProps.fit = 'contain';
    baseProps.height = 260;
    baseProps.controls = true;
    baseProps.autoplay = false;
    baseProps.loop = false;
    baseProps.muted = true;
    baseProps.caption = '';
  } else if (type === 'template') {
    baseProps.height = 220;
    baseProps.templateCode = `<style>
  .box { font-family: system-ui, sans-serif; padding: 14px; color: #e2e8f0; }
  .num { font-size: 28px; font-weight: 700; color: #2dd4bf; margin: 6px 0; }
  button { background: #0d9488; color: #fff; border: 0; padding: 6px 12px; border-radius: 4px; cursor: pointer; }
</style>
<div class="box">
  <div>Custom HTML Widget</div>
  <div class="num" id="val">—</div>
  <button onclick="window.send(Date.now())">Send Event</button>
</div>
<script>
  window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'nodesyntax:msg') {
      const p = e.data.payload;
      document.getElementById('val').textContent = p === undefined || p === null ? '—' : (typeof p === 'object' ? JSON.stringify(p) : String(p));
    }
  });
</script>`;
  }

  return {
    id,
    type,
    title: meta.label,
    groupId,
    order,
    colSpan: meta.defaultColSpan,
    rowHeight: meta.defaultRowHeight,
    hidden: false,
    binding: { source: 'none', key: '' },
    action: {
      writeTarget: 'none',
      writeKey: '',
      triggerNodeId: '',
      payload: type === 'button' ? '1' : undefined,
    },
    props: baseProps,
  };
}

export function getContextValueByPath(root: unknown, keyPath?: string): unknown {
  if (!root || typeof root !== 'object' || !keyPath) return undefined;
  const parts = keyPath.split('.').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return undefined;
  let curr: unknown = root;
  for (const part of parts) {
    if (part === '__proto__' || part === 'constructor' || part === 'prototype') return undefined;
    if (!curr || typeof curr !== 'object' || !(part in curr)) return undefined;
    curr = (curr as Record<string, unknown>)[part];
  }
  return curr;
}

export function flattenContextKeys(obj: unknown, prefix = '', maxDepth = 3): string[] {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || maxDepth <= 0) return [];
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const full = prefix ? `${prefix}.${k}` : k;
    keys.push(full);
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...flattenContextKeys(v, full, maxDepth - 1));
    }
  }
  return keys;
}

export function resolveBoundValue(
  el: DashboardElementConfig,
  context: ContextSnapshot,
  widgets: DashboardWidgetState[],
): { value: unknown; unit?: string; updatedAt?: string; history?: Array<{ t: number; v: number }> } {
  const b = el.binding;
  if (!b || b.source === 'none') {
    return {
      value: el.props?.staticValue !== undefined && el.props.staticValue !== ''
        ? el.props.staticValue
        : undefined,
      unit: el.props?.unit,
    };
  }
  if (b.source === 'global') {
    return {
      value: getContextValueByPath(context.global, b.key),
      unit: el.props?.unit,
    };
  }
  if (b.source === 'flow') {
    const flowStore = b.flowId ? context.flow[b.flowId] : undefined;
    return {
      value: getContextValueByPath(flowStore, b.key),
      unit: el.props?.unit,
    };
  }
  if (b.source === 'widget' && b.key) {
    const w = widgets.find((item) => item.nodeId === b.key);
    return {
      value: w?.value,
      unit: el.props?.unit || w?.unit,
      updatedAt: w?.updatedAt,
      history: w?.history,
    };
  }
  return { value: undefined, unit: el.props?.unit };
}

export function parseSubmittedValue(
  raw: string,
  inputType?: 'text' | 'number' | 'password' | 'email' | 'date' | 'time',
): unknown {
  const trimmed = raw.trim();
  if (inputType === 'number') {
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : 0;
  }
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed !== '' && !Number.isNaN(Number(trimmed)) && /^-?\d+(\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return raw;
    }
  }
  return raw;
}

export type ResolvedDashboardItem =
  | {
      kind: 'widget';
      id: string;
      order: number;
      widget: DashboardWidgetState;
      cfg: DashboardLayoutWidgetConfig;
    }
  | {
      kind: 'element';
      id: string;
      order: number;
      element: DashboardElementConfig;
    };

export interface ResolvedDashboardGroup {
  group: DashboardLayoutGroupConfig;
  items: ResolvedDashboardItem[];
}

export function createDefaultLayout(widgets: DashboardWidgetState[]): DashboardLayoutConfig {
  const groupOrder: string[] = [];
  const groupIdByName = new Map<string, string>();
  const widgetConfigs: Record<string, DashboardLayoutWidgetConfig> = {};

  widgets.forEach((w, idx) => {
    const rawGroup = (w.group || 'General').trim() || 'General';
    let gid = groupIdByName.get(rawGroup);
    if (!gid) {
      gid = `grp_${rawGroup.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'group'}_${groupOrder.length}`;
      groupIdByName.set(rawGroup, gid);
      groupOrder.push(gid);
    }
    widgetConfigs[w.nodeId] = {
      nodeId: w.nodeId,
      groupId: gid,
      colSpan:
        w.type === 'ui_table' ? 3 : w.type === 'ui_chart' || w.type === 'ui_form' || w.type === 'ui_button_group' ? 2 : 1,
      rowHeight: 'normal',
      hidden: false,
      order: idx,
    };
  });

  const groups: DashboardLayoutGroupConfig[] = Array.from(groupIdByName.entries()).map(
    ([title, id], order) => ({
      id,
      title,
      order,
      columns: 3,
      collapsed: false,
    }),
  );

  return {
    title: '',
    subtitle: '',
    maxWidth: 'wide',
    defaultColumns: 3,
    gap: 'normal',
    showTimestamps: true,
    groups,
    widgets: widgetConfigs,
    elements: [],
  };
}

/**
 * Ensures every deployed dashboard widget and custom element belongs to a valid group
 * without discarding user-defined groups, titles, sizes, colors, bindings, or ordering.
 */
export function mergeWidgetsIntoLayout(
  base: DashboardLayoutConfig,
  widgets: DashboardWidgetState[],
): DashboardLayoutConfig {
  const elements = Array.isArray(base.elements) ? base.elements : [];
  if (
    base.groups.length === 0 &&
    Object.keys(base.widgets).length === 0 &&
    elements.length === 0 &&
    widgets.length > 0
  ) {
    return createDefaultLayout(widgets);
  }

  const groups = base.groups.map((g) => ({ ...g }));
  const groupIds = new Set(groups.map((g) => g.id));
  const nextWidgets: Record<string, DashboardLayoutWidgetConfig> = { ...base.widgets };

  let nextOrder =
    Math.max(
      Object.values(nextWidgets).reduce((max, w) => Math.max(max, w.order), -1),
      elements.reduce((max, el) => Math.max(max, el.order), -1),
    ) + 1;

  for (const w of widgets) {
    const existing = nextWidgets[w.nodeId];
    if (existing && existing.groupId && groupIds.has(existing.groupId)) {
      continue;
    }
    const label = (w.group || 'General').trim() || 'General';
    let targetGroup = groups.find((g) => g.title.toLowerCase() === label.toLowerCase());
    if (!targetGroup) {
      const id = `grp_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'group'}_${groups.length}`;
      targetGroup = {
        id: groupIds.has(id) ? `${id}_${Date.now()}` : id,
        title: label,
        order: groups.length,
        columns: base.defaultColumns || 3,
        collapsed: false,
      };
      groups.push(targetGroup);
      groupIds.add(targetGroup.id);
    }
    nextWidgets[w.nodeId] = existing
      ? { ...existing, groupId: targetGroup.id }
      : {
          nodeId: w.nodeId,
          groupId: targetGroup.id,
          colSpan:
            w.type === 'ui_table'
              ? (Math.min(3, targetGroup.columns || 3) as 1 | 2 | 3)
              : w.type === 'ui_chart' || w.type === 'ui_form' || w.type === 'ui_button_group'
              ? (Math.min(2, targetGroup.columns || 3) as 1 | 2)
              : 1,
          rowHeight: 'normal',
          hidden: false,
          order: nextOrder++,
        };
  }

  if (elements.length > 0 && groups.length === 0) {
    const fallbackGroup: DashboardLayoutGroupConfig = {
      id: 'grp_main',
      title: 'Dashboard',
      order: 0,
      columns: base.defaultColumns || 3,
      collapsed: false,
    };
    groups.push(fallbackGroup);
    groupIds.add(fallbackGroup.id);
  }

  return {
    ...base,
    groups: groups.sort((a, b) => a.order - b.order),
    widgets: nextWidgets,
    elements,
  };
}

export function resolveDashboardGroups(
  layout: DashboardLayoutConfig,
  widgets: DashboardWidgetState[],
  includeHidden = false,
): {
  groups: ResolvedDashboardGroup[];
  hiddenItems: ResolvedDashboardItem[];
} {
  const merged = mergeWidgetsIntoLayout(layout, widgets);
  const bucket = new Map<string, ResolvedDashboardItem[]>();
  const hiddenItems: ResolvedDashboardItem[] = [];

  for (const g of merged.groups) bucket.set(g.id, []);

  for (const w of widgets) {
    const cfg = merged.widgets[w.nodeId] || {
      nodeId: w.nodeId,
      groupId: merged.groups[0]?.id,
      colSpan:
        w.type === 'ui_table' ? 3 : w.type === 'ui_chart' || w.type === 'ui_form' || w.type === 'ui_button_group' ? 2 : 1,
      rowHeight: 'normal',
      hidden: false,
      order: 999,
    };
    const item: ResolvedDashboardItem = {
      kind: 'widget',
      id: w.nodeId,
      order: cfg.order,
      widget: w,
      cfg,
    };
    if (cfg.hidden) {
      hiddenItems.push(item);
      if (!includeHidden) continue;
    }
    if (cfg.groupId && bucket.has(cfg.groupId)) {
      bucket.get(cfg.groupId)!.push(item);
    } else if (merged.groups[0]) {
      bucket.get(merged.groups[0].id)!.push(item);
    }
  }

  for (const el of merged.elements || []) {
    const item: ResolvedDashboardItem = {
      kind: 'element',
      id: el.id,
      order: el.order,
      element: el,
    };
    if (el.hidden) {
      hiddenItems.push(item);
      if (!includeHidden) continue;
    }
    if (el.groupId && bucket.has(el.groupId)) {
      bucket.get(el.groupId)!.push(item);
    } else if (merged.groups[0]) {
      bucket.get(merged.groups[0].id)!.push(item);
    }
  }

  const groups: ResolvedDashboardGroup[] = merged.groups.map((group) => ({
    group,
    items: (bucket.get(group.id) || []).sort((a, b) => a.order - b.order),
  }));

  return { groups, hiddenItems };
}

export const GRID_COLS_CLASS: Record<1 | 2 | 3 | 4, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 md:grid-cols-2',
  3: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4',
};

export const COL_SPAN_CLASS: Record<1 | 2 | 3 | 4, string> = {
  1: 'col-span-1',
  2: 'col-span-1 md:col-span-2',
  3: 'col-span-1 md:col-span-2 lg:col-span-3',
  4: 'col-span-1 md:col-span-2 lg:col-span-4',
};

export const GAP_CLASS: Record<DashboardLayoutConfig['gap'], string> = {
  tight: 'gap-2.5',
  normal: 'gap-4',
  loose: 'gap-6',
};

export const MAX_WIDTH_CLASS: Record<DashboardLayoutConfig['maxWidth'], string> = {
  standard: 'max-w-4xl',
  wide: 'max-w-6xl',
  full: 'max-w-none',
};

export const ROW_HEIGHT_CLASS: Record<'compact' | 'normal' | 'tall', string> = {
  compact: 'min-h-[108px]',
  normal: 'min-h-[144px]',
  tall: 'min-h-[210px]',
};
