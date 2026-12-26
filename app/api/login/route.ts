import { NextResponse } from 'next/server';
import { findUserByName } from '@/lib/pool-db';
import { sessionCookie, verifyPin } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  let body: { name?: string; pin?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const name = (body.name ?? '').trim();
  const pin = (body.pin ?? '').trim();
  if (!name || !pin) {
    return NextResponse.json({ error: 'Informe nome e PIN.' }, { status: 400 });
  }

  const user = await findUserByName(name);
  if (!user || !verifyPin(pin, user.pinHash)) {
    return NextResponse.json({ error: 'Nome ou PIN incorretos.' }, { status: 401 });
  }

  const cookie = sessionCookie({ id: user.id, name: user.name });
  const response = NextResponse.json({ ok: true, name: user.name });
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
