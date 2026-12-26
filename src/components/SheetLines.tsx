import { lyricSegments, type PlacedChord, type SheetLine } from "../engine/chord-sheet";
import type { TimeSignature } from "../engine/rhythm-engine";
import type { ChartChord } from "../engine/song-chart";
import { countInUnits, describeBeats } from "../engine/song-draft";

interface SheetLinesProps {
  lines: SheetLine[];
  timeSignature: TimeSignature;
  chordInfo: ReadonlyMap<PlacedChord, ChartChord>;
  selected: number | null;
  onSelect: (index: number) => void;
}

/** Espaço nas pontas do trecho some no HTML; o fixo mantém as palavras separadas. */
const keepEdges = (text: string) => text.replace(/^ +| +$/g, "\u00A0");

/** O acorde caiu no meio de uma palavra: a letra continua no trecho seguinte. */
const splitsWord = (text: string, next?: string) => /[^\s-]$/.test(text) && /^[^\s-]/.test(next ?? "");

/** Linhas de uma seção: acordes clicáveis sobre a letra, tablatura recolhida, batida. */
export function SheetLines({ lines, timeSignature, chordInfo, selected, onSelect }: SheetLinesProps) {
  const chordButton = (placed: PlacedChord) => {
    const info = chordInfo.get(placed)!;
    const notes = [
      placed.passing && "de passagem",
      !placed.chord && "não entendido",
      info.edited && "duração ajustada",
    ].filter(Boolean);
    return (
      <button
        type="button"
        id={`chord-${info.index}`}
        className={`chord ${placed.chord ? "" : "chord-unknown"}`}
        aria-pressed={info.index === selected}
        aria-label={[placed.symbol, describeBeats(info.beats, timeSignature), ...notes].join(", ")}
        onClick={() => onSelect(info.index)}
      >
        {placed.passing ? `(${placed.symbol})` : placed.symbol}
        {!placed.chord && " ?"}
        <span className={`chord-beats ${info.edited ? "chord-edited" : ""}`}>
          {countInUnits(info.beats, timeSignature).toLocaleString("pt-BR")}
        </span>
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {lines.map((line, i) => {
        if (line.type === "lyric") return <p key={i} className="wrap-anywhere">{line.text.replace(/_+/g, "")}</p>;
        if (line.type === "strum") {
          return (
            <p key={i} className="text-sm text-fg-soft">
              Batida: <span className="font-mono">{line.text}</span>
            </p>
          );
        }
        if (line.type === "tab") {
          // Os acordes voltam às colunas originais, sobre as linhas da tablatura.
          const heading = line.chords.reduce((row, c) => row.padEnd(c.column) + c.symbol, "");
          return (
            <details key={i}>
              <summary className="cursor-pointer text-sm text-fg-soft">Tablatura de violão</summary>
              <pre className="mt-2 overflow-x-auto font-mono text-sm">
                {[heading, ...line.rows].filter(Boolean).join("\n")}
              </pre>
            </details>
          );
        }
        const segments =
          line.lyric === null
            ? line.chords.map((chord) => ({ chord, text: "" }))
            : lyricSegments(line.chords, line.lyric);
        return (
          <div key={i} className="flex flex-wrap items-end gap-y-2">
            {segments.map((segment, k) => (
              <span key={k} className="flex max-w-full flex-col items-start">
                {segment.chord && chordButton(segment.chord)}
                {line.lyric !== null && (
                  <span className="flex self-stretch">
                    <span className="wrap-anywhere">{keepEdges(segment.text) || "\u00A0"}</span>
                    {splitsWord(segment.text, segments[k + 1]?.text) && (
                      <span aria-hidden className="word-link" />
                    )}
                  </span>
                )}
              </span>
            ))}
            {line.marks.length > 0 && (
              <span className="ml-2 text-sm text-fg-soft">{line.marks.join(" ")}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
