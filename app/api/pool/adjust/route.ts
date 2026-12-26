import { NextResponse } from 'next/server';
import { getCardsByIds } from '@/lib/catalog';
import { getSessionUser } from '@/lib/auth';
import { adjust } from '@/lib/pool-db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

  let body: { cardId?: string; delta?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const cardId = (body.cardId ?? '').trim();
  const delta = Math.trunc(Number(body.delta));

  if (!cardId) {
    return NextResponse.json({ error: 'Carta inválida.' }, { status: 400 });
  }
  if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 999) {
    return NextResponse.json({ error: 'Quantidade inválida.' }, { status: 400 });
  }

  const card = getCardsByIds([cardId]).get(cardId);
  if (!card) {
    return NextResponse.json({ error: 'Carta não encontrada no catálogo.' }, { status: 404 });
  }

  const qty = await adjust(cardId, card.name, delta, user.name);
  return NextResponse.json({ qty, card: { ...card, qty } });
}
