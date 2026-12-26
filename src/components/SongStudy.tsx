import { useEffect, useMemo, useRef, useState } from "react";
import { BASS_4_STRING } from "../config/instrument";
import { buildBacking, secondsPerBeat } from "../engine/backing";
import { chordMarks, describeMark } from "../engine/chord-fretboard";
import type { PlacedChord } from "../engine/chord-sheet";
import type { ChartChord } from "../engine/song-chart";
import type { SongDraft } from "../engine/song-draft";
import { TRANSPOSE_MAX } from "../engine/song-key";
import { useBackingPlayer } from "../hooks/useBackingPlayer";
import { studyBpm, useSongChart } from "../hooks/useSongChart";
import { BackingControls } from "./BackingControls";
import { Fretboard } from "./Fretboard";
import { SheetLines } from "./SheetLines";
import { Button, Deck, Icon, Segmented } from "./ui";

const WHOLE_SONG = "all";

/**
 * Estudar a música: a cifra no tom escolhido, as notas do acorde no braço (1c) e a base para
 * tocar junto (2). O andamento daqui é só do estudo; o da música muda em Conferir.
 */
export function SongStudy({
  draft,
  onTranspose,
}: {
  draft: SongDraft;
  onTranspose: (semitones: number) => void;
}) {
  const { timeSignature, transpose } = draft;
  const [selected, setSelected] = useState(0);
  const [markText, setMarkText] = useState<"role" | "note">("role");

  const { written, sheet, chart, from, key, bassLines } = useSongChart(draft);
  const chords = useMemo(() => chart.flatMap((s) => s.chords), [chart]);
  const byPlaced = useMemo(
    () => new Map<PlacedChord, ChartChord>(chords.map((c) => [c.placed, c])),
    [chords]
  );

  const [bpm, setBpm] = useState(() => studyBpm(draft));
  const [range, setRange] = useState(WHOLE_SONG);
  const [loop, setLoop] = useState(true);
  const [ownLine, setOwnLine] = useState(true);
  const hasLine = bassLines.some(Boolean);
  const backing = useMemo(() => {
    const only = range === WHOLE_SONG ? null : Number(range);
    const lines = ownLine ? bassLines : [];
    return only === null
      ? buildBacking(chart, timeSignature, lines)
      : buildBacking([chart[only]], timeSignature, [lines[only] ?? null]);
  }, [chart, range, timeSignature, bassLines, ownLine]);
  const player = useBackingPlayer();
  const stopRef = useRef(player.stop);
  useEffect(() => {
    stopRef.current = player.stop;
  });
  useEffect(() => () => stopRef.current(), [backing]); // mudou tom ou trecho: o que soava não vale mais

  /** Começa no acorde escolhido, se ele estiver no trecho; senão, no início do trecho. */
  const play = (from: number, countIn: boolean) =>
    player.start({
      backing,
      timeSignature,
      secPerBeat: secondsPerBeat(bpm, timeSignature),
      loop,
      fromBeat: backing.chords.find((c) => c.index === from)?.start ?? 0,
      countIn,
    });
  const sounding = player.position.chordIndex;
  const index = sounding ?? Math.min(selected, chords.length - 1);
  useEffect(() => {
    if (sounding === null) return;
    document.getElementById(`chord-${sounding}`)?.scrollIntoView?.({ block: "nearest" });
  }, [sounding]);
  const placed = chords[index].placed;
  const marks = useMemo(() => (placed.chord ? chordMarks(placed.chord) : []), [placed]);

  /** Escolhe um acorde; com a base tocando, ela pula para ele. */
  const select = (next: number) => {
    setSelected(next);
    if (player.playing && backing.chords.some((c) => c.index === next)) play(next, false);
  };
  const go = (next: number) => {
    select(next);
    document.getElementById(`chord-${next}`)?.scrollIntoView?.({ block: "nearest" });
  };

  return (
    <>
      <section className="panel flex flex-col gap-3 px-5 py-3" aria-label="Como tocar">
      {from && (
        <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Tom para tocar">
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
            {key}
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
        </div>
      )}
        <BackingControls
          playing={player.playing}
          bpm={bpm}
          onBpm={setBpm}
          ranges={[
            { id: WHOLE_SONG, label: "Música inteira" },
            ...chart.flatMap((s, i) =>
              s.chords.length > 0 ? [{ id: String(i), label: s.name || "Sem nome" }] : []
            ),
          ]}
          range={range}
          onRange={setRange}
          loop={loop}
          onLoop={(on) => {
            setLoop(on);
            player.setLoop(on);
          }}
          onMute={player.setMuted}
        >
          {hasLine && (
            <Button
              size="small"
              look={ownLine ? "solid" : "line"}
              aria-pressed={ownLine}
              disabled={player.playing}
              onClick={() => setOwnLine(!ownLine)}
            >
              Minha linha
            </Button>
          )}
        </BackingControls>
      </section>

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
            onSelect={select}
          />
        </section>
      ))}

      <Deck label="Acorde no braço">
        <Button
          look={player.playing ? "line" : "primary"}
          className="min-w-36"
          onClick={() => {
            if (!player.playing) {
              go(index); // a contagem já mostra de onde vai partir
              return play(index, true);
            }
            setSelected(index); // para no acorde que estava soando
            player.stop();
          }}
        >
          <Icon name={player.playing ? "stop" : "play"} />
          {!player.playing
            ? "Tocar base"
            : player.position.count > 0
              ? `Contagem ${player.position.count}`
              : "Parar"}
        </Button>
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
