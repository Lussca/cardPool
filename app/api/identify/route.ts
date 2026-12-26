import { NextResponse } from 'next/server';
import { listNameEntries, listPrintings } from '@/lib/catalog';
import { getSessionUser } from '@/lib/auth';
import { getQuantities } from '@/lib/pool-db';
import {
  findCandidates,
  parseCollectorNumber,
  printingMatchesNumber,
} from '@/lib/identify';
import type { IdentifyCandidate, IdentifyResponse } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Recebe as linhas lidas pelo OCR e devolve as cartas candidatas do catálogo. */
export async function POST(request: Request): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

  let body: { lines?: unknown; numberText?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const lines = Array.isArray(body.lines)
    ? body.lines
        .filter((line): line is string => typeof line === 'string')
        .map((line) => line.trim().slice(0, 120))
        .filter((line) => line.length > 0)
        .slice(0, 30)
    : [];

  if (lines.length === 0) {
    return NextResponse.json({ lines: [], number: null, candidates: [] } satisfies IdentifyResponse);
  }

  const numberText = typeof body.numberText === 'string' ? body.numberText.slice(0, 200) : '';
  const number = parseCollectorNumber(numberText) ?? parseCollectorNumber(lines.join(' '));

  const quantities = await getQuantities();
  const candidates: IdentifyCandidate[] = findCandidates(lines, listNameEntries()).map(
    (candidate) => {
      const all = listPrintings(candidate.name);
      const matching = number
        ? all.filter((printing) => printingMatchesNumber(printing.localId, number))
        : [];
      const printings = matching.length > 0 ? matching : all;

      return {
        name: candidate.name,
        namePt: candidate.namePt,
        score: candidate.score,
        numberMatched: matching.length > 0,
        printings: printings.map((printing) => ({
          ...printing,
          qty: quantities.get(printing.id) ?? 0,
        })),
      };
    },
  );

  const payload: IdentifyResponse = { lines, number, candidates };
  return NextResponse.json(payload);
}
