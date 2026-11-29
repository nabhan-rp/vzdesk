/**
 * Dedicated Vite Module Web Worker for VZ Desk `.vz*` Open Package v2 background
 * compression (ZIP DEFLATE/STORE + SHA-256) and decompression (ZIP inflate + SHA-256 + canonical hash).
 * Keeps the main React UI thread 100% responsive even on multi-megabyte `.vzdesign` / `.vzdoc` files.
 */
import type { DeskDocument, WorkspaceAssetItem } from '../types/desk';
import {
  buildVzNativePackage,
  parseVzEcosystemFile,
  type ParsedVzEcosystemFile,
  type VzFileFormatSpec,
  type VzPackageManifest,
} from './vzFileEcosystem';

export type VzWorkerRequest =
  | {
      id: string;
      op: 'parse';
      buffer: ArrayBuffer;
      fallbackFileName?: string;
    }
  | {
      id: string;
      op: 'build';
      doc: DeskDocument;
      extraAssets?: WorkspaceAssetItem[];
      skipAssetEmbedding?: boolean;
      bearerToken?: string;
    };

export type VzWorkerResponse =
  | {
      id: string;
      ok: true;
      op: 'parse';
      result: ParsedVzEcosystemFile;
    }
  | {
      id: string;
      ok: true;
      op: 'build';
      bytesBuffer: ArrayBuffer;
      fileName: string;
      format: VzFileFormatSpec;
      manifest: VzPackageManifest;
    }
  | {
      id: string;
      ok: false;
      error: string;
    };

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent<VzWorkerRequest>) => void) | null;
  postMessage: (msg: VzWorkerResponse, transfer?: Transferable[]) => void;
};

ctx.onmessage = async (ev: MessageEvent<VzWorkerRequest>) => {
  const msg = ev.data;
  try {
    if (msg.op === 'parse') {
      const bytes = new Uint8Array(msg.buffer);
      const result = await parseVzEcosystemFile(bytes, msg.fallbackFileName);
      const transfers: Transferable[] = [];
      if (result.kind === 'package') {
        for (const asset of result.restoredAssets) {
          if (asset.bytes.buffer instanceof ArrayBuffer) {
            transfers.push(asset.bytes.buffer);
          }
        }
      }
      ctx.postMessage({ id: msg.id, ok: true, op: 'parse', result }, transfers);
      return;
    }

    if (msg.op === 'build') {
      const built = await buildVzNativePackage(msg.doc, {
        extraAssets: msg.extraAssets,
        skipAssetEmbedding: msg.skipAssetEmbedding,
        bearerToken: msg.bearerToken,
      });
      const copy = new Uint8Array(built.bytes.byteLength);
      copy.set(built.bytes);
      ctx.postMessage(
        {
          id: msg.id,
          ok: true,
          op: 'build',
          bytesBuffer: copy.buffer,
          fileName: built.fileName,
          format: built.format,
          manifest: built.manifest,
        },
        [copy.buffer]
      );
      return;
    }
  } catch (err) {
    ctx.postMessage({
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal memproses berkas .vz* di latar belakang.',
    });
  }
};
