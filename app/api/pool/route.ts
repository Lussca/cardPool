import { NextResponse } from 'next/server';
import { getCardsByIds } from '@/lib/catalog';
import { getSessionUser } from '@/lib/auth';
import { getCollection, getHistory } from '@/lib/pool-db';
import type { PoolCardView, PoolResponse, PoolTotals } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

  const [rows, history] = await Promise.all([getCollection(), getHistory(30)]);
  const catalog = getCardsByIds(rows.map((row) => row.cardId));

  const cards: PoolCardView[] = [];
  for (const row of rows) {
    const card = catalog.get(row.cardId);
    if (!card) continue;
    cards.push({ ...card, qty: row.qty, updatedBy: row.updatedBy, updatedAt: row.updatedAt });
  }
  cards.sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));

  const totals: PoolTotals = { cards: 0, distinct: cards.length, usd: 0, eur: 0, withPrice: 0 };
  for (const card of cards) {
    totals.cards += card.qty;
    if (card.usd !== null) {
      totals.usd += card.usd * card.qty;
      totals.withPrice += card.qty;
    }
    if (card.eur !== null) totals.eur += card.eur * card.qty;
  }

  const payload: PoolResponse = {
    user: { name: user.name },
    cards,
    totals,
    history,
  };
  return NextResponse.json(payload);
}
