import { NextResponse } from 'next/server';
import { listUsers } from '@/lib/pool-db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({ users: (await listUsers()).map((user) => user.name) });
}
