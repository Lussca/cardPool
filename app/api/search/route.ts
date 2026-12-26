import { NextResponse } from 'next/server';
import { searchCards } from '@/lib/catalog';
import { getSessionUser } from '@/lib/auth';
import { getQuantities } from '@/lib/pool-db';
import type { SearchResponse } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

  const url = new URL(request.url);
  const categoryParam = url.searchParams.get('category');

  const { items, total } = searchCards({
    q: url.searchParams.get('q') ?? undefined,
    category:
      categoryParam === 'pokemon' || categoryParam === 'trainer' || categoryParam === 'energy'
        ? categoryParam
        : undefined,
    standardOnly: url.searchParams.get('standard') === '1',
    limit: Number(url.searchParams.get('limit') ?? 30),
    offset: Number(url.searchParams.get('offset') ?? 0),
  });

  const quantities = await getQuantities();
  const payload: SearchResponse = {
    items: items.map((card) => ({ ...card, qty: quantities.get(card.id) ?? 0 })),
    total,
  };
  return NextResponse.json(payload);
}
