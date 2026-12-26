/**
 * Sessão de treino de ouvido (etapa 5d). Puro: escolhe o próximo item e guarda o que foi
 * confundido. Item é um texto curto ("b3", "7", "9m"); o que ele quer dizer é do ear-training.
 *
 * Confusão = responder um item no lugar de outro. A ordem não importa: trocar 3 por ♭3 e
 * ♭3 por 3 é a mesma dificuldade.
 */

import type { Rng } from "./rhythm-generator";

export type EarMode = "degrees" | "intervals" | "progressions";

export interface Confusion {
  mode: EarMode;
  expected: string;
  answered: string;
  /** Quantas vezes aconteceu. */
  misses: number;
  /** Peso atual: sobe a cada erro e cai conforme o item é acertado. */
  score: number;
}

export interface ConfusionPair {
  items: [string, string];
  misses: number;
  score: number;
}

/** Quanto sobra do peso depois de um acerto. */
export const EASE = 0.75;
/** Abaixo disto a confusão é considerada resolvida. */
export const RESOLVED = 0.5;
const RETRY_AFTER = 3;
const MAX_WEIGHT = 5;

export function addMiss(list: readonly Confusion[], mode: EarMode, expected: string, answered: string): Confusion[] {
  const same = (c: Confusion) => c.mode === mode && c.expected === expected && c.answered === answered;
  return list.some(same)
    ? list.map((c) => (same(c) ? { ...c, misses: c.misses + 1, score: c.score + 1 } : c))
    : [...list, { mode, expected, answered, misses: 1, score: 1 }];
}

export const easeItem = (list: readonly Confusion[], mode: EarMode, expected: string): Confusion[] =>
  list.map((c) => (c.mode === mode && c.expected === expected ? { ...c, score: c.score * EASE } : c));

/** Confusões ainda não resolvidas entre os itens dados, da maior para a menor. */
export function topPairs(
  list: readonly Confusion[],
  mode: EarMode,
  items: readonly string[],
  limit = 2
): ConfusionPair[] {
  const pairs = new Map<string, ConfusionPair>();
  for (const c of list) {
    if (c.mode !== mode || !items.includes(c.expected) || !items.includes(c.answered)) continue;
    const key = [c.expected, c.answered].sort().join("|");
    const pair = pairs.get(key);
    if (pair) {
      pair.misses += c.misses;
      pair.score += c.score;
    } else {
      pairs.set(key, { items: [c.expected, c.answered], misses: c.misses, score: c.score });
    }
  }
  return [...pairs.values()]
    .filter((p) => p.score >= RESOLVED)
    .sort((a, b) => b.score - a.score || b.misses - a.misses)
    .slice(0, limit);
}

export interface EarAnswer {
  expected: string;
  answered: string;
}

export interface EarSession {
  mode: EarMode;
  items: readonly string[];
  total: number;
  /** Itens já perguntados; o último é o atual. */
  asked: string[];
  answers: EarAnswer[];
  /** Itens das maiores confusões, que abrem a sessão. */
  opening: string[];
  /** Itens errados que voltam mais adiante. */
  retries: { item: string; due: number }[];
}

/** Começa pelas duas maiores confusões e já sorteia a primeira pergunta. */
export function startSession(
  mode: EarMode,
  items: readonly string[],
  confusions: readonly Confusion[],
  total: number,
  rng: Rng = Math.random
): EarSession {
  const opening = topPairs(confusions, mode, items).flatMap(({ items: [a, b] }) =>
    rng() < 0.5 ? [a, b] : [b, a]
  );
  return ask({ mode, items, total, asked: [], answers: [], opening, retries: [] }, confusions, rng);
}

/** Acrescenta a próxima pergunta: a que ficou para voltar, a abertura ou um sorteio com peso. */
export function ask(session: EarSession, confusions: readonly Confusion[], rng: Rng = Math.random): EarSession {
  const { mode, items, asked } = session;
  const last = asked[asked.length - 1];
  // Nunca três iguais seguidas: a resposta viraria chute.
  const allowed = (item: string) => items.length < 2 || item !== last || asked[asked.length - 2] !== last;

  const retry = session.retries.find((r) => r.due <= asked.length && allowed(r.item));
  if (retry) {
    return { ...session, asked: [...asked, retry.item], retries: session.retries.filter((r) => r !== retry) };
  }
  const first = session.opening.find(allowed);
  if (first !== undefined) {
    const at = session.opening.indexOf(first);
    return { ...session, asked: [...asked, first], opening: session.opening.filter((_, i) => i !== at) };
  }
  // O que acabou de ser errado espera a vez de voltar, em vez de cair na pergunta seguinte.
  const waiting = (item: string) => session.retries.some((r) => r.item === item);
  const free = items.filter((item) => allowed(item) && !waiting(item));
  const pool = free.length > 0 ? free : items.filter(allowed);
  const weights = pool.map((item) => {
    const confused = confusions
      .filter((c) => c.mode === mode && (c.expected === item || c.answered === item))
      .reduce((sum, c) => sum + c.score, 0);
    return Math.min(MAX_WEIGHT, 1 + confused);
  });
  let left = rng() * weights.reduce((a, b) => a + b, 0);
  const index = weights.findIndex((w) => (left -= w) < 0);
  return { ...session, asked: [...asked, pool[index === -1 ? pool.length - 1 : index]] };
}

/** Registra a resposta da pergunta atual. O item errado volta depois de algumas perguntas. */
export function answer(session: EarSession, answered: string): EarSession {
  const { asked, answers } = session;
  if (answers.length === asked.length) return session; // já respondida
  const expected = asked[asked.length - 1];
  const retries =
    answered === expected || session.retries.some((r) => r.item === expected)
      ? session.retries
      : [...session.retries, { item: expected, due: asked.length + RETRY_AFTER }];
  return { ...session, answers: [...answers, { expected, answered }], retries };
}

/**
 * Só o acerto de um item que não foi errado nesta sessão diminui o peso. Assim a confusão de
 * hoje chega inteira à próxima sessão, que começa por ela.
 */
export const shouldEase = (session: EarSession, item: string) =>
  session.answers.every((a) => a.expected !== item || a.answered === item);

export const rightCount = (session: EarSession) =>
  session.answers.filter((a) => a.expected === a.answered).length;

/** Vezes que o par foi trocado nesta sessão, nos dois sentidos. */
export const missesIn = (session: EarSession, { items: [a, b] }: ConfusionPair) =>
  session.answers.filter(
    (x) => (x.expected === a && x.answered === b) || (x.expected === b && x.answered === a)
  ).length;
