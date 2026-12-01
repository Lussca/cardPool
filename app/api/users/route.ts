import { NextResponse } from 'next/server';
import { listUsers } from '@/lib/pool-db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET(): NextResponse {
  return NextResponse.json({ users: listUsers().map((user) => user.name) });
}
