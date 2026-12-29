import { ChevronDown, ChevronRight, PackagePlus, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { NodeDefinition } from '../types/flow';
import { getNodeStyle } from '../utils/nodeColors';
import { NodeIcon } from './NodeIcon';
import { CompactNodeBody, HEXAGON, type NodeStyleName } from './CompactNodeBody';

const CATEGORY_ORDER = [
  'common',
  'function',
  'sequence',
  'parser',
  'network',
  'ai',
  'industrial',
  'database',
  'storage',
  'dashboard',
  'subflows',
];

interface SubGroupRule {
  id: string;
  label: string;
  members: Record<string, string>; // node.type -> concise label inside group
}

// Logical families grouped under a shared heading within each category.
// Nodes not listed remain directly under their category without a redundant 1-item wrapper.
const CATEGORY_SUBGROUPS: Record<string, SubGroupRule[]> = {
  common: [
    {
      id: 'link',
      label: 'Link',
      members: {
        'link in': 'link in',
        'link out': 'link out',
        'link call': 'link call',
      },
    },
  ],
  network: [
    {
      id: 'http',
      label: 'HTTP',
      members: {
        'http in': 'http in',
        'http response': 'http response',
        'http request': 'http request',
      },
    },
    {
      id: 'mqtt',
      label: 'MQTT',
      members: {
        'mqtt in': 'mqtt in',
        'mqtt out': 'mqtt out',
      },
    },
    {
      id: 'websocket',
      label: 'WebSocket',
      members: {
        'websocket in': 'websocket in',
        'websocket out': 'websocket out',
      },
    },
    {
      id: 'email',
      label: 'Email',
      members: {
        'email in': 'email in',
        'email out': 'email out',
      },
    },
    {
      id: 'webhook',
      label: 'Webhook',
      members: {
        'webhook in': 'webhook in',
        'webhook out': 'webhook out',
      },
    },
  ],
  ai: [
    {
      id: 'mcp',
      label: 'MCP',
      members: {
        'mcp server': 'mcp server',
        'mcp tool': 'mcp tool',
        'mcp response': 'mcp response',
        'mcp client': 'mcp client',
      },
    },
    {
      id: 'gemini-ai',
      label: 'Gemini AI',
      members: {
        'ai generate': 'ai prompt',
        'ai agent': 'ai agent',
        'ai classify': 'ai classifier',
        'ai extract': 'ai extractor',
        'ai search': 'ai web search',
        'ai embed': 'ai embed',
      },
    },
  ],
  industrial: [
    {
      id: 'tcp',
      label: 'TCP',
      members: {
        'tcp in': 'tcp in',
        'tcp out': 'tcp out',
      },
    },
    {
      id: 'udp',
      label: 'UDP',
      members: {
        'udp in': 'udp in',
        'udp out': 'udp out',
      },
    },
    {
      id: 'modbus-tcp',
      label: 'Modbus TCP',
      members: {
        'modbus tcp': 'modbus tcp client',
        'modbus tcp server': 'modbus tcp server',
      },
    },
    {
      id: 'modbus-rtu',
      label: 'Modbus RTU',
      members: {
        'modbus rtu': 'modbus rtu client',
        'modbus rtu server': 'modbus rtu server',
      },
    },
    {
      id: 'slmp',
      label: 'SLMP',
      members: {
        slmp: 'slmp client',
        'slmp server': 'slmp server',
      },
    },
    {
      id: 'mc-protocol',
      label: 'MC Protocol',
      members: {
        'mc protocol': 'mc protocol client',
        'mc protocol server': 'mc protocol server',
      },
    },
    {
      id: 'fins',
      label: 'FINS',
      members: {
        fins: 'fins client',
        'fins server': 'fins server',
      },
    },
    {
      id: 's7',
      label: 'Siemens S7',
      members: {
        s7: 'siemens s7 client',
        's7 server': 'siemens s7 server',
      },
    },
    {
      id: 'ethernet-ip',
      label: 'EtherNet/IP',
      members: {
        'ethernet ip': 'ethernet ip client',
        'ethernet ip server': 'ethernet ip server',
      },
    },
    {
      id: 'cip',
      label: 'CIP',
      members: {
        cip: 'cip client',
        'cip server': 'cip server',
      },
    },
    {
      id: 'coap',
      label: 'CoAP',
      members: {
        coap: 'coap client',
        'coap server': 'coap server',
      },
    },
    {
      id: 'canbus',
      label: 'CANbus',
      members: {
        canbus: 'canbus client',
        'canbus server': 'canbus server',
      },
    },
    {
      id: 'canopen',
      label: 'CANopen',
      members: {
        canopen: 'canopen client',
        'canopen server': 'canopen server',
      },
    },
    {
      id: 'opcua',
      label: 'OPC UA',
      members: {
        'opcua client': 'opc ua client',
        'opcua server': 'opc ua server',
      },
    },
    {
      id: 'ethercat',
      label: 'EtherCAT',
      members: {
        ethercat: 'ethercat client',
        'ethercat server': 'ethercat server',
      },
    },
    {
      id: 'profinet',
      label: 'PROFINET',
      members: {
        profinet: 'profinet client',
        'profinet server': 'profinet server',
      },
    },
    {
      id: 'profibus',
      label: 'PROFIBUS',
      members: {
        profibus: 'profibus client',
        'profibus server': 'profibus server',
      },
    },
  ],
  storage: [
    {
      id: 'file',
      label: 'File',
      members: {
        'file in': 'read file',
        file: 'write file',
      },
    },
    {
      id: 'excel',
      label: 'Excel',
      members: {
        'excel in': 'excel read',
        'excel out': 'excel write',
      },
    },
  ],
  dashboard: [
    {
      id: 'ui-display',
      label: 'Display',
      members: {
        ui_text: 'text (UI)',
        ui_gauge: 'gauge (UI)',
        ui_chart: 'chart (UI)',
        ui_table: 'table (UI)',
        ui_media: 'media (UI)',
        ui_toast: 'notification (UI)',
      },
    },
    {
      id: 'ui-controls',
      label: 'Controls',
      members: {
        ui_button: 'button (UI)',
        ui_button_group: 'button group (UI)',
        ui_switch: 'switch (UI)',
        ui_slider: 'slider (UI)',
        ui_numeric: 'numeric (UI)',
        ui_dropdown: 'dropdown (UI)',
        ui_text_input: 'text input (UI)',
        ui_date_picker: 'date picker (UI)',
        ui_colour_picker: 'colour picker (UI)',
        ui_form: 'form (UI)',
        ui_template: 'template (UI)',
      },
    },
  ],
};

// Reverse lookup so searching a group name (e.g. "modbus" or "ethercat") matches all its nodes.
const NODE_GROUP_LOOKUP = new Map<string, { cat: string; rule: SubGroupRule; memberLabel: string }>();
for (const [cat, rules] of Object.entries(CATEGORY_SUBGROUPS)) {
  for (const rule of rules) {
    for (const [nodeType, memberLabel] of Object.entries(rule.members)) {
      NODE_GROUP_LOOKUP.set(nodeType, { cat, rule, memberLabel });
    }
  }
}

interface GroupedItem {
  def: NodeDefinition;
  displayLabel: string;
}

interface SubGroupEntry {
  key: string;
  label: string;
  accentColor: string;
  nodes: GroupedItem[];
}

interface PaletteCategoryEntry {
  key: string;
  label: string;
  totalCount: number;
  subGroups: SubGroupEntry[];
  standaloneNodes: GroupedItem[];
}

interface PaletteSidebarProps {
  palette: NodeDefinition[];
  onQuickAdd: (def: NodeDefinition) => void;
  onOpenPaletteManager: () => void;
  installedCount: number;
  editable: boolean;
  uiMode?: 'nodered' | 'card';
  nodeStyle?: NodeStyleName;
}

export function PaletteSidebar({
  palette,
  onQuickAdd,
  onOpenPaletteManager,
  installedCount,
  editable,
  uiMode = 'nodered',
  nodeStyle = 'underline',
}: PaletteSidebarProps) {
  const [search, setSearch] = useState('');
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [collapsedSubGroups, setCollapsedSubGroups] = useState<Record<string, boolean>>({});

  const grouped = useMemo<PaletteCategoryEntry[]>(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? palette.filter((n) => {
          const meta = NODE_GROUP_LOOKUP.get(n.type);
          return (
            n.paletteLabel.toLowerCase().includes(q) ||
            n.type.toLowerCase().includes(q) ||
            n.category.toLowerCase().includes(q) ||
            (n.packageName && n.packageName.toLowerCase().includes(q)) ||
            (meta && meta.rule.label.toLowerCase().includes(q)) ||
            (meta && meta.memberLabel.toLowerCase().includes(q))
          );
        })
      : palette;

    const map = new Map<string, NodeDefinition[]>();
    for (const def of filtered) {
      const cat = def.category || 'common';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(def);
    }

    const keys = Array.from(map.keys()).sort((a, b) => {
      const ia = CATEGORY_ORDER.indexOf(a);
      const ib = CATEGORY_ORDER.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });

    return keys.map((key) => {
      const defs = map.get(key)!;
      const rules = CATEGORY_SUBGROUPS[key] || [];
      const subGroupBuckets = new Map<string, SubGroupEntry>();
      const npmBuckets = new Map<string, NodeDefinition[]>();
      const standaloneNodes: GroupedItem[] = [];

      // Seed ordered known sub-groups
      const ruleOrder: string[] = [];
      for (const rule of rules) {
        ruleOrder.push(rule.id);
      }

      for (const def of defs) {
        const meta = NODE_GROUP_LOOKUP.get(def.type);
        if (meta && meta.cat === key) {
          let entry = subGroupBuckets.get(meta.rule.id);
          if (!entry) {
            const firstStyle = getNodeStyle(def.type, def);
            entry = {
              key: `${key}:${meta.rule.id}`,
              label: meta.rule.label,
              accentColor: firstStyle.headerBg,
              nodes: [],
            };
            subGroupBuckets.set(meta.rule.id, entry);
          }
          entry.nodes.push({ def, displayLabel: meta.memberLabel });
        } else if (def.source === 'npm' && def.packageName) {
          if (!npmBuckets.has(def.packageName)) npmBuckets.set(def.packageName, []);
          npmBuckets.get(def.packageName)!.push(def);
        } else {
          standaloneNodes.push({ def, displayLabel: def.paletteLabel });
        }
      }

      const subGroups: SubGroupEntry[] = [];
      for (const id of ruleOrder) {
        const entry = subGroupBuckets.get(id);
        if (!entry || entry.nodes.length === 0) continue;
        // Order members according to rule declaration order
        const rule = rules.find((r) => r.id === id);
        if (rule) {
          const order = Object.keys(rule.members);
          entry.nodes.sort((a, b) => order.indexOf(a.def.type) - order.indexOf(b.def.type));
        }
        if (entry.nodes.length === 1 && !q) {
          // Avoid single-item wrapper if somehow only one member exists
          standaloneNodes.push({ def: entry.nodes[0].def, displayLabel: entry.nodes[0].def.paletteLabel });
        } else {
          subGroups.push(entry);
        }
      }

      // Auto-group third-party npm packages when a package provides 2+ nodes
      for (const [pkgName, pkgDefs] of npmBuckets.entries()) {
        if (pkgDefs.length >= 2) {
          const shortName = pkgName.replace(/^(@[^/]+\/)?node-red-contrib-/, '').replace(/^node-red-/, '');
          const firstStyle = getNodeStyle(pkgDefs[0].type, pkgDefs[0]);
          subGroups.push({
            key: `${key}:npm:${pkgName}`,
            label: shortName,
            accentColor: firstStyle.headerBg,
            nodes: pkgDefs.map((d) => ({ def: d, displayLabel: d.paletteLabel })),
          });
        } else {
          standaloneNodes.push({ def: pkgDefs[0], displayLabel: pkgDefs[0].paletteLabel });
        }
      }

      return {
        key,
        label: key.toLowerCase().replace(/[-_]/g, ' '),
        totalCount: defs.length,
        subGroups,
        standaloneNodes,
      };
    });
  }, [palette, search]);

  const toggleCategory = (key: string) => {
    setCollapsedCategories((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleSubGroup = (key: string) => {
    setCollapsedSubGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderNodeTile = (def: NodeDefinition, displayLabel: string, compact = false) => {
    const style = getNodeStyle(def.type, def);
    const fullName = def.paletteLabel && def.paletteLabel !== def.type ? `${def.paletteLabel} (${def.type})` : def.type;
    const tooltip = editable
      ? `Drag to canvas or double-click to add "${fullName}"${def.packageName ? ` [${def.packageName}]` : ''}`
      : 'Press Stop to add nodes';

    const useCompactStyle = uiMode !== 'card';

    if (useCompactStyle && nodeStyle === 'hex') {
      return (
        <div
          key={def.type}
          draggable={editable}
          onDragStart={(e) => {
            if (!editable) {
              e.preventDefault();
              return;
            }
            e.dataTransfer.setData('application/nodesyntax-node', def.type);
            e.dataTransfer.effectAllowed = 'copy';
          }}
          onDoubleClick={() => {
            if (editable) onQuickAdd(def);
          }}
          title={tooltip}
          className={`relative flex flex-col items-center justify-center gap-0.5 py-1 px-1 rounded-[4px] border border-transparent transition-all ${
            editable
              ? 'cursor-grab active:cursor-grabbing hover:bg-[var(--wf-surface)]/80 hover:border-[var(--wf-border)] active:scale-[0.97]'
              : 'opacity-55 cursor-not-allowed'
          }`}
        >
          <div
            className="w-[36px] h-[32px] p-[1.5px] select-none shrink-0"
            style={{ clipPath: HEXAGON, background: style.headerBg }}
          >
            <div
              className="w-full h-full flex items-center justify-center"
              style={{
                clipPath: HEXAGON,
                background: `color-mix(in srgb, ${style.headerBg} 30%, var(--wf-node-bg))`,
              }}
            >
              <NodeIcon name={def.icon || 'box'} className="w-3.5 h-3.5 text-[var(--wf-text)]" />
            </div>
          </div>
          <span className="w-full text-center text-[10px] leading-[12px] font-medium text-[var(--wf-text)] truncate">
            {displayLabel}
          </span>
          {def.source === 'npm' && (
            <span className="absolute top-1 right-1 text-[8px] font-mono text-[var(--wf-text-subtle)]">
              npm
            </span>
          )}
        </div>
      );
    }

    if (useCompactStyle) {
      return (
        <div
          key={def.type}
          draggable={editable}
          onDragStart={(e) => {
            if (!editable) {
              e.preventDefault();
              return;
            }
            e.dataTransfer.setData('application/nodesyntax-node', def.type);
            e.dataTransfer.effectAllowed = 'copy';
          }}
          onDoubleClick={() => {
            if (editable) onQuickAdd(def);
          }}
          title={tooltip}
          className={`relative ${
            nodeStyle === 'feature' ? (compact ? 'h-[36px]' : 'h-[40px]') : 'h-[28px]'
          } transition-all ${
            editable
              ? 'cursor-grab active:cursor-grabbing hover:brightness-110 active:scale-[0.985]'
              : 'opacity-55 cursor-not-allowed'
          }`}
        >
          <CompactNodeBody
            style={nodeStyle}
            color={style.headerBg}
            icon={def.icon || 'box'}
            label={displayLabel}
            type={def.type.replace('ui_', '')}
          />
          {def.source === 'npm' && (
            <span
              className={`absolute top-1 right-1.5 text-[8.5px] font-mono pointer-events-none ${
                nodeStyle === 'feature' ? 'text-white/75' : 'text-[var(--wf-text-subtle)]'
              }`}
            >
              npm
            </span>
          )}
        </div>
      );
    }

    if (uiMode === 'card') {
      return (
        <div
          key={def.type}
          draggable={editable}
          onDragStart={(e) => {
            if (!editable) {
              e.preventDefault();
              return;
            }
            e.dataTransfer.setData('application/nodesyntax-node', def.type);
            e.dataTransfer.effectAllowed = 'copy';
          }}
          onDoubleClick={() => {
            if (editable) onQuickAdd(def);
          }}
          title={tooltip}
          className={`relative flex items-center gap-2 ${compact ? 'h-[26px]' : 'h-[29px]'} px-1.5 rounded-[4px] border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text)] transition-colors ${
            editable
              ? 'cursor-grab active:cursor-grabbing hover:border-[var(--wf-border-strong)] hover:brightness-110'
              : 'opacity-55 cursor-not-allowed'
          }`}
        >
          <div
            className={`${compact ? 'w-[16px] h-[16px]' : 'w-[18px] h-[18px]'} rounded-[3px] shrink-0 flex items-center justify-center`}
            style={{ background: style.headerBg, color: style.headerText }}
          >
            <NodeIcon name={def.icon || 'box'} className="w-3 h-3" />
          </div>
          <span className="flex-1 min-w-0 text-[11.5px] font-medium truncate">
            {displayLabel}
          </span>
          <span className="text-[9.5px] font-mono text-[var(--wf-text-subtle)] shrink-0">
            {def.source === 'npm' ? 'npm' : `${def.inputs}→${def.outputs}`}
          </span>
        </div>
      );
    }

    return (
      <div
        key={def.type}
        draggable={editable}
        onDragStart={(e) => {
          if (!editable) {
            e.preventDefault();
            return;
          }
          e.dataTransfer.setData('application/nodesyntax-node', def.type);
          e.dataTransfer.effectAllowed = 'copy';
        }}
        onDoubleClick={() => {
          if (editable) onQuickAdd(def);
        }}
        title={tooltip}
        style={{ background: style.headerBg, color: style.headerText }}
        className={`wf-node-tile-shadow relative flex items-center ${
          compact ? 'h-[32px]' : 'h-[38px]'
        } rounded-[4px] border border-black/45 overflow-hidden transition-all ${
          editable
            ? 'cursor-grab active:cursor-grabbing hover:brightness-105 active:scale-[0.985]'
            : 'opacity-55 cursor-not-allowed'
        }`}
      >
        <div
          className={`${compact ? 'w-[28px]' : 'w-[34px]'} h-full shrink-0 flex items-center justify-center bg-black/15 border-r border-black/20`}
        >
          <NodeIcon name={def.icon || 'box'} className={compact ? 'w-[14px] h-[14px]' : 'w-[15px] h-[15px]'} />
        </div>
        <div className={`flex-1 min-w-0 h-full ${compact ? 'px-2' : 'px-2.5'} flex items-center justify-between gap-1`}>
          <div className="min-w-0 flex flex-col justify-center">
            <span className={`${compact ? 'text-[11px] leading-[13px]' : 'text-[12px] leading-[14px]'} font-medium truncate`}>
              {displayLabel}
            </span>
            {!compact && (
              <span className="text-[9.5px] leading-[12px] opacity-75 truncate">
                {def.category || def.type}
              </span>
            )}
          </div>
          {def.source === 'npm' && (
            <span className="text-[9px] font-mono opacity-80 shrink-0">
              npm
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <aside className="w-[238px] shrink-0 flex flex-col border-r border-[var(--wf-border)] bg-[var(--wf-panel)] select-none">
      {/* Filter nodes input */}
      <div className="p-2 border-b border-[var(--wf-border)]">
        <div className="relative flex items-center">
          <input
            id="palette-filter-input"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter nodes (Ctrl+F)"
            className="w-full h-8 px-2.5 pr-7 text-[12px] rounded-[2px] bg-[var(--wf-input-bg)] border border-[var(--wf-border-strong)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)] focus:outline-none focus:border-[var(--wf-terminal)]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear filter"
              className="absolute right-2.5 text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)]"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Category blocks */}
      <div className="flex-1 overflow-y-auto wf-scroll px-1.5 py-2 space-y-1.5">
        {grouped.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-[var(--wf-text-subtle)]">
            No matching nodes.
          </div>
        ) : (
          grouped.map((group) => {
            const isClosed = Boolean(collapsedCategories[group.key]) && !search.trim();
            return (
              <div key={group.key}>
                <button
                  type="button"
                  onClick={() => toggleCategory(group.key)}
                  className={`w-full flex items-center gap-1.5 h-7 px-2 ${isClosed ? '' : 'mb-1.5'} rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] text-[11px] font-medium text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] transition-colors`}
                >
                  {isClosed ? (
                    <ChevronRight className="w-3 h-3 text-[var(--wf-text-subtle)] shrink-0" />
                  ) : (
                    <ChevronDown className="w-3 h-3 text-[var(--wf-text-subtle)] shrink-0" />
                  )}
                  <span className="truncate uppercase tracking-wide">{group.label}</span>
                  <span className="ml-auto font-mono text-[10px] text-[var(--wf-text-subtle)] tabular-nums">
                    {group.totalCount}
                  </span>
                </button>

                {!isClosed && (
                  <div className="space-y-1.5 px-0.5">
                    {group.standaloneNodes.length > 0 && (
                      <div
                        className={
                          uiMode !== 'card' && nodeStyle === 'hex'
                            ? 'grid grid-cols-2 gap-1.5'
                            : 'space-y-1.5'
                        }
                      >
                        {group.standaloneNodes.map(({ def, displayLabel }) =>
                          renderNodeTile(def, displayLabel, false),
                        )}
                      </div>
                    )}

                    {group.subGroups.map((sub) => {
                      const isSubOpen = !collapsedSubGroups[sub.key] || Boolean(search.trim());
                      return (
                        <div key={sub.key} className="rounded-[4px]">
                          <button
                            type="button"
                            onClick={() => toggleSubGroup(sub.key)}
                            className="w-full flex items-center gap-1.5 h-[26px] px-1.5 rounded-[4px] border border-[var(--wf-border)] bg-[var(--wf-bg)]/60 text-[10.5px] font-semibold text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:border-[var(--wf-border-strong)] transition-colors"
                          >
                            {isSubOpen ? (
                              <ChevronDown className="w-3 h-3 text-[var(--wf-text-subtle)] shrink-0" />
                            ) : (
                              <ChevronRight className="w-3 h-3 text-[var(--wf-text-subtle)] shrink-0" />
                            )}
                            <span
                              className="w-2 h-2 rounded-[2px] shrink-0"
                              style={{ background: sub.accentColor }}
                            />
                            <span className="truncate uppercase tracking-[0.04em]">
                              {sub.label}
                            </span>
                            <span className="ml-auto font-mono text-[9.5px] text-[var(--wf-text-subtle)] tabular-nums">
                              {sub.nodes.length}
                            </span>
                          </button>

                          {isSubOpen && (
                            <div
                              className={`mt-1 ml-1.5 pl-1.5 border-l-2 ${
                                uiMode !== 'card' && nodeStyle === 'hex'
                                  ? 'grid grid-cols-2 gap-1'
                                  : 'space-y-1'
                              }`}
                              style={{ borderColor: `${sub.accentColor}66` }}
                            >
                              {sub.nodes.map(({ def, displayLabel }) =>
                                renderNodeTile(def, displayLabel, true),
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer: Manage npm packages */}
      <div className="p-2 border-t border-[var(--wf-border)]">
        <button
          type="button"
          onClick={onOpenPaletteManager}
          className="w-full flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-[2px] text-[11.5px] font-medium border border-[var(--wf-border-strong)] bg-[var(--wf-surface)] text-[var(--wf-text)] hover:border-[var(--wf-terminal)] transition-colors whitespace-nowrap"
        >
          <PackagePlus className="w-3.5 h-3.5 shrink-0" />
          <span>Packages</span>
          {installedCount > 0 && (
            <span className="font-mono text-[10px] text-[var(--wf-terminal)] tabular-nums">
              {installedCount}
            </span>
          )}
        </button>
      </div>
    </aside>
  );
}
