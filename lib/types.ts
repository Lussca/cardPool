import type { CatalogCard } from './catalog';
import type { HistoryRow } from './pool-db';

export interface PoolCardView extends CatalogCard {
  qty: number;
  updatedBy: string | null;
  updatedAt: string;
}

export interface PoolTotals {
  cards: number;
  distinct: number;
  usd: number;
  eur: number;
  withPrice: number;
}

export interface PoolResponse {
  user: { name: string };
  cards: PoolCardView[];
  totals: PoolTotals;
  history: HistoryRow[];
}

export interface SearchItem extends CatalogCard {
  qty: number;
  editions: number;
}

export interface SearchResponse {
  items: SearchItem[];
  total: number;
}

export interface PrintingItem extends CatalogCard {
  qty: number;
}

export interface PrintingsResponse {
  name: string;
  printings: PrintingItem[];
}

export interface IdentifyCandidate {
  name: string;
  namePt: string | null;
  score: number;
  numberMatched: boolean;
  printings: PrintingItem[];
}

export interface IdentifyResponse {
  lines: string[];
  number: string | null;
  candidates: IdentifyCandidate[];
}
