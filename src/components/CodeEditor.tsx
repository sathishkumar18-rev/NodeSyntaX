import { useMemo, useRef, useState } from 'react';

export interface HighlightToken {
  type:
    | 'plain'
    | 'kw'
    | 'ctrl'
    | 'str'
    | 'cmt'
    | 'num'
    | 'fn'
    | 'type'
    | 'var'
    | 'key'
    | 'tag';
  text: string;
}

const CTRL_WORDS = new Set([
  'if', 'else', 'elif', 'elsif', 'fi', 'then', 'for', 'foreach', 'in', 'of',
  'while', 'do', 'done', 'until', 'switch', 'case', 'default', 'match', 'when',
  'break', 'continue', 'return', 'yield', 'try', 'catch', 'except', 'finally',
  'throw', 'raise', 'await', 'async', 'goto', 'with', 'pass', 'begin', 'end',
  'elseif', 'trap', 'select', 'esac',
]);

const KW_WORDS = new Set([
  'const', 'let', 'var', 'function', 'def', 'class', 'struct', 'enum', 'interface',
  'type', 'extends', 'implements', 'import', 'from', 'export', 'require', 'using',
  'namespace', 'package', 'module', 'include', 'define', 'pragma', 'public', 'private',
  'protected', 'internal', 'static', 'final', 'readonly', 'abstract', 'override',
  'virtual', 'new', 'delete', 'this', 'super', 'self', 'true', 'false', 'null',
  'undefined', 'nil', 'none', 'None', 'True', 'False', 'NaN', 'Infinity', 'typeof',
  'instanceof', 'void', 'int', 'long', 'short', 'float', 'double', 'char', 'byte',
  'bool', 'boolean', 'string', 'auto', 'fn', 'pub', 'mut', 'impl', 'trait', 'where',
  'mod', 'use', 'crate', 'ref', 'out', 'param', 'process', 'filter', 'and',
  'or', 'not', 'is', 'as', 'lambda', 'global', 'nonlocal', 'echo', 'local', 'func',
  'go', 'defer', 'chan', 'map', 'range', 'puts',
  'typedef', 'sizeof', 'unsigned', 'signed', 'extern', 'register', 'volatile',
  'Get-Command', 'Write-Output', 'Write-Host', 'ConvertFrom-Json', 'ConvertTo-Json',
  'Select-Object', 'Where-Object', 'ForEach-Object', 'Invoke-RestMethod',
]);

const BUILTIN_TYPES = new Set([
  'msg', 'node', 'flow', 'global', 'context', 'env', 'Buffer', 'JSON', 'Math', 'Date',
  'Object', 'Array', 'String', 'Number', 'Boolean', 'Promise', 'Map', 'Set', 'RegExp',
  'Error', 'Console', 'System', 'List', 'Dictionary', 'StringBuilder', 'Std', 'std',
  'sys', 'json', 'os', 're', 'time', 'math', 'print', 'println', 'printf', 'fmt',
  'console', 'parseInt', 'parseFloat', 'setTimeout', 'setInterval',
  '$msg', '$payload', '$topic', '$input', '$args', '$true', '$false', '$null',
]);

interface CompletionItem {
  label: string;
  insertText?: string;
  kind: 'kw' | 'var' | 'fn' | 'prop';
  detail?: string;
}

const MEMBER_COMPLETIONS: Record<string, CompletionItem[]> = {
  msg: [
    { label: 'payload', kind: 'prop', detail: 'any' },
    { label: 'topic', kind: 'prop', detail: 'string' },
    { label: 'headers', kind: 'prop', detail: 'object' },
    { label: 'statusCode', kind: 'prop', detail: 'number' },
    { label: 'filename', kind: 'prop', detail: 'string' },
    { label: 'parts', kind: 'prop', detail: 'object' },
    { label: '_msgid', kind: 'prop', detail: 'string' },
    { label: 'host', kind: 'prop', detail: 'string' },
    { label: 'port', kind: 'prop', detail: 'number' },
    { label: 'req', kind: 'prop', detail: 'object' },
    { label: 'res', kind: 'prop', detail: 'object' },
    { label: 'url', kind: 'prop', detail: 'string' },
    { label: 'method', kind: 'prop', detail: 'string' },
    { label: 'qos', kind: 'prop', detail: 'number' },
    { label: 'retain', kind: 'prop', detail: 'boolean' },
  ],
  node: [
    { label: 'send', insertText: 'send(msg)', kind: 'fn', detail: 'Send message' },
    { label: 'warn', insertText: 'warn()', kind: 'fn', detail: 'Log warning' },
    { label: 'error', insertText: 'error(err, msg)', kind: 'fn', detail: 'Log error' },
    { label: 'log', insertText: 'log()', kind: 'fn', detail: 'Log info' },
    { label: 'status', insertText: "status({ fill: 'green', shape: 'dot', text: '' })", kind: 'fn', detail: 'Set node status' },
    { label: 'done', insertText: 'done()', kind: 'fn', detail: 'Signal complete' },
    { label: 'id', kind: 'prop', detail: 'string' },
    { label: 'name', kind: 'prop', detail: 'string' },
  ],
  flow: [
    { label: 'get', insertText: "get('')", kind: 'fn', detail: 'Read flow context' },
    { label: 'set', insertText: "set('', value)", kind: 'fn', detail: 'Write flow context' },
    { label: 'keys', insertText: 'keys()', kind: 'fn', detail: 'List flow keys' },
  ],
  global: [
    { label: 'get', insertText: "get('')", kind: 'fn', detail: 'Read global context' },
    { label: 'set', insertText: "set('', value)", kind: 'fn', detail: 'Write global context' },
    { label: 'keys', insertText: 'keys()', kind: 'fn', detail: 'List global keys' },
    { label: 'system', kind: 'prop', detail: 'Live system info' },
    { label: 'rtc', kind: 'prop', detail: 'Live clock & date' },
    { label: 'app', kind: 'prop', detail: 'NodeSyntaX metadata' },
  ],
  context: [
    { label: 'get', insertText: "get('')", kind: 'fn', detail: 'Read node context' },
    { label: 'set', insertText: "set('', value)", kind: 'fn', detail: 'Write node context' },
    { label: 'keys', insertText: 'keys()', kind: 'fn', detail: 'List node keys' },
  ],
  env: [
    { label: 'get', insertText: "get('')", kind: 'fn', detail: 'Read env variable' },
  ],
  Math: [
    { label: 'round', insertText: 'round()', kind: 'fn' },
    { label: 'floor', insertText: 'floor()', kind: 'fn' },
    { label: 'ceil', insertText: 'ceil()', kind: 'fn' },
    { label: 'abs', insertText: 'abs()', kind: 'fn' },
    { label: 'min', insertText: 'min()', kind: 'fn' },
    { label: 'max', insertText: 'max()', kind: 'fn' },
    { label: 'random', insertText: 'random()', kind: 'fn' },
    { label: 'pow', insertText: 'pow()', kind: 'fn' },
    { label: 'sqrt', insertText: 'sqrt()', kind: 'fn' },
    { label: 'PI', kind: 'prop' },
  ],
  JSON: [
    { label: 'parse', insertText: 'parse()', kind: 'fn', detail: 'Parse JSON string' },
    { label: 'stringify', insertText: 'stringify()', kind: 'fn', detail: 'Serialize to JSON' },
  ],
  console: [
    { label: 'log', insertText: 'log()', kind: 'fn' },
    { label: 'warn', insertText: 'warn()', kind: 'fn' },
    { label: 'error', insertText: 'error()', kind: 'fn' },
  ],
};

const JS_SNIPPETS: CompletionItem[] = [
  { label: 'msg', kind: 'var', detail: 'Incoming message' },
  { label: 'msg.payload', kind: 'prop', detail: 'Message payload' },
  { label: 'msg.topic', kind: 'prop', detail: 'Message topic' },
  { label: 'node', kind: 'var', detail: 'Node helper API' },
  { label: 'node.warn', insertText: 'node.warn()', kind: 'fn' },
  { label: 'node.error', insertText: 'node.error(err, msg)', kind: 'fn' },
  { label: 'node.status', insertText: "node.status({ fill: 'green', shape: 'dot', text: '' })", kind: 'fn' },
  { label: 'node.send', insertText: 'node.send(msg)', kind: 'fn' },
  { label: 'flow.get', insertText: "flow.get('')", kind: 'fn' },
  { label: 'flow.set', insertText: "flow.set('', value)", kind: 'fn' },
  { label: 'global.get', insertText: "global.get('')", kind: 'fn' },
  { label: 'global.set', insertText: "global.set('', value)", kind: 'fn' },
  { label: 'global.get("rtc")', insertText: "global.get('rtc')", kind: 'fn', detail: 'Live clock' },
  { label: 'global.get("system")', insertText: "global.get('system')", kind: 'fn', detail: 'System info' },
  { label: 'context.get', insertText: "context.get('')", kind: 'fn' },
  { label: 'context.set', insertText: "context.set('', value)", kind: 'fn' },
  { label: 'env.get', insertText: "env.get('')", kind: 'fn' },
  { label: 'return msg;', kind: 'kw', detail: 'Return message' },
  { label: 'const', kind: 'kw' },
  { label: 'let', kind: 'kw' },
  { label: 'function', kind: 'kw' },
  { label: 'async', kind: 'kw' },
  { label: 'await', kind: 'kw' },
  { label: 'if', kind: 'kw' },
  { label: 'else', kind: 'kw' },
  { label: 'for', kind: 'kw' },
  { label: 'while', kind: 'kw' },
  { label: 'switch', kind: 'kw' },
  { label: 'try', kind: 'kw' },
  { label: 'catch', kind: 'kw' },
  { label: 'JSON.parse', insertText: 'JSON.parse()', kind: 'fn' },
  { label: 'JSON.stringify', insertText: 'JSON.stringify()', kind: 'fn' },
  { label: 'Math.round', insertText: 'Math.round()', kind: 'fn' },
  { label: 'Date.now()', kind: 'fn' },
  { label: 'Array.isArray', insertText: 'Array.isArray()', kind: 'fn' },
  { label: 'Object.keys', insertText: 'Object.keys()', kind: 'fn' },
  { label: 'Object.entries', insertText: 'Object.entries()', kind: 'fn' },
  { label: 'parseInt', insertText: 'parseInt()', kind: 'fn' },
  { label: 'parseFloat', insertText: 'parseFloat()', kind: 'fn' },
  { label: 'setTimeout', insertText: 'setTimeout(() => {}, 1000)', kind: 'fn' },
  { label: 'console.log', insertText: 'console.log()', kind: 'fn' },
];

const PYTHON_SNIPPETS: CompletionItem[] = [
  { label: 'import json', kind: 'kw' },
  { label: 'import sys', kind: 'kw' },
  { label: 'import math', kind: 'kw' },
  { label: 'import time', kind: 'kw' },
  { label: 'def', kind: 'kw' },
  { label: 'return', kind: 'kw' },
  { label: 'print', insertText: 'print()', kind: 'fn' },
  { label: 'json.loads', insertText: 'json.loads()', kind: 'fn' },
  { label: 'json.dumps', insertText: 'json.dumps()', kind: 'fn' },
  { label: 'sys.stdin.read()', kind: 'fn' },
  { label: 'try', kind: 'kw' },
  { label: 'except', kind: 'kw' },
  { label: 'for', kind: 'kw' },
  { label: 'while', kind: 'kw' },
  { label: 'True', kind: 'kw' },
  { label: 'False', kind: 'kw' },
  { label: 'None', kind: 'kw' },
];

const POWERSHELL_SNIPPETS: CompletionItem[] = [
  { label: '$msg', kind: 'var' },
  { label: '$payload', kind: 'var' },
  { label: '$topic', kind: 'var' },
  { label: 'Write-Output', kind: 'fn' },
  { label: 'ConvertTo-Json', kind: 'fn' },
  { label: 'ConvertFrom-Json', kind: 'fn' },
  { label: 'Select-Object', kind: 'fn' },
  { label: 'Where-Object', kind: 'fn' },
  { label: 'ForEach-Object', kind: 'fn' },
  { label: 'Invoke-RestMethod', kind: 'fn' },
  { label: 'Get-Date', kind: 'fn' },
  { label: '$true', kind: 'kw' },
  { label: '$false', kind: 'kw' },
  { label: '$null', kind: 'kw' },
];

function normalizeLang(lang?: string): string {
  const l = (lang || 'javascript').toLowerCase().trim();
  if (['js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'node'].includes(l)) return 'javascript';
  if (['py', 'python3'].includes(l)) return 'python';
  if (['ps', 'ps1', 'pwsh', 'powershell'].includes(l)) return 'powershell';
  if (['sh', 'bash', 'zsh', 'shell'].includes(l)) return 'bash';
  if (['c#', 'cs', 'csharp'].includes(l)) return 'csharp';
  if (['c++', 'cpp', 'cc', 'cxx', 'h', 'hpp'].includes(l)) return 'cpp';
  if (['json', 'jsonc'].includes(l)) return 'json';
  if (['html', 'xml', 'mustache', 'hbs'].includes(l)) return 'markup';
  if (['yml', 'yaml'].includes(l)) return 'yaml';
  return l;
}

export function tokenizeCode(code: string, rawLang?: string): HighlightToken[] {
  const lang = normalizeLang(rawLang);
  const tokens: HighlightToken[] = [];
  const src = code || '';
  const n = src.length;
  let i = 0;

  const isIdentStart = (ch: string) => /[A-Za-z_$]/.test(ch);
  const isIdentChar = (ch: string) => /[A-Za-z0-9_$-]/.test(ch) && (lang === 'powershell' || ch !== '-');

  const usesHashComment =
    lang === 'python' || lang === 'bash' || lang === 'powershell' || lang === 'ruby' || lang === 'yaml' || lang === 'php';
  const usesSlashComment =
    lang !== 'python' && lang !== 'bash' && lang !== 'yaml' && lang !== 'markup';

  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];

    if (usesSlashComment && ch === '/' && next === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      tokens.push({ type: 'cmt', text: src.slice(i, stop) });
      i = stop;
      continue;
    }
    if (lang === 'powershell' && ch === '<' && next === '#') {
      const end = src.indexOf('#>', i + 2);
      const stop = end === -1 ? n : end + 2;
      tokens.push({ type: 'cmt', text: src.slice(i, stop) });
      i = stop;
      continue;
    }
    if (lang === 'markup' && src.startsWith('<!--', i)) {
      const end = src.indexOf('-->', i + 4);
      const stop = end === -1 ? n : end + 3;
      tokens.push({ type: 'cmt', text: src.slice(i, stop) });
      i = stop;
      continue;
    }
    if (usesSlashComment && ch === '/' && next === '/') {
      const end = src.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      tokens.push({ type: 'cmt', text: src.slice(i, stop) });
      i = stop;
      continue;
    }
    if (usesHashComment && ch === '#') {
      const end = src.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      tokens.push({ type: 'cmt', text: src.slice(i, stop) });
      i = stop;
      continue;
    }
    if ((lang === 'c' || lang === 'cpp') && ch === '#') {
      let j = i + 1;
      while (j < n && /[A-Za-z]/.test(src[j])) j++;
      tokens.push({ type: 'ctrl', text: src.slice(i, j) });
      i = j;
      continue;
    }
    if (lang === 'python' && (src.startsWith('"""', i) || src.startsWith("'''", i))) {
      const q = src.slice(i, i + 3);
      const end = src.indexOf(q, i + 3);
      const stop = end === -1 ? n : end + 3;
      tokens.push({ type: 'str', text: src.slice(i, stop) });
      i = stop;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\' && j + 1 < n) {
          j += 2;
          continue;
        }
        if (src[j] === quote) {
          j++;
          break;
        }
        if (quote !== '`' && src[j] === '\n') break;
        j++;
      }
      const lit = src.slice(i, j);
      if (lang === 'json' && quote === '"') {
        let k = j;
        while (k < n && (src[k] === ' ' || src[k] === '\t')) k++;
        if (src[k] === ':') {
          tokens.push({ type: 'key', text: lit });
          i = j;
          continue;
        }
      }
      tokens.push({ type: 'str', text: lit });
      i = j;
      continue;
    }
    if (lang === 'markup' && ch === '{' && next === '{') {
      const end = src.indexOf('}}', i + 2);
      const stop = end === -1 ? n : end + 2;
      tokens.push({ type: 'var', text: src.slice(i, stop) });
      i = stop;
      continue;
    }
    if (lang === 'markup' && ch === '<' && (next === '/' || /[A-Za-z!]/.test(next || ''))) {
      let j = i + 1;
      if (src[j] === '/') j++;
      while (j < n && /[A-Za-z0-9:_-]/.test(src[j])) j++;
      tokens.push({ type: 'tag', text: src.slice(i, j) });
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i;
      if (ch === '0' && (next === 'x' || next === 'X')) {
        j += 2;
        while (j < n && /[0-9A-Fa-f_]/.test(src[j])) j++;
      } else {
        while (j < n && /[0-9._]/.test(src[j])) j++;
        if ((src[j] === 'e' || src[j] === 'E') && /[0-9+-]/.test(src[j + 1] || '')) {
          j++;
          if (src[j] === '+' || src[j] === '-') j++;
          while (j < n && /[0-9]/.test(src[j])) j++;
        }
      }
      tokens.push({ type: 'num', text: src.slice(i, j) });
      i = j;
      continue;
    }
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < n && isIdentChar(src[j])) j++;
      const word = src.slice(i, j);
      let k = j;
      while (k < n && (src[k] === ' ' || src[k] === '\t')) k++;
      const isCall = src[k] === '(';
      const isObjKey = (lang === 'yaml' || lang === 'javascript') && src[k] === ':' && src[k + 1] !== ':';

      if (word.startsWith('$') && lang !== 'javascript') {
        tokens.push({ type: BUILTIN_TYPES.has(word) ? 'kw' : 'var', text: word });
      } else if (CTRL_WORDS.has(word) || (lang === 'powershell' && CTRL_WORDS.has(word.toLowerCase()))) {
        tokens.push({ type: 'ctrl', text: word });
      } else if (KW_WORDS.has(word) || (lang === 'powershell' && KW_WORDS.has(word.toLowerCase()))) {
        tokens.push({ type: 'kw', text: word });
      } else if (BUILTIN_TYPES.has(word)) {
        tokens.push({ type: 'type', text: word });
      } else if (isCall) {
        tokens.push({ type: 'fn', text: word });
      } else if (isObjKey) {
        tokens.push({ type: 'key', text: word });
      } else if (/^[A-Z][A-Za-z0-9_]+$/.test(word) && lang !== 'bash') {
        tokens.push({ type: 'type', text: word });
      } else {
        tokens.push({ type: 'plain', text: word });
      }
      i = j;
      continue;
    }

    let j = i + 1;
    while (
      j < n &&
      !isIdentStart(src[j]) &&
      !/[0-9"'`/<#]/.test(src[j]) &&
      !(lang === 'markup' && src[j] === '{')
    ) {
      j++;
    }
    tokens.push({ type: 'plain', text: src.slice(i, j) });
    i = j;
  }

  return tokens;
}

export function HighlightedCode({
  code,
  language,
  className = '',
}: {
  code: string;
  language?: string;
  className?: string;
}) {
  const tokens = useMemo(() => tokenizeCode(code, language), [code, language]);
  return (
    <code className={className}>
      {tokens.map((tok, idx) =>
        tok.type === 'plain' ? (
          tok.text
        ) : (
          <span key={idx} className={`wf-tok-${tok.type}`}>
            {tok.text}
          </span>
        ),
      )}
    </code>
  );
}

interface CodeEditorProps {
  value: string;
  onChange: (next: string) => void;
  language?: string;
  rows?: number;
  readOnly?: boolean;
  placeholder?: string;
  minHeightPx?: number;
}

interface SuggestState {
  items: CompletionItem[];
  activeIndex: number;
  replaceStart: number;
  replaceEnd: number;
  top: number;
  left: number;
}

export function CodeEditor({
  value,
  onChange,
  language = 'javascript',
  rows = 9,
  readOnly = false,
  placeholder = '',
  minHeightPx,
}: CodeEditorProps) {
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [suggest, setSuggest] = useState<SuggestState | null>(null);

  const lines = useMemo(() => {
    const count = Math.max(1, value.split('\n').length);
    return Array.from({ length: count }, (_, idx) => idx + 1);
  }, [value]);

  const heightPx = minHeightPx ?? Math.max(96, rows * 19 + 20);
  const lang = normalizeLang(language);

  const syncScroll = (target: HTMLTextAreaElement) => {
    if (preRef.current) {
      preRef.current.scrollTop = target.scrollTop;
      preRef.current.scrollLeft = target.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = target.scrollTop;
    }
  };

  const computeSuggestions = (text: string, caret: number, force = false) => {
    if (readOnly || lang === 'json' || lang === 'markup' || lang === 'yaml') {
      setSuggest(null);
      return;
    }
    const before = text.slice(0, caret);
    const memberMatch = before.match(/([A-Za-z_$][A-Za-z0-9_$]*)\.([A-Za-z0-9_$]*)$/);
    const wordMatch = before.match(/([A-Za-z_$][A-Za-z0-9_$-]*)$/);

    let items: CompletionItem[] = [];
    let replaceStart = caret;

    if (memberMatch && MEMBER_COMPLETIONS[memberMatch[1]]) {
      const prefix = memberMatch[2].toLowerCase();
      replaceStart = caret - memberMatch[2].length;
      items = MEMBER_COMPLETIONS[memberMatch[1]].filter((it) =>
        it.label.toLowerCase().startsWith(prefix),
      );
    } else if (wordMatch && (force || wordMatch[1].length >= 1)) {
      const prefix = wordMatch[1].toLowerCase();
      replaceStart = caret - wordMatch[1].length;
      const basePool =
        lang === 'python'
          ? PYTHON_SNIPPETS
          : lang === 'powershell'
          ? POWERSHELL_SNIPPETS
          : JS_SNIPPETS;

      const localIds = new Set<string>();
      const idMatches = text.match(/\b[A-Za-z_$][A-Za-z0-9_$]{2,}\b/g) || [];
      for (const id of idMatches) {
        if (id.toLowerCase() !== prefix) localIds.add(id);
      }

      const seen = new Set<string>();
      const combined: CompletionItem[] = [];
      for (const it of basePool) {
        if (it.label.toLowerCase().startsWith(prefix) && it.label.toLowerCase() !== prefix) {
          if (!seen.has(it.label)) {
            seen.add(it.label);
            combined.push(it);
          }
        }
      }
      for (const id of localIds) {
        if (id.toLowerCase().startsWith(prefix) && !seen.has(id)) {
          seen.add(id);
          combined.push({ label: id, kind: 'var', detail: 'local' });
        }
      }
      items = combined.slice(0, 10);
    } else if (force && lang === 'javascript') {
      items = JS_SNIPPETS.slice(0, 10);
    }

    if (items.length === 0) {
      setSuggest(null);
      return;
    }

    const el = textareaRef.current;
    const linesBefore = before.split('\n');
    const lineIdx = linesBefore.length - 1;
    const colIdx = linesBefore[lineIdx].length;
    const top = Math.max(8, (lineIdx + 1) * 19 + 10 - (el?.scrollTop || 0));
    const left = Math.min(240, Math.max(8, colIdx * 6.9 + 10 - (el?.scrollLeft || 0)));

    setSuggest({
      items,
      activeIndex: 0,
      replaceStart,
      replaceEnd: caret,
      top: Math.min(top, heightPx - 28),
      left,
    });
  };

  const applySuggestion = (item: CompletionItem) => {
    if (!suggest) return;
    const insert = item.insertText ?? item.label;
    const nextVal = value.slice(0, suggest.replaceStart) + insert + value.slice(suggest.replaceEnd);
    const nextCaret = suggest.replaceStart + insert.length;
    onChange(nextVal);
    setSuggest(null);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.selectionStart = el.selectionEnd = nextCaret;
      }
    });
  };

  const kindColor = (kind: CompletionItem['kind']) => {
    switch (kind) {
      case 'fn':
        return 'text-[#dcdcaa] border-[#dcdcaa]/40';
      case 'kw':
        return 'text-[#569cd6] border-[#569cd6]/40';
      case 'prop':
        return 'text-[#9cdcfe] border-[#9cdcfe]/40';
      default:
        return 'text-[#4ec9b0] border-[#4ec9b0]/40';
    }
  };

  return (
    <div
      className="wf-code-surface relative flex rounded-[2px] border overflow-hidden resize-y font-mono text-[11.5px] leading-[19px]"
      style={{ minHeight: `${heightPx}px`, height: `${heightPx}px` }}
    >
      {/* Line numbers gutter */}
      <div
        ref={gutterRef}
        aria-hidden="true"
        className="wf-code-gutter shrink-0 w-9 py-2.5 pr-2 text-right text-[10.5px] leading-[19px] border-r select-none overflow-hidden tabular-nums"
      >
        {lines.map((n) => (
          <div key={n}>{n}</div>
        ))}
      </div>

      {/* Layered syntax highlight + transparent editing textarea */}
      <div className="relative flex-1 min-w-0 overflow-hidden">
        <pre
          ref={preRef}
          aria-hidden="true"
          className="absolute inset-0 m-0 p-2.5 overflow-hidden whitespace-pre font-mono text-[11.5px] leading-[19px] pointer-events-none"
        >
          <HighlightedCode code={value ? `${value}\n` : ''} language={language} />
        </pre>

        <textarea
          ref={textareaRef}
          value={value}
          readOnly={readOnly}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          placeholder={placeholder}
          onBlur={() => setTimeout(() => setSuggest(null), 120)}
          onChange={(e) => {
            const next = e.target.value;
            const caret = e.target.selectionStart ?? next.length;
            onChange(next);
            computeSuggestions(next, caret, false);
          }}
          onScroll={(e) => {
            syncScroll(e.currentTarget);
            setSuggest(null);
          }}
          onKeyDown={(e) => {
            if (readOnly) return;

            if (suggest && suggest.items.length > 0) {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSuggest((prev) =>
                  prev ? { ...prev, activeIndex: (prev.activeIndex + 1) % prev.items.length } : null,
                );
                return;
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSuggest((prev) =>
                  prev
                    ? {
                        ...prev,
                        activeIndex: (prev.activeIndex - 1 + prev.items.length) % prev.items.length,
                      }
                    : null,
                );
                return;
              }
              if (e.key === 'Tab' || e.key === 'Enter') {
                e.preventDefault();
                applySuggestion(suggest.items[suggest.activeIndex]);
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                setSuggest(null);
                return;
              }
            }

            if ((e.ctrlKey || e.metaKey) && e.code === 'Space') {
              e.preventDefault();
              const el = e.currentTarget;
              computeSuggestions(el.value, el.selectionStart ?? el.value.length, true);
              return;
            }

            if (e.key === 'Tab') {
              e.preventDefault();
              const el = e.currentTarget;
              const start = el.selectionStart;
              const end = el.selectionEnd;
              const nextVal = el.value.slice(0, start) + '  ' + el.value.slice(end);
              onChange(nextVal);
              requestAnimationFrame(() => {
                el.selectionStart = el.selectionEnd = start + 2;
              });
            }
          }}
          className="relative z-10 w-full h-full m-0 p-2.5 bg-transparent text-transparent caret-[var(--wf-text)] selection:bg-[#264f78]/70 font-mono text-[11.5px] leading-[19px] whitespace-pre overflow-auto resize-none focus:outline-none wf-scroll"
        />

        {/* VS Code-style autocomplete popup */}
        {suggest && suggest.items.length > 0 && (
          <div
            role="listbox"
            style={{ top: `${suggest.top}px`, left: `${suggest.left}px` }}
            className="absolute z-30 min-w-[210px] max-w-[320px] max-h-[180px] overflow-y-auto wf-scroll rounded-[2px] border border-[var(--wf-border-strong)] bg-[#14171c] shadow-2xl py-0.5"
          >
            {suggest.items.map((item, idx) => (
              <button
                key={`${item.label}-${idx}`}
                type="button"
                role="option"
                aria-selected={idx === suggest.activeIndex}
                onMouseDown={(e) => {
                  e.preventDefault();
                  applySuggestion(item);
                }}
                className={`w-full px-2 py-1 flex items-center justify-between gap-3 text-left text-[11px] font-mono ${
                  idx === suggest.activeIndex
                    ? 'bg-[var(--wf-terminal)]/20 text-white'
                    : 'text-[#d4d4d4] hover:bg-white/5'
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`w-4 h-4 shrink-0 flex items-center justify-center rounded-[2px] border text-[9px] uppercase font-bold ${kindColor(
                      item.kind,
                    )}`}
                  >
                    {item.kind[0]}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {item.detail && (
                  <span className="text-[9.5px] text-[#858585] truncate shrink-0">{item.detail}</span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
