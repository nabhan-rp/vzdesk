import type { DeskDocType, ExportCategory, UnifiedLogDomain } from '../types/desk';
import { registerTemporaryObjectUrl, revokeTemporaryObjectUrl } from './memoryManager';

export interface DownloadObserverEvent {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  category?: ExportCategory;
  sourceFeature?: UnifiedLogDomain;
  docId?: string;
  docTitle?: string;
  docType?: DeskDocType;
  recordCount?: number;
  summaryNote?: string;
  suppressObserver?: boolean;
}

export type DownloadObserverMeta = Omit<
  DownloadObserverEvent,
  'fileName' | 'mimeType' | 'sizeBytes'
>;

type DownloadObserverListener = (event: DownloadObserverEvent) => void;
const downloadObservers = new Set<DownloadObserverListener>();

/**
 * Subscribe to all file downloads across the 17-app VZ Desk suite.
 * Returns an unsubscribe function.
 */
export function registerDownloadObserver(listener: DownloadObserverListener): () => void {
  downloadObservers.add(listener);
  return () => {
    downloadObservers.delete(listener);
  };
}

function emitDownloadObserved(event: DownloadObserverEvent): void {
  if (event.suppressObserver) return;
  for (const listener of downloadObservers) {
    try {
      listener(event);
    } catch {
      // Never block file download due to telemetry/logging observer failure
    }
  }
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8',
  meta?: DownloadObserverMeta
) {
  const blob = new Blob([content], { type: mimeType });
  downloadBlobFile(filename, blob, mimeType, meta);
}

export function downloadBlobFile(
  filename: string,
  data: Blob | Uint8Array | ArrayBuffer,
  mimeType = 'application/octet-stream',
  meta?: DownloadObserverMeta
) {
  let blob: Blob;
  if (data instanceof Blob) {
    blob = data;
  } else if (data instanceof Uint8Array) {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    blob = new Blob([copy.buffer], { type: mimeType });
  } else {
    blob = new Blob([data], { type: mimeType });
  }
  const url = registerTemporaryObjectUrl(URL.createObjectURL(blob));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Longer revocation delay prevents Safari/iOS and slower mobile downloads from aborting mid-save
  setTimeout(() => revokeTemporaryObjectUrl(url), 10_000);

  emitDownloadObserved({
    fileName: filename,
    mimeType: blob.type || mimeType,
    sizeBytes: blob.size,
    ...meta,
  });
}

export function downloadBinaryFile(
  filename: string,
  data: Blob | Uint8Array | ArrayBuffer,
  mimeType = 'application/octet-stream',
  meta?: DownloadObserverMeta
) {
  downloadBlobFile(filename, data, mimeType, meta);
}

export function slugifyFilename(title: string, ext: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'vz-desk-file'}.${ext.replace(/^\./, '')}`;
}

export function rasterizeSvgToPngBlob(
  svgMarkup: string,
  width = 1520,
  height = 840
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = registerTemporaryObjectUrl(URL.createObjectURL(svgBlob));
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      try {
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          canvas.width = 0;
          canvas.height = 0;
          revokeTemporaryObjectUrl(url);
          reject(new Error('Canvas 2D context unavailable'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (pngBlob) => {
            // Release offscreen canvas GPU/RAM backing store immediately after encoding
            canvas.width = 0;
            canvas.height = 0;
            revokeTemporaryObjectUrl(url);
            if (pngBlob) resolve(pngBlob);
            else reject(new Error('Failed to encode PNG blob'));
          },
          'image/png',
          0.95
        );
      } catch (err) {
        canvas.width = 0;
        canvas.height = 0;
        revokeTemporaryObjectUrl(url);
        reject(err);
      }
    };
    img.onerror = (err) => {
      revokeTemporaryObjectUrl(url);
      reject(err);
    };
    img.src = url;
  });
}

