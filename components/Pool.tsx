'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type {
  PoolCardView,
  PoolResponse,
  PrintingItem,
  PrintingsResponse,
  SearchItem,
  SearchResponse,
} from '@/lib/types';

interface PoolProps {
  userName: string;
}

type Category = '' | 'pokemon' | 'trainer' | 'energy';

interface RowCard {
  id: string;
  name: string;
  namePt: string | null;
  setCode: string | null;
  localId: string | null;
  image: string | null;
  qty: number;
}

function money(value: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD' }).format(value);
}

function when(value: string): string {
  try {
    return new Date(value).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function year(value: string | null): string {
  return value ? value.slice(0, 4) : '';
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
        active
          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
          : 'border-neutral-700 bg-neutral-900 text-neutral-400 hover:border-neutral-600 hover:text-neutral-200'
      }`}
    >
      {children}
    </button>
  );
}

function CardImage({ src, className }: { src: string | null; className?: string }) {
  const [value, setValue] = useState<string | null>(src);

  useEffect(() => {
    setValue(src);
  }, [src]);

  if (!value) {
    return (
      <div
        className={`flex items-center justify-center overflow-hidden rounded bg-neutral-800 text-neutral-600 ${className ?? ''}`}
        aria-hidden="true"
      >
        <span className="text-base">🃏</span>
      </div>
    );
  }

  return (
    <div className={`overflow-hidden rounded bg-neutral-800 ${className ?? ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={value}
        alt=""
        loading="lazy"
        className="h-full w-full object-cover"
        onError={() =>
          setValue((current) =>
            current && current.endsWith('/low.webp')
              ? current.replace(/\/low\.webp$/, '/low.png')
              : null,
          )
        }
      />
    </div>
  );
}

function CardRow({
  card,
  busy,
  onAdjust,
  editions,
  onPick,
}: {
  card: RowCard;
  busy: boolean;
  onAdjust: (id: string, delta: number) => void;
  editions?: number;
  onPick?: () => void;
}) {
  const info = (
    <>
      <CardImage src={card.image} className="h-12 w-9 shrink-0" />

      <div className="min-w-0 flex-1 text-left">
        <p className="truncate text-xs text-neutral-200">{card.namePt ?? card.name}</p>
        <p className="truncate text-[10px] text-neutral-500">
          {card.setCode ?? '—'} {card.localId ?? ''}
        </p>
      </div>
    </>
  );

  return (
    <li className="flex items-center gap-2 rounded-lg px-1.5 py-1 transition hover:bg-neutral-800/60">
      {onPick ? (
        <button
          type="button"
          onClick={onPick}
          className="flex min-w-0 flex-1 items-center gap-2"
          title="Escolher edição"
        >
          {info}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2">{info}</div>
      )}

      {editions !== undefined && editions > 1 && onPick ? (
        <button
          type="button"
          onClick={onPick}
          className="shrink-0 rounded-full border border-neutral-700 px-2 py-0.5 text-[10px] text-neutral-400 transition hover:border-emerald-500/60 hover:text-emerald-300"
          title="Escolher entre as edições"
        >
          {editions} edições
        </button>
      ) : null}

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={busy || card.qty <= 0}
          onClick={() => onAdjust(card.id, -1)}
          className="h-6 w-6 rounded border border-neutral-700 text-xs text-neutral-300 transition hover:border-neutral-500 disabled:opacity-30"
          aria-label={`Remover 1 de ${card.name}`}
        >
          −
        </button>
        <span className="w-5 text-center text-xs font-semibold text-neutral-200">{card.qty}</span>
        <button
          type="button"
          disabled={busy}
          onClick={() => onAdjust(card.id, 1)}
          className="h-6 w-6 rounded border border-neutral-700 text-xs text-neutral-300 transition hover:border-neutral-500 disabled:opacity-30"
          aria-label={`Adicionar 1 de ${card.name}`}
        >
          +
        </button>
      </div>
    </li>
  );
}

function EditionPicker({
  title,
  printings,
  busy,
  onAdjust,
  onClose,
}: {
  title: string;
  printings: PrintingItem[];
  busy: Set<string>;
  onAdjust: (id: string, delta: number) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[85dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-neutral-800 bg-neutral-950 shadow-2xl sm:rounded-2xl"
        role="dialog"
        aria-modal="true"
        aria-label={`Edições de ${title}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-neutral-800 p-3">
          <div>
            <h2 className="text-sm font-semibold text-neutral-100">Escolher edição</h2>
            <p className="text-xs text-neutral-500">{title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-7 w-7 rounded border border-neutral-700 text-xs text-neutral-300 transition hover:border-neutral-500"
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
          {printings.length === 0 && (
            <p className="p-6 text-center text-xs text-neutral-500">Nenhuma edição encontrada.</p>
          )}

          {printings.map((printing) => {
            const isBusy = busy.has(printing.id);
            return (
              <div
                key={printing.id}
                className="flex items-center gap-3 rounded-lg border border-transparent px-2 py-1.5 transition hover:border-neutral-800 hover:bg-neutral-900/60"
              >
                <CardImage src={printing.image} className="h-16 w-12 shrink-0" />

                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-neutral-200">
                    {printing.setName ?? printing.setCode ?? 'Edição desconhecida'}
                  </p>
                  <p className="text-[10px] text-neutral-500">
                    {printing.setCode ?? '—'} {printing.localId ?? ''}
                    {printing.releaseDate ? ` · ${year(printing.releaseDate)}` : ''}
                    {printing.rarity ? ` · ${printing.rarity}` : ''}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    {printing.standard && (
                      <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] text-emerald-300">
                        Standard
                      </span>
                    )}
                    {printing.usd !== null && (
                      <span className="text-[10px] text-neutral-400">{money(printing.usd)}</span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={isBusy || printing.qty <= 0}
                    onClick={() => onAdjust(printing.id, -1)}
                    className="h-6 w-6 rounded border border-neutral-700 text-xs text-neutral-300 transition hover:border-neutral-500 disabled:opacity-30"
                    aria-label={`Remover 1 de ${printing.name} (${printing.setCode ?? ''})`}
                  >
                    −
                  </button>
                  <span className="w-5 text-center text-xs font-semibold text-neutral-200">
                    {printing.qty}
                  </span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onAdjust(printing.id, 1)}
                    className="h-6 w-6 rounded border border-neutral-700 text-xs text-neutral-300 transition hover:border-neutral-500 disabled:opacity-30"
                    aria-label={`Adicionar 1 de ${printing.name} (${printing.setCode ?? ''})`}
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <p className="border-t border-neutral-800 px-3 py-2 text-[10px] text-neutral-600">
          Cada edição é contada separadamente no pool.
        </p>
      </div>
    </div>
  );
}

export function Pool({ userName }: PoolProps) {
  const router = useRouter();
  const [pool, setPool] = useState<PoolResponse | null>(null);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<Category>('');
  const [results, setResults] = useState<SearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [standardOnly, setStandardOnly] = useState(false);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ title: string; printings: PrintingItem[] } | null>(null);
  const [pickerLoading, setPickerLoading] = useState(false);

  const redirectIfUnauthorized = useCallback(
    (status: number): boolean => {
      if (status === 401) {
        router.push('/login');
        return true;
      }
      return false;
    },
    [router],
  );

  const refreshPool = useCallback(async (): Promise<void> => {
    try {
      const response = await fetch('/api/pool');
      if (redirectIfUnauthorized(response.status)) return;
      if (!response.ok) return;
      setPool((await response.json()) as PoolResponse);
    } catch {
      // rede instável: mantém o último estado
    }
  }, [redirectIfUnauthorized]);

  useEffect(() => {
    void refreshPool();
    const timer = setInterval(() => void refreshPool(), 5000);
    return () => clearInterval(timer);
  }, [refreshPool]);

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);

    if (q.trim() === '' && category === '') {
      setResults([]);
      return;
    }

    searchTimer.current = setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({ limit: '40' });
        if (q.trim() !== '') params.set('q', q.trim());
        if (category !== '') params.set('category', category);
        if (standardOnly) params.set('standard', '1');
        const response = await fetch(`/api/search?${params.toString()}`);
        if (redirectIfUnauthorized(response.status)) return;
        if (!response.ok) return;
        setResults(((await response.json()) as SearchResponse).items);
      } catch {
        // ignora falha de rede
      } finally {
        setSearching(false);
      }
    }, 250);

    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [q, category, standardOnly, redirectIfUnauthorized]);

  const adjustCard = useCallback(
    async (cardId: string, delta: number): Promise<void> => {
      setBusy((current) => new Set(current).add(cardId));
      setError(null);
      try {
        const response = await fetch('/api/pool/adjust', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ cardId, delta }),
        });
        if (redirectIfUnauthorized(response.status)) return;
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          setError(data.error ?? 'Não foi possível atualizar.');
          return;
        }
        const data = (await response.json()) as { qty: number };
        setResults((current) =>
          current.map((item) => (item.id === cardId ? { ...item, qty: data.qty } : item)),
        );
        setPicker((current) =>
          current
            ? {
                ...current,
                printings: current.printings.map((printing) =>
                  printing.id === cardId ? { ...printing, qty: data.qty } : printing,
                ),
              }
            : null,
        );
        await refreshPool();
      } catch {
        setError('Falha de rede ao atualizar.');
      } finally {
        setBusy((current) => {
          const next = new Set(current);
          next.delete(cardId);
          return next;
        });
      }
    },
    [redirectIfUnauthorized, refreshPool],
  );

  const openPicker = useCallback(
    async (card: { name: string; namePt: string | null }): Promise<void> => {
      setPickerLoading(true);
      setError(null);
      try {
        const response = await fetch(`/api/printings?name=${encodeURIComponent(card.name)}`);
        if (redirectIfUnauthorized(response.status)) return;
        if (!response.ok) {
          setError('Não foi possível carregar as edições.');
          return;
        }
        const data = (await response.json()) as PrintingsResponse;
        setPicker({
          title: data.printings[0]?.namePt ?? card.namePt ?? card.name,
          printings: data.printings,
        });
      } catch {
        setError('Falha de rede ao carregar edições.');
      } finally {
        setPickerLoading(false);
      }
    },
    [redirectIfUnauthorized],
  );

  async function logout(): Promise<void> {
    await fetch('/api/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  const totals = pool?.totals;
  const searching_or_empty = q.trim() === '' && category === '';

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between border-b border-neutral-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-base">🃏</span>
          <h1 className="text-sm font-semibold text-neutral-100">
            Card<span className="text-emerald-400">Pool</span>{' '}
            <span className="font-normal text-neutral-500">· pool compartilhado</span>
          </h1>
        </div>
        <div className="flex items-center gap-3 text-[11px]">
          <span className="text-neutral-400">{userName}</span>
          <button
            type="button"
            onClick={logout}
            className="rounded-md border border-neutral-700 px-2 py-1 text-neutral-300 transition hover:border-neutral-500"
          >
            sair
          </button>
        </div>
      </header>

      <main className="grid min-h-0 flex-1 gap-3 overflow-y-auto p-3 lg:grid-cols-[1.1fr_1fr] lg:overflow-hidden">
        <section className="flex max-h-[75vh] min-h-0 flex-col overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900/40 lg:max-h-none">
          <div className="space-y-2 border-b border-neutral-800 p-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-neutral-200">Buscar cartas</h2>
              <span className="text-[10px] text-neutral-500">
                {pickerLoading ? 'carregando edições…' : searching ? 'buscando…' : ''}
              </span>
            </div>
            <input
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Ex.: Maca Noturna, Ultra Ball…"
              className="w-full rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 outline-none transition placeholder:text-neutral-600 focus:border-emerald-500"
            />
            <div className="flex flex-wrap gap-1">
              <Chip active={category === ''} onClick={() => setCategory('')}>
                Todas
              </Chip>
              <Chip active={category === 'pokemon'} onClick={() => setCategory('pokemon')}>
                Pokémon
              </Chip>
              <Chip active={category === 'trainer'} onClick={() => setCategory('trainer')}>
                Treinador
              </Chip>
              <Chip active={category === 'energy'} onClick={() => setCategory('energy')}>
                Energia
              </Chip>
              <span className="mx-1 w-px bg-neutral-800" />
              <Chip active={standardOnly} onClick={() => setStandardOnly((value) => !value)}>
                Só Standard
              </Chip>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {searching_or_empty ? (
              <p className="p-6 text-center text-xs text-neutral-500">
                Busque uma carta para adicionar ao pool.
              </p>
            ) : results.length === 0 && !searching ? (
              <p className="p-6 text-center text-xs text-neutral-500">Nenhuma carta encontrada.</p>
            ) : (
              <ul className="space-y-0.5">
                {results.map((card) => (
                  <CardRow
                    key={card.id}
                    card={card}
                    busy={busy.has(card.id)}
                    onAdjust={adjustCard}
                    editions={card.editions}
                    onPick={() => void openPicker(card)}
                  />
                ))}
              </ul>
            )}
          </div>
        </section>

        <aside className="flex min-h-0 flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-3">
              <p className="text-[10px] uppercase text-neutral-500">Cartas</p>
              <p className="text-lg font-semibold text-neutral-100">{totals?.cards ?? 0}</p>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-3">
              <p className="text-[10px] uppercase text-neutral-500">Distintas</p>
              <p className="text-lg font-semibold text-neutral-100">{totals?.distinct ?? 0}</p>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-3">
              <p className="text-[10px] uppercase text-neutral-500">Valor</p>
              <p className="text-lg font-semibold text-neutral-100">
                {money(totals?.usd ?? 0)}
              </p>
            </div>
          </div>

          {error && <p className="px-1 text-[11px] text-red-400">{error}</p>}

          <section className="flex max-h-[55vh] min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900/40">
            <div className="flex items-center justify-between border-b border-neutral-800 p-3">
              <h2 className="text-sm font-semibold text-neutral-200">Coleção compartilhada</h2>
              <span className="text-[10px] text-neutral-500">
                última atualização{' '}
                {pool?.cards[0]?.updatedAt ? when(pool.cards[0].updatedAt) : '—'}
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {pool && pool.cards.length === 0 && (
                <p className="p-6 text-center text-xs text-neutral-500">
                  A coleção está vazia — busque uma carta para começar.
                </p>
              )}
              <ul className="space-y-0.5">
                {pool?.cards.map((card: PoolCardView) => (
                  <CardRow
                    key={card.id}
                    card={card}
                    busy={busy.has(card.id)}
                    onAdjust={adjustCard}
                    onPick={() => void openPicker(card)}
                  />
                ))}
              </ul>
            </div>
          </section>

          <section className="max-h-[30vh] overflow-y-auto rounded-2xl border border-neutral-800 bg-neutral-900/40 p-3">
            <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
              Últimas alterações
            </h2>
            {pool && pool.history.length === 0 && (
              <p className="text-[11px] text-neutral-600">Nada por aqui ainda.</p>
            )}
            <ul className="space-y-1">
              {pool?.history.map((item, index) => (
                <li key={`${item.at}-${index}`} className="text-[11px] text-neutral-400">
                  <span className="text-neutral-300">{item.userName}</span>{' '}
                  <span className={item.delta > 0 ? 'text-emerald-400' : 'text-red-400'}>
                    {item.delta > 0 ? `+${item.delta}` : item.delta}
                  </span>{' '}
                  {item.cardName}{' '}
                  <span className="text-neutral-600">
                    ({item.qtyAfter}) · {when(item.at)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </main>

      {picker && (
        <EditionPicker
          title={picker.title}
          printings={picker.printings}
          busy={busy}
          onAdjust={adjustCard}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}
