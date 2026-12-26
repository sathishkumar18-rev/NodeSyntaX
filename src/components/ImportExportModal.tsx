import { Check, Copy, FileJson, FolderOpen, Save, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { FlowNode } from '../types/flow';
import { openJsonFileDialog, sanitizeJsonFileName, saveJsonFileDialog } from '../utils/fileDialog';

interface ImportExportModalProps {
  mode: 'import' | 'export';
  flows: FlowNode[];
  activeTabId: string;
  selectedIds: string[];
  initialImportText?: string;
  initialImportFileName?: string;
  onImport: (nodes: FlowNode[], replaceAll: boolean) => void;
  onSaved?: (name: string, method: 'picker' | 'download') => void;
  onClose: () => void;
}

export function ImportExportModal({
  mode: initialMode,
  flows,
  activeTabId,
  selectedIds,
  initialImportText = '',
  initialImportFileName = '',
  onImport,
  onSaved,
  onClose,
}: ImportExportModalProps) {
  const [mode, setMode] = useState(initialMode);
  const [scope, setScope] = useState<'all' | 'tab' | 'selected'>(
    selectedIds.length > 0 ? 'selected' : 'tab',
  );
  const [importText, setImportText] = useState(initialImportText);
  const [importFileName, setImportFileName] = useState(initialImportFileName);
  const [replaceAll, setReplaceAll] = useState(false);
  const [fileName, setFileName] = useState(`flows-${selectedIds.length > 0 ? 'selected' : 'tab'}.json`);
  const [customName, setCustomName] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (!customName) {
      setFileName(`flows-${scope}.json`);
    }
  }, [scope, customName]);

  const exportJson = useMemo(() => {
    let subset: FlowNode[] = flows;
    if (scope === 'selected' && selectedIds.length > 0) {
      const set = new Set(selectedIds);
      subset = flows.filter((n) => set.has(n.id));
    } else if (scope === 'tab') {
      subset = flows.filter((n) => n.id === activeTabId || n.z === activeTabId);
    }
    return JSON.stringify(subset, null, 2);
  }, [flows, scope, activeTabId, selectedIds]);

  const handleOpenFile = async () => {
    setError(null);
    const result = await openJsonFileDialog();
    if (!result) return;
    setImportFileName(result.name);
    setImportText(result.content);
  };

  const handleImportSubmit = () => {
    setError(null);
    try {
      const parsed = JSON.parse(importText);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      if (list.length === 0 || typeof list[0] !== 'object' || !list[0].type) {
        throw new Error('JSON must be a Node-RED flow array containing objects with a "type" field.');
      }
      onImport(list as FlowNode[], replaceAll);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(exportJson);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const handleSaveAs = async () => {
    setSaving(true);
    setSavedNote(null);
    setError(null);
    try {
      const safeName = sanitizeJsonFileName(fileName, `flows-${scope}.json`);
      setFileName(safeName);
      const res = await saveJsonFileDialog(exportJson, safeName);
      if (res.saved) {
        setSavedNote(res.method === 'picker' ? `Saved to ${res.name}` : `Downloaded ${res.name}`);
        onSaved?.(res.name, res.method);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-xl flex flex-col rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-panel)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--wf-border)]">
          <h2 className="text-[13px] font-semibold text-[var(--wf-text)]">
            {mode === 'import' ? 'Import Flow JSON' : 'Export Flow JSON'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-7 h-7 flex items-center justify-center rounded-[2px] text-[var(--wf-text-muted)] hover:text-[var(--wf-text)] hover:bg-[var(--wf-surface)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-5 px-4 border-b border-[var(--wf-border)] bg-[var(--wf-surface-subtle)]">
          <button
            type="button"
            onClick={() => {
              setMode('import');
              setError(null);
              setSavedNote(null);
            }}
            className={`py-2 text-[12px] font-medium border-b-2 transition-colors ${
              mode === 'import'
                ? 'border-[var(--wf-terminal)] text-[var(--wf-text)]'
                : 'border-transparent text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
            }`}
          >
            Import
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('export');
              setError(null);
              setSavedNote(null);
            }}
            className={`py-2 text-[12px] font-medium border-b-2 transition-colors ${
              mode === 'export'
                ? 'border-[var(--wf-terminal)] text-[var(--wf-text)]'
                : 'border-transparent text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
            }`}
          >
            Export
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          {mode === 'import' ? (
            <>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11.5px] text-[var(--wf-text-muted)]">
                  Paste Node-RED flow JSON below or browse for a .json file.
                </span>
                <button
                  type="button"
                  onClick={handleOpenFile}
                  className="flex items-center gap-1.5 h-8 px-3 rounded-[2px] text-[11.5px] font-medium border border-[var(--wf-border-strong)] bg-[var(--wf-surface)] text-[var(--wf-text)] hover:border-[var(--wf-terminal)] whitespace-nowrap shrink-0 transition-colors"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[var(--wf-terminal)]" />
                  <span>Browse…</span>
                </button>
              </div>

              {importFileName && (
                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-[2px] border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] text-[11px] font-mono text-[var(--wf-text)]">
                  <FileJson className="w-3.5 h-3.5 text-[var(--wf-terminal)] shrink-0" />
                  <span className="truncate">{importFileName}</span>
                </div>
              )}

              <textarea
                rows={12}
                spellCheck={false}
                value={importText}
                onChange={(e) => {
                  setImportText(e.target.value);
                  setError(null);
                }}
                placeholder='[{"id":"...","type":"inject","z":"...","wires":[[]]}]'
                className="w-full p-2.5 text-[11.5px] font-mono rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] placeholder:text-[var(--wf-text-subtle)] focus:outline-none focus:border-[var(--wf-terminal)]"
              />

              <label className="flex items-center gap-2 text-[11.5px] text-[var(--wf-text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceAll}
                  onChange={(e) => setReplaceAll(e.target.checked)}
                  className="accent-[var(--wf-terminal)]"
                />
                <span>Replace all existing flows</span>
              </label>

              {error && <p className="text-[11px] text-red-400 font-mono">{error}</p>}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 px-3.5 rounded-[2px] text-[12px] font-medium border border-[var(--wf-border-strong)] bg-[var(--wf-surface)] text-[var(--wf-text)] hover:border-[var(--wf-text-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!importText.trim()}
                  onClick={handleImportSubmit}
                  className="flex items-center gap-1.5 h-8 px-4 rounded-[2px] text-[12px] font-semibold bg-[var(--wf-terminal)] text-[#04140b] hover:brightness-110 disabled:opacity-40"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import JSON</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-0.5 rounded-[2px] bg-[var(--wf-surface-subtle)] border border-[var(--wf-border)] w-fit">
                  {[
                    { key: 'selected' as const, label: `Selected (${selectedIds.length})`, disabled: selectedIds.length === 0 },
                    { key: 'tab' as const, label: 'Current flow', disabled: false },
                    { key: 'all' as const, label: 'All flows', disabled: false },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={opt.disabled}
                      onClick={() => {
                        setScope(opt.key);
                        setSavedNote(null);
                      }}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-[1px] transition-colors disabled:opacity-40 ${
                        scope === opt.key
                          ? 'bg-[var(--wf-surface)] text-[var(--wf-text)] border border-[var(--wf-border-strong)]'
                          : 'border border-transparent text-[var(--wf-text-muted)] hover:text-[var(--wf-text)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <label className="flex items-center gap-1.5 text-[11px] text-[var(--wf-text-muted)]">
                  <span className="font-mono uppercase text-[10px]">File</span>
                  <input
                    type="text"
                    value={fileName}
                    onChange={(e) => {
                      setCustomName(true);
                      setFileName(e.target.value);
                      setSavedNote(null);
                    }}
                    className="w-44 h-7 px-2 text-[11px] font-mono rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none focus:border-[var(--wf-terminal)]"
                  />
                </label>
              </div>

              <textarea
                rows={12}
                readOnly
                value={exportJson}
                className="w-full p-2.5 text-[11.5px] font-mono rounded-[2px] border border-[var(--wf-border-strong)] bg-[var(--wf-input-bg)] text-[var(--wf-text)] focus:outline-none"
              />

              {savedNote && (
                <p className="text-[11px] font-mono text-[var(--wf-terminal)]">{savedNote}</p>
              )}
              {error && <p className="text-[11px] text-red-400 font-mono">{error}</p>}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 h-8 px-3.5 rounded-[2px] text-[12px] font-medium border border-[var(--wf-border-strong)] bg-[var(--wf-surface)] text-[var(--wf-text)] hover:border-[var(--wf-text-muted)]"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[var(--wf-terminal)]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy JSON'}</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveAs}
                  className="flex items-center gap-1.5 h-8 px-4 rounded-[2px] text-[12px] font-semibold bg-[var(--wf-terminal)] text-[#04140b] hover:brightness-110 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving…' : 'Save As…'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
