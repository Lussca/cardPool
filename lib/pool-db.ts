import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { hashPin } from './auth.ts';

export interface UserRecord {
  id: number;
  name: string;
  pinHash: string;
}

export interface CollectionRow {
  cardId: string;
  qty: number;
  updatedBy: string | null;
  updatedAt: string;
}

export interface HistoryRow {
  cardId: string;
  cardName: string;
  delta: number;
  qtyAfter: number;
  userName: string;
  at: string;
}

const POOL_DB = process.env.POOL_DB ?? resolve(process.cwd(), 'data', 'pool.db');

let cached: DatabaseSync | null = null;

function db(): DatabaseSync {
  if (cached) return cached;
  mkdirSync(dirname(POOL_DB), { recursive: true });
  const connection = new DatabaseSync(POOL_DB);
  connection.exec('PRAGMA journal_mode = WAL;');
  connection.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      name     TEXT NOT NULL UNIQUE,
      pin_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS collection (
      card_id   TEXT PRIMARY KEY,
      qty       INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT,
      updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS history (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      card_id   TEXT NOT NULL,
      card_name TEXT NOT NULL,
      delta     INTEGER NOT NULL,
      qty_after INTEGER NOT NULL,
      user_name TEXT NOT NULL,
      at        TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_history_at ON history(at DESC);
  `);
  seedUsers(connection);
  cached = connection;
  return connection;
}

/** Cria os dois usuários a partir de POOL_USERS="Nome:PIN,Nome:PIN". */
function seedUsers(connection: DatabaseSync): void {
  const count = (
    connection.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }
  ).n;
  if (count > 0) return;

  const raw = process.env.POOL_USERS ?? 'Jogador 1:1234,Jogador 2:5678';
  const insert = connection.prepare('INSERT OR IGNORE INTO users (name, pin_hash) VALUES (?, ?)');
  for (const part of raw.split(',')) {
    const [name, pin] = part.split(':').map((value) => value?.trim());
    if (!name || !pin) continue;
    insert.run(name, hashPin(pin));
  }
}

export function findUserByName(name: string): UserRecord | null {
  const row = db()
    .prepare('SELECT id, name, pin_hash FROM users WHERE lower(name) = lower(?)')
    .get(name.trim()) as { id: number; name: string; pin_hash: string } | undefined;
  return row ? { id: row.id, name: row.name, pinHash: row.pin_hash } : null;
}

export function listUsers(): Array<{ id: number; name: string }> {
  return db().prepare('SELECT id, name FROM users ORDER BY name').all() as Array<{
    id: number;
    name: string;
  }>;
}

export function getCollection(): CollectionRow[] {
  const rows = db()
    .prepare('SELECT card_id, qty, updated_by, updated_at FROM collection WHERE qty > 0')
    .all() as Array<{ card_id: string; qty: number; updated_by: string | null; updated_at: string | null }>;

  return rows.map((row) => ({
    cardId: row.card_id,
    qty: row.qty,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at ?? '',
  }));
}

export function getQuantities(): Map<string, number> {
  const rows = db().prepare('SELECT card_id, qty FROM collection WHERE qty > 0').all() as Array<{
    card_id: string;
    qty: number;
  }>;
  return new Map(rows.map((row) => [row.card_id, row.qty]));
}

export function adjust(
  cardId: string,
  cardName: string,
  delta: number,
  userName: string,
): number {
  const connection = db();
  const current = connection
    .prepare('SELECT qty FROM collection WHERE card_id = ?')
    .get(cardId) as { qty: number } | undefined;

  const before = current?.qty ?? 0;
  const qty = Math.max(0, Math.min(9999, before + delta));
  const now = new Date().toISOString();

  connection
    .prepare(
      `INSERT INTO collection (card_id, qty, updated_by, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(card_id) DO UPDATE SET
         qty = excluded.qty,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`,
    )
    .run(cardId, qty, userName, now);

  if (qty !== before) {
    connection
      .prepare(
        `INSERT INTO history (card_id, card_name, delta, qty_after, user_name, at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(cardId, cardName, qty - before, qty, userName, now);
  }

  return qty;
}

export function getHistory(limit = 30): HistoryRow[] {
  const rows = db()
    .prepare(
      `SELECT card_id, card_name, delta, qty_after, user_name, at
         FROM history ORDER BY id DESC LIMIT ?`,
    )
    .all(Math.min(Math.max(limit, 1), 100)) as Array<{
    card_id: string;
    card_name: string;
    delta: number;
    qty_after: number;
    user_name: string;
    at: string;
  }>;

  return rows.map((row) => ({
    cardId: row.card_id,
    cardName: row.card_name,
    delta: row.delta,
    qtyAfter: row.qty_after,
    userName: row.user_name,
    at: row.at,
  }));
}
