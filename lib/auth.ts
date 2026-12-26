import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

export interface SessionUser {
  id: number;
  name: string;
}

const COOKIE = 'cardpool_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 dias

/** Hash de PIN: scrypt com sal aleatório, formato "sal:hash". */
export function hashPin(pin: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPin(pin: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = scryptSync(pin, salt, 32);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function secret(): string {
  const value = process.env.SESSION_SECRET?.trim();
  if (value) return value;
  // Sem SESSION_SECRET, deriva do token do Turso, que já é secreto e só existe no servidor.
  const token = process.env.TURSO_AUTH_TOKEN?.trim();
  if (token) return createHmac('sha256', token).update('cardpool-session').digest('hex');
  // O valor de desenvolvimento é público: com ele, qualquer um forjaria um login.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Configure SESSION_SECRET ou TURSO_AUTH_TOKEN antes de publicar.');
  }
  return 'cardpool-dev-secret-change-me';
}

function sign(value: string): string {
  return createHmac('sha256', secret()).update(value).digest('base64url');
}

export function createSessionValue(user: SessionUser): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: user.id, name: user.name, exp: Date.now() + MAX_AGE * 1000 }),
  ).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function readSessionValue(value: string | undefined): SessionUser | null {
  if (!value) return null;
  const [payload, signature] = value.split('.');
  if (!payload || !signature) return null;

  const expected = sign(payload);
  if (
    expected.length !== signature.length ||
    !timingSafeEqual(Buffer.from(expected), Buffer.from(signature))
  ) {
    return null;
  }

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: number;
      name?: string;
      exp?: number;
    };
    if (!data.uid || !data.name || !data.exp || data.exp < Date.now()) return null;
    return { id: data.uid, name: data.name };
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  return readSessionValue(store.get(COOKIE)?.value);
}

export function sessionCookie(user: SessionUser): {
  name: string;
  value: string;
  options: { httpOnly: true; sameSite: 'lax'; path: '/'; maxAge: number; secure: boolean };
} {
  return {
    name: COOKIE,
    value: createSessionValue(user),
    options: {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: MAX_AGE,
      secure: process.env.NODE_ENV === 'production',
    },
  };
}

export function clearSessionCookie(): {
  name: string;
  value: string;
  options: { httpOnly: true; sameSite: 'lax'; path: '/'; maxAge: number };
} {
  return {
    name: COOKIE,
    value: '',
    options: { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 },
  };
}
