interface FilePickerType {
  description?: string;
  accept: Record<string, string[]>;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: FilePickerType[];
}

interface OpenFilePickerOptions {
  multiple?: boolean;
  types?: FilePickerType[];
}

interface FileSystemWritable {
  write: (data: string | Blob) => Promise<void>;
  close: () => Promise<void>;
}

interface FileSystemHandleLike {
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<FileSystemWritable>;
}

type WindowWithPickers = Window & {
  showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemHandleLike>;
  showOpenFilePicker?: (options?: OpenFilePickerOptions) => Promise<FileSystemHandleLike[]>;
};

export function sanitizeJsonFileName(raw: string, fallback = 'flows.json'): string {
  const cleaned = raw.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  const base = cleaned || fallback;
  return base.toLowerCase().endsWith('.json') ? base : `${base}.json`;
}

function triggerInputOpenDialog(): Promise<{ name: string; content: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';

    let settled = false;
    const finish = (result: { name: string; content: string } | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('focus', onFocus);
      input.remove();
      resolve(result);
    };

    const onFocus = () => {
      // Wait briefly so change event fires first when a file is chosen
      window.setTimeout(() => {
        if (!input.files || input.files.length === 0) finish(null);
      }, 300);
    };

    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) {
        finish(null);
        return;
      }
      try {
        const content = await file.text();
        finish({ name: file.name, content });
      } catch {
        finish(null);
      }
    });

    input.addEventListener('cancel', () => finish(null));
    window.addEventListener('focus', onFocus, { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

export async function openJsonFileDialog(): Promise<{ name: string; content: string } | null> {
  const w = window as WindowWithPickers;
  if (typeof w.showOpenFilePicker === 'function') {
    try {
      const handles = await w.showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: 'Node-RED Flow JSON',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      const handle = handles?.[0];
      if (!handle) return null;
      const file = await handle.getFile();
      return { name: file.name, content: await file.text() };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return null;
      // Fallback for embedded iframes or browsers denying File System Access API
    }
  }
  return triggerInputOpenDialog();
}

export async function saveJsonFileDialog(
  content: string,
  suggestedName: string,
): Promise<{ saved: boolean; method: 'picker' | 'download'; name: string }> {
  const safeName = sanitizeJsonFileName(suggestedName);
  const w = window as WindowWithPickers;

  if (typeof w.showSaveFilePicker === 'function') {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: safeName,
        types: [
          {
            description: 'Node-RED Flow JSON',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(content);
      await writable.close();
      return { saved: true, method: 'picker', name: handle.name || safeName };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        return { saved: false, method: 'picker', name: safeName };
      }
      // Fallback when running inside a sandboxed iframe or unsupported context
    }
  }

  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { saved: true, method: 'download', name: safeName };
}
