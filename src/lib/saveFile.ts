/**
 * Saves a file the user exported (CSV, Excel, ZIP, YAML).
 *  - Browser: the usual download (Downloads folder, or wherever the user picks).
 *  - Mobile app (Capacitor): a WebView cannot download, so the file is written to the app's
 *    cache and the phone's share sheet opens, from where it can be saved to Files/Drive or sent.
 */
import { Capacitor } from '@capacitor/core';

export type FileData = Blob | Uint8Array | ArrayBuffer | string;

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

function toBlob(data: FileData, type: string): Blob {
  return data instanceof Blob ? data : new Blob([data as BlobPart], { type });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file'));
    reader.readAsDataURL(blob);
  });
}

/** A file name the phone's file system accepts. */
export function safeFileName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim();
  return cleaned || 'export';
}

function browserDownload(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function saveFile(data: FileData, name: string, type = 'application/octet-stream'): Promise<void> {
  const blob = toBlob(data, type);
  if (!isNativeApp()) {
    browserDownload(blob, name);
    return;
  }
  // Loaded only in the app, so the web bundle does not need them at start-up.
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  const path = safeFileName(name);
  const { uri } = await Filesystem.writeFile({ path, data: await blobToBase64(blob), directory: Directory.Cache, recursive: true });
  try {
    await Share.share({ title: path, files: [uri], dialogTitle: `Save or send ${path}` });
  } catch (e) {
    // Closing the share sheet without choosing an app is not an error.
    if (!/cancel/i.test(String((e as Error)?.message ?? e))) throw e;
  }
}

/** Downloads a URL (e.g. a signed storage link) and saves it like any other export. */
export async function saveUrl(url: string, name: string): Promise<void> {
  if (!isNativeApp()) {
    window.location.assign(url);
    return;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  await saveFile(await res.blob(), name, res.headers.get('content-type') ?? undefined);
}
