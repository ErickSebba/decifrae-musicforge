import { useMemo, useState } from "react";
import { BASS_4_STRING } from "../config/instrument";
import { chordMarks, describeMark } from "../engine/chord-fretboard";
import type { PlacedChord } from "../engine/chord-sheet";
import { buildSongChart, type ChartChord } from "../engine/song-chart";
import { readDraft, type SongDraft } from "../engine/song-draft";
import { shiftKey, TRANSPOSE_MAX, transposeSheet, writtenKey } from "../engine/song-key";
import { Fretboard } from "./Fretboard";
import { SheetLines } from "./SheetLines";
import { Button, Deck, Segmented } from "./ui";

/** Estudar a música (etapa 1c): a cifra no tom escolhido e as notas do acorde no braço. */
export function SongStudy({
  draft,
  onTranspose,
}: {
  draft: SongDraft;
  onTranspose: (semitones: number) => void;
}) {
  const { text, ninthMode, beats, timeSignature, transpose } = draft;
  const [selected, setSelected] = useState(0);
  const [markText, setMarkText] = useState<"role" | "note">("role");

  const written = useMemo(() => readDraft({ text, ninthMode }), [text, ninthMode]);
  const informed = /^[A-G][#b]?m?$/.test(draft.key.trim()) ? draft.key.trim() : null;
  const from = writtenKey(written, informed);
  const sheet = useMemo(
    () =>
      from ? transposeSheet(written, from, transpose, { extensionWithoutSeventh: ninthMode }) : written,
    [written, from, transpose, ninthMode]
  );
  const chart = useMemo(() => buildSongChart(sheet, timeSignature, beats), [sheet, timeSignature, beats]);
  const chords = useMemo(() => chart.flatMap((s) => s.chords), [chart]);
  const byPlaced = useMemo(
    () => new Map<PlacedChord, ChartChord>(chords.map((c) => [c.placed, c])),
    [chords]
  );
  const index = Math.min(selected, chords.length - 1);
  const placed = chords[index].placed;
  const marks = useMemo(() => (placed.chord ? chordMarks(placed.chord) : []), [placed]);

  const go = (next: number) => {
    setSelected(next);
    document.getElementById(`chord-${next}`)?.scrollIntoView?.({ block: "nearest" });
  };

  return (
    <>
      {from && (
        <section className="panel flex flex-wrap items-center gap-3 px-5 py-3" aria-label="Tom para tocar">
          <span className="text-sm text-fg-soft">Tocar em</span>
          <Button
            size="icon"
            aria-label="Meio tom abaixo"
            disabled={transpose <= -TRANSPOSE_MAX}
            onClick={() => onTranspose(transpose - 1)}
          >
            −
          </Button>
          <strong className="min-w-12 text-center text-xl" data-testid="tom">
            {shiftKey(from, transpose)}
          </strong>
          <Button
            size="icon"
            aria-label="Meio tom acima"
            disabled={transpose >= TRANSPOSE_MAX}
            onClick={() => onTranspose(transpose + 1)}
          >
            +
          </Button>
          <span className="text-sm text-fg-soft">
            {transpose === 0
              ? "Igual à cifra."
              : `A cifra está escrita em ${from}.${written.capo ? ` Capotraste na casa ${written.capo}.` : ""}`}
          </span>
          {transpose !== 0 && (
            <Button look="bare" size="small" onClick={() => onTranspose(0)}>
              Voltar ao tom da cifra
            </Button>
          )}
        </section>
      )}

      {sheet.sections.map((section, i) => (
        <section key={i} className="panel flex flex-col gap-3 px-5 py-4" aria-label={section.name || "Sem nome"}>
          <h3 className="text-lg font-semibold">{section.name || "Sem nome"}</h3>
          {transpose !== 0 && section.lines.some((l) => l.type === "tab") && (
            <p className="text-sm text-fg-soft">A tablatura continua no tom da cifra.</p>
          )}
          <SheetLines
            lines={section.lines}
            timeSignature={timeSignature}
            chordInfo={byPlaced}
            selected={index}
            onSelect={setSelected}
          />
        </section>
      ))}

      <Deck label="Acorde no braço">
        <Button size="icon" aria-label="Acorde anterior" disabled={index === 0} onClick={() => go(index - 1)}>
          ‹
        </Button>
        <strong className="min-w-16 text-center text-2xl" role="status" aria-label="Acorde atual">
          {placed.symbol}
        </strong>
        <Button
          size="icon"
          aria-label="Próximo acorde"
          disabled={index === chords.length - 1}
          onClick={() => go(index + 1)}
        >
          ›
        </Button>
        <p className="min-w-0 flex-1 text-sm text-fg-soft">
          {marks.length === 0
            ? "Acorde não entendido. Corrija em Conferir."
            : marks
                .map((m) => `${m.note} ${describeMark(m)}${m.kind === "optional" ? " (pode faltar)" : ""}`)
                .join(", ")}
        </p>
        <Segmented
          label="Texto no braço"
          options={[
            { id: "role", label: "Função" },
            { id: "note", label: "Nota" },
          ]}
          value={markText}
          onChange={setMarkText}
        />
        <div className="w-full max-w-3xl">
          <Fretboard tuning={BASS_4_STRING} marks={marks} markText={markText} />
        </div>
      </Deck>
    </>
  );
}
