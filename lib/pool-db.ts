import { createClient, type Client } from '@libsql/client';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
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

/**
 * Na web: Turso (TURSO_DATABASE_URL + TURSO_AUTH_TOKEN).
 * No computador: arquivo SQLite local (data/pool.db), sem configurar nada.
 */
function connect(): Client {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  if (url) return createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN?.trim() });

  if (process.env.VERCEL) {
    throw new Error('Configure TURSO_DATABASE_URL e TURSO_AUTH_TOKEN: na Vercel o disco não guarda dados.');
  }
  const file = process.env.POOL_DB ?? resolve(process.cwd(), 'data', 'pool.db');
  mkdirSync(dirname(file), { recursive: true });
  return createClient({ url: pathToFileURL(file).href });
}

let ready: Promise<Client> | null = null;

function db(): Promise<Client> {
  ready ??= init().catch((error: unknown) => {
    ready = null; // tenta de novo na próxima requisição
    throw error;
  });
  return ready;
}

async function init(): Promise<Client> {
  const client = connect();
  await client.batch(
    [
      `CREATE TABLE IF NOT EXISTS users (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        name     TEXT NOT NULL UNIQUE,
        pin_hash TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS collection (
        card_id    TEXT PRIMARY KEY,
        qty        INTEGER NOT NULL DEFAULT 0,
        updated_by TEXT,
        updated_at TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS history (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        card_id   TEXT NOT NULL,
        card_name TEXT NOT NULL,
        delta     INTEGER NOT NULL,
        qty_after INTEGER NOT NULL,
        user_name TEXT NOT NULL,
        at        TEXT NOT NULL
      )`,
      'CREATE INDEX IF NOT EXISTS idx_history_at ON history(at DESC)',
    ],
    'write',
  );
  await seedUsers(client);
  return client;
}

/** Cria os usuários a partir de POOL_USERS="Nome:PIN,Nome:PIN". */
async function seedUsers(client: Client): Promise<void> {
  const count = await client.execute('SELECT COUNT(*) AS n FROM users');
  if (Number(count.rows[0]?.n ?? 0) > 0) return;

  // Aceita também POOL_USERS_2, POOL_USERS_3…, para cadastrar pessoas em campos separados.
  const configured = Object.keys(process.env)
    .filter((key) => /^POOL_USERS(_\d+)?$/.test(key))
    .sort()
    .map((key) => process.env[key]?.trim())
    .filter(Boolean)
    .join(',');
  if (!configured && process.env.NODE_ENV === 'production') {
    // Os PINs de teste são públicos (estão no repositório): nunca usar na web.
    throw new Error('Configure POOL_USERS="Nome:PIN,Nome:PIN" antes de publicar.');
  }

  const raw = configured || 'Jogador 1:1234,Jogador 2:5678';
  const inserts = raw.split(',').flatMap((part) => {
    const [name, pin] = part.split(':').map((value) => value?.trim());
    if (!name || !pin) return [];
    return [
      {
        sql: 'INSERT OR IGNORE INTO users (name, pin_hash) VALUES (?, ?)',
        args: [name, hashPin(pin)],
      },
    ];
  });
  if (inserts.length === 0) throw new Error('POOL_USERS inválido. Use "Nome:PIN,Nome:PIN".');
  await client.batch(inserts, 'write');
}

export async function findUserByName(name: string): Promise<UserRecord | null> {
  const { rows } = await (await db()).execute({
    sql: 'SELECT id, name, pin_hash FROM users WHERE lower(name) = lower(?)',
    args: [name.trim()],
  });
  const row = rows[0];
  return row
    ? { id: Number(row.id), name: String(row.name), pinHash: String(row.pin_hash) }
    : null;
}

export async function listUsers(): Promise<Array<{ id: number; name: string }>> {
  const { rows } = await (await db()).execute('SELECT id, name FROM users ORDER BY name');
  return rows.map((row) => ({ id: Number(row.id), name: String(row.name) }));
}

export async function getCollection(): Promise<CollectionRow[]> {
  const { rows } = await (await db()).execute(
    'SELECT card_id, qty, updated_by, updated_at FROM collection WHERE qty > 0',
  );
  return rows.map((row) => ({
    cardId: String(row.card_id),
    qty: Number(row.qty),
    updatedBy: row.updated_by === null ? null : String(row.updated_by),
    updatedAt: row.updated_at === null ? '' : String(row.updated_at),
  }));
}

export async function getQuantities(): Promise<Map<string, number>> {
  const { rows } = await (await db()).execute('SELECT card_id, qty FROM collection WHERE qty > 0');
  return new Map(rows.map((row) => [String(row.card_id), Number(row.qty)]));
}

export async function adjust(
  cardId: string,
  cardName: string,
  delta: number,
  userName: string,
): Promise<number> {
  const now = new Date().toISOString();
  // Transação: duas pessoas mexendo na mesma carta ao mesmo tempo não se sobrescrevem.
  const tx = await (await db()).transaction('write');
  try {
    const current = await tx.execute({
      sql: 'SELECT qty FROM collection WHERE card_id = ?',
      args: [cardId],
    });
    const before = Number(current.rows[0]?.qty ?? 0);
    const qty = Math.max(0, Math.min(9999, before + delta));

    await tx.execute({
      sql: `INSERT INTO collection (card_id, qty, updated_by, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(card_id) DO UPDATE SET
              qty = excluded.qty,
              updated_by = excluded.updated_by,
              updated_at = excluded.updated_at`,
      args: [cardId, qty, userName, now],
    });

    if (qty !== before) {
      await tx.execute({
        sql: `INSERT INTO history (card_id, card_name, delta, qty_after, user_name, at)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [cardId, cardName, qty - before, qty, userName, now],
      });
    }

    await tx.commit();
    return qty;
  } finally {
    tx.close();
  }
}

export async function getHistory(limit = 30): Promise<HistoryRow[]> {
  const { rows } = await (await db()).execute({
    sql: `SELECT card_id, card_name, delta, qty_after, user_name, at
            FROM history ORDER BY id DESC LIMIT ?`,
    args: [Math.min(Math.max(limit, 1), 100)],
  });
  return rows.map((row) => ({
    cardId: String(row.card_id),
    cardName: String(row.card_name),
    delta: Number(row.delta),
    qtyAfter: Number(row.qty_after),
    userName: String(row.user_name),
    at: String(row.at),
  }));
}
