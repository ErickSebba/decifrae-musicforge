/**
 * Rascunho da música em edição (etapa 1b-2). Puro: a tela só mostra e chama estas funções;
 * quem valida e grava é src/db/songs.ts. Toda mudança devolve um rascunho novo com
 * `dirty: true`, e as durações acompanham o texto por realignBeats.
 */

import { realignLines, type BassLine } from "./bass-line";
import type { ChordOptions } from "./chord";
import {
  cleanSheetText,
  parseChordSheet,
  replaceChord,
  songChords,
  type ChordSheet,
  type PlacedChord,
} from "./chord-sheet";
import { beatsPerBar, type TimeSignature } from "./rhythm-engine";
import {
  isValidBeats,
  realignBeats,
  SONG_TIME_SIGNATURES,
  type BeatOverrides,
  type ChartSection,
} from "./song-chart";

type NinthMode = NonNullable<ChordOptions["extensionWithoutSeventh"]>;

export interface SongDraft {
  /** Definido já na colagem: salvar duas vezes grava a mesma música, nunca uma cópia. */
  id: string;
  /** false = ainda não está no banco. */
  stored: boolean;
  title: string;
  artist: string;
  key: string;
  timeSignature: TimeSignature;
  /** Como digitado; "" = não informado. */
  bpm: string;
  text: string;
  ninthMode: NinthMode;
  beats: BeatOverrides;
  /** Tom para tocar, em semitons a partir do escrito. */
  transpose: number;
  /** Linhas de baixo do usuário, por seção. */
  lines: BassLine[];
  /** Texto aberto para edição e ainda não aplicado; null = editor de texto fechado. */
  editingText: string | null;
  /** Há mudança que ainda não foi gravada. */
  dirty: boolean;
}

interface SavedSong {
  id: string;
  title: string;
  artist: string;
  key: string | null;
  timeSignature: TimeSignature;
  bpm: number | null;
  text: string;
  ninthMode: NinthMode;
  beats: BeatOverrides;
  transpose: number;
  lines: BassLine[];
}

const symbolsOf = (text: string) => songChords(parseChordSheet(text)).map((c) => c.symbol);

/** Lê o texto colado. Sem nenhum acorde, lança com mensagem pronta para a tela. */
export function draftFromText(raw: string, id: string): SongDraft {
  const text = cleanSheetText(raw);
  const sheet = parseChordSheet(text);
  const chords = songChords(sheet);
  if (chords.length === 0) {
    throw new Error("Não encontrei acordes neste texto. Copie a cifra inteira, com os acordes sobre a letra.");
  }
  return {
    id,
    stored: false,
    title: sheet.title ?? "",
    artist: sheet.artist ?? "",
    key: sheet.key ?? "",
    timeSignature: SONG_TIME_SIGNATURES[0],
    bpm: "",
    text,
    ninthMode: "added",
    beats: chords.map(() => null),
    transpose: (sheet.capo ?? 0) % 12, // com capotraste, a música soa acima do que está escrito
    lines: [],
    editingText: null,
    dirty: true,
  };
}

export function draftFromSong(song: SavedSong): SongDraft {
  return {
    id: song.id,
    stored: true,
    title: song.title,
    artist: song.artist,
    key: song.key ?? "",
    timeSignature: song.timeSignature,
    bpm: song.bpm === null ? "" : String(song.bpm),
    text: song.text,
    ninthMode: song.ninthMode,
    beats: song.beats,
    transpose: song.transpose,
    lines: song.lines,
    editingText: null,
    dirty: false,
  };
}

/** Sair agora perderia algo: mudança não gravada ou texto editado e não aplicado. */
export const hasUnsaved = (draft: SongDraft) =>
  draft.dirty || (draft.editingText !== null && draft.editingText !== draft.text);

/** Campos no formato de gravação. BPM que não é número segue como NaN e a gravação recusa. */
export function draftToInput(draft: SongDraft) {
  const { title, artist, timeSignature, text, ninthMode, beats, transpose, lines } = draft;
  const bpm = draft.bpm.trim().replace(",", ".");
  return {
    title,
    artist,
    timeSignature,
    text,
    ninthMode,
    beats,
    transpose,
    lines,
    key: draft.key.trim() || null,
    bpm: bpm === "" ? null : Number(bpm),
  };
}

export const readDraft = (draft: Pick<SongDraft, "text" | "ninthMode">): ChordSheet =>
  parseChordSheet(draft.text, { extensionWithoutSeventh: draft.ninthMode });

/** Troca a cifra inteira. As durações dos acordes que continuam são mantidas. */
export function changeText(draft: SongDraft, raw: string): SongDraft {
  const text = cleanSheetText(raw);
  const after = symbolsOf(text);
  if (after.length === 0) throw new Error("O texto ficou sem nenhum acorde.");
  return {
    ...draft,
    text,
    beats: realignBeats(symbolsOf(draft.text), after, draft.beats),
    lines: realignLines(draft.lines, parseChordSheet(draft.text), parseChordSheet(text)),
    dirty: true,
  };
}

/** Corrige um acorde; símbolo ilegível lança e nada muda. */
export function changeChord(draft: SongDraft, target: PlacedChord, symbol: string): SongDraft {
  return changeText(draft, replaceChord(draft.text, target, symbol));
}

/** Duração de um acorde; null volta à sugestão. */
export function changeBeats(draft: SongDraft, index: number, beats: number | null): SongDraft {
  if (beats !== null && !isValidBeats(beats)) throw new Error("Duração de acorde inválida");
  const next = draft.beats.map((b, i) => (i === index ? beats : b));
  return { ...draft, beats: next, dirty: true };
}

/** A escolha do "9" só aparece quando muda a leitura de algum acorde desta música. */
export function ninthModeMatters(text: string): boolean {
  const degrees = (mode: NinthMode) =>
    songChords(parseChordSheet(text, { extensionWithoutSeventh: mode }))
      .map((c) => c.chord?.tones.map((t) => t.degree).join(" ") ?? "?")
      .join("|");
  return degrees("added") !== degrees("dominant");
}

const number = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** Duração na unidade da fórmula: 4 semínimas = 4 tempos em 4/4; 3 = 6 colcheias em 6/8. */
export const countInUnits = (beats: number, ts: TimeSignature) => (beats * ts.unit) / 4;

export function describeBeats(beats: number, ts: TimeSignature): string {
  const count = countInUnits(beats, ts);
  const unit = ts.unit === 8 ? "colcheia" : "tempo";
  return `${number(count)} ${unit}${count >= 2 ? "s" : ""}`;
}

export function describeBars(bars: number): string {
  return `${number(bars)} compasso${bars >= 2 ? "s" : ""}`;
}

/** Durações oferecidas para um acorde, em semínimas; a atual sempre está na lista. */
export function beatChoices(ts: TimeSignature, current: number): number[] {
  const bar = beatsPerBar(ts);
  const choices = new Set([current, 3 * bar, 4 * bar]);
  for (let b = 0.5; b <= bar; b += 0.5) choices.add(b);
  for (let b = bar; b <= 2 * bar; b += 4 / ts.unit) choices.add(b);
  return [...choices].sort((a, b) => a - b);
}

/**
 * Duração comum da seção, sem contar os de passagem: número, null (tudo na sugestão) ou
 * "mixed" (acordes com ajustes diferentes).
 */
export function sectionBeats(section: ChartSection): number | null | "mixed" {
  if (section.chords.every((c) => !c.edited)) return null;
  const main = section.chords.filter((c) => !c.placed.passing);
  const same =
    main.length > 0 && main.every((c) => c.edited && c.beats === main[0].beats) &&
    section.chords.every((c) => !c.placed.passing || !c.edited);
  return same ? main[0].beats : "mixed";
}
