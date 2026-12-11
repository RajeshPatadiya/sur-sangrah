import { Platform } from 'react-native';

const webWavUriCache = new Map<string, string>();

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

/**
 * Returns a playable audio URI for synthesized PCM WAV bytes on both Web and Native.
 * On Web, creates a cached Blob/Data URL so expo-file-system's native Directory/File API is never called.
 */
export function getOrCreateWavUri(
  folderName: string,
  fileName: string,
  synthesize: () => Uint8Array
): string {
  const cacheKey = `${folderName}/${fileName}`;

  if (Platform.OS === 'web') {
    const existing = webWavUriCache.get(cacheKey);
    if (existing) return existing;

    const bytes = synthesize();
    let uri: string;
    if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const arrayBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      uri = URL.createObjectURL(new Blob([arrayBuf], { type: 'audio/wav' }));
    } else {
      uri = `data:audio/wav;base64,${uint8ToBase64(bytes)}`;
    }
    webWavUriCache.set(cacheKey, uri);
    return uri;
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const dir = new Directory(Paths.cache, folderName);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  const wavFile = new File(dir, fileName);
  if (!wavFile.exists) {
    const bytes = synthesize();
    wavFile.create({ intermediates: true, overwrite: true });
    wavFile.writeSync(bytes);
  }
  return wavFile.uri;
}

export function localFileExists(uri: string | null | undefined): boolean {
  if (!uri) return false;
  if (Platform.OS === 'web') {
    return uri.startsWith('blob:') || uri.startsWith('data:') || uri.startsWith('http://') || uri.startsWith('https://');
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { File } = require('expo-file-system') as typeof import('expo-file-system');
    const f = new File(uri);
    if (!f.exists) return false;
    const sz = f.size;
    return sz === null || sz === undefined || sz > 0;
  } catch {
    return false;
  }
}

export function sanitizeStorageFileName(name: string): string {
  const clean = name.trim().replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_+/g, '_');
  return clean || `file_${Date.now()}`;
}

export async function copyPickedFileToAppStorage(
  folderName: string,
  targetFileName: string,
  sourceUri: string,
  knownSize?: number,
  mimeType = 'application/octet-stream'
): Promise<{ uri: string; size: number }> {
  const safeFile = sanitizeStorageFileName(targetFileName);
  if (Platform.OS === 'web') {
    if (sourceUri.startsWith('data:')) {
      return { uri: sourceUri, size: knownSize ?? sourceUri.length };
    }
    try {
      const res = await fetch(sourceUri);
      const buf = new Uint8Array(await res.arrayBuffer());
      const resolvedMime = res.headers.get('content-type') || mimeType;
      // Persist up to 18 MB as data URI so browser reloads & srcDoc PDF/audio viewers keep working
      if (buf.byteLength <= 18 * 1024 * 1024) {
        return {
          uri: `data:${resolvedMime};base64,${uint8ToBase64(buf)}`,
          size: knownSize ?? buf.byteLength,
        };
      }
      return { uri: sourceUri, size: knownSize ?? buf.byteLength };
    } catch {
      return { uri: sourceUri, size: knownSize ?? 0 };
    }
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const dir = new Directory(Paths.document, folderName);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  const dest = new File(dir, safeFile);
  let copiedSize = 0;
  try {
    if (dest.exists) dest.delete();
    await new File(sourceUri).copy(dest);
    copiedSize = dest.size ?? 0;
  } catch {
    copiedSize = 0;
  }
  if (!dest.exists || copiedSize === 0) {
    let bytes: Uint8Array;
    try {
      bytes = await new File(sourceUri).bytes();
    } catch {
      const resp = await fetch(sourceUri);
      bytes = new Uint8Array(await resp.arrayBuffer());
    }
    dest.create({ intermediates: true, overwrite: true });
    await dest.write(bytes);
    copiedSize = bytes.byteLength;
  }
  return { uri: dest.uri, size: knownSize ?? copiedSize };
}

export function deleteLocalFileIfExists(uri: string | null | undefined): void {
  if (!uri || Platform.OS === 'web') return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { File } = require('expo-file-system') as typeof import('expo-file-system');
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // Ignore missing file
  }
}

export async function saveDocumentFile(
  folderName: string,
  fileName: string,
  content: string | Uint8Array,
  mimeType = 'application/octet-stream'
): Promise<{ uri: string; sizeBytes: number }> {
  const sizeBytes =
    typeof content === 'string' ? new TextEncoder().encode(content).byteLength : content.byteLength;

  if (Platform.OS === 'web') {
    if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof document !== 'undefined') {
      const part: BlobPart =
        typeof content === 'string'
          ? content
          : (content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength) as ArrayBuffer);
      const blob = new Blob([part], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return { uri: url, sizeBytes };
    }
    return { uri: `data:${mimeType};base64,${typeof content === 'string' ? btoa(content) : uint8ToBase64(content)}`, sizeBytes };
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const dir = new Directory(Paths.document, folderName);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  const targetFile = new File(dir, fileName);
  targetFile.create({ intermediates: true, overwrite: true });
  await targetFile.write(content);
  return { uri: targetFile.uri, sizeBytes };
}

export async function readFileTextCrossPlatform(uri: string): Promise<string> {
  if (Platform.OS === 'web') {
    const res = await fetch(uri);
    return res.text();
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  return new File(uri).text();
}

export async function readFileBytesCrossPlatform(uri: string): Promise<Uint8Array> {
  if (Platform.OS === 'web') {
    const res = await fetch(uri);
    return new Uint8Array(await res.arrayBuffer());
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  return new File(uri).bytes();
}

export function getDocumentFileUri(folderName: string, fileName: string): string {
  if (Platform.OS === 'web') {
    return `${folderName}/${fileName}`;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const dir = new Directory(Paths.document, folderName);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return new File(dir, fileName).uri;
}

export async function copyTextToClipboardOrShare(text: string, title = 'Copy'): Promise<'copied' | 'shared'> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {
      // Fallback below
    }
  }
  const { Share } = await import('react-native');
  await Share.share({ title, message: text });
  return 'shared';
}
