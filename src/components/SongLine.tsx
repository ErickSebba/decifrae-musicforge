import { useEffect, useMemo, useRef, useState } from "react";
import { BASS_4_STRING } from "../config/instrument";
import { bassMidi, buildBacking, secondsPerBeat } from "../engine/backing";
import {
  activeLine,
  addVersion,
  barBeats,
  barCount,
  barsAt,
  changeFigure,
  changePitch,
  chooseVersion,
  figureFits,
  fitBars,
  isEmptyLine,
  isRest,
  lineNotes,
  linePosition,
  lineToTex,
  moveStep,
  removeStep,
  roomAt,
  rootLine,
  stepBeats,
  tiedTo,
  toggleTie,
  writePair,
  writeStep,
  type BassLine,
  type LineBar,
  type LineCursor,
} from "../engine/bass-line";
import { chordMarks } from "../engine/chord-fretboard";
import type { ChallengeId } from "../engine/challenges";
import { applyGroove, approachMidi, enclosureMidis, groovesFor, landmarkMidis, startMidis } from "../engine/grooves";
import {
  APPROACH_LABELS,
  lineChords,
  noteRole,
  prepares,
  readLine,
  spellMidi,
  suggestApproaches,
  type ApproachKind,
} from "../engine/line-analysis";
import { noteToMidi } from "../engine/note-utils";
import { beatsPerBar } from "../engine/rhythm-engine";
import { FIGURE_LABELS, type FigureId } from "../engine/rhythm-generator";
import type { SongDraft } from "../engine/song-draft";
import { useBackingPlayer } from "../hooks/useBackingPlayer";
import { sectionBeatsOf, studyBpm, useSongChart } from "../hooks/useSongChart";
import { useAppStore } from "../store/useAppStore";
import { BackingControls } from "./BackingControls";
import { Fretboard } from "./Fretboard";
import { LineSummary } from "./LineSummary";
import { RhythmStaff, type RhythmStaffHandle } from "./RhythmStaff";
import { StaveDisplayToggle } from "./StaveDisplayToggle";
import { Button, Deck, Icon, Segmented } from "./ui";

/** Nome curto na barra; o completo fica para leitores de tela. */
const LINE_FIGURES: [FigureId, string][] = [
  ["semibreve", "semibreve"],
  ["minima", "mínima"],
  ["seminima-pontuada", "pontuada"],
  ["seminima", "semínima"],
  ["colcheia", "colcheia"],
  ["pausa-seminima", "pausa"],
];
/** As menos usadas ficam em uma lista, para a barra caber em janela pequena. */
const MORE_FIGURES: [FigureId, string][] = [
  ["pausa-colcheia", "½ pausa"],
  ["semicolcheia", "semicolcheia"],
  ["tercina", "tercina"],
  ["minima-pontuada", "mínima pont."],
  ["colcheia-pontuada", "colcheia pont."],
  ["pausa-semicolcheia", "¼ pausa"],
  ["pausa-tercina", "pausa tercina"],
];
/** O que fica fixo enquanto se escreve: nada, o ritmo (só mudam as notas) ou as notas. */
type Lock = "none" | "rhythm" | "notes";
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
  const [lockChoice, setLock] = useState<Lock>("none");
  const [past, setPast] = useState<{ lines: BassLine[]; section: number; cursor: LineCursor }[]>([]);
  const [bpm, setBpm] = useState(() => studyBpm(draft));
  const [loop, setLoop] = useState(true);
  const [challenge, setChallenge] = useState<ChallengeId>("none");

  const total = sectionBeatsOf(section);
  const count = barCount(total, ts);
  const barLen = beatsPerBar(ts);
  const line = activeLine(lines, chosen);
  const written = useMemo(() => (line ? barsAt(line, transpose, BASS_4_STRING) : []), [line, transpose]);
  const bars = useMemo(() => fitBars(written, ts), [written, ts]);
  // Sem notas não há o que travar.
  const lock: Lock = isEmptyLine(bars) ? "none" : lockChoice;

  const chords = useMemo(() => lineChords(section), [section]);
  const after = chart.slice(chosen + 1).find((s) => s.chords.length > 0)?.chords[0].placed.chord ?? null;
  const notes = useMemo(() => lineNotes(bars, ts, total), [bars, ts, total]);
  const placed = useMemo(
    () => notes.map((n) => ({ ...n, ...linePosition(n.midi, bars[n.bar][n.step].string, BASS_4_STRING) })),
    [notes, bars]
  );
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

  const remember = () => setPast([...past.slice(-49), { lines, section: chosen, cursor }]);
  /** Grava a mudança no rascunho; em outro tom, a linha passa a valer no tom atual. */
  const store = (next: LineBar[]) => {
    remember();
    const changed: BassLine = line
      ? { ...line, transpose, bars: next }
      : { id: crypto.randomUUID(), section: chosen, name: "Versão 1", transpose, bars: next, active: true };
    onLines(line ? lines.map((l) => (l === line ? changed : l)) : [...lines, changed]);
  };
  const undo = () => {
    // Volta também à seção em que a mudança foi feita, para ela aparecer.
    const last = past[past.length - 1];
    onLines(last.lines);
    setPast(past.slice(0, -1));
    const back = activeLine(last.lines, last.section);
    if (last.section !== chosen || !back || isEmptyLine(back.bars)) setLock("none");
    setChosen(last.section);
    setCursor(last.cursor);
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
  // Tocando, quem rola a tela para ler a pauta não é puxado de volta à grade.
  const follow = useRef(true);
  const scrolledTo = useRef(0);
  const { playing } = player;
  useEffect(() => {
    follow.current = true;
    const page = document.getElementById("line-grid")?.closest("main");
    if (!playing || !page) return;
    scrolledTo.current = page.scrollTop;
    const onScroll = () => {
      if (Math.abs(page.scrollTop - scrolledTo.current) > 2) follow.current = false;
    };
    page.addEventListener("scroll", onScroll);
    return () => page.removeEventListener("scroll", onScroll);
  }, [playing]);
  useEffect(() => {
    if (!follow.current) return;
    const step = document.getElementById(shownId);
    step?.scrollIntoView?.({ block: "nearest" });
    scrolledTo.current = step?.closest("main")?.scrollTop ?? 0;
  }, [shownId, chosen, bars]);

  const write = (chosenFigure: FigureId, note: { midi: number; string: number } | null) => {
    const result = writeStep(bars, at, chosenFigure, note, ts, count);
    if (!result) return;
    setLock("none"); // a trava de antes de esvaziar a seção não volta sozinha
    store(result.bars);
    setCursor(result.cursor);
  };
  // Trocar uma nota mantém a duração dela; a figura escolhida vale para notas novas.
  const inputFigure: FigureId = current && !isRest(current.figure) ? current.figure : figure;
  /** Clique no braço: escreve, ou só troca a altura com o ritmo travado. */
  const play = (note: { midi: number; string: number }) => {
    if (player.playing || lock === "notes") return;
    if (lock === "none") return write(inputFigure, note);
    const result = changePitch(bars, at, note, count, ts);
    if (!result) return;
    store(result.bars);
    setCursor(result.cursor);
  };
  const pickFigure = (next: FigureId) => {
    if (isRest(next)) return write(next, null);
    setFigure(next);
    if (current && !isRest(current.figure)) {
      const changed = changeFigure(bars, at, next, ts);
      if (changed) store(changed);
    }
  };
  const figureBlocked = (f: FigureId) =>
    player.playing || lock === "rhythm" || !figureFits(f, room) || (lock === "notes" && isRest(f));
  // Ligar muda o ritmo e escreve notas: só com a linha livre.
  const tied = lock === "none" && !player.playing ? toggleTie(bars, at, inputFigure, ts, count) : null;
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
    span?.chord && target && span.end - atBeat <= 2 && (lock === "none" ? room > 0 : lock === "rhythm" && current?.midi != null) ? suggestApproaches(span.chord, target, key) : [];
  const arrival = nextSpan && reading.notes.find((n) => n.beat === nextSpan.start);
  const suggested = suggestions.flatMap((s) => {
    const midi = approachMidi(s, target!, arrival?.midi ?? null, BASS_4_STRING);
    return midi === null ? [] : [{ ...s, midi }];
  });

  // O cerco são duas colcheias que levam até a troca: só cabe no último tempo do acorde.
  const around =
    suggestions.length > 0 && lock === "none" && span!.end - atBeat === 1 && (!current || stepBeats(current) === 1)
      ? enclosureMidis(target!, arrival?.midi ?? null, BASS_4_STRING)
      : null;
  const encloses = around ? [[around.above, around.below], [around.below, around.above]] : [];
  const writeEnclosure = (midis: number[]) => {
    const [a, b] = midis.map((midi) => ({ midi, string: linePosition(midi, null, BASS_4_STRING).stringIndex }));
    const result = writePair(bars, at, [a, b], ts, count);
    if (!result || player.playing) return;
    store(result.bars);
    setCursor(result.cursor);
  };

  const fill = (supports: (number | null)[]) =>
    store(rootLine(chords.map((c, i) => ({ ...c, support: supports[i] })), count, ts, BASS_4_STRING));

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

  const versions = lines.filter((l) => l.section === chosen);
  const stray = lines.filter((l) => l.section === null);
  const change = (next: BassLine[]) => {
    remember();
    onLines(next);
    setCursor(START);
  };
  const groove = (id: string) => {
    const found = groovesFor(ts).find((g) => g.id === id);
    if (!found || chords.length === 0) return;
    const keep = lock === "notes" ? bars : null;
    store(applyGroove(found, { chords, count, ts, key, after, tuning: BASS_4_STRING, keep }));
    setCursor(START);
  };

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
            setLock("none");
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
          <p>Esta seção ainda não tem linha. Clique no braço para escrever, aplique uma levada ou comece por aqui:</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => fill(chords.map((c) => c.chord && bassMidi(c.chord)))}>Preencher com a tônica</Button>
            <Button onClick={() => fill(startMidis(chords, "3"))}>Com a 3ª</Button>
            <Button onClick={() => fill(startMidis(chords, "5"))}>Com a 5ª</Button>
            <Button onClick={() => fill(landmarkMidis(chords, BASS_4_STRING))}>Com marcos próximos</Button>
            {copies.map((c) => (
              <Button key={c.index} onClick={() => store(fitBars(barsAt(c.source, transpose, BASS_4_STRING), ts))}>
                Copiar de {c.name}
              </Button>
            ))}
          </div>
        </section>
      )}

      <section id="line-grid" className="panel flex flex-col gap-3 px-5 py-4" aria-label="Compassos">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select
            className="field text-sm"
            aria-label="Levada"
            disabled={player.playing || lock === "rhythm"}
            value=""
            onChange={(e) => groove(e.target.value)}
          >
            <option value="" disabled>
              Aplicar levada
            </option>
            {groovesFor(ts).map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <Segmented
            label="Travar"
            options={[
              { id: "none", label: "Livre" },
              { id: "rhythm", label: "Travar ritmo", disabled: empty },
              { id: "notes", label: "Travar notas", disabled: empty },
            ]}
            value={lock}
            onChange={setLock}
            disabled={player.playing}
          />
          {line && (
            <>
              <select
                className="field text-sm"
                aria-label="Versão"
                disabled={player.playing}
                value={line.id}
                onChange={(e) => change(chooseVersion(lines, chosen, e.target.value))}
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              <Button
                size="small"
                disabled={player.playing || empty}
                onClick={() => change(addVersion(lines, line, crypto.randomUUID()))}
              >
                Nova versão
              </Button>
              <Button
                look="bare"
                size="small"
                disabled={player.playing}
                onClick={() => {
                  change(lines.filter((l) => l !== line));
                  setLock("none");
                }}
              >
                Apagar versão
              </Button>
            </>
          )}
          {stray.map((l, i) => (
            <Button
              key={l.id}
              size="small"
              onClick={() =>
                change(
                  lines.map((o) =>
                    o === l
                      ? { ...l, section: chosen, active: true, name: `Versão ${versions.length + 1}` }
                      : o.section === chosen
                        ? { ...o, active: false }
                        : o
                  )
                )
              }
            >
              Trazer linha de seção apagada{stray.length > 1 && ` (${i + 1}, ${l.name})`}
            </Button>
          ))}
        </div>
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
                    const leadsTo = note && prepares(note) && note.degree !== "T" ? note.approachTo : null;
                    const joined = tiedTo(bars, { bar: b, step: s }, ts);
                    const name = note?.name ?? (step.midi === null ? "pausa" : joined ? "ligada" : "além do fim");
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
                          leadsTo && `prepara ${leadsTo}`,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                        onClick={() => pickStep({ bar: b, step: s })}
                      >
                        <span className={note ? "text-lg" : "text-xs"}>{name}</span>
                        <span className="text-xs">
                          {role}
                          {leadsTo && note?.degree && " →"}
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
        {bars !== written && (
          <p className="text-sm text-notice">
            Esta linha foi escrita em outro compasso, e o que não cabe neste não toca. Voltando ao
            compasso anterior, ela volta inteira; se você mudar algo aqui, fica como está na tela.
          </p>
        )}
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
          <LineSummary
            reading={reading}
            rests={bars.slice(0, count).flat().filter((s) => isRest(s.figure)).length}
            notes={placed}
            barLen={barLen}
            total={total}
            challenge={challenge}
            onChallenge={setChallenge}
          />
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
        <div className="flex gap-1">
          <Button
            size="icon"
            aria-label="Mover nota para trás"
            disabled={player.playing || lock !== "none" || !current || at.step === 0}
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
            disabled={player.playing || lock !== "none" || !current || at.step >= bars[at.bar].length - 1}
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
            disabled={player.playing || lock !== "none" || !current}
            onClick={() => {
              store(removeStep(bars, at));
              setCursor(at);
            }}
          >
            <Icon name="trash" />
          </Button>
          <Button
            size="small"
            aria-pressed={!!tiedTo(bars, at, ts)}
            disabled={!tied}
            onClick={() => {
              store(tied!.bars);
              setCursor(tied!.cursor);
            }}
          >
            Ligar à anterior
          </Button>
          <Button size="small" disabled={player.playing || past.length === 0} onClick={undo}>
            Desfazer
          </Button>
        </div>
        <p className="min-w-32 flex-1 text-sm text-fg-soft" role="status">
          {player.playing
            ? chordShown?.symbol
            : lock === "notes"
              ? "Notas travadas: mude a duração ou a levada."
              : lock === "rhythm"
                ? `Ritmo travado: trocar a nota do compasso ${at.bar + 1}, em ${chordHere?.symbol}`
                : room <= 0
              ? "Compasso cheio. Escolha uma nota para trocar."
              : `${current ? "Trocar nota" : "Próxima nota"}: compasso ${at.bar + 1}, em ${chordHere?.symbol}`}
          {chordShown && !chordShown.chord && " Acorde não entendido: corrija em Conferir."}
        </p>
        <div className="seg seg-tight" role="group" aria-label="Duração">
          {LINE_FIGURES.map(([f, short]) => (
            <button
              key={f}
              type="button"
              aria-label={FIGURE_LABELS[f]}
              aria-pressed={f === inputFigure}
              disabled={figureBlocked(f)}
              onClick={() => pickFigure(f)}
            >
              {short}
            </button>
          ))}
        </div>
        <select
          className="field w-36 text-sm"
          aria-label="Mais figuras"
          disabled={player.playing || lock === "rhythm"}
          value={MORE_FIGURES.some(([f]) => f === inputFigure) ? inputFigure : ""}
          onChange={(e) => pickFigure(e.target.value as FigureId)}
        >
          <option value="" disabled>
            Mais…
          </option>
          {MORE_FIGURES.map(([f, short]) => (
            <option key={f} value={f} disabled={figureBlocked(f)}>
              {short}
            </option>
          ))}
        </select>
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
                        play({ midi: s.midi, string: linePosition(s.midi, null, BASS_4_STRING).stringIndex })
                      }
                    >
                      {s.note}
                    </Button>
                  ))}
                </span>
              );
            })}
            {encloses.length > 0 && (
              <span className="flex items-center gap-1">
                <span className="text-fg-soft">cerco</span>
                {encloses.map((midis) => {
                  const names = midis.map((m) => spellMidi(m, null, key)).join(" ");
                  return (
                    <Button key={names} size="small" aria-label={`${names}, cerco`} onClick={() => writeEnclosure(midis)}>
                      {names}
                    </Button>
                  );
                })}
              </span>
            )}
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
              play({ midi: noteToMidi(note), string: position.stringIndex });
            }}
          />
        </div>
      </Deck>
    </>
  );
}

