'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [users, setUsers] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/users')
      .then((response) => response.json())
      .then((data: { users?: string[] }) => {
        const list = data.users ?? [];
        setUsers(list);
        if (list.length > 0) setName(list[0] ?? '');
      })
      .catch(() => setError('Não foi possível carregar os usuários.'));
  }, []);

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, pin }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? 'Falha no login.');
        return;
      }
      router.push('/');
      router.refresh();
    } catch {
      setError('Falha de rede. Tente de novo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm space-y-4 rounded-2xl border border-neutral-800 bg-neutral-900/60 p-6"
      >
        <div>
          <h1 className="text-lg font-semibold text-neutral-100">
            Card<span className="text-emerald-400">Pool</span>
          </h1>
          <p className="text-xs text-neutral-500">Pool compartilhado de cartas</p>
        </div>

        <div className="space-y-1">
          <label htmlFor="user" className="text-[11px] text-neutral-400">
            Quem está entrando?
          </label>
          <select
            id="user"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-emerald-500"
          >
            {users.length === 0 && <option value="">Carregando…</option>}
            {users.map((user) => (
              <option key={user} value={user}>
                {user}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="pin" className="text-[11px] text-neutral-400">
            PIN
          </label>
          <input
            id="pin"
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            autoComplete="current-password"
            className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-emerald-500"
            placeholder="••••"
          />
        </div>

        {error && <p className="text-xs text-red-400">{error}</p>}

        <button
          type="submit"
          disabled={busy || !name || !pin}
          className="w-full rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-neutral-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-neutral-800 disabled:text-neutral-600"
        >
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  );
}
