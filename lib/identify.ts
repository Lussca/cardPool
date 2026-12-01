/**
 * Casamento entre o texto lido pelo OCR e os nomes do catálogo.
 * Funções puras (sem banco) para poder testar sem servidor.
 */

export interface NameEntry {
  name: string;
  namePt: string | null;
}

export interface NameCandidate {
  name: string;
  namePt: string | null;
  score: number;
}

/** Palavras de layout que nunca fazem parte do nome da carta. */
const STOPWORDS = new Set([
  'item',
  'trainer',
  'supporter',
  'stadium',
  'tool',
  'basic',
  'stage',
  'evolves',
  'from',
  'put',
  'onto',
  'during',
  'turn',
  'your',
  'pokemon',
  'hp',
  'the',
  'and',
  'for',
  'this',
  'card',
  'can',
  'all',
  'any',
  'may',
  'you',
]);

/** minúsculas, sem acentos, só letras/números separados por espaço. */
export function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(normalized: string): string[] {
  return normalized.split(' ').filter((word) => {
    if (!word || STOPWORDS.has(word)) return false;
    const letters = word.replace(/[^a-z]/g, '');
    return letters.length >= 3;
  });
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let previous = new Array<number>(b.length + 1);
  let current = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) previous[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    [previous, current] = [current, previous];
  }
  return previous[b.length];
}

export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const longest = Math.max(a.length, b.length);
  return 1 - editDistance(a, b) / longest;
}

/**
 * Score de 0 a 1 de uma linha lida pelo OCR contra um nome do catálogo.
 * Tolerante a ruído, acentos e erros de uma ou duas letras.
 */
export function scoreLine(rawLine: string, cardName: string): number {
  const line = normalize(rawLine);
  const target = normalize(cardName);
  if (!line || !target) return 0;
  if (line === target) return 1;

  const lineTokens = tokens(line);
  const targetTokens = tokens(target);
  if (targetTokens.length === 0) return similarity(line, target);

  // Quanto dos tokens do nome aparece (mesmo com erro de OCR) na linha?
  let matched = 0;
  for (const token of targetTokens) {
    let best = 0;
    for (const lineToken of lineTokens) {
      const value = similarity(token, lineToken);
      if (value > best) best = value;
    }
    if (best >= 0.8) matched += best;
  }
  const coverage = matched / targetTokens.length;

  let score: number;
  if (coverage >= 0.999) {
    // Todos os tokens do nome apareceram: quanto menos lixo, melhor.
    const ratio = targetTokens.length / Math.max(lineTokens.length, targetTokens.length);
    score = 0.7 + 0.25 * ratio;
    if (line.startsWith(target)) score += 0.05;
    if (lineTokens.length > targetTokens.length * 3) score -= 0.1;
  } else {
    score = 0.6 * coverage * similarity(line, target);
  }

  // Semelhança da frase inteira resgata nomes curtos com 1 erro.
  score = Math.max(score, similarity(line, target) * 0.95);
  // Só a igualdade exata chega a 1.0 (desempata "Charizard" vs "Charizard ex").
  score = Math.min(score, 0.97);
  return Math.max(0, Math.min(1, Number(score.toFixed(4))));
}

/** Melhores nomes para o conjunto de linhas lidas (uma entrada por nome). */
export function findCandidates(
  lines: readonly string[],
  entries: readonly NameEntry[],
  limit = 6,
): NameCandidate[] {
  const best = new Map<string, NameCandidate>();

  for (const rawLine of lines) {
    if (!rawLine || normalize(rawLine).length < 3) continue;
    for (const entry of entries) {
      const score = Math.max(
        scoreLine(rawLine, entry.name),
        entry.namePt ? scoreLine(rawLine, entry.namePt) : 0,
      );
      if (score < 0.55) continue;

      const current = best.get(entry.name);
      if (!current || score > current.score) {
        best.set(entry.name, { name: entry.name, namePt: entry.namePt, score });
      }
    }
  }

  return [...best.values()]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/**
 * Extrai o número da carta (o numerador de "196/198") de um texto de OCR.
 * Ignora anos e números colados em outros dígitos.
 */
export function parseCollectorNumber(text: string): string | null {
  if (!text) return null;

  const withSlash = text.match(/(?<!\d)(\d{1,3})\s*[/|]\s*\d{1,3}/);
  if (withSlash) return String(Number(withSlash[1]));

  const bare = text.match(/(?<![\d©])(\d{1,3})(?!\d)/);
  if (bare && Number(bare[1]) > 0) return String(Number(bare[1]));

  return null;
}

/** Compara o número lido com o local_id de uma impressão (só numéricos). */
export function printingMatchesNumber(localId: string | null, number: string | null): boolean {
  if (!localId || !number) return false;
  if (!/^\d+$/.test(localId)) return false;
  return String(Number(localId)) === String(Number(number));
}
