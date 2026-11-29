/**
 * Background runner for `.vz*` compression & decompression.
 * Uses the dedicated Vite Module Web Worker (`vzPackage.worker.ts`) with Transferable ArrayBuffers
 * in browsers, and falls back gracefully to direct async execution in Node/test/restricted runtimes.
 */
import type { DeskDocument, WorkspaceAssetItem } from '../types/desk';
import {
  buildVzNativePackage,
  parseVzEcosystemFile,
  type ParsedVzEcosystemFile,
  type VzFileFormatSpec,
  type VzPackageManifest,
} from './vzFileEcosystem';
import type { VzWorkerRequest, VzWorkerResponse } from './vzPackage.worker';

let sharedWorker: Worker | null = null;
let workerFailed = false;
const pendingCalls = new Map<
  string,
  {
    resolve: (res: VzWorkerResponse) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();

function getOrCreateWorker(): Worker | null {
  if (workerFailed || typeof window === 'undefined' || typeof Worker === 'undefined') {
    return null;
  }
  if (sharedWorker) return sharedWorker;
  try {
    const worker = new Worker(new URL('./vzPackage.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (ev: MessageEvent<VzWorkerResponse>) => {
      const msg = ev.data;
      const entry = pendingCalls.get(msg.id);
      if (!entry) return;
      clearTimeout(entry.timer);
      pendingCalls.delete(msg.id);
      entry.resolve(msg);
    };
    worker.onerror = () => {
      workerFailed = true;
      for (const [id, entry] of Array.from(pendingCalls.entries())) {
        clearTimeout(entry.timer);
        pendingCalls.delete(id);
        entry.reject(new Error('Worker fallback'));
      }
      try {
        worker.terminate();
      } catch {
        // ignore
      }
      sharedWorker = null;
    };
    sharedWorker = worker;
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

function callWorker(
  payload: VzWorkerRequest,
  transfers: Transferable[] = [],
  timeoutMs = 20_000
): Promise<VzWorkerResponse> {
  const worker = getOrCreateWorker();
  if (!worker) {
    return Promise.reject(new Error('Worker unavailable'));
  }
  return new Promise<VzWorkerResponse>((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingCalls.delete(payload.id);
      reject(new Error('Worker timeout'));
    }, timeoutMs);
    pendingCalls.set(payload.id, { resolve, reject, timer });
    try {
      worker.postMessage(payload, transfers);
    } catch (err) {
      clearTimeout(timer);
      pendingCalls.delete(payload.id);
      reject(err instanceof Error ? err : new Error('Worker postMessage failed'));
    }
  });
}

export async function parseVzEcosystemFileInBackground(
  bytes: Uint8Array,
  fallbackFileName?: string
): Promise<ParsedVzEcosystemFile> {
  if (typeof window !== 'undefined' && typeof Worker !== 'undefined' && !workerFailed) {
    try {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const id = `parse_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const res = await callWorker(
        { id, op: 'parse', buffer: copy.buffer, fallbackFileName },
        [copy.buffer]
      );
      if (res.ok && res.op === 'parse') {
        return res.result;
      }
      if (!res.ok) {
        throw new Error(res.error);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      // Propagate genuine validation/integrity errors without re-parsing
      if (
        msg &&
        msg !== 'Worker unavailable' &&
        msg !== 'Worker fallback' &&
        msg !== 'Worker timeout' &&
        msg !== 'Worker postMessage failed'
      ) {
        throw err;
      }
    }
  }
  return parseVzEcosystemFile(bytes, fallbackFileName);
}

export async function buildVzNativePackageInBackground(
  doc: DeskDocument,
  options?: {
    extraAssets?: WorkspaceAssetItem[];
    skipAssetEmbedding?: boolean;
    bearerToken?: string;
  }
): Promise<{
  bytes: Uint8Array;
  fileName: string;
  format: VzFileFormatSpec;
  manifest: VzPackageManifest;
}> {
  if (typeof window !== 'undefined' && typeof Worker !== 'undefined' && !workerFailed) {
    try {
      const id = `build_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const res = await callWorker({
        id,
        op: 'build',
        doc,
        extraAssets: options?.extraAssets,
        skipAssetEmbedding: options?.skipAssetEmbedding,
        bearerToken: options?.bearerToken,
      });
      if (res.ok && res.op === 'build') {
        return {
          bytes: new Uint8Array(res.bytesBuffer),
          fileName: res.fileName,
          format: res.format,
          manifest: res.manifest,
        };
      }
      if (!res.ok) {
        throw new Error(res.error);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (
        msg &&
        msg !== 'Worker unavailable' &&
        msg !== 'Worker fallback' &&
        msg !== 'Worker timeout' &&
        msg !== 'Worker postMessage failed'
      ) {
        throw err;
      }
    }
  }
  return buildVzNativePackage(doc, options);
}
