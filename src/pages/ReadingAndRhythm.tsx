import { useEffect, useMemo, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import type { Clef } from "../engine/rhythm-engine";
import { Notation } from "../components/Notation";
import { TapMode } from "../components/TapMode";
import { TimedNoteMode } from "../components/TimedNoteMode";
import { DictationMode } from "../components/DictationMode";
import {
  CURATED_LEVELS,
  deriveUnlockedLevels,
  type LevelSummary,
  type ProgressRecord,
} from "../engine/levels";
import { getLevelProgress, saveLevelResult } from "../db/level-progress";
import { ignoreDbError } from "../db/failure";
import { playNoteByName } from "../engine/audio-engine";
import { pitchClassName } from "../engine/note-utils";
import {
  isCorrectAnswer,
  noteToBassTex,
  pickRandomNote,
  soundingOctave,
} from "../engine/reading-engine";

const MODES: { id: string; label: string; enabled: boolean }[] = [
  { id: "free", label: "Livre", enabled: true },
  { id: "tap", label: "Tap", enabled: true },
  { id: "timed", label: "Cronometrado", enabled: true },
  { id: "dictation", label: "Ditado", enabled: true },
];

const ANSWER_LETTERS = ["C", "D", "E", "F", "G", "A", "B"];

const LEVEL_ORDER = CURATED_LEVELS.map((lv) => lv.id);

/** Seleção de nível do Tap com desbloqueio linear persistido (3b). */
function TapSection({ initialLevelId }: { initialLevelId?: string }) {
  // Deep-link da sugestão (5b): abre direto no nível pedido, se ele existir no catálogo
  // (órfão cai no cálculo de "nível atual" abaixo). Só na montagem — não segue mudanças.
  const initialIndex = initialLevelId
    ? CURATED_LEVELS.findIndex((lv) => lv.id === initialLevelId)
    : -1;
  const [levelIndex, setLevelIndex] = useState(initialIndex >= 0 ? initialIndex : 0);
  const [progress, setProgress] = useState<ProgressRecord[]>([]);
  const pinnedInitial = initialIndex >= 0;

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
      // Se veio um nível pela sugestão (5b), respeita-o — não sobrescreve com "nível atual".
      if (pinnedInitial) return;
      const open = deriveUnlockedLevels(LEVEL_ORDER, records);
      const passed = new Set(records.filter((p) => p.passed).map((p) => p.levelId));
      const current = CURATED_LEVELS.findIndex((lv) => open.has(lv.id) && !passed.has(lv.id));
      setLevelIndex(current >= 0 ? current : CURATED_LEVELS.length - 1);
    }).catch(ignoreDbError);
    return () => {
      cancelled = true;
    };
  }, [pinnedInitial]);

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
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {CURATED_LEVELS.map((lv, i) => {
          const isActive = i === levelIndex;
          const isUnlocked = unlocked.has(lv.id);
          const record = byLevel.get(lv.id);
          const showBest = record?.passed ? ` ✓ ${Math.round(record.bestRatio * 100)}%` : "";
          return (
            <button
              key={lv.id}
              disabled={!isUnlocked}
              onClick={(e) => {
                e.currentTarget.blur();
                setLevelIndex(i);
              }}
              className="px-3 py-1.5 text-sm font-medium"
              style={{
                background: isActive ? "var(--color-accent-purple)" : "var(--color-bg-card)",
                color: isActive ? "#fff" : "var(--color-text-muted)",
                borderRadius: "var(--radius-btn)",
                opacity: isUnlocked ? 1 : 0.45,
                cursor: isUnlocked ? "pointer" : "not-allowed",
              }}
              aria-label={isUnlocked ? lv.name : `${lv.name} (bloqueado)`}
            >
              {isUnlocked ? `${i + 1}. ${lv.name}${showBest}` : `🔒 ${i + 1}. ${lv.name}`}
            </button>
          );
        })}
      </div>

      {/* key={level.id} remonta o TapMode ao trocar de nível (reseta BPM, fase, contagens). */}
      <TapMode
        key={level.id}
        level={level}
        onFinished={onFinished}
        onNextLevel={nextUnlocked ? () => setLevelIndex(levelIndex + 1) : undefined}
      />
    </div>
  );
}

/**
 * Seleção de nível do Ditado: mesmos perfis do Tap, SEM travas — é treino de ouvido livre;
 * as travas persistidas medem progresso do Tap, não deste modo (que não persiste nada).
 */
function DictationSection() {
  const [levelIndex, setLevelIndex] = useState(0);
  const level = CURATED_LEVELS[levelIndex];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {CURATED_LEVELS.map((lv, i) => {
          const isActive = i === levelIndex;
          return (
            <button
              key={lv.id}
              onClick={(e) => {
                e.currentTarget.blur();
                setLevelIndex(i);
              }}
              className="px-3 py-1.5 text-sm font-medium"
              style={{
                background: isActive ? "var(--color-accent-purple)" : "var(--color-bg-card)",
                color: isActive ? "#fff" : "var(--color-text-muted)",
                borderRadius: "var(--radius-btn)",
              }}
            >
              {i + 1}. {lv.name}
            </button>
          );
        })}
      </div>

      {/* key remonta o DictationMode ao trocar de nível (novo padrão, fases zeradas). */}
      <DictationMode key={level.id} level={level} />
    </div>
  );
}

type Status = "idle" | "correct" | "wrong";

function FreeNoteMode() {
  const clef = useAppStore((s) => s.clef);
  const [note, setNote] = useState(() => pickRandomNote());
  const [status, setStatus] = useState<Status>("idle");
  const [selected, setSelected] = useState<string | null>(null);

  const correctLetter = pitchClassName(note);

  const answer = (letter: string) => {
    if (status !== "idle") return; // trava após responder até "Próxima"
    setSelected(letter);
    if (isCorrectAnswer(note, letter)) {
      setStatus("correct");
      // O baixo soa uma 8ª abaixo do escrito.
      playNoteByName(correctLetter, soundingOctave(note));
    } else {
      setStatus("wrong");
    }
  };

  const next = () => {
    setNote(pickRandomNote());
    setStatus("idle");
    setSelected(null);
  };

  const buttonColor = (letter: string): string => {
    if (status === "idle") return "var(--color-bg-card)";
    if (letter === correctLetter) return "var(--color-accent-teal)"; // sempre mostra a certa
    if (letter === selected) return "var(--color-accent-pink)"; // a errada escolhida
    return "var(--color-bg-card)";
  };

  return (
    <div className="flex flex-col gap-5">
      <h3 className="text-sm font-medium" style={{ color: "var(--color-text-muted)" }}>
        Modo Livre · Identificação de Notas
      </h3>

      <Notation tex={noteToBassTex(note, clef)} />

      <div className="flex flex-wrap gap-2">
        {ANSWER_LETTERS.map((letter) => (
          <button
            key={letter}
            onClick={() => answer(letter)}
            disabled={status !== "idle"}
            className="w-12 h-12 text-base font-semibold transition-colors"
            style={{
              background: buttonColor(letter),
              color: "#fff",
              borderRadius: "var(--radius-btn)",
            }}
          >
            {letter}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-4 min-h-8">
        {status === "correct" && (
          <span className="text-sm font-medium" style={{ color: "var(--color-accent-teal)" }}>
            Certo!
          </span>
        )}
        {status === "wrong" && (
          <span className="text-sm font-medium" style={{ color: "var(--color-accent-pink)" }}>
            Era {correctLetter}.
          </span>
        )}
        <button
          onClick={next}
          className="px-4 py-2 text-sm font-medium transition-colors"
          style={{
            background: "var(--color-accent-purple)",
            color: "#fff",
            borderRadius: "var(--radius-btn)",
          }}
        >
          Próxima
        </button>
      </div>
    </div>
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
  const [activeMode, setActiveMode] = useState(() => readingTarget?.mode ?? "free");
  useEffect(() => {
    if (readingTarget) setReadingTarget(null);
    // só na montagem: consome a intenção que existia ao abrir a página
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-semibold" style={{ color: "var(--color-text-primary)" }}>
          Leitura e Ritmo
        </h2>
        <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>
          Identifique a nota mostrada na pauta, no seu ritmo.
        </p>
      </div>

      {/* Clave global do módulo: vale pros 4 modos ao mesmo tempo. Só muda a ESCRITA —
          as alturas absolutas continuam as mesmas (em sol, o baixo cai abaixo da pauta). */}
      <div className="flex items-center gap-2">
        <span className="text-xs uppercase tracking-widest" style={{ color: "var(--color-text-dim)" }}>
          Clave
        </span>
        {(["F", "G"] as Clef[]).map((c) => (
          <button
            key={c}
            onClick={(e) => {
              e.currentTarget.blur();
              setClef(c);
            }}
            className="px-3 py-1.5 text-sm font-medium"
            style={{
              background: clef === c ? "var(--color-accent-purple)" : "var(--color-bg-card)",
              color: clef === c ? "#fff" : "var(--color-text-muted)",
              borderRadius: "var(--radius-btn)",
            }}
          >
            {c === "F" ? "Fá" : "Sol"}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {MODES.map((mode) => {
          const isActive = mode.id === activeMode;
          return (
            <button
              key={mode.id}
              disabled={!mode.enabled}
              onClick={() => mode.enabled && setActiveMode(mode.id)}
              className="px-3 py-2 text-sm font-medium transition-colors"
              style={{
                background: isActive ? "var(--color-accent-purple)" : "var(--color-bg-card)",
                color: mode.enabled ? "#fff" : "var(--color-text-dim)",
                borderRadius: "var(--radius-btn)",
                cursor: mode.enabled ? "pointer" : "not-allowed",
              }}
            >
              {mode.label}
              {!mode.enabled && " · em breve"}
            </button>
          );
        })}
      </div>

      {activeMode === "free" && <FreeNoteMode />}
      {activeMode === "tap" && (
        <TapSection initialLevelId={initial?.mode === "tap" ? initial.levelId : undefined} />
      )}
      {activeMode === "timed" && <TimedNoteMode />}
      {activeMode === "dictation" && <DictationSection />}
    </div>
  );
}