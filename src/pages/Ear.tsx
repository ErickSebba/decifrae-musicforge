import { useEffect, useMemo, useRef, useState } from "react";
import { EarQuestionView } from "../components/EarQuestionView";
import { Button, Deck, Icon, Segmented } from "../components/ui";
import { getConfusions, saveEase, saveMiss } from "../db/ear-confusions";
import { saveExerciseResult } from "../db/exercise-progress";
import { ignoreDbError } from "../db/failure";
import { getSongs, readSong, type Song } from "../db/songs";
import {
  addMiss,
  answer,
  ask,
  easeItem,
  missesIn,
  rightCount,
  shouldEase,
  startSession,
  topPairs,
  type Confusion,
  type ConfusionPair,
  type EarMode,
  type EarSession,
} from "../engine/ear-session";
import {
  degreeQuestion,
  describeItem,
  EAR_MODES,
  EAR_PASS,
  EAR_SETS,
  earExerciseId,
  intervalQuestion,
  itemLabel,
  itemsSound,
  parseEarExercise,
  passageItems,
  pickTonic,
  progressionQuestion,
  questionSound,
  SESSION_LENGTH,
  songPassages,
  suggestedSet,
  type EarQuestion,
  type IntervalDirection,
} from "../engine/ear-training";
import { shiftKey, transposeSheet, writtenKey } from "../engine/song-key";
import { noteToMidi } from "../engine/note-utils";
import { useEarPlayer } from "../hooks/useEarPlayer";
import { useAppStore } from "../store/useAppStore";

const ALL_SONGS = "todas";
/** De quantas em quantas perguntas a tônica muda. */
const TONIC_EVERY = 5;

const DIRECTIONS: { id: IntervalDirection; label: string }[] = [
  { id: "up", label: "Subindo" },
  { id: "down", label: "Descendo" },
  { id: "both", label: "Os dois" },
];

function passagesOf(song: Song) {
  const sheet = readSong(song);
  const from = writtenKey(sheet, song.key);
  if (!from) return [];
  const sounding = transposeSheet(sheet, from, song.transpose, { extensionWithoutSeventh: song.ninthMode });
  return songPassages(song.title, sounding, shiftKey(from, song.transpose));
}

const pairText = (mode: EarMode, { items: [a, b] }: ConfusionPair) =>
  `${itemLabel(mode, a)} e ${itemLabel(mode, b)}`;

/** Treino de ouvido (etapa 5): escolher, responder a sessão e ver o que mais se confunde. */
export function Ear() {
  const earTarget = useAppStore((s) => s.earTarget);
  const setEarTarget = useAppStore((s) => s.setEarTarget);
  const [initial] = useState(() => (earTarget ? parseEarExercise(earTarget) : null));
  useEffect(() => {
    if (earTarget) setEarTarget(null);
    // só na montagem: consome o alvo que existia ao abrir a página
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [mode, setMode] = useState<EarMode>(initial?.mode ?? "degrees");
  /** Conjunto escolhido à mão em cada modo; sem escolha, vale o sugerido pelas confusões. */
  const [chosen, setChosen] = useState<Partial<Record<EarMode, string>>>(
    initial?.setId ? { [initial.mode]: initial.setId } : {}
  );
  const [direction, setDirection] = useState<IntervalDirection>("up");
  const [songId, setSongId] = useState(ALL_SONGS);
  const [songs, setSongs] = useState<Song[]>([]);
  const [confusions, setConfusions] = useState<Confusion[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [session, setSession] = useState<EarSession | null>(null);
  const [question, setQuestion] = useState<EarQuestion | null>(null);
  const [finished, setFinished] = useState(false);
  const { play, stop } = useEarPlayer();
  const nextButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    // Separadas: sem as músicas, graus e intervalos continuam.
    const load = async () => {
      const saved = await getConfusions().catch(ignoreDbError);
      const list = await getSongs().catch(ignoreDbError);
      if (cancelled) return;
      if (saved) setConfusions(saved);
      if (list) setSongs(list);
      setLoaded(true);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const usable = useMemo(
    () => songs.map((song) => ({ song, passages: passagesOf(song) })).filter((s) => s.passages.length > 0),
    [songs]
  );
  const passages = useMemo(
    () => usable.filter((s) => songId === ALL_SONGS || s.song.id === songId).flatMap((s) => s.passages),
    [usable, songId]
  );
  const setId = mode === "progressions" ? undefined : (chosen[mode] ?? suggestedSet(mode, confusions));
  const items = useMemo(
    () =>
      mode === "progressions" ? passageItems(passages) : EAR_SETS[mode].find((s) => s.id === setId)!.items,
    [mode, passages, setId]
  );
  const worst = topPairs(confusions, mode, items);

  const pose = (next: EarSession, previous: EarQuestion | null) => {
    const item = next.asked[next.asked.length - 1];
    let made: EarQuestion;
    if (mode === "degrees") {
      const before = previous?.mode === "degrees" ? previous.tonic : undefined;
      const change = !before || (next.asked.length - 1) % TONIC_EVERY === 0;
      made = degreeQuestion(item, change ? pickTonic(Math.random, before) : before);
    } else if (mode === "intervals") made = intervalQuestion(item, direction);
    else made = progressionQuestion(item, passages, confusions);
    setSession(next);
    setQuestion(made);
    play(questionSound(made));
  };

  const start = () => {
    setFinished(false);
    // Fixa o conjunto sugerido: ele depende das confusões, que mudam a cada resposta.
    if (setId) setChosen({ ...chosen, [mode]: setId });
    pose(startSession(mode, items, confusions, SESSION_LENGTH[mode]), null);
  };

  const respond = (given: string) => {
    if (!session || !question || session.answers.length === session.asked.length) return;
    const next = answer(session, given);
    setSession(next);
    if (given === question.item) {
      play(itemsSound(question, [question.item]));
      if (shouldEase(next, given)) {
        setConfusions(easeItem(confusions, mode, given));
        saveEase(mode, given).catch(ignoreDbError);
      }
    } else {
      // Certa, escolhida, certa: a diferença se ouve lado a lado.
      play(itemsSound(question, [question.item, given, question.item]));
      setConfusions(addMiss(confusions, mode, question.item, given));
      saveMiss(mode, question.item, given).catch(ignoreDbError);
    }
    if (next.answers.length === next.total) {
      const ratio = rightCount(next) / next.total;
      saveExerciseResult("ear", earExerciseId(mode, setId), ratio, ratio >= EAR_PASS).catch(ignoreDbError);
    }
  };

  const advance = () => {
    if (!session) return;
    if (session.answers.length === session.total) finish();
    else pose(ask(session, confusions), question);
  };
  const finish = () => {
    stop();
    if (session && session.answers.length > 0) setFinished(true);
    else setSession(null);
  };
  const leave = () => {
    stop();
    setSession(null);
    setQuestion(null);
    setFinished(false);
  };

  const answered = session !== null && session.answers.length === session.asked.length;
  // Depois de responder, Enter já leva à próxima.
  useEffect(() => {
    if (answered && !finished) nextButton.current?.focus({ preventScroll: true });
  }, [answered, finished]);

  if (session && question && finished) {
    const count = session.answers.length;
    return (
      <div className="page">
        <h2 className="text-2xl font-semibold">
          {rightCount(session)} de {count} certas ({Math.round((rightCount(session) / count) * 100)}%)
        </h2>
        {count < session.total && (
          <p className="text-fg-soft">Sessão encerrada antes do fim: não entra no Progresso, mas as confusões ficam guardadas.</p>
        )}
        <section className="panel flex flex-col gap-3 px-6 py-5" aria-label="Maiores confusões">
          <h3 className="text-xl font-semibold">Suas maiores confusões</h3>
          {worst.length === 0 ? (
            <p>Nenhuma por enquanto. Experimente um conjunto maior.</p>
          ) : (
            <>
              <ol className="flex flex-col gap-2">
                {worst.map((pair) => {
                  const times = missesIn(session, pair);
                  return (
                    <li key={pair.items.join()} className="flex flex-wrap items-baseline gap-x-3">
                      <strong className="text-lg">{pairText(mode, pair)}</strong>
                      <span className="text-sm text-fg-soft">
                        {times === 0
                          ? "de sessões anteriores"
                          : `${times} ${times === 1 ? "vez" : "vezes"} nesta sessão`}
                      </span>
                    </li>
                  );
                })}
              </ol>
              <p className="text-fg-soft">A próxima sessão começa por aqui.</p>
            </>
          )}
        </section>
        <div className="flex flex-wrap gap-3">
          <Button look="primary" onClick={start}>
            Outra sessão
          </Button>
          <Button onClick={leave}>Escolher outro treino</Button>
        </div>
      </div>
    );
  }

  if (session && question) {
    const given = answered ? session.answers[session.answers.length - 1].answered : null;
    const right = given === question.item;
    return (
      <div className="page">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <p className="min-h-9 text-2xl font-semibold" role="status">
            {!given && (mode === "degrees" ? "Que grau entrou?" : mode === "intervals" ? "Que intervalo é este?" : "Qual é o acorde escondido?")}
            {given && right && <span className="text-good">Certo: {describeItem(question, given)}.</span>}
            {given && !right && (
              <span className="text-bad">
                Era {describeItem(question, question.item)}. Você respondeu {describeItem(question, given)}.
              </span>
            )}
          </p>
          <p className="text-sm text-fg-soft">
            Pergunta {session.asked.length} de {session.total}
          </p>
        </div>
        <EarQuestionView
          key={session.asked.length}
          question={question}
          items={items}
          answered={given}
          onAnswer={respond}
          onOtherNote={(note) => play([{ beat: 0, beats: 0.8, part: "chord", midis: [noteToMidi(note)] }])}
        />
        <Deck label="Sessão">
          <Button onClick={() => play(questionSound(question))}>
            <Icon name="play" />
            Ouvir de novo
          </Button>
          {given && !right && (
            <Button onClick={() => play(itemsSound(question, [question.item, given, question.item]))}>
              Comparar de novo
            </Button>
          )}
          <Button look="bare" className="ml-auto" onClick={finish}>
            Encerrar
          </Button>
          <button ref={nextButton} type="button" className="btn btn-primary min-w-36" disabled={!answered} onClick={advance}>
            {session.asked.length === session.total ? "Ver resultado" : "Próxima"}
          </button>
        </Deck>
      </div>
    );
  }

  const info = EAR_MODES.find((m) => m.id === mode)!;
  return (
    <div className="page">
      <h2 className="page-title">Ouvido</h2>
      <div>
        <Segmented label="Treino" options={EAR_MODES} value={mode} onChange={setMode} />
      </div>
      <section className="panel flex flex-col gap-5 px-6 py-5" aria-label={info.label}>
        <p className="text-lg">{info.hint}</p>
        {mode !== "progressions" && (
          <div className="flex flex-col items-start gap-2">
            <h3 className="text-sm text-fg-soft">O que entra</h3>
            <Segmented
              label="O que entra"
              options={EAR_SETS[mode]}
              value={setId!}
              onChange={(id) => setChosen({ ...chosen, [mode]: id })}
            />
          </div>
        )}
        {mode === "intervals" && (
          <div className="flex flex-col items-start gap-2">
            <h3 className="text-sm text-fg-soft">Direção</h3>
            <Segmented label="Direção" options={DIRECTIONS} value={direction} onChange={setDirection} />
          </div>
        )}
        {mode === "progressions" && loaded && (
          usable.length === 0 ? (
            <p>
              Salve em Músicas uma cifra com pelo menos três acordes diferentes. As perguntas saem dela.
            </p>
          ) : (
            <label className="field-label max-w-md">
              Música
              <select className="field" value={songId} onChange={(e) => setSongId(e.target.value)}>
                <option value={ALL_SONGS}>Todas as músicas</option>
                {usable.map(({ song }) => (
                  <option key={song.id} value={song.id}>
                    {song.title}
                  </option>
                ))}
              </select>
            </label>
          )
        )}
        {worst.length > 0 && (
          <p>
            Começa pelo que você mais confunde: <strong>{worst.map((p) => pairText(mode, p)).join("; ")}</strong>.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <Button look="primary" size="play" disabled={!loaded || items.length === 0} onClick={start}>
            <Icon name="play" size={22} />
            Começar
          </Button>
          <p className="text-sm text-fg-soft">{SESSION_LENGTH[mode]} perguntas, com fones ou caixa de som.</p>
        </div>
      </section>
    </div>
  );
}
