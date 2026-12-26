import { useMemo } from "react";
import { BASS_4_STRING } from "../config/instrument";
import { activeLine, barsAt, fitBars, lineNotes, type LineNote } from "../engine/bass-line";
import { buildSongChart, type ChartSection } from "../engine/song-chart";
import { readDraft, type SongDraft } from "../engine/song-draft";
import { shiftKey, transposeSheet, writtenKey } from "../engine/song-key";

export const sectionBeatsOf = (section: ChartSection) => section.chords.reduce((sum, c) => sum + c.beats, 0);

/** Cifra, durações e linhas da música no tom escolhido para tocar. */
export function useSongChart(draft: SongDraft) {
  const { text, ninthMode, beats, timeSignature, transpose, lines } = draft;
  const written = useMemo(() => readDraft({ text, ninthMode }), [text, ninthMode]);
  const informed = /^[A-G][#b]?m?$/.test(draft.key.trim()) ? draft.key.trim() : null;
  /** Tom em que a cifra está escrita; null = nenhum acorde legível. */
  const from = writtenKey(written, informed);
  const sheet = useMemo(
    () => (from ? transposeSheet(written, from, transpose, { extensionWithoutSeventh: ninthMode }) : written),
    [written, from, transpose, ninthMode]
  );
  const chart = useMemo(() => buildSongChart(sheet, timeSignature, beats), [sheet, timeSignature, beats]);
  /** Linha que toca em cada seção; null = nenhuma escrita. */
  const bassLines = useMemo(
    () =>
      chart.map((section, i): LineNote[] | null => {
        const line = activeLine(lines, i);
        if (!line) return null;
        const notes = lineNotes(fitBars(barsAt(line, transpose, BASS_4_STRING), timeSignature), timeSignature, sectionBeatsOf(section));
        return notes.length > 0 ? notes : null;
      }),
    [chart, lines, transpose, timeSignature]
  );
  return { written, sheet, chart, from, key: from && shiftKey(from, transpose), bassLines };
}

/** BPM da música, se for um número aceitável; senão, um andamento confortável. */
export function studyBpm(draft: SongDraft): number {
  const bpm = Number(draft.bpm.replace(",", "."));
  return bpm >= 20 && bpm <= 300 ? Math.round(bpm) : 80;
}
