import { useEffect, useMemo, useRef, useState } from "react";
import { BASS_4_STRING } from "../config/instrument";
import { clearDbFailure, ignoreDbError } from "../db/failure";
import { deleteTake, getTakes, saveTake } from "../db/takes";
import { secondsPerBeat } from "../engine/backing";
import { addVersion, LINE_FRETS, lineToTex, type BassLine } from "../engine/bass-line";
import { CHALLENGES, type ChallengeId } from "../engine/challenges";
import { chordMarks } from "../engine/chord-fretboard";
import {
  chordsAround,
  describeLate,
  describeTake,
  fitToGrid,
  keyPosition,
  lapBars,
  lapsOf,
  msLate,
  notesToBars,
  playedChords,
  repeatChords,
  sameSection,
  takeBacking,
  takeBeats,
  takeChords,
  type PlayedNote,
  type Take,
} from "../engine/improv";
import { countRests, noteRole, readLine } from "../engine/line-analysis";
import { noteToMidi } from "../engine/note-utils";
import { beatsPerBar } from "../engine/rhythm-engine";
import type { SongDraft } from "../engine/song-draft";
import type { FretPosition } from "../engine/theory-tex";
import { useBackingPlayer } from "../hooks/useBackingPlayer";
import { sectionBeatsOf, studyBpm, useSongChart } from "../hooks/useSongChart";
import { useAppStore } from "../store/useAppStore";
import { BackingControls } from "./BackingControls";
import { Fretboard } from "./Fretboard";
import { ChallengeSelect, LineSummary } from "./LineSummary";
import { RhythmStaff, type RhythmStaffHandle } from "./RhythmStaff";
import { StaveDisplayToggle } from "./StaveDisplayToggle";
import { Button, Deck, Icon, Segmented } from "./ui";

/** Gravação em andamento: o improviso sem o que só se sabe no fim. */
interface Session extends Omit<Take, "id" | "createdAt"> {
  /** Último tempo ouvido, em semínimas. */
  last: number;
}

/** Nota adiantada na contagem vale como a primeira, se vier até este tanto antes. */
const PICKUP_BEATS = 0.25;
const MIN_BEATS = 0.1;
const LAPS = [1, 2, 4];
const FIRST_FRETS = [0, 1, 2, 3];

const isField = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest("input, textarea, select");
const countDown = (left: number, unit: number) =>
  `${Math.ceil(left)} ${unit === 8 ? "colcheia" : "tempo"}${Math.ceil(left) > 1 ? "s" : ""}`;
const takeName = (take: Take) =>
  `${take.section}, ${new Date(take.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;

/**
 * Improviso (etapa 7c): tocar no braço ou no teclado sobre a base, gravar as notas, ouvir de
 * volta e ler o que foi tocado. O som é o do app; nada passa pelo microfone.
 */
export function SongImprov({ draft, onLines }: { draft: SongDraft; onLines: (lines: BassLine[]) => void }) {
  const { timeSignature: ts, transpose, lines, id: songId, stored } = draft;
  const { chart, key } = useSongChart(draft);
  const clef = useAppStore((s) => s.clef);
  const staveDisplay = useAppStore((s) => s.staveDisplay);
  const setStaveDisplay = useAppStore((s) => s.setStaveDisplay);

  const [chosen, setChosen] = useState(() => Math.max(0, chart.findIndex((s) => s.chords.length > 0)));
  const [laps, setLaps] = useState(2);
  const [bpm, setBpm] = useState(() => studyBpm(draft));
  const [challenge, setChallenge] = useState<ChallengeId>("none");
  const [firstFret, setFirstFret] = useState(0);
  const [takes, setTakes] = useState<Take[]>([]);
  const [shownId, setShownId] = useState<string | null>(null);
  const [asPlayed, setAsPlayed] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  /** Improvisos que o banco não conseguiu gravar: estão só na tela. */
  const [unsaved, setUnsaved] = useState<string[]>([]);
  const [mode, setMode] = useState<"record" | "play">("record");
  const [beat, setBeat] = useState<number | null>(null);
  const [pressed, setPressed] = useState<FretPosition | null>(null);

  useEffect(() => {
    if (!stored) return;
    let cancelled = false;
    getTakes(songId)
      .then((list) => {
        if (cancelled) return;
        setTakes(list);
        setShownId(list[0]?.id ?? null);
      })
      .catch(ignoreDbError);
    return () => {
      cancelled = true;
    };
  }, [songId, stored]);

  const section = chart[chosen];
  const chords = useMemo(() => repeatChords(section, laps), [section, laps]);
  const take = takes.find((t) => t.id === shownId) ?? null;

  // O improviso escolhido, lido na divisão de colcheia.
  const shown = useMemo(() => {
    if (!take) return null;
    const barLen = beatsPerBar(take.timeSignature);
    const total = takeBeats(take);
    const { notes, merged } = fitToGrid(take.notes, total, barLen);
    const lined = takeChords(take);
    const reading = readLine(notes, { chords: lined, key: take.key });
    return { barLen, total, notes, chords: lined, reading, facts: describeTake(take, notes, merged, reading) };
  }, [take]);
  const tex = useMemo(() => {
    if (!take || !shown) return "";
    const count = Math.ceil(shown.total / shown.barLen);
    return lineToTex(notesToBars(shown.notes, take.timeSignature, count, true), {
      ts: take.timeSignature,
      count,
      clef,
      tempo: 60 / secondsPerBeat(take.bpm, take.timeSignature),
      key: take.key,
      tuning: BASS_4_STRING,
      chords: shown.chords,
    });
  }, [take, shown, clef]);

  const staff = useRef<RhythmStaffHandle>(null);
  const session = useRef<Session | null>(null);
  const holding = useRef<(() => void) | null>(null);
  const isRunning = useRef<() => boolean>(() => false);
  // Improviso longo não cabe na tela: ela segue o cursor, até o usuário rolar por conta própria.
  const follow = useRef(true);
  const scrolledTo = useRef(0);
  /** Rola e lembra onde parou, para distinguir da rolagem do usuário. */
  const scrollTo = (target: Element | null, block: ScrollLogicalPosition) => {
    target?.scrollIntoView?.({ block });
    scrolledTo.current = target?.closest("main")?.scrollTop ?? 0;
  };
  /** Altura do destaque do compasso na página; null = ainda não vista nesta escuta. */
  const cursorTop = useRef<number | null>(null);
  /** O AlphaTab move o destaque quando quer: rola quando ele de fato mudou de linha. */
  const followCursor = () => {
    const cursor = document.querySelector("#improv-staff .at-cursor-bar");
    if (!follow.current || !cursor) return;
    const top = Math.round(cursor.getBoundingClientRect().top + (cursor.closest("main")?.scrollTop ?? 0));
    if (cursorTop.current !== null && Math.abs(top - cursorTop.current) > 2) scrollTo(cursor, "nearest");
    cursorTop.current = top;
  };
  /** Traz a parte pedida para o alto da tela, depois que ela for desenhada. */
  const reveal = (id: string) => requestAnimationFrame(() => scrollTo(document.getElementById(id), "start"));

  const store = (next: Take) =>
    saveTake(next)
      .then(() => {
        setUnsaved((ids) => (ids.includes(next.id) ? ids.filter((id) => id !== next.id) : ids));
        return true;
      })
      .catch((e) => {
        ignoreDbError(e);
        setUnsaved((ids) => [...ids.filter((id) => id !== next.id), next.id]);
        return false;
      });

  /** Fim da gravação, sozinho ou pelo botão: guarda o que foi tocado. */
  const finish = (done: Session) => {
    holding.current?.();
    session.current = null;
    const { last, ...played } = done;
    const heard = playedChords(played.chords, last);
    if (played.notes.length === 0 || heard.length === 0) {
      return setMessage("Nenhuma nota tocada. Nada foi guardado.");
    }
    const next: Take = { ...played, chords: heard, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    setTakes((list) => [next, ...list]);
    setShownId(next.id);
    reveal("improv-takes");
    void store(next);
  };

  const player = useBackingPlayer((now) => {
    const recording = session.current;
    if (now === null) {
      setBeat(null);
      staff.current?.updatePosition(0);
      if (recording && !isRunning.current()) finish(recording);
      return;
    }
    if (recording) {
      recording.last = now;
      return setBeat(Math.floor(now * 2) / 2);
    }
    if (!take || !shown) return;
    staff.current?.updatePosition(now * secondsPerBeat(take.bpm, take.timeSignature) * 1000);
    followCursor();
    setBeat(Math.max(0, ...[...shown.chords.map((c) => c.start), ...shown.notes.flatMap((n) => [n.beat, n.beat + n.beats])].filter((s) => s <= now)));
  });
  useEffect(() => {
    isRunning.current = () => player.heardBeat() !== null;
  });

  const record = () => {
    (document.activeElement as HTMLElement | null)?.blur?.(); // as teclas passam a ser do baixo
    holding.current?.();
    setMode("record");
    setMessage("");
    setConfirming(false);
    session.current = {
      songId,
      section: section.name || "Sem nome",
      chords,
      lapBeats: sectionBeatsOf(section),
      timeSignature: ts,
      key,
      transpose,
      bpm,
      challenge,
      notes: [],
      last: 0,
    };
    player.start({ backing: takeBacking(chords, ts, null), timeSignature: ts, secPerBeat: secondsPerBeat(bpm, ts), loop: false });
  };
  const listen = () => {
    if (!take || !shown) return;
    holding.current?.();
    setMode("play");
    setMessage("");
    const notes = asPlayed ? take.notes.map((n) => ({ ...n, beat: Math.max(0, n.beat) })) : shown.notes;
    player.start({
      backing: takeBacking(take.chords, take.timeSignature, notes),
      timeSignature: take.timeSignature,
      secPerBeat: secondsPerBeat(take.bpm, take.timeSignature),
      loop: false,
      countIn: false,
    });
    reveal("improv-staff");
  };

  /** Uma nota por vez: a nova corta a que estava soando. Devolve como soltar. */
  const press = (position: FretPosition): (() => void) => {
    holding.current?.();
    const midi = noteToMidi(BASS_4_STRING[position.stringIndex]) + position.fret;
    const silence = player.press(midi);
    const recording = session.current;
    const at = player.heardBeat();
    const note: PlayedNote | null =
      recording && at !== null && at > -PICKUP_BEATS ? { ...position, midi, beat: at, beats: MIN_BEATS } : null;
    if (note) recording!.notes.push(note);
    setPressed(position);
    const release = () => {
      if (holding.current !== release) return;
      holding.current = null;
      silence();
      setPressed(null);
      if (note) note.beats = Math.max(MIN_BEATS, (player.heardBeat() ?? recording!.last) - note.beat);
    };
    holding.current = release;
    return release;
  };
  const pressRef = useRef(press);
  useEffect(() => {
    pressRef.current = press;
  });
  useEffect(() => {
    const held = new Map<string, () => void>();
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isField(e.target)) return;
      const position = keyPosition(e.code, firstFret, BASS_4_STRING.length, LINE_FRETS);
      if (!position) return;
      e.preventDefault();
      held.set(e.code, pressRef.current(position));
    };
    const up = (e: KeyboardEvent) => {
      held.get(e.code)?.();
      held.delete(e.code);
    };
    const all = () => {
      held.forEach((release) => release());
      held.clear();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", all);
    return () => {
      all();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", all);
    };
  }, [firstFret]);

  const recording = player.playing && mode === "record";
  const listening = player.playing && mode === "play";
  useEffect(() => {
    const page = document.getElementById("improv-staff")?.closest("main");
    if (!listening || !page) return;
    follow.current = true;
    cursorTop.current = null;
    scrolledTo.current = page.scrollTop;
    const onScroll = () => {
      if (Math.abs(page.scrollTop - scrolledTo.current) > 2) follow.current = false;
    };
    page.addEventListener("scroll", onScroll);
    return () => page.removeEventListener("scroll", onScroll);
  }, [listening]);

  if (!stored) {
    return (
      <section className="panel px-5 py-4" aria-label="Improviso">
        <p>Salve a música para gravar improvisos sobre ela.</p>
      </section>
    );
  }

  const around = chordsAround(
    listening && shown ? shown.chords : takeChords({ chords }),
    beat ?? 0
  );
  const marks = around.now?.chord ? chordMarks(around.now.chord) : [];
  const soundingNote = listening && beat !== null ? shown?.notes.find((n) => beat >= n.beat && beat < n.beat + n.beats) : undefined;

  const place = !take
    ? -1
    : take.transpose !== transpose
      ? -1
      : sameSection(take, section)
        ? chosen
        : chart.findIndex((s) => sameSection(take, s));
  const keep = (lap: number) => {
    if (!take || !shown) return;
    const next = addVersion(lines, { section: place, transpose, bars: lapBars(shown.notes, take, lap) }, crypto.randomUUID());
    onLines(next);
    setMessage(`Guardado em Linha, na seção ${chart[place].name || "Sem nome"}, como ${next[next.length - 1].name}. Salve a música para manter.`);
  };
  const laid = take && shown ? Array.from({ length: lapsOf(take) }, (_, lap) => lap) : [];
  const playedLaps = laid.filter((lap) => lapBars(shown!.notes, take!, lap).some((b) => b.length > 0));
  const erase = () => {
    if (!take) return;
    const rest = takes.filter((t) => t !== take);
    setConfirming(false);
    deleteTake(take.id)
      .then(() => {
        if (unsaved.includes(take.id)) clearDbFailure(); // o aviso era deste improviso
        setTakes(rest);
        setShownId(rest[0]?.id ?? null);
      })
      .catch(ignoreDbError);
  };

  return (
    <>
      <section className="panel flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3" aria-label="Como tocar">
        <BackingControls
          playing={player.playing}
          bpm={bpm}
          onBpm={setBpm}
          ranges={chart.flatMap((s, i) => (s.chords.length > 0 ? [{ id: String(i), label: s.name || "Sem nome" }] : []))}
          range={String(chosen)}
          onRange={(id) => setChosen(Number(id))}
          onMute={player.setMuted}
          bass={false}
          repeats={false}
        />
        <Segmented
          label="Voltas"
          options={LAPS.map((n) => ({ id: n, label: `${n} ${n === 1 ? "volta" : "voltas"}` }))}
          value={laps}
          onChange={setLaps}
          disabled={player.playing}
        />
        <ChallengeSelect value={challenge} onChange={setChallenge} disabled={player.playing} />
        {challenge !== "none" && <span className="text-sm text-fg-soft">{CHALLENGES[challenge].rule}</span>}
        <label className="flex items-center gap-2 text-sm text-fg-soft">
          Teclado a partir da casa
          <select
            className="field text-sm"
            disabled={player.playing}
            value={firstFret}
            onChange={(e) => setFirstFret(Number(e.target.value))}
          >
            {FIRST_FRETS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </label>
        <p className="w-full text-sm text-fg-soft">
          Toque no braço ou no teclado do computador: a fila do Z é a corda mais grave; as do A, do Q e
          do 1 são as seguintes. A nota dura enquanto você segura.
        </p>
      </section>

      {takes.length === 0 && !recording && (
        <section className="panel px-5 py-4" aria-label="Improvisos">
          <p>Nenhum improviso gravado nesta música. Clique em Gravar e toque depois da contagem.</p>
        </section>
      )}

      {take && shown && !recording && (
        <>
          <section id="improv-takes" className="panel flex scroll-mt-4 flex-wrap items-center gap-3 px-5 py-4" aria-label="Improvisos">
            <select
              className="field text-sm"
              aria-label="Improviso"
              disabled={player.playing}
              value={take.id}
              onChange={(e) => {
                setShownId(e.target.value);
                setConfirming(false);
                setMessage("");
              }}
            >
              {takes.map((t) => (
                <option key={t.id} value={t.id}>
                  {takeName(t)}
                </option>
              ))}
            </select>
            <span className="text-sm text-fg-soft">{take.bpm} BPM</span>
            {place === -1 ? (
              <span className="text-sm text-fg-soft">
                O tom, os acordes ou as durações mudaram desde a gravação: ela toca, mas não vira linha.
              </span>
            ) : (
              playedLaps.map((lap) => (
                <Button key={lap} size="small" disabled={player.playing} onClick={() => keep(lap)}>
                  {laid.length === 1 ? "Guardar como linha" : `Guardar volta ${lap + 1} como linha`}
                </Button>
              ))
            )}
            {unsaved.includes(take.id) && (
              <span className="flex flex-wrap items-center gap-2" role="group" aria-label="Improviso não gravado">
                <span className="text-sm text-notice">Não foi gravado: some ao sair daqui.</span>
                <Button size="small" onClick={() => void store(take).then((ok) => ok && clearDbFailure())}>
                  Tentar gravar de novo
                </Button>
              </span>
            )}
            {confirming ? (
              <span className="flex flex-wrap items-center gap-2" role="group" aria-label="Apagar improviso">
                <span className="text-sm">Apagar este improviso?</span>
                <Button size="small" onClick={erase}>
                  Sim, apagar
                </Button>
                <Button look="bare" size="small" autoFocus onClick={() => setConfirming(false)}>
                  Não
                </Button>
              </span>
            ) : (
              <Button look="bare" size="small" disabled={player.playing} onClick={() => setConfirming(true)}>
                Apagar
              </Button>
            )}
          </section>
          <div>
            <StaveDisplayToggle value={staveDisplay} onChange={setStaveDisplay} />
          </div>
          <div id="improv-staff" className="scroll-mt-4">
            <RhythmStaff ref={staff} tex={tex} displayMode={staveDisplay} live={listening} />
          </div>
          <section className="panel flex flex-col gap-3 px-5 py-4" aria-label="O que você tocou">
            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
              {shown.facts.map((f) => (
                <div key={f.label} className="contents">
                  <dt className="text-fg-soft">{f.label}</dt>
                  <dd>{f.text}</dd>
                </div>
              ))}
            </dl>
            <details>
              <summary className="cursor-pointer text-sm">Nota a nota</summary>
              <table className="mt-2 w-full max-w-xl text-left text-sm">
                <thead className="text-fg-soft">
                  <tr>
                    {["Compasso", "Tempo", "Nota", "No acorde", "Diferença"].map((h) => (
                      <th key={h} scope="col" className="py-1 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.notes.map((n, i) => {
                    const chord = shown.chords.find((c) => n.beat >= c.start && n.beat < c.end);
                    const unit = 4 / take.timeSignature.unit;
                    return (
                      <tr key={n.beat}>
                        <td className="py-0.5">{n.bar + 1}</td>
                        <td>{((n.beat - n.bar * shown.barLen) / unit + 1).toLocaleString("pt-BR")}</td>
                        <td>{shown.reading.notes[i].name}</td>
                        <td>
                          {noteRole(shown.reading.notes[i], !!chord?.chord) || "?"} em {chord?.symbol}
                        </td>
                        <td>{describeLate(msLate(n, take))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </details>
          </section>
          <LineSummary
            reading={shown.reading}
            rests={countRests(shown.notes, shown.total)}
            notes={shown.notes}
            barLen={shown.barLen}
            total={shown.total}
            challenge={take.challenge}
          />
        </>
      )}

      <Deck label="Improvisar">
        {message && (
          <p role="status" aria-label="Aviso" className="w-full text-sm text-notice">
            {message}
          </p>
        )}
        <Button
          look={recording ? "line" : "primary"}
          className="min-w-36"
          disabled={listening}
          onClick={() => (recording ? player.stop() : record())}
        >
          <Icon name={recording ? "stop" : "note"} />
          {!recording ? "Gravar" : player.position.count > 0 ? `Contagem ${player.position.count}` : "Parar"}
        </Button>
        {take && !recording && (
          <>
            <Button onClick={() => (listening ? player.stop() : listen())}>
              <Icon name={listening ? "stop" : "play"} />
              {listening ? "Parar" : "Ouvir"}
            </Button>
            <Segmented
              label="Como ouvir"
              options={[
                { id: "played", label: "Como toquei" },
                { id: "grid", label: "No tempo" },
              ]}
              value={asPlayed ? "played" : "grid"}
              onChange={(id) => setAsPlayed(id === "played")}
              disabled={player.playing}
            />
          </>
        )}
        <p className="flex min-w-40 flex-1 items-baseline gap-3" role="status" aria-label="Acorde">
          <strong className="text-2xl">{around.now?.symbol}</strong>
          {around.next && (
            <span className="text-fg-soft">
              {recording && beat !== null ? `${around.next.symbol} em ${countDown(around.left / (4 / ts.unit), ts.unit)}` : `depois, ${around.next.symbol}`}
            </span>
          )}
        </p>
        <div className="w-full max-w-3xl">
          <Fretboard
            tuning={BASS_4_STRING}
            marks={marks}
            current={pressed ?? soundingNote ?? null}
            onPress={(_, position) => press(position)}
          />
        </div>
      </Deck>
    </>
  );
}
