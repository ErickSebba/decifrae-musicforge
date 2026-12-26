import { useEffect, useMemo, useState } from "react";
import { SuggestionsPanel } from "../components/SuggestionsPanel";
import { Button, Icon, type IconName } from "../components/ui";
import {
  getPracticeDays,
  localDayString,
  type PracticeDayRecord,
} from "../db/exercise-progress";
import { ignoreDbError } from "../db/failure";
import { getLevelProgress } from "../db/level-progress";
import { getSessions, type PracticeSession } from "../db/practice-diary";
import { getConfusions } from "../db/ear-confusions";
import { getTheoryMapProgress } from "../db/theory-map-progress";
import { earExerciseId, suggestedSet } from "../engine/ear-training";
import { BLOCK_MINUTES, planBlocks, startGuided } from "../engine/guided-session";
import { useOpenExercise } from "../hooks/useOpenExercise";
import { formatMinutes, nextLevelIndex, summarizeWeek } from "../engine/home-summary";
import { CURATED_LEVELS, type ProgressRecord } from "../engine/levels";
import { useAppStore, type ModuleId } from "../store/useAppStore";

const LEVEL_ORDER = CURATED_LEVELS.map((lv) => lv.id);
const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

interface Shortcut {
  icon: IconName;
  label: string;
  detail: string;
  module: ModuleId;
  /** Modo de Leitura a abrir, quando o atalho leva a um deles. */
  mode?: string;
}

const SHORTCUTS: Shortcut[] = [
  { icon: "fretboard", label: "Explorar escalas", detail: "Pauta e braço juntos", module: "theory" },
  { icon: "note", label: "Ler notas", detail: "Sem tempo marcado", module: "reading", mode: "free" },
  { icon: "ear", label: "Ditado rítmico", detail: "Ouvir e repetir", module: "reading", mode: "dictation" },
  { icon: "journal", label: "Anotar um estudo", detail: "O que você tocou no baixo", module: "practice" },
];

function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return "Bom dia";
  return hour >= 12 && hour < 18 ? "Boa tarde" : "Boa noite";
}

interface HomeData {
  levels: ProgressRecord[];
  days: PracticeDayRecord[];
  sessions: PracticeSession[];
}

/** Início: primeiro o próximo passo, depois a sugestão do dia e um resumo da semana. */
export function Home() {
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const setReadingTarget = useAppStore((s) => s.setReadingTarget);
  const [data, setData] = useState<HomeData | null>(null);
  const [today] = useState(() => new Date());

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getLevelProgress(), getPracticeDays(), getSessions()])
      .then(([levels, days, sessions]) => {
        if (cancelled) return;
        setData({ levels, days, sessions });
      })
      .catch(ignoreDbError);
    return () => {
      cancelled = true;
    };
  }, []);

  const week = useMemo(
    () =>
      data &&
      summarizeWeek(data.days, data.sessions, today, localDayString),
    [data, today]
  );

  const openReading = (mode: string, levelId?: string) => {
    setReadingTarget({ mode, levelId });
    setActiveModule("reading");
  };

  const guided = useAppStore((s) => s.guided);
  const setGuided = useAppStore((s) => s.setGuided);
  const openExercise = useOpenExercise();
  const [planning, setPlanning] = useState(false);
  const beginGuided = async (levels: ProgressRecord[]) => {
    setPlanning(true);
    try {
      const [nodes, confusions] = await Promise.all([getTheoryMapProgress(), getConfusions()]);
      const blocks = planBlocks(
        new Map(nodes.map((n) => [n.nodeId, n.status])),
        levels,
        earExerciseId("degrees", suggestedSet("degrees", confusions))
      );
      setGuided(startGuided(blocks, Date.now()));
      openExercise(blocks[0].exercise!.kind, blocks[0].exercise!.id);
    } catch (error) {
      ignoreDbError(error);
      setPlanning(false);
    }
  };

  const nextIndex = data ? nextLevelIndex(LEVEL_ORDER, data.levels) : null;
  const next = nextIndex === null ? null : CURATED_LEVELS[nextIndex];
  const record = next && data?.levels.find((p) => p.levelId === next.id);
  const passedCount = data
    ? data.levels.filter((p) => p.passed && LEVEL_ORDER.includes(p.levelId)).length
    : 0;

  return (
    <div className="page">
      <h2 className="text-2xl font-semibold">{greeting(today.getHours())}. Vamos tocar?</h2>

      {data && week && (
        <>
          <section className="panel flex flex-wrap items-center gap-x-8 gap-y-4 px-6 py-6" aria-label="Próximo passo">
            <div className="flex min-w-64 flex-1 flex-col gap-1">
              <p className="text-sm font-medium text-lilac">
                {record ? "Continuar estudando" : next ? "Comece por aqui" : "Níveis concluídos"}
              </p>
              <h3 className="text-xl font-semibold">
                {next ? `Nível ${nextIndex! + 1}: ${next.name}` : "Você passou por todos os níveis do Tap"}
              </h3>
              <p className="text-fg-soft">
                {!next
                  ? "Treine o ouvido no Ditado, com os mesmos ritmos e sem ver a pauta."
                  : record
                    ? `Seu melhor até agora: ${Math.round(record.bestRatio * 100)}%. Com ${Math.round(next.passThreshold * 100)}% você passa.`
                    : "Toque a barra de espaço no tempo certo, seguindo a pauta."}
              </p>
              <div className="mt-3 flex items-center gap-3">
                <div className="bar flex-1" aria-hidden>
                  <span style={{ width: `${(passedCount / LEVEL_ORDER.length) * 100}%` }} />
                </div>
                <span className="text-sm whitespace-nowrap text-fg-soft">
                  {passedCount} de {LEVEL_ORDER.length} níveis
                </span>
              </div>
            </div>
            <Button
              look="primary"
              size="play"
              onClick={() => (next ? openReading("tap", next.id) : openReading("dictation"))}
            >
              <Icon name="play" size={22} />
              {record ? "Continuar" : "Começar"}
            </Button>
          </section>

          {!guided && (
            <section className="panel flex flex-wrap items-center gap-x-8 gap-y-3 px-6 py-4" aria-label="Sessão guiada">
              <div className="min-w-64 flex-1">
                <h3 className="text-lg font-semibold">Sessão guiada de {4 * BLOCK_MINUTES} minutos</h3>
                <p className="text-fg-soft">
                  Braço, ritmo, ouvido e uma música sua, {BLOCK_MINUTES} minutos cada.
                </p>
              </div>
              <Button look="solid" disabled={planning} onClick={() => void beginGuided(data.levels)}>
                Começar sessão
              </Button>
            </section>
          )}

          <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-[1fr_20rem]">
            <SuggestionsPanel limit={2} hideKey={next ? `app:tap:${next.id}` : undefined} />

            <section className="flex flex-col gap-3" aria-label="Sua semana">
              <h3 className="text-xl font-semibold">Sua semana</h3>
              <ol className="flex justify-between">
                {week.days.map(({ date, count }) => (
                  <li key={date.getTime()} className="flex flex-col items-center gap-1.5 text-xs text-fg-soft">
                    <span
                      aria-hidden
                      className={`grid size-8 place-items-center rounded-full border-2 ${count > 0 ? "border-vivid bg-vivid text-on-light" : "border-rule"}`}
                    >
                      {count > 0 && <Icon name="check" size={16} />}
                    </span>
                    {WEEKDAYS[date.getDay()]}
                    <span className="sr-only">{count > 0 ? "praticou" : "sem prática"}</span>
                  </li>
                ))}
              </ol>
              <dl className="flex justify-between gap-3 border-t border-rule pt-3">
                {[
                  { label: "dias com prática", value: week.activeDays },
                  { label: "no Diário", value: formatMinutes(week.minutes) },
                  { label: "tentativas", value: week.attempts },
                ].map((stat) => (
                  <div key={stat.label} className="flex flex-col-reverse justify-end">
                    <dt className="text-xs text-fg-soft">{stat.label}</dt>
                    <dd className="text-xl font-semibold whitespace-nowrap">{stat.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>

          <section className="flex flex-col gap-3" aria-label="Atalhos">
            <h3 className="text-xl font-semibold">Escolher outra coisa</h3>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {SHORTCUTS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className="panel flex items-center gap-3 px-4 py-3 text-left hover:bg-raised-high"
                  onClick={() => (s.mode ? openReading(s.mode) : setActiveModule(s.module))}
                >
                  <Icon name={s.icon} size={24} className="shrink-0 text-lilac" />
                  <span>
                    <span className="block font-semibold">{s.label}</span>
                    <span className="block text-sm text-fg-soft">{s.detail}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
