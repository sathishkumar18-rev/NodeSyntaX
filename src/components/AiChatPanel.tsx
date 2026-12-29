import { Check, Copy, CornerDownLeft, Layers, PlusCircle, Send, Sparkles, Trash2 } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { FlowNode } from '../types/flow';
import { HighlightedCode } from './CodeEditor';

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  error?: boolean;
}

interface AiChatPanelProps {
  messages: ChatTurn[];
  onMessagesChange: (next: ChatTurn[]) => void;
  selectedNode?: FlowNode;
  activeTabId?: string;
  allNodesCount?: number;
  editable: boolean;
  onApplyCodeToNode?: (code: string, lang: string) => void;
  onImportFlow?: (nodes: FlowNode[]) => void;
}

interface ParsedSegment {
  kind: 'text' | 'code';
  lang?: string;
  content: string;
}

const SENSITIVE_FIELD_RE =
  /password|passwd|secret|token|apikey|api_key|privatekey|private_key|authpass|credential|cert|(^|_)key$/i;

function sanitizeNodeForContext(node: FlowNode): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === 'x' || k === 'y' || k === 'z') continue;
    if (SENSITIVE_FIELD_RE.test(k)) {
      out[k] = '[redacted]';
    } else if (typeof v === 'string' && v.length > 400) {
      out[k] = `${v.slice(0, 400)}…`;
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function parseMarkdownSegments(text: string): ParsedSegment[] {
  const segments: ParsedSegment[] = [];
  const regex = /```([a-zA-Z0-9_+#-]*)\r?\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const prose = text.slice(lastIndex, match.index).trim();
      if (prose) segments.push({ kind: 'text', content: prose });
    }
    segments.push({
      kind: 'code',
      lang: match[1] || 'javascript',
      content: match[2].replace(/\r?\n$/, ''),
    });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    const rest = text.slice(lastIndex).trim();
    if (rest) segments.push({ kind: 'text', content: rest });
  }
  return segments.length > 0 ? segments : [{ kind: 'text', content: text }];
}

// Safely renders inline **bold** and `code` tokens using React JSX (no HTML injection)
function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${i}`} className="font-semibold text-[var(--wf-text)]">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${i}`}
          className="px-1 py-0.2 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] font-mono text-[10.5px] text-[var(--wf-terminal)]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIdx = match.index + token.length;
    i += 1;
  }
  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

function tryParseFlowJson(content: string, lang: string): FlowNode[] | null {
  const l = lang.toLowerCase();
  if (l !== 'flow' && l !== 'json' && l !== 'nodered') return null;
  try {
    const parsed = JSON.parse(content);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const valid = parsed.every(
      (item) =>
        item &&
        typeof item === 'object' &&
        typeof (item as { type?: unknown }).type === 'string' &&
        typeof (item as { id?: unknown }).id === 'string',
    );
    return valid ? (parsed as FlowNode[]) : null;
  } catch {
    return null;
  }
}

interface PromptGroup {
  category: string;
  prompts: string[];
}

const PROMPT_GROUPS: PromptGroup[] = [
  {
    category: 'Flows',
    prompts: [
      'Create a flow for MQTT subscribe + parse + debug',
      'Create an HTTP GET API flow returning live RTC time',
      'Create a flow that logs sensor data to Excel',
    ],
  },
  {
    category: 'Industrial / PLC',
    prompts: [
      'Build a Modbus TCP polling flow for 40001..40004 (addr 0, qty 4)',
      'Create a Siemens S7 flow reading DB1 and showing a gauge',
      'Which OPC UA driver do I install and how do I configure security?',
    ],
  },
  {
    category: 'Scripts & Globals',
    prompts: [
      'JS function node using global.rtc.iso and global.system.memUsagePct',
      'Parameterized SQLite insert flow using msg.params',
    ],
  },
  {
    category: 'Troubleshoot',
    prompts: [
      'Fix Modbus exception 0x02 or 0x03 on my PLC read',
      'Fix Siemens S7 PUT/GET refused error in TIA Portal',
    ],
  },
];

export function AiChatPanel({
  messages,
  onMessagesChange,
  selectedNode,
  activeTabId,
  allNodesCount,
  editable,
  onApplyCodeToNode,
  onImportFlow,
}: AiChatPanelProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activeGroup, setActiveGroup] = useState<string>('Flows');
  const endRef = useRef<HTMLDivElement | null>(null);

  const canApplyToSelected =
    editable &&
    Boolean(onApplyCodeToNode) &&
    Boolean(
      selectedNode &&
        (selectedNode.type === 'function' ||
          selectedNode.type === 'powershell' ||
          selectedNode.type === 'script'),
    );

  const visiblePrompts = useMemo(
    () => PROMPT_GROUPS.find((g) => g.category === activeGroup)?.prompts ?? PROMPT_GROUPS[0].prompts,
    [activeGroup],
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleCopy = async (code: string, key: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // clipboard blocked
    }
  };

  const handleSend = async (overrideText?: string) => {
    const prompt = (overrideText ?? input).trim();
    if (!prompt || loading) return;

    const userTurn: ChatTurn = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: prompt,
    };
    const nextHistory = [...messages.filter((m) => !m.error), userTurn];
    onMessagesChange([...messages, userTurn]);
    setInput('');
    setLoading(true);

    const workspaceContext: Record<string, unknown> = {};
    if (activeTabId) workspaceContext.activeTabId = activeTabId;
    if (typeof allNodesCount === 'number') workspaceContext.allNodesCount = allNodesCount;
    if (selectedNode) workspaceContext.selectedNode = sanitizeNodeForContext(selectedNode);

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          context: workspaceContext,
        }),
      });
      const rawText = await res.text();
      let data: { reply?: string; error?: string } = {};
      try {
        data = JSON.parse(rawText) as { reply?: string; error?: string };
      } catch {
        data = { error: rawText ? rawText.slice(0, 240) : `Request failed (${res.status})` };
      }
      if (!res.ok || !data.reply) {
        onMessagesChange([
          ...messages,
          userTurn,
          {
            id: `e_${Date.now()}`,
            role: 'assistant',
            text: data.error || `Request failed (${res.status})`,
            error: true,
          },
        ]);
      } else {
        onMessagesChange([
          ...messages,
          userTurn,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text: data.reply,
          },
        ]);
      }
    } catch (err) {
      onMessagesChange([
        ...messages,
        userTurn,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: (err as Error).message || 'Network error calling AI Chat',
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Compact selected-node context indicator */}
      {selectedNode && (
        <div className="shrink-0 px-2.5 py-1.5 border-b border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] flex items-center gap-1.5 text-[10px] font-mono text-[var(--wf-text-muted)]">
          <Layers className="w-3 h-3 text-[var(--wf-terminal)] shrink-0" />
          <span className="truncate">
            Context: <strong className="text-[var(--wf-text)]">{selectedNode.type}</strong>
            {selectedNode.name ? ` · ${selectedNode.name}` : ''}
          </span>
        </div>
      )}

      {/* Message stream */}
      <div className="flex-1 overflow-y-auto wf-scroll p-2.5 space-y-3">
        {messages.length === 0 ? (
          <div className="space-y-3 py-3">
            <div className="flex items-center gap-2 text-[var(--wf-text)]">
              <Sparkles className="w-4 h-4 text-[var(--wf-terminal)] shrink-0" />
              <span className="text-[12px] font-semibold">AI Chat</span>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--wf-text-muted)]">
              Build ready-to-import <strong className="text-[var(--wf-text)]">NodeSyntaX flows</strong>, write <strong className="text-[var(--wf-text)]">Function/SQL/Script</strong> code, or troubleshoot PLC &amp; runtime errors. Select any node for tailored context.
            </p>

            {/* Categorized quick prompt tabs */}
            <div className="flex flex-wrap gap-1 pt-1">
              {PROMPT_GROUPS.map((g) => (
                <button
                  key={g.category}
                  type="button"
                  onClick={() => setActiveGroup(g.category)}
                  className={`px-2 py-0.5 rounded-[2px] border text-[10px] font-mono transition-colors ${
                    activeGroup === g.category
                      ? 'border-[var(--wf-terminal)] bg-[var(--wf-terminal)]/15 text-[var(--wf-terminal)] font-semibold'
                      : 'border-[var(--wf-border)] bg-[var(--wf-surface)] text-[var(--wf-text-subtle)] hover:text-[var(--wf-text)]'
                  }`}
                >
                  {g.category}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              {visiblePrompts.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void handleSend(q)}
                  className="w-full text-left px-2.5 py-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface)] hover:border-[var(--wf-border-strong)] text-[11px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((turn) => {
            if (turn.role === 'user') {
              return (
                <div
                  key={turn.id}
                  className="ml-4 px-2.5 py-2 rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-surface-subtle)] text-[11.5px] leading-relaxed text-[var(--wf-text)] whitespace-pre-wrap"
                >
                  {turn.text}
                </div>
              );
            }

            const segments = turn.error ? [] : parseMarkdownSegments(turn.text);
            return (
              <div
                key={turn.id}
                className={`space-y-2 text-[11.5px] leading-relaxed ${
                  turn.error
                    ? 'p-2 rounded-[2px] border border-red-500/40 bg-red-500/10 text-red-400 font-mono text-[10.5px]'
                    : 'text-[var(--wf-text)]'
                }`}
              >
                {turn.error
                  ? turn.text
                  : segments.map((seg, sIdx) => {
                      if (seg.kind === 'text') {
                        return (
                          <div key={sIdx} className="whitespace-pre-wrap">
                            {renderInlineMarkdown(seg.content, `${turn.id}-${sIdx}`)}
                          </div>
                        );
                      }
                      const copyKey = `${turn.id}-${sIdx}`;
                      const isCopied = copiedKey === copyKey;
                      const lang = seg.lang || 'javascript';
                      const parsedFlow = tryParseFlowJson(seg.content, lang);
                      return (
                        <div
                          key={sIdx}
                          className="wf-code-surface rounded-[2px] border overflow-hidden"
                        >
                          <div className="flex items-center justify-between gap-2 px-2 py-1 border-b border-black/20 bg-black/20 text-[10px] font-mono">
                            <span className="uppercase opacity-75">
                              {parsedFlow ? `flow (${parsedFlow.length} nodes)` : lang}
                            </span>
                            <div className="flex items-center gap-2">
                              {parsedFlow && onImportFlow && (
                                <button
                                  type="button"
                                  disabled={!editable}
                                  onClick={() => onImportFlow(parsedFlow)}
                                  title={editable ? 'Add generated flow to active editor tab' : 'Press Stop to add flows'}
                                  className="flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[var(--wf-terminal)] text-black font-bold hover:brightness-105 disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <PlusCircle className="w-3 h-3" />
                                  Add to editor
                                </button>
                              )}
                              {!parsedFlow && canApplyToSelected && (
                                <button
                                  type="button"
                                  onClick={() => onApplyCodeToNode?.(seg.content, lang)}
                                  title={`Paste into selected ${selectedNode?.type} node`}
                                  className="flex items-center gap-1 text-[var(--wf-terminal)] hover:underline"
                                >
                                  <CornerDownLeft className="w-3 h-3" />
                                  Paste
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleCopy(seg.content, copyKey)}
                                className="flex items-center gap-1 hover:opacity-100 opacity-80"
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-400" />
                                    <span className="text-emerald-400">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                          <pre className="m-0 p-2.5 overflow-x-auto wf-scroll font-mono text-[11px] leading-[17px]">
                            <HighlightedCode code={seg.content} language={parsedFlow ? 'json' : lang} />
                          </pre>
                        </div>
                      );
                    })}
              </div>
            );
          })
        )}
        {loading && (
          <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--wf-text-subtle)] py-1">
            <span className="inline-block w-2 h-2 rounded-full bg-[var(--wf-terminal)] animate-pulse" />
            Generating...
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <div className="shrink-0 p-2 border-t border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] space-y-1.5">
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder={
            selectedNode
              ? `Ask about this ${selectedNode.type} node, scripts, or flows...`
              : 'Ask for a flow, PLC help, script, or error fix... (Enter to send)'
          }
          className="w-full p-2 text-[11.5px] rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)] resize-none"
        />
        <div className="flex items-center justify-between">
          <button
            type="button"
            disabled={messages.length === 0 || loading}
            onClick={() => onMessagesChange([])}
            className="flex items-center gap-1 text-[10.5px] text-[var(--wf-text-subtle)] hover:text-red-400 disabled:opacity-40"
          >
            <Trash2 className="w-3 h-3" />
            Reset chat
          </button>
          <button
            type="button"
            disabled={!input.trim() || loading}
            onClick={() => void handleSend()}
            className="flex items-center gap-1.5 px-2.5 h-7 rounded-[2px] text-[11px] font-semibold bg-[var(--wf-accent)] hover:bg-[var(--wf-accent-hover)] text-white disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Send className="w-3 h-3" />
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
