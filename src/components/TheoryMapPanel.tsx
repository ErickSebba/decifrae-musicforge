import { useEffect, useMemo, useRef, useState } from "react";
import { THEORY_CONTENT, type TheoryTopicId } from "../data/theory-content-seed";
import { ROUND_LABELS, THEORY_MAP, type ExerciseRef, type MapTopic } from "../data/theory-map";
import { getExerciseProgress, type ExerciseProgressRecord } from "../db/exercise-progress";
import { ignoreDbError } from "../db/failure";
import { getTheoryMapProgress, setTheoryNodeStatus } from "../db/theory-map-progress";
import { exerciseLabel } from "../engine/exercise-catalog";
import { CURATED_LEVELS, deriveUnlockedLevels } from "../engine/levels";
import {
  MASTER_ATTEMPTS,
  MASTER_RATIO,
  missingRequirements,
  nextTopic,
  STATUS_LABELS,
  STATUS_ORDER,
  topicById,
  type TheoryNodeStatus,
} from "../engine/theory-map";
import { useOpenExercise } from "../hooks/useOpenExercise";
import { useAppStore } from "../store/useAppStore";
import { Button, Dot, Icon, Segmented } from "./ui";

const LEVEL_ORDER = CURATED_LEVELS.map((l) => l.id);
const STATUS_OPTIONS = STATUS_ORDER.map((id) => ({ id, label: STATUS_LABELS[id] }));

/** Estado em forma: vazio, meio, cheio e estrela. */
function StatusMark({ status }: { status: TheoryNodeStatus }) {
  if (status === "dominado") return <Icon name="star" size={18} filled className="shrink-0 text-good" />;
  const state = status === "praticado" ? "full" : status === "estudando" ? "half" : "empty";
  return <Dot state={state} className={status === "praticado" ? "text-good" : "text-lilac"} />;
}

/** Mapa de teoria: por onde ir, o que cada tópico pede e onde praticar. Nada fica trancado. */
export function TheoryMapPanel() {
  const mapTarget = useAppStore((s) => s.mapTarget);
  const setMapTarget = useAppStore((s) => s.setMapTarget);
  const [openId, setOpenId] = useState<string | null>(mapTarget);
  const [status, setStatus] = useState<ReadonlyMap<string, TheoryNodeStatus> | null>(null);
  const [results, setResults] = useState<ExerciseProgressRecord[]>([]);
  const details = useRef<HTMLElement>(null);

  useEffect(() => {
    let cancelled = false;
    setMapTarget(null);
    void Promise.all([getTheoryMapProgress(), getExerciseProgress()])
      .then(([nodes, records]) => {
        if (cancelled) return;
        setStatus(new Map(nodes.map((n) => [n.nodeId, n.status])));
        setResults(records);
      })
      .catch(ignoreDbError);
    return () => {
      cancelled = true;
    };
  }, [setMapTarget]);

  // Abrir um tópico leva o olho e o teclado até ele.
  const ready = status !== null;
  useEffect(() => {
    if (!ready || !openId) return;
    details.current?.focus({ preventScroll: true });
    details.current?.scrollIntoView?.({ block: "nearest" });
  }, [ready, openId]);

  const next = useMemo(() => (status ? nextTopic(status) : null), [status]);
  if (!status) return null;

  const statusOf = (id: string) => status.get(id) ?? "nao_iniciado";
  const changeStatus = async (id: string, value: TheoryNodeStatus) => {
    try {
      await setTheoryNodeStatus(id, value, "manual");
      setStatus(new Map(status).set(id, value));
    } catch (error) {
      ignoreDbError(error);
    }
  };
  const learned = THEORY_MAP.filter((t) => ["praticado", "dominado"].includes(statusOf(t.id))).length;

  return (
    <div className="flex flex-col gap-7 pb-6">
      <section className="panel flex flex-wrap items-center gap-x-8 gap-y-4 px-6 py-5" aria-label="Próximo recomendado">
        <div className="flex min-w-64 flex-1 flex-col gap-1">
          <p className="text-sm font-medium text-lilac">{next ? "Próximo recomendado" : "Mapa completo"}</p>
          <h3 className="text-xl font-semibold">{next ? next.title : "Todos os tópicos praticados"}</h3>
          <div className="mt-2 flex items-center gap-3">
            <div className="bar flex-1" aria-hidden>
              <span style={{ width: `${(learned / THEORY_MAP.length) * 100}%` }} />
            </div>
            <span className="text-sm whitespace-nowrap text-fg-soft">
              {learned} de {THEORY_MAP.length} praticados
            </span>
          </div>
        </div>
        {next && (
          <Button look="solid" onClick={() => setOpenId(next.id)}>
            Abrir tópico
          </Button>
        )}
      </section>

      <p className="max-w-prose text-sm text-fg-soft">
        Os exercícios mudam o estado sozinhos. Praticado: você passou em todos os do tópico. Dominado:{" "}
        {MASTER_RATIO * 100}% ou mais em todos, com {MASTER_ATTEMPTS} tentativas em cada um. A ordem é uma sugestão;
        qualquer tópico abre.
      </p>

      {Object.entries(ROUND_LABELS).map(([round, label]) => {
        const topics = THEORY_MAP.filter((t) => t.round === Number(round));
        const open = topics.find((t) => t.id === openId);
        return (
          <section key={round} className="flex flex-col gap-3" aria-label={label}>
            <h3 className="text-xl font-semibold">{label}</h3>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] gap-2">
              {topics.map((topic) => (
                <li key={topic.id}>
                  <button
                    type="button"
                    aria-expanded={topic.id === openId}
                    onClick={() => setOpenId(topic.id === openId ? null : topic.id)}
                    className={`panel flex h-full w-full items-center gap-3 px-4 py-3 text-left hover:bg-raised-high ${topic.id === openId ? "border-lilac" : ""}`}
                  >
                    <StatusMark status={statusOf(topic.id)} />
                    <span>
                      <span className="block leading-snug font-semibold">{topic.title}</span>
                      <span className="block text-sm text-fg-soft">
                        {STATUS_LABELS[statusOf(topic.id)]}
                        {topic === next && ", próximo"}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {open && (
              <section
                ref={details}
                tabIndex={-1}
                className="panel flex flex-col gap-5 px-6 py-5 outline-none"
                aria-label={open.title}
              >
                <TopicDetails
                  topic={open}
                  status={status}
                  results={results}
                  onOpen={setOpenId}
                  onStatus={(value) => void changeStatus(open.id, value)}
                />
              </section>
            )}
          </section>
        );
      })}
    </div>
  );
}

function TopicDetails({
  topic,
  status,
  results,
  onOpen,
  onStatus,
}: {
  topic: MapTopic;
  status: ReadonlyMap<string, TheoryNodeStatus>;
  results: ExerciseProgressRecord[];
  onOpen: (id: string) => void;
  onStatus: (status: TheoryNodeStatus) => void;
}) {
  const openExercise = useOpenExercise();
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const setTheoryTarget = useAppStore((s) => s.setTheoryTarget);
  const missing = missingRequirements(topic, status);
  const leadsTo = THEORY_MAP.filter((t) => t.requires.includes(topic.id));
  const unlocked = deriveUnlockedLevels(
    LEVEL_ORDER,
    results.filter((r) => r.kind === "tap").map((r) => ({ ...r, levelId: r.exerciseId }))
  );

  const openScale = (scale: TheoryTopicId) => {
    setTheoryTarget({ scale });
    setActiveModule("theory");
  };
  const links = (title: string, ids: string[]) =>
    ids.length > 0 && (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm text-fg-soft">{title}</span>
        {ids.map((id) => (
          <Button key={id} look="bare" size="small" onClick={() => onOpen(id)}>
            <StatusMark status={status.get(id) ?? "nao_iniciado"} />
            {topicById(id)!.title}
          </Button>
        ))}
      </div>
    );
  const exercise = ({ kind, id }: ExerciseRef) => {
    const result = results.find((r) => r.kind === kind && r.exerciseId === id);
    const locked = kind === "tap" && !unlocked.has(id);
    return (
      <li key={`${kind}:${id}`} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-rule py-2">
        <span>
          <span className="block font-semibold">{exerciseLabel(kind, id)}</span>
          <span className="block text-sm text-fg-soft">
            {locked
              ? "Nível ainda trancado: o Tap abre no seu nível atual"
              : result
                ? `Melhor ${Math.round(result.bestRatio * 100)}%, ${result.attemptsCount} ${result.attemptsCount === 1 ? "tentativa" : "tentativas"}`
                : "Ainda não praticado"}
          </span>
        </span>
        <Button
          look={locked ? "line" : "solid"}
          aria-label={`${locked ? "Abrir o Tap" : "Praticar"}: ${exerciseLabel(kind, id)}`}
          onClick={() => openExercise(kind, id)}
        >
          {locked ? "Abrir o Tap" : "Praticar"}
        </Button>
      </li>
    );
  };

  return (
    <>
      <div className="flex flex-col gap-1">
        <h4 className="text-xl font-semibold">{topic.title}</h4>
        {links(missing.length > 0 ? "Fica mais fácil depois de" : "Vem de", topic.requires)}
      </div>
      {topic.lesson && <p className="max-w-prose whitespace-pre-line">{topic.lesson}</p>}
      {topic.scales && (
        <div className="flex flex-col gap-2">
          <p>Texto, pauta e braço em Teoria e Escalas:</p>
          <div className="flex flex-wrap gap-2">
            {topic.scales.map((scale) => (
              <Button key={scale} onClick={() => openScale(scale)}>
                {THEORY_CONTENT[scale].title}
              </Button>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1">
        <h5 className="font-semibold">Praticar</h5>
        {topic.exercises.length > 0 ? (
          <ul className="flex flex-col">{topic.exercises.map(exercise)}</ul>
        ) : (
          <p className="text-fg-soft">
            Ainda sem exercício no app. Estude no baixo e marque o estado aqui embaixo.
          </p>
        )}
      </div>
      <div className="flex flex-col items-start gap-2">
        <h5 className="font-semibold">Estado</h5>
        <Segmented
          label={`Estado de ${topic.title}`}
          options={STATUS_OPTIONS}
          value={status.get(topic.id) ?? "nao_iniciado"}
          onChange={onStatus}
        />
      </div>
      {links("Abre caminho para", leadsTo.map((t) => t.id))}
    </>
  );
}
