import { NextResponse } from 'next/server';
import { listPrintings } from '@/lib/catalog';
import { getSessionUser } from '@/lib/auth';
import { getQuantities } from '@/lib/pool-db';
import type { PrintingsResponse } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Lista as edições (impressões) de uma carta, com a quantidade já no pool. */
export async function GET(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

  const name = (new URL(request.url).searchParams.get('name') ?? '').trim();
  if (!name) {
    return NextResponse.json({ error: 'Informe o nome da carta.' }, { status: 400 });
  }

  const quantities = await getQuantities();
  const payload: PrintingsResponse = {
    name,
    printings: listPrintings(name).map((card) => ({
      ...card,
      qty: quantities.get(card.id) ?? 0,
    })),
  };
  return NextResponse.json(payload);
}
