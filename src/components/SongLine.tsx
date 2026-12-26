import { useEffect, useMemo, useRef, useState } from "react";
import { BASS_4_STRING } from "../config/instrument";
import { bassMidi, buildBacking, secondsPerBeat } from "../engine/backing";
import {
  activeLine,
  barBeats,
  barCount,
  barsAt,
  changeFigure,
  isEmptyLine,
  isRest,
  lineNotes,
  linePosition,
  lineRange,
  lineToTex,
  moveStep,
  removeStep,
  roomAt,
  rootLine,
  stepBeats,
  writeStep,
  type BassLine,
  type LineBar,
  type LineCursor,
} from "../engine/bass-line";
import { chordMarks } from "../engine/chord-fretboard";
import {
  APPROACH_LABELS,
  lineChords,
  noteRole,
  readLine,
  suggestApproaches,
  type ApproachKind,
  type LineChord,
  type Suggestion,
} from "../engine/line-analysis";
import { noteToMidi, pitchClassOf } from "../engine/note-utils";
import { beatsPerBar } from "../engine/rhythm-engine";
import { FIGURE_LABELS, FIGURES, type FigureId } from "../engine/rhythm-generator";
import type { SongDraft } from "../engine/song-draft";
import { useBackingPlayer } from "../hooks/useBackingPlayer";
import { sectionBeatsOf, studyBpm, useSongChart } from "../hooks/useSongChart";
import { useAppStore } from "../store/useAppStore";
import { BackingControls } from "./BackingControls";
import { Fretboard } from "./Fretboard";
import { LineSummary } from "./LineSummary";
import { RhythmStaff, type RhythmStaffHandle } from "./RhythmStaff";
import { StaveDisplayToggle } from "./StaveDisplayToggle";
import { Button, Deck, Icon } from "./ui";

const LINE_FIGURES: FigureId[] = ["semibreve", "minima", "seminima", "colcheia", "pausa-seminima"];
const APPROACHES: ApproachKind[] = ["chromatic", "scale", "dominant"];
const REM_PER_BEAT = 3.25;
const START: LineCursor = { bar: 0, step: 0 };

/**
 * Editor da linha de baixo (etapa 3): uma seção por vez, compasso a compasso. O braço mostra o
 * acorde do ponto em que se está escrevendo, e a base toca com a linha no lugar do baixo dela.
 */
export function SongLine({ draft, onLines }: { draft: SongDraft; onLines: (lines: BassLine[]) => void }) {
  const { timeSignature: ts, transpose, lines } = draft;
  const { chart, key, bassLines } = useSongChart(draft);
  const clef = useAppStore((s) => s.clef);
  const staveDisplay = useAppStore((s) => s.staveDisplay);
  const setStaveDisplay = useAppStore((s) => s.setStaveDisplay);

  const [chosen, setChosen] = useState(() => Math.max(0, chart.findIndex((s) => s.chords.length > 0)));
  const section = chart[chosen];
  const [cursor, setCursor] = useState<LineCursor>(START);
  const [figure, setFigure] = useState<FigureId>("seminima");
  const [past, setPast] = useState<BassLine[][]>([]);
  const [bpm, setBpm] = useState(() => studyBpm(draft));
  const [loop, setLoop] = useState(true);

  const total = sectionBeatsOf(section);
  const count = barCount(total, ts);
  const barLen = beatsPerBar(ts);
  const line = activeLine(lines, chosen);
  const bars = useMemo(() => (line ? barsAt(line, transpose, BASS_4_STRING) : []), [line, transpose]);

  const chords = useMemo(() => lineChords(section), [section]);
  const after = chart.slice(chosen + 1).find((s) => s.chords.length > 0)?.chords[0].placed.chord ?? null;
  const notes = useMemo(() => lineNotes(bars, ts, total), [bars, ts, total]);
  const reading = useMemo(() => readLine(notes, { chords, key, after }), [notes, chords, key, after]);
  const tempo = 60 / secondsPerBeat(bpm, ts);
  const tex = useMemo(
    () => lineToTex(bars, { ts, count, clef, tempo, key, tuning: BASS_4_STRING, chords }),
    [bars, ts, count, clef, tempo, key, chords]
  );

  // Base: só a seção que está sendo escrita.
  const staff = useRef<RhythmStaffHandle>(null);
  const [beat, setBeat] = useState<number | null>(null); // início da nota ou do acorde que soa
  const backing = useMemo(
    () => buildBacking([section], ts, [bassLines[chosen]]),
    [section, ts, bassLines, chosen]
  );
  const player = useBackingPlayer((now) => {
    staff.current?.updatePosition(now === null ? 0 : (now * 60000) / tempo);
    if (now === null) return setBeat(null);
    const starts = [...chords.map((c) => c.start), ...notes.map((n) => n.beat)];
    setBeat(Math.max(0, ...starts.filter((s) => s <= now)));
  });
  const stopRef = useRef(player.stop);
  useEffect(() => {
    stopRef.current = player.stop;
  });
  useEffect(() => () => stopRef.current(), [backing]);
  const sounding = beat === null ? undefined : reading.notes.find((n) => beat >= n.beat && beat < n.beat + n.beats);

  /** Grava a mudança no rascunho; em outro tom, a linha passa a valer no tom atual. */
  const store = (next: LineBar[]) => {
    setPast([...past.slice(-49), lines]);
    const changed: BassLine = line
      ? { ...line, transpose, bars: next }
      : { id: crypto.randomUUID(), section: chosen, name: "Versão 1", transpose, bars: next, active: true };
    onLines(line ? lines.map((l) => (l === line ? changed : l)) : [...lines, changed]);
  };
  const undo = () => {
    onLines(past[past.length - 1]);
    setPast(past.slice(0, -1));
    setCursor(START);
  };

  // O cursor pode ter ficado além do fim depois de desfazer ou de mudar a duração da seção.
  const barIndex = Math.min(cursor.bar, Math.max(0, count - 1));
  const at: LineCursor = { bar: barIndex, step: Math.min(cursor.step, (bars[barIndex] ?? []).length) };
  const current = bars[at.bar]?.[at.step];
  const room = roomAt(bars, at, ts);
  const atBeat = at.bar * barLen + barBeats((bars[at.bar] ?? []).slice(0, at.step));
  const chordHere =
    chords.find((c) => atBeat >= c.start && atBeat < c.end) ?? chords[chords.length - 1];
  const chordShown = beat === null ? chordHere : (chords.find((c) => beat >= c.start && beat < c.end) ?? chordHere);
  const marks = chordShown?.chord ? chordMarks(chordShown.chord) : [];

  // A barra com o braço cobre boa parte da janela: a grade acompanha o ponto em uso.
  const shown = sounding ?? at;
  const shownId = `line-${shown.bar}-${shown.step}`;
  useEffect(() => {
    document.getElementById(shownId)?.scrollIntoView?.({ block: "nearest" });
  }, [shownId, chosen]);

  const write = (chosenFigure: FigureId, note: { midi: number; string: number } | null) => {
    const result = writeStep(bars, at, chosenFigure, note, ts, count);
    if (!result) return;
    store(result.bars);
    setCursor(result.cursor);
  };
  const inputFigure: FigureId = isRest(figure) ? "seminima" : figure;
  const pickFigure = (next: FigureId) => {
    if (isRest(next)) return write(next, null);
    setFigure(next);
    if (current && !isRest(current.figure)) {
      const changed = changeFigure(bars, at, next, ts);
      if (changed) store(changed);
    }
  };
  const pickStep = (to: LineCursor) => {
    setCursor(to);
    const step = bars[to.bar]?.[to.step];
    if (step && !isRest(step.figure)) setFigure(step.figure);
  };

  // Sugestões: perto da troca, as notas que preparam o próximo acorde.
  const spanIndex = reading.spans.findIndex((s) => atBeat >= s.start && atBeat < s.end);
  const span = reading.spans[spanIndex];
  const nextSpan = reading.spans[spanIndex + 1];
  const target = nextSpan ? nextSpan.chord : after;
  const targetSymbol = nextSpan ? nextSpan.symbol : after?.symbol;
  const suggestions =
    span?.chord && target && span.end - atBeat <= 2 && room > 0 ? suggestApproaches(span.chord, target, key) : [];
  const arrival = nextSpan && reading.notes.find((n) => n.beat === nextSpan.start);
  const suggested = suggestions.flatMap((s) => {
    const midi = suggestionMidi(s, target!, arrival?.midi ?? null);
    return midi === null ? [] : [{ ...s, midi }];
  });

  const copies = chart.flatMap((other, i) => {
    const source = activeLine(lines, i);
    const same =
      i !== chosen &&
      other.chords.length === section.chords.length &&
      other.chords.every(
        (c, k) => c.placed.symbol === section.chords[k].placed.symbol && c.beats === section.chords[k].beats
      );
    return source && same && !isEmptyLine(source.bars) ? [{ name: other.name || "Sem nome", index: i, source }] : [];
  });

  const hidden = bars.slice(count).some((b) => b.length > 0);
  const empty = isEmptyLine(bars);

  return (
    <>
      <section className="panel flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3" aria-label="Como tocar">
        <BackingControls
          playing={player.playing}
          bpm={bpm}
          onBpm={setBpm}
          ranges={chart.flatMap((s, i) =>
            s.chords.length > 0
              ? [{ id: String(i), label: `${s.name || "Sem nome"}${bassLines[i] ? " (com linha)" : ""}` }]
              : []
          )}
          range={String(chosen)}
          onRange={(id) => {
            setChosen(Number(id));
            setCursor(START);
          }}
          loop={loop}
          onLoop={(on) => {
            setLoop(on);
            player.setLoop(on);
          }}
          onMute={player.setMuted}
        />
      </section>

      {empty && (
        <section className="panel flex flex-col gap-3 px-5 py-4" aria-label="Começar a linha">
          <p>Esta seção ainda não tem linha. Clique no braço para escrever ou comece por aqui:</p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() =>
                store(
                  rootLine(
                    chords.map((c) => ({ ...c, support: c.chord && bassMidi(c.chord) })),
                    count,
                    ts,
                    BASS_4_STRING
                  )
                )
              }
            >
              Preencher com a tônica
            </Button>
            {copies.map((c) => (
              <Button key={c.index} onClick={() => store(barsAt(c.source, transpose, BASS_4_STRING))}>
                Copiar de {c.name}
              </Button>
            ))}
          </div>
        </section>
      )}

      <section className="panel flex flex-col gap-3 px-5 py-4" aria-label="Compassos">
        <div className="flex flex-wrap gap-x-2 gap-y-4">
          {Array.from({ length: count }, (_, b) => {
            const bar = bars[b] ?? [];
            const left = barLen - barBeats(bar);
            const inBar = chords.filter((c) => c.start < (b + 1) * barLen && c.end > b * barLen);
            return (
              <div key={b} className="line-bar" role="group" aria-label={`Compasso ${b + 1}`}>
                <span className="text-sm text-fg-soft">
                  {b + 1} <strong className="text-lilac">{inBar.map((c) => c.symbol).join("  ")}</strong>
                </span>
                <div className="flex gap-1">
                  {bar.map((step, s) => {
                    const note = reading.notes.find((n) => n.bar === b && n.step === s);
                    const role = note
                      ? noteRole(note, !!chords.find((c) => note.beat >= c.start && note.beat < c.end)?.chord)
                      : "";
                    const prepares = note && note.approach.length > 0 && note.degree !== "T" ? note.approachTo : null;
                    const name = note?.name ?? (step.midi === null ? "pausa" : "além do fim");
                    return (
                      <button
                        key={s}
                        id={`line-${b}-${s}`}
                        type="button"
                        className={`line-step ${sounding && sounding.bar === b && sounding.step === s ? "line-step-on" : ""}`}
                        style={{ width: `${stepBeats(step) * REM_PER_BEAT}rem` }}
                        aria-pressed={beat === null && at.bar === b && at.step === s}
                        aria-label={[
                          name,
                          step.midi !== null && FIGURE_LABELS[step.figure],
                          role && (role === "T" ? "tônica" : role),
                          prepares && `prepara ${prepares}`,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                        onClick={() => pickStep({ bar: b, step: s })}
                      >
                        <span className={note ? "text-lg" : "text-xs"}>{name}</span>
                        <span className="text-xs">
                          {role}
                          {prepares && note?.degree && " →"}
                        </span>
                      </button>
                    );
                  })}
                  {left > 0 && (
                    <button
                      id={`line-${b}-${bar.length}`}
                      type="button"
                      className="line-step line-step-empty"
                      style={{ width: `${left * REM_PER_BEAT}rem` }}
                      aria-pressed={beat === null && at.bar === b && at.step === bar.length}
                      aria-label={`Escrever no compasso ${b + 1}`}
                      onClick={() => setCursor({ bar: b, step: bar.length })}
                    >
                      <Icon name="plus" size={16} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {hidden && (
          <p className="text-sm text-notice">
            A linha tem compassos além do fim da seção. Eles ficam guardados, mas não tocam.
          </p>
        )}
      </section>

      {!empty && (
        <>
          <div>
            <StaveDisplayToggle value={staveDisplay} onChange={setStaveDisplay} />
          </div>
          <RhythmStaff ref={staff} tex={tex} displayMode={staveDisplay} live={player.playing} />
          <LineSummary reading={reading} bars={bars.slice(0, count)} barLen={barLen} />
        </>
      )}

      <Deck label="Escrever a linha">
        <Button
          look={player.playing ? "line" : "primary"}
          className="min-w-32"
          onClick={() => {
            if (player.playing) return player.stop();
            player.start({ backing, timeSignature: ts, secPerBeat: secondsPerBeat(bpm, ts), loop });
          }}
        >
          <Icon name={player.playing ? "stop" : "play"} />
          {!player.playing ? "Tocar" : player.position.count > 0 ? `Contagem ${player.position.count}` : "Parar"}
        </Button>
        <div className="seg" role="group" aria-label="Duração">
          {LINE_FIGURES.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={f === inputFigure}
              disabled={player.playing || FIGURES[f].beats > room}
              onClick={() => pickFigure(f)}
            >
              {FIGURE_LABELS[f].replace(/ de semínima$/, "")}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          <Button
            size="icon"
            aria-label="Mover nota para trás"
            disabled={player.playing || !current || at.step === 0}
            onClick={() => {
              store(moveStep(bars, at, -1)!);
              setCursor({ ...at, step: at.step - 1 });
            }}
          >
            <Icon name="left" />
          </Button>
          <Button
            size="icon"
            aria-label="Mover nota para frente"
            disabled={player.playing || !current || at.step >= bars[at.bar].length - 1}
            onClick={() => {
              store(moveStep(bars, at, 1)!);
              setCursor({ ...at, step: at.step + 1 });
            }}
          >
            <Icon name="right" />
          </Button>
          <Button
            size="icon"
            aria-label="Apagar nota"
            disabled={player.playing || !current}
            onClick={() => {
              store(removeStep(bars, at));
              setCursor(at);
            }}
          >
            <Icon name="trash" />
          </Button>
          <Button size="small" disabled={player.playing || past.length === 0} onClick={undo}>
            Desfazer
          </Button>
        </div>
        <p className="min-w-0 flex-1 text-sm text-fg-soft" role="status">
          {player.playing
            ? chordShown?.symbol
            : room <= 0
              ? "Compasso cheio. Escolha uma nota para trocar."
              : `${current ? "Trocar nota" : "Próxima nota"}: compasso ${at.bar + 1}, em ${chordHere?.symbol}`}
        </p>
        {suggested.length > 0 && !player.playing && (
          <div className="flex w-full flex-wrap items-center gap-2 text-sm" role="group" aria-label="Sugestões">
            <span>Para {targetSymbol}:</span>
            {APPROACHES.map((kind) => {
              const options = suggested.filter((s) => s.kind === kind);
              if (options.length === 0) return null;
              return (
                <span key={kind} className="flex items-center gap-1">
                  <span className="text-fg-soft">{APPROACH_LABELS[kind]}</span>
                  {options.map((s) => (
                    <Button
                      key={s.offset}
                      size="small"
                      aria-label={`${s.note}, aproximação ${APPROACH_LABELS[kind]}`}
                      onClick={() =>
                        write(inputFigure, {
                          midi: s.midi,
                          string: linePosition(s.midi, null, BASS_4_STRING).stringIndex,
                        })
                      }
                    >
                      {s.note}
                    </Button>
                  ))}
                </span>
              );
            })}
          </div>
        )}
        <div className="w-full max-w-3xl">
          <Fretboard
            tuning={BASS_4_STRING}
            marks={marks}
            current={
              sounding
                ? linePosition(sounding.midi, bars[sounding.bar][sounding.step].string, BASS_4_STRING)
                : !player.playing && current && current.midi !== null
                  ? linePosition(current.midi, current.string, BASS_4_STRING)
                  : null
            }
            onNotePlayed={(note, position) => {
              if (!player.playing) write(inputFigure, { midi: noteToMidi(note), string: position.stringIndex });
            }}
          />
        </div>
      </Deck>
    </>
  );
}

/** Altura da sugestão perto da nota de chegada; null = não existe no braço. */
function suggestionMidi(s: Suggestion, target: NonNullable<LineChord["chord"]>, arrival: number | null): number | null {
  const [low, high] = lineRange(BASS_4_STRING);
  const root = bassMidi(target);
  const known = arrival !== null && (arrival - root) % 12 === 0;
  // Sem chegada escrita, vale a tônica grave ou, se faltar braço embaixo dela, a de cima.
  const bases = known ? [arrival] : [root, root + 12];
  const offsets = s.kind === "dominant" ? [-5, 7] : [s.offset];
  for (const base of bases) {
    for (const offset of offsets) {
      const midi = base + offset;
      if (midi >= low && midi <= high && midi % 12 === pitchClassOf(s.note)) return midi;
    }
  }
  return null;
}
