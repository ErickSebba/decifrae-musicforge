import { useEffect, useMemo, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import type { Clef } from "../engine/rhythm-engine";
import { Notation } from "../components/Notation";
import { TapMode } from "../components/TapMode";
import { TimedNoteMode } from "../components/TimedNoteMode";
import { DictationMode } from "../components/DictationMode";
import { NoteAnswer } from "../components/NoteAnswer";
import { NoteSettings } from "../components/NoteSettings";
import { BASS_4_STRING } from "../config/instrument";
import { LevelPath } from "../components/LevelPath";
import { Button, Deck, Segmented } from "../components/ui";
import {
  CURATED_LEVELS,
  deriveUnlockedLevels,
  type LevelSummary,
  type ProgressRecord,
} from "../engine/levels";
import {
  getExerciseProgress,
  saveExerciseResult,
  type ExerciseProgressRecord,
} from "../db/exercise-progress";
import { getLevelProgress, saveLevelResult } from "../db/level-progress";
import { ignoreDbError } from "../db/failure";
import { playNoteByName } from "../engine/audio-engine";
import { pitchClassName } from "../engine/note-utils";
import {
  describeMiss,
  isRightReply,
  notePool,
  noteToBassTex,
  pickRandomNote,
  soundingOctave,
  type NoteReply,
} from "../engine/reading-engine";

const MODES = [
  { id: "free", label: "Livre" },
  { id: "tap", label: "Tap" },
  { id: "timed", label: "Cronometrado" },
  { id: "dictation", label: "Ditado" },
] as const;

const CLEFS: { id: Clef; label: string }[] = [
  { id: "F", label: "Fá" },
  { id: "G", label: "Sol" },
];

/** A página recolhe cabeçalho e níveis em janela baixa enquanto um exercício roda. */
interface SectionProps {
  running: boolean;
  onRunningChange: (running: boolean) => void;
}

const LEVEL_ORDER = CURATED_LEVELS.map((lv) => lv.id);

/** Seleção de nível do Tap com desbloqueio linear persistido (3b). */
function TapSection({
  initialLevelId,
  running,
  onRunningChange,
}: SectionProps & { initialLevelId?: string }) {
  // Deep-link da sugestão (5b): abre direto no nível pedido, se ele existir no catálogo
  // (órfão cai no cálculo de "nível atual" abaixo). Só na montagem — não segue mudanças.
  const initialIndex = initialLevelId
    ? CURATED_LEVELS.findIndex((lv) => lv.id === initialLevelId)
    : -1;
  const [levelIndex, setLevelIndex] = useState(initialIndex >= 0 ? initialIndex : 0);
  const [progress, setProgress] = useState<ProgressRecord[]>([]);

  // Desbloqueio derivado em runtime do `passed` dos anteriores — nada de estado próprio.
  const unlocked = useMemo(() => deriveUnlockedLevels(LEVEL_ORDER, progress), [progress]);
  const byLevel = useMemo(
    () => new Map(progress.map((p) => [p.levelId, p])),
    [progress]
  );

  // Carga inicial: lê o progresso e posiciona a seleção no "nível atual" (primeiro
  // desbloqueado ainda não passado; se todos passados, o último).
  useEffect(() => {
    let cancelled = false;
    getLevelProgress().then((records) => {
      if (cancelled) return;
      setProgress(records);
      const open = deriveUnlockedLevels(LEVEL_ORDER, records);
      // Nível pedido (sugestão ou mapa) fica, se estiver aberto; trancado, cai no nível atual.
      if (initialLevelId && open.has(initialLevelId)) return;
      const passed = new Set(records.filter((p) => p.passed).map((p) => p.levelId));
      const current = CURATED_LEVELS.findIndex((lv) => open.has(lv.id) && !passed.has(lv.id));
      setLevelIndex(current >= 0 ? current : CURATED_LEVELS.length - 1);
    }).catch(ignoreDbError);
    return () => {
      cancelled = true;
    };
  }, [initialLevelId]);

  const level = CURATED_LEVELS[levelIndex];
  const nextLevel = CURATED_LEVELS[levelIndex + 1];
  const nextUnlocked = nextLevel !== undefined && unlocked.has(nextLevel.id);

  // Persiste a tentativa concluída e relê o progresso — check/%, cadeados e o botão
  // "Próximo nível" do resumo atualizam na hora se o nível acabou de ser passado.
  const onFinished = (summary: LevelSummary) => {
    saveLevelResult(level.id, summary.ratio, summary.passed)
      .then(getLevelProgress)
      .then(setProgress)
      .catch(ignoreDbError);
  };

  return (
    <>
      <div className={running ? "away-while-playing" : ""}>
        <LevelPath
          steps={CURATED_LEVELS.map((lv) => {
            const record = byLevel.get(lv.id);
            return {
              id: lv.id,
              name: lv.name,
              locked: !unlocked.has(lv.id),
              bestPercent: record?.passed ? Math.round(record.bestRatio * 100) : null,
            };
          })}
          activeIndex={levelIndex}
          onSelect={setLevelIndex}
        />
      </div>

      {/* key={level.id} remonta o TapMode ao trocar de nível (reseta BPM, fase, contagens). */}
      <TapMode
        key={level.id}
        level={level}
        onFinished={onFinished}
        onNextLevel={nextUnlocked ? () => setLevelIndex(levelIndex + 1) : undefined}
        onRunningChange={onRunningChange}
      />
    </>
  );
}

/** Seleção de nível do Ditado: mesmos perfis do Tap, SEM travas. As travas medem só o Tap. */
function DictationSection({
  initialLevelId,
  running,
  onRunningChange,
}: SectionProps & { initialLevelId?: string }) {
  const [levelIndex, setLevelIndex] = useState(() =>
    Math.max(0, CURATED_LEVELS.findIndex((lv) => lv.id === initialLevelId))
  );
  const [progress, setProgress] = useState<ExerciseProgressRecord[]>([]);
  const level = CURATED_LEVELS[levelIndex];

  useEffect(() => {
    let cancelled = false;
    getExerciseProgress("dictation")
      .then((records) => !cancelled && setProgress(records))
      .catch(ignoreDbError);
    return () => {
      cancelled = true;
    };
  }, []);

  const onFinished = (summary: LevelSummary) => {
    saveExerciseResult("dictation", level.id, summary.ratio, summary.passed)
      .then(() => getExerciseProgress("dictation"))
      .then(setProgress)
      .catch(ignoreDbError);
  };

  return (
    <>
      <div className={running ? "away-while-playing" : ""}>
        <LevelPath
          steps={CURATED_LEVELS.map((lv) => {
            const record = progress.find((p) => p.exerciseId === lv.id);
            return {
              id: lv.id,
              name: lv.name,
              bestPercent: record?.passed ? Math.round(record.bestRatio * 100) : null,
            };
          })}
          activeIndex={levelIndex}
          onSelect={setLevelIndex}
        />
      </div>

      {/* key remonta o DictationMode ao trocar de nível (novo padrão, fases zeradas). */}
      <DictationMode
        key={level.id}
        level={level}
        onFinished={onFinished}
        onRunningChange={onRunningChange}
      />
    </>
  );
}

type Status = "idle" | "correct" | "wrong";

function FreeNoteMode() {
  const clef = useAppStore((s) => s.clef);
  const range = useAppStore((s) => s.noteRange);
  const answerOn = useAppStore((s) => s.noteAnswer);
  const pool = useMemo(() => notePool(range, BASS_4_STRING), [range]);
  const [note, setNote] = useState(() => pickRandomNote(pool));
  const [reply, setReply] = useState<NoteReply | null>(null);

  const status: Status = !reply ? "idle" : isRightReply(note, reply) ? "correct" : "wrong";

  const answer = (given: NoteReply) => {
    if (reply) return; // trava após responder até "Próxima"
    setReply(given);
    // O baixo soa uma 8ª abaixo do escrito. No braço, a casa tocada já soou.
    if ("name" in given && isRightReply(note, given)) playNoteByName(pitchClassName(note), soundingOctave(note));
  };

  const next = () => {
    setNote(pickRandomNote(pool, Math.random, note));
    setReply(null);
  };

  // Mudou o que treinar: a nota na tela pode nem existir mais na região escolhida.
  const [poolShown, setPoolShown] = useState(pool);
  if (poolShown !== pool) {
    setPoolShown(pool);
    next();
  }

  return (
    <>
      <div className="flex flex-col gap-4 pb-6">
        <div className="flex min-h-10 flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <p className="text-2xl font-semibold" role="status">
            {status === "idle" && "Que nota é esta?"}
            {status === "correct" && <span className="text-good">Certo!</span>}
            {status === "wrong" && <span className="text-bad">{describeMiss(note, reply)}</span>}
          </p>
          <h3 className="text-sm text-fg-soft">Identificação de Notas, sem tempo marcado</h3>
        </div>
        <NoteSettings />
        <Notation tex={noteToBassTex(note, clef)} singleNote />
      </div>

      <Deck label="Resposta">
        <NoteAnswer
          note={note}
          on={answerOn}
          accidentals={range.accidentals}
          reply={reply}
          answered={reply !== null}
          onReply={answer}
        />
        <Button look={status === "idle" ? "line" : "primary"} size="play" onClick={next}>
          Próxima
        </Button>
      </Deck>
    </>
  );
}

/** Módulo 1 — Leitura e Ritmo. Seletor de modo + modo Livre (sem pressão de tempo). */
export function ReadingAndRhythm() {
  const clef = useAppStore((s) => s.clef);
  const setClef = useAppStore((s) => s.setClef);
  // Deep-link one-shot da sugestão (5b): lê o alvo UMA vez pra decidir o modo/nível
  // inicial e LIMPA a intenção — cliques posteriores do usuário mandam normalmente.
  const readingTarget = useAppStore((s) => s.readingTarget);
  const setReadingTarget = useAppStore((s) => s.setReadingTarget);
  const [initial] = useState(() => readingTarget);
  const [activeMode, setActiveMode] = useState<string>(() => readingTarget?.mode ?? "free");
  useEffect(() => {
    if (readingTarget) setReadingTarget(null);
    // só na montagem: consome a intenção que existia ao abrir a página
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Só o Tap e o Ditado têm execução corrida; a barra de ESPAÇO é ouvida nesses dois.
  const [running, setRunning] = useState(false);
  const away = running ? "away-while-playing" : "";

  return (
    <div className="page">
      {/* Em janela baixa o título fica só para leitor de tela: a pauta precisa da altura. */}
      <h2 className="page-title">Leitura e Ritmo</h2>
      <div className={`flex flex-wrap items-center gap-3 ${away}`}>
        <Segmented
          label="Modo de treino"
          className="seg-wide min-w-96 flex-1"
          options={MODES}
          value={activeMode}
          onChange={setActiveMode}
          releaseFocus
          disabled={running}
        />
        {/* Clave global do módulo: vale pros 4 modos ao mesmo tempo. Só muda a ESCRITA —
            as alturas absolutas continuam as mesmas (em sol, o baixo cai abaixo da pauta). */}
        <div className="flex items-center gap-2 text-sm text-fg-soft">
          Clave
          <Segmented
            label="Clave"
            options={CLEFS}
            value={clef}
            onChange={setClef}
            releaseFocus
            disabled={running}
          />
        </div>
      </div>

      {activeMode === "free" && <FreeNoteMode />}
      {activeMode === "tap" && (
        <TapSection
          initialLevelId={initial?.mode === "tap" ? initial.levelId : undefined}
          running={running}
          onRunningChange={setRunning}
        />
      )}
      {activeMode === "timed" && (
        <TimedNoteMode initialDifficulty={initial?.mode === "timed" ? initial.levelId : undefined} />
      )}
      {activeMode === "dictation" && (
        <DictationSection
          initialLevelId={initial?.mode === "dictation" ? initial.levelId : undefined}
          running={running}
          onRunningChange={setRunning}
        />
      )}
    </div>
  );
}
