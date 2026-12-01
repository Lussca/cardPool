import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import type { NameEntry } from './identify.ts';

export interface CatalogCard {
  id: string;
  name: string;
  namePt: string | null;
  setCode: string | null;
  setName: string | null;
  localId: string | null;
  category: 'pokemon' | 'trainer' | 'energy';
  stage: string | null;
  rarity: string | null;
  image: string | null;
  releaseDate: string | null;
  standard: boolean;
  usd: number | null;
  eur: number | null;
}

const CATALOG_DB = process.env.CATALOG_DB ?? resolve(process.cwd(), 'data', 'catalog.db');

let cached: DatabaseSync | null = null;

function db(): DatabaseSync {
  if (!cached) cached = new DatabaseSync(CATALOG_DB, { readOnly: true });
  return cached;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function mapCard(row: Record<string, unknown>): CatalogCard {
  const base = row['image_base'] ? String(row['image_base']) : null;
  return {
    id: String(row['id']),
    name: String(row['name']),
    namePt: row['name_pt'] ? String(row['name_pt']) : null,
    setCode: row['set_code'] ? String(row['set_code']) : null,
    setName: row['set_name'] ? String(row['set_name']) : null,
    localId: row['local_id'] ? String(row['local_id']) : null,
    category: String(row['category']) as CatalogCard['category'],
    stage: row['stage'] ? String(row['stage']) : null,
    rarity: row['rarity'] ? String(row['rarity']) : null,
    image: base ? `${base}/low.webp` : null,
    releaseDate: row['release_date'] ? String(row['release_date']) : null,
    standard: Number(row['standard']) === 1,
    usd: row['usd'] === null ? null : Number(row['usd']),
    eur: row['eur'] === null ? null : Number(row['eur']),
  };
}

export interface SearchFilters {
  q?: string;
  category?: 'pokemon' | 'trainer' | 'energy';
  standardOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface SearchCard extends CatalogCard {
  editions: number;
}export function searchCards(filters: SearchFilters): { items: SearchCard[]; total: number } {
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (filters.q && filters.q.trim() !== '') {
    clauses.push("(c.name LIKE ? ESCAPE '\\' OR c.name_pt LIKE ? ESCAPE '\\')");
    const pattern = `%${escapeLike(filters.q.trim())}%`;
    params.push(pattern, pattern);
  }
  if (filters.category) {
    clauses.push('c.category = ?');
    params.push(filters.category);
  }
  if (filters.standardOnly === true) clauses.push('c.standard = 1');

  const where = clauses.length > 0 ? clauses.join(' AND ') : '1 = 1';
  const limit = Math.min(Math.max(filters.limit ?? 30, 1), 60);
  const offset = Math.max(filters.offset ?? 0, 0);

  const total = (
    db().prepare(`SELECT COUNT(DISTINCT c.name) AS n FROM cards c WHERE ${where}`).get(...params) as {
      n: number;
    }
  ).n;

  const rows = db()
    .prepare(
      `WITH filtered AS (
         SELECT c.*,
                ROW_NUMBER() OVER (
                  PARTITION BY c.name
                  ORDER BY c.release_date DESC NULLS LAST, c.standard DESC, c.set_code DESC
                ) AS rn,
                COUNT(*) OVER (PARTITION BY c.name) AS edition_count
           FROM cards c
          WHERE ${where}
       )
       SELECT * FROM filtered WHERE rn = 1 ORDER BY name LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Array<Record<string, unknown>>;

  return {
    items: rows.map((row) => ({
      ...mapCard(row),
      editions: Number(row['edition_count'] ?? 1),
    })),
    total: Number(total),
  };
}

/** Todas as impressões (edições) de uma carta, da mais recente para a mais antiga. */
export function listPrintings(name: string): CatalogCard[] {
  const rows = db()
    .prepare(
      `SELECT * FROM cards
        WHERE lower(name) = lower(?)
        ORDER BY release_date DESC NULLS LAST, standard DESC, set_code DESC, local_id DESC`,
    )
    .all(name.trim()) as Array<Record<string, unknown>>;
  return rows.map(mapCard);
}

let namesCache: NameEntry[] | null = null;

/** Todos os nomes distintos do catálogo (para o matching do OCR). */
export function listNameEntries(): NameEntry[] {
  if (namesCache) return namesCache;
  const rows = db()
    .prepare(
      `SELECT name, MAX(name_pt) AS name_pt
         FROM cards
        GROUP BY name
        ORDER BY name`,
    )
    .all() as Array<{ name: string; name_pt: string | null }>;
  namesCache = rows.map((row) => ({ name: row.name, namePt: row.name_pt }));
  return namesCache;
}

export function getCardsByIds(ids: readonly string[]): Map<string, CatalogCard> {
  if (ids.length === 0) return new Map();
  const placeholders = ids.map(() => '?').join(',');
  const rows = db()
    .prepare(`SELECT * FROM cards WHERE id IN (${placeholders})`)
    .all(...ids) as Array<Record<string, unknown>>;
  return new Map(rows.map((row) => [String(row['id']), mapCard(row)]));
}
