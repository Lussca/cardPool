import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE =
  process.env.DECKFORGE_DB ??
  'C:/Users/8154/source/repos/pokebot/packages/cards/data/pokebot.db';
const TARGET = process.env.CATALOG_DB ?? resolve(ROOT, 'data/catalog.db');

/**
 * Gera o catálogo somente-leitura do CardPool a partir do banco do DeckForge.
 * Campos: identificação, busca (EN/PT), imagem e preço mais barato por fonte.
 */
function main(): void {
  mkdirSync(dirname(TARGET), { recursive: true });
  rmSync(TARGET, { force: true });

  const source = new DatabaseSync(SOURCE, { readOnly: true });
  const target = new DatabaseSync(TARGET);

  target.exec(`
    CREATE TABLE cards (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      name_pt     TEXT,
      set_code    TEXT,
      set_name    TEXT,
      local_id    TEXT,
      category    TEXT NOT NULL,
      stage       TEXT,
      rarity      TEXT,
      image_base  TEXT,
      release_date TEXT,
      standard    INTEGER NOT NULL DEFAULT 0,
      usd         REAL,
      eur         REAL
    );
    CREATE INDEX idx_cards_name ON cards(name);
    CREATE INDEX idx_cards_name_pt ON cards(name_pt);
    CREATE INDEX idx_cards_category ON cards(category);
  `);

  const rows = source
    .prepare(
      `SELECT c.id, c.name, c.name_pt, c.set_code, c.set_name, c.local_id, c.category,
              c.stage, c.rarity, c.image_base, c.release_date, c.standard,
              (SELECT MIN(p.trend) FROM card_prices p
                WHERE p.card_id = c.id AND p.source = 'tcgplayer' AND p.trend IS NOT NULL) AS usd,
              (SELECT MIN(p.trend) FROM card_prices p
                WHERE p.card_id = c.id AND p.source = 'cardmarket' AND p.trend IS NOT NULL) AS eur
         FROM cards c`,
    )
    .all() as Array<Record<string, unknown>>;

  const insert = target.prepare(
    `INSERT INTO cards (id, name, name_pt, set_code, set_name, local_id, category, stage,
                        rarity, image_base, release_date, standard, usd, eur)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  target.exec('BEGIN');
  try {
    for (const row of rows) {
      insert.run(
        String(row['id']),
        String(row['name']),
        row['name_pt'] ? String(row['name_pt']) : null,
        row['set_code'] ? String(row['set_code']) : null,
        row['set_name'] ? String(row['set_name']) : null,
        row['local_id'] ? String(row['local_id']) : null,
        String(row['category']),
        row['stage'] ? String(row['stage']) : null,
        row['rarity'] ? String(row['rarity']) : null,
        row['image_base'] ? String(row['image_base']) : null,
        row['release_date'] ? String(row['release_date']) : null,
        Number(row['standard']) === 1 ? 1 : 0,
        row['usd'] === null ? null : Number(row['usd']),
        row['eur'] === null ? null : Number(row['eur']),
      );
    }
    target.exec('COMMIT');
  } catch (error) {
    target.exec('ROLLBACK');
    throw error;
  }

  source.close();
  const total = (target.prepare('SELECT COUNT(*) AS n FROM cards').get() as { n: number }).n;
  const withPt = (
    target.prepare('SELECT COUNT(*) AS n FROM cards WHERE name_pt IS NOT NULL').get() as {
      n: number;
    }
  ).n;
  target.close();

  console.log(`Catálogo gerado: ${total} cartas (${withPt} com nome PT) em ${TARGET}`);
}

main();
