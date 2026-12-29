export type MediaKind = 'auto' | 'image' | 'gif' | 'video' | 'audio' | 'svg' | 'pdf';

export const ACCEPTED_MEDIA_FILES =
  'image/*,video/*,audio/*,.gif,.svg,.webp,.avif,.bmp,.mp4,.webm,.ogv,.mov,.mp3,.wav,.ogg,.m4a,.pdf';

export function isSafeMediaUrl(raw?: string | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/')
  ) {
    return true;
  }
  return /^data:(image\/(png|jpeg|jpg|gif|webp|bmp|svg\+xml|x-icon|avif)|video\/(mp4|webm|ogg|quicktime)|audio\/(mpeg|wav|ogg|mp4)|application\/pdf);base64,/i.test(
    trimmed,
  );
}

export function detectMediaKind(
  url: string,
  hint: MediaKind = 'auto',
): Exclude<MediaKind, 'auto'> {
  if (hint && hint !== 'auto') return hint;
  const lower = (url || '').trim().toLowerCase();
  if (lower.startsWith('data:video/')) return 'video';
  if (lower.startsWith('data:audio/')) return 'audio';
  if (lower.startsWith('data:application/pdf')) return 'pdf';
  if (lower.startsWith('data:image/svg+xml')) return 'svg';
  if (lower.startsWith('data:image/gif')) return 'gif';
  if (lower.startsWith('data:image/')) return 'image';

  const cleanPath = lower.split('?')[0].split('#')[0];
  if (/\.(mp4|webm|ogv|mov)$/.test(cleanPath)) return 'video';
  if (/\.(mp3|wav|ogg|m4a)$/.test(cleanPath)) return 'audio';
  if (/\.pdf$/.test(cleanPath)) return 'pdf';
  if (/\.svg$/.test(cleanPath)) return 'svg';
  if (/\.gif$/.test(cleanPath)) return 'gif';
  return 'image';
}

export async function uploadMediaFile(
  file: File,
): Promise<{ name: string; url: string; mimeType: string; size: number }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file'));
    reader.readAsDataURL(file);
  });

  const res = await fetch('/api/media/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: file.name,
      dataUrl,
      mimeType: file.type || undefined,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data?.ok || !data?.file?.url) {
    throw new Error(data?.error || 'Failed to upload media file');
  }
  return data.file;
}
