import {
  cleanSheetText,
  parseChordSheet,
  songChords,
  type ChordSheet,
} from "../engine/chord-sheet";
import { isValidLines, realignLines, type BassLine } from "../engine/bass-line";
import type { ChordOptions } from "../engine/chord";
import type { TimeSignature } from "../engine/rhythm-engine";
import {
  isValidBeats,
  realignBeats,
  SONG_TIME_SIGNATURES,
  type BeatOverrides,
} from "../engine/song-chart";
import { TRANSPOSE_MAX } from "../engine/song-key";
import { initDb } from "./database";
import { failIfDesktop, type DbOperation } from "./failure";

/**
 * Músicas do usuário (etapa 1b). O TEXTO da cifra é a fonte: seções e acordes são lidos
 * dele a cada abertura, nunca guardados à parte. As durações vão junto com os símbolos da
 * época, então editar o texto (ou melhorar o leitor) realinha em vez de deslocar tudo.
 *
 * Erros de NEGÓCIO (sem título, sem texto, id inexistente...) lançam antes de gravar.
 */

export const SONG_BPM_MIN = 20;
export const SONG_BPM_MAX = 300;

export type NinthMode = NonNullable<ChordOptions["extensionWithoutSeventh"]>;

export interface Song {
  id: string;
  title: string;
  artist: string;
  /** "G", "Em"; null = não informado. */
  key: string | null;
  timeSignature: TimeSignature;
  bpm: number | null;
  /** Cifra sem caracteres invisíveis, com as colunas preservadas. */
  text: string;
  /** Como ler "D9" sem sétima nesta música. */
  ninthMode: NinthMode;
  /** Uma posição por acorde de songChords(); null = duração sugerida. */
  beats: BeatOverrides;
  /** Tom para tocar, em semitons a partir do escrito; 0 = como está na cifra. */
  transpose: number;
  /** Linhas de baixo do usuário, por seção. */
  lines: BassLine[];
  createdAt: string;
  updatedAt: string;
}

export interface SongInput {
  /** Só na criação: repetir o mesmo id regrava a música em vez de duplicar. */
  id?: string;
  text: string;
  /** Título, artista e tom omitidos são lidos da cifra. */
  title?: string;
  artist?: string;
  key?: string | null;
  timeSignature?: TimeSignature;
  bpm?: number | null;
  ninthMode?: NinthMode;
  beats?: BeatOverrides;
  transpose?: number;
  lines?: BassLine[];
}

interface SongRow {
  id: string;
  title: string;
  artist: string;
  song_key: string | null;
  time_count: number;
  time_unit: number;
  bpm: number | null;
  sheet_text: string;
  ninth_mode: string;
  beats: string;
  transpose: number;
  lines: string;
  created_at: string;
  updated_at: string;
}

const memorySongs = new Map<string, Song>();
let dbUnavailable = false;
let warnedOnce = false;

function warnFallback(error: unknown, operation: DbOperation) {
  failIfDesktop(error, operation); // app instalado: lança, não cai pra memória
  dbUnavailable = true;
  if (!warnedOnce) {
    warnedOnce = true;
    console.warn(
      "[songs] SQLite indisponível (modo web sem Tauri?) — músicas só em memória nesta sessão.",
      error
    );
  }
}

/** Cifra da música, lida com as opções dela. */
export function readSong(song: Pick<Song, "text" | "ninthMode">): ChordSheet {
  return parseChordSheet(song.text, { extensionWithoutSeventh: song.ninthMode });
}

const symbolsOf = (text: string) => songChords(parseChordSheet(text)).map((c) => c.symbol);

/** Linha gravada que não dá para ler fica de fora, sem impedir a música de abrir. */
function savedLines(row: SongRow): BassLine[] {
  const sheet = parseChordSheet(row.sheet_text);
  const lines = JSON.parse(row.lines) as BassLine[];
  return lines
    .map((l) => (l.section !== null && l.section >= sheet.sections.length ? { ...l, section: null } : l))
    .filter((l) => isValidLines([l], sheet));
}

function rowToSong(row: SongRow): Song {
  const saved = JSON.parse(row.beats) as { symbols: string[]; beats: BeatOverrides };
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    key: row.song_key,
    timeSignature: { count: row.time_count, unit: row.time_unit },
    bpm: row.bpm,
    text: row.sheet_text,
    ninthMode: row.ninth_mode === "dominant" ? "dominant" : "added",
    beats: realignBeats(saved.symbols, symbolsOf(row.sheet_text), saved.beats),
    transpose: row.transpose,
    lines: savedLines(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Confere e arruma os campos antes de gravar; lança com mensagem pronta pra tela. */
function validated(song: Song): Song {
  const title = song.title.trim();
  if (!song.text.trim()) throw new Error("Cole a cifra da música");
  if (!title) throw new Error("Música precisa de título");
  const key = song.key?.trim() || null;
  if (key && !/^[A-G][#b]?m?$/.test(key)) throw new Error(`Tom não reconhecido: ${key}`);
  const { count, unit } = song.timeSignature;
  if (!SONG_TIME_SIGNATURES.some((ts) => ts.count === count && ts.unit === unit)) {
    throw new Error(`Compasso não suportado: ${count}/${unit}`);
  }
  if (song.bpm !== null && !(song.bpm >= SONG_BPM_MIN && song.bpm <= SONG_BPM_MAX)) {
    throw new Error(`BPM deve ficar entre ${SONG_BPM_MIN} e ${SONG_BPM_MAX}`);
  }
  if (!Number.isInteger(song.transpose) || Math.abs(song.transpose) > TRANSPOSE_MAX) {
    throw new Error("Mudança de tom inválida");
  }
  if (song.beats.length !== symbolsOf(song.text).length) {
    throw new Error("As durações não correspondem aos acordes da cifra");
  }
  if (song.beats.some((b) => b !== null && !isValidBeats(b))) {
    throw new Error("Duração de acorde inválida");
  }
  if (!isValidLines(song.lines, parseChordSheet(song.text))) {
    throw new Error("Linha de baixo inválida");
  }
  return {
    ...song,
    title,
    artist: song.artist.trim(),
    key,
    bpm: song.bpm === null ? null : Math.round(song.bpm),
  };
}

async function writeSong(song: Song): Promise<void> {
  if (dbUnavailable) {
    memorySongs.set(song.id, song);
    return;
  }
  try {
    const db = await initDb();
    await db.execute(
      `INSERT OR REPLACE INTO songs
         (id, title, artist, song_key, time_count, time_unit, bpm, sheet_text, ninth_mode, beats,
          transpose, lines, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        song.id,
        song.title,
        song.artist,
        song.key,
        song.timeSignature.count,
        song.timeSignature.unit,
        song.bpm,
        song.text,
        song.ninthMode,
        JSON.stringify({ symbols: symbolsOf(song.text), beats: song.beats }),
        song.transpose,
        JSON.stringify(song.lines),
        song.createdAt,
        song.updatedAt,
      ]
    );
  } catch (error) {
    warnFallback(error, "write");
    memorySongs.set(song.id, song);
  }
}

/** Todas as músicas, em ordem alfabética. */
export async function getSongs(): Promise<Song[]> {
  let rows: SongRow[] | null = null;
  if (!dbUnavailable) {
    try {
      const db = await initDb();
      rows = await db.select<SongRow[]>("SELECT * FROM songs");
    } catch (error) {
      warnFallback(error, "read");
    }
  }
  const songs = rows ? rows.map(rowToSong) : [...memorySongs.values()];
  return songs.sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
}

export async function createSong(input: SongInput): Promise<Song> {
  const text = cleanSheetText(input.text);
  const sheet = parseChordSheet(text);
  const now = new Date().toISOString();
  const song = validated({
    id: input.id ?? crypto.randomUUID(),
    title: input.title ?? sheet.title ?? "",
    artist: input.artist ?? sheet.artist ?? "",
    key: input.key !== undefined ? input.key : sheet.key,
    timeSignature: input.timeSignature ?? SONG_TIME_SIGNATURES[0],
    bpm: input.bpm ?? null,
    text,
    ninthMode: input.ninthMode ?? "added",
    beats: input.beats ?? songChords(sheet).map(() => null),
    transpose: input.transpose ?? 0,
    lines: input.lines ?? [],
    createdAt: now,
    updatedAt: now,
  });
  await writeSong(song);
  return song;
}

/** Atualiza só o que vier. Texto novo sem durações novas realinha as que já existiam. */
export async function updateSong(id: string, patch: Partial<SongInput>): Promise<Song> {
  const current = (await getSongs()).find((s) => s.id === id);
  if (!current) throw new Error(`Música não encontrada: ${id}`);
  const text = patch.text !== undefined ? cleanSheetText(patch.text) : current.text;
  const song = validated({
    ...current,
    title: patch.title ?? current.title,
    artist: patch.artist ?? current.artist,
    key: patch.key !== undefined ? patch.key : current.key,
    timeSignature: patch.timeSignature ?? current.timeSignature,
    bpm: patch.bpm !== undefined ? patch.bpm : current.bpm,
    ninthMode: patch.ninthMode ?? current.ninthMode,
    text,
    beats: patch.beats ?? realignBeats(symbolsOf(current.text), symbolsOf(text), current.beats),
    transpose: patch.transpose ?? current.transpose,
    lines:
      patch.lines ?? realignLines(current.lines, parseChordSheet(current.text), parseChordSheet(text)),
    updatedAt: new Date().toISOString(),
  });
  await writeSong(song);
  return song;
}

/** Apaga de verdade; a confirmação é da tela. Id inexistente é no-op. */
export async function deleteSong(id: string): Promise<void> {
  if (!dbUnavailable) {
    try {
      const db = await initDb();
      await db.execute("DELETE FROM songs WHERE id = $1", [id]);
      return;
    } catch (error) {
      warnFallback(error, "write");
    }
  }
  memorySongs.delete(id);
}

/** Só para testes: reseta o estado do fallback em memória. */
export function _resetSongsFallback() {
  memorySongs.clear();
  dbUnavailable = false;
  warnedOnce = false;
}
