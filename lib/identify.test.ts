import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  findCandidates,
  normalize,
  parseCollectorNumber,
  printingMatchesNumber,
  scoreLine,
} from './identify.ts';

const entries = [
  { name: 'Ultra Ball', namePt: 'Ultra Bola' },
  { name: 'Night Stretcher', namePt: 'Maca Noturna' },
  { name: 'Rescue Stretcher', namePt: 'Maca de Resgate' },
  { name: 'Charizard', namePt: 'Charizard' },
  { name: 'Charmeleon', namePt: 'Charmeleon' },
  { name: 'Charizard ex', namePt: 'Charizard ex' },
  { name: 'Iono', namePt: 'Iono' },
  { name: 'Professor’s Research', namePt: 'Pesquisa do Professor' },
];

test('normalize remove acentos e pontuação', () => {
  assert.equal(normalize('Maca Noturna'), 'maca noturna');
  assert.equal(normalize('Professor’s Research'), 'professor s research');
  assert.equal(normalize('  POKÉMON  '), 'pokemon');
});

test('scoreLine com nome exato', () => {
  assert.equal(scoreLine('Ultra Ball', 'Ultra Ball'), 1);
  assert.equal(scoreLine('ultra ball', 'Ultra Ball'), 1);
});

test('scoreLine tolera erro de OCR', () => {
  assert.ok(scoreLine('Ultra Bal1', 'Ultra Ball') > 0.7);
  assert.ok(scoreLine('Rescue Stretcher', 'Rescue Stretcher') > 0.9);
});

test('nome sujo do OCR ainda encontra a carta', () => {
  const lines = ['LEANER 4', 'Ultra Ball', ": ‘eo ‘ha dE Mm"];
  const candidates = findCandidates(lines, entries);
  assert.equal(candidates[0]?.name, 'Ultra Ball');
  assert.ok((candidates[0]?.score ?? 0) >= 0.9);
});

test('escolhe Charizard e não Charmeleon no texto de evolução', () => {
  const lines = ['STAGE 5 Evolves from Chameleon Put Charizard o', 'las» Charizard 12C'];
  const candidates = findCandidates(lines, entries);
  assert.equal(candidates[0]?.name, 'Charizard');
});

test('nome em português encontra a carta', () => {
  const candidates = findCandidates(['Maca Noturna'], entries);
  assert.equal(candidates[0]?.name, 'Night Stretcher');
  assert.equal(candidates[0]?.namePt, 'Maca Noturna');
});

test('Charizard ex tem prioridade quando o texto diz ex', () => {
  const candidates = findCandidates(['Charizard EX'], entries);
  assert.equal(candidates[0]?.name, 'Charizard ex');
});

test('parseCollectorNumber lê o numerador', () => {
  assert.equal(parseCollectorNumber('196/198'), '196');
  assert.equal(parseCollectorNumber('G SVI EN 165/147'), '165');
  assert.equal(parseCollectorNumber('©2024 Pokémon'), null);
  assert.equal(parseCollectorNumber('número 091'), '91');
  assert.equal(parseCollectorNumber(''), null);
});

test('printingMatchesNumber ignora zeros à esquerda', () => {
  assert.equal(printingMatchesNumber('091', '91'), true);
  assert.equal(printingMatchesNumber('91', '091'), true);
  assert.equal(printingMatchesNumber('TG01', '1'), false);
  assert.equal(printingMatchesNumber(null, '1'), false);
});
