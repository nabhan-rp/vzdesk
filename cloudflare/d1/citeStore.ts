import type { CitationItem, CitationStyle } from '../../src/types/desk';
import {
  cleanupLegacyMasterRows,
  getReadyReadTargets,
  getReadyServiceWriteDb,
  resolveServiceReadDbs,
} from './d1Router';
import type { DeskMultiD1Bindings } from './types';

export interface StoredCiteLibrary {
  id: string;
  ownerSub: string;
  ownerEmail: string;
  name: string;
  defaultStyle: CitationStyle;
  items: CitationItem[];
  createdAt: string;
  updatedAt: string;
}

export async function loadUserCiteLibrary(
  env: DeskMultiD1Bindings,
  ownerSub: string
): Promise<StoredCiteLibrary | null> {
  const candidates = await getReadyReadTargets(resolveServiceReadDbs(env, 'cite'));
  for (const target of candidates) {
    try {
      const row = await target.db
        .prepare(
          `SELECT id, owner_sub, owner_email, name, default_style, items_json, created_at, updated_at
           FROM cite_libraries
           WHERE owner_sub = ?
           ORDER BY updated_at DESC
           LIMIT 1`
        )
        .bind(ownerSub)
        .first<{
          id: string;
          owner_sub: string;
          owner_email: string;
          name: string;
          default_style: string;
          items_json: string;
          created_at: string;
          updated_at: string;
        }>();
      if (row) {
        let items: CitationItem[] = [];
        try {
          const parsed = JSON.parse(row.items_json) as unknown;
          if (Array.isArray(parsed)) items = parsed as CitationItem[];
        } catch {
          items = [];
        }
        return {
          id: row.id,
          ownerSub: row.owner_sub,
          ownerEmail: row.owner_email,
          name: row.name,
          defaultStyle: (row.default_style as CitationStyle) || 'apa7',
          items,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        };
      }
    } catch {
      // Try next fallback DB
    }
  }
  return null;
}

export async function saveUserCiteLibrary(
  env: DeskMultiD1Bindings,
  input: {
    ownerSub: string;
    ownerEmail: string;
    name?: string;
    defaultStyle?: CitationStyle;
    items: CitationItem[];
  }
): Promise<StoredCiteLibrary | null> {
  const target = await getReadyServiceWriteDb(env, 'cite');
  if (!target) return null;

  const now = new Date().toISOString();
  const id = `cite_${input.ownerSub.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}`;
  const name = (input.name || 'Pustaka Referensi Utama').trim().slice(0, 120);
  const defaultStyle: CitationStyle = input.defaultStyle || 'apa7';
  const safeItems = Array.isArray(input.items) ? input.items.slice(0, 500) : [];

  await target.db
    .prepare(
      `INSERT INTO cite_libraries (
        id, owner_sub, owner_email, name, default_style, items_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        owner_email = excluded.owner_email,
        name = excluded.name,
        default_style = excluded.default_style,
        items_json = excluded.items_json,
        updated_at = excluded.updated_at`
    )
    .bind(id, input.ownerSub, input.ownerEmail, name, defaultStyle, JSON.stringify(safeItems), now, now)
    .run();

  await cleanupLegacyMasterRows(env, target, [
    { sql: `DELETE FROM cite_libraries WHERE id = ?`, bindings: [id] },
  ]);

  return {
    id,
    ownerSub: input.ownerSub,
    ownerEmail: input.ownerEmail,
    name,
    defaultStyle,
    items: safeItems,
    createdAt: now,
    updatedAt: now,
  };
}
