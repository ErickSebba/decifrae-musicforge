import { useEffect, useState } from "react";
import { addSession, createExercise, getExercises, unarchiveExercise } from "../db/practice-diary";
import {
  clock,
  endGuided,
  minutesDone,
  nextBlock,
  secondsLeft,
  type GuidedBlock,
} from "../engine/guided-session";
import { GUIDED_NAME } from "../engine/practice-suggestion";
import { useOpenExercise } from "../hooks/useOpenExercise";
import { useAppStore } from "../store/useAppStore";
import { Button } from "./ui";

/** Barra da sessão guiada, visível em todas as telas enquanto ela durar. */
export function GuidedBar({ onOpen }: { onOpen: () => void }) {
  const guided = useAppStore((s) => s.guided);
  const setGuided = useAppStore((s) => s.setGuided);
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const openExercise = useOpenExercise();
  const [now, setNow] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const running = guided !== null && guided.endedAt === null;

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [running]);

  if (!guided) return null;

  const open = (block: GuidedBlock) => {
    if (block.exercise) openExercise(block.exercise.kind, block.exercise.id);
    else setActiveModule("library");
    onOpen();
  };

  if (!running) {
    const minutes = minutesDone(guided, now);
    const register = async () => {
      setSaving(true);
      setError("");
      try {
        const found = (await getExercises(true)).find((e) => e.name === GUIDED_NAME);
        if (found?.archived) await unarchiveExercise(found.id);
        const exercise =
          found ?? (await createExercise({ name: GUIDED_NAME, category: "geral", complexity: 3 }));
        await addSession({ exerciseId: exercise.id, durationMin: Math.max(1, minutes) });
        setGuided(null);
        setActiveModule("practice");
        onOpen();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Não foi possível registrar");
      } finally {
        setSaving(false);
      }
    };
    return (
      <section className="guided" aria-label="Sessão guiada">
        <p className="min-w-0 flex-1" role="status">
          <strong>Sessão terminada.</strong> {minutes < 1 ? "Menos de um minuto" : `${minutes} min`} de estudo.
          {error && <span className="block text-bad">{error}</span>}
        </p>
        <Button look="solid" disabled={saving} onClick={() => void register()}>
          Registrar no Diário
        </Button>
        <Button look="bare" disabled={saving} onClick={() => setGuided(null)}>
          Fechar
        </Button>
      </section>
    );
  }

  const block = guided.blocks[guided.index];
  const following = guided.blocks[guided.index + 1];
  const left = secondsLeft(guided, now);
  const advance = () => {
    const time = Date.now();
    setNow(time);
    setGuided(nextBlock(guided, time));
    if (following) open(following);
  };
  return (
    <section className="guided" aria-label="Sessão guiada">
      <p className="min-w-0 flex-1 leading-tight">
        <span className="block text-xs text-fg-soft">
          Bloco {guided.index + 1} de {guided.blocks.length}
        </span>
        <strong>{block.title}</strong>: {block.detail}
      </p>
      <p className="text-xl font-semibold tabular-nums" role="timer" aria-label="Tempo do bloco">
        {left > 0 ? clock(left) : <span className="text-good">Tempo cumprido</span>}
      </p>
      <Button size="small" releaseFocus onClick={() => open(block)}>
        Abrir
      </Button>
      <Button size="small" look={left > 0 ? "line" : "solid"} releaseFocus onClick={advance}>
        {following ? `Próximo: ${following.title}` : "Concluir"}
      </Button>
      <Button size="small" look="bare" releaseFocus onClick={() => setGuided(endGuided(guided, Date.now()))}>
        Encerrar sessão
      </Button>
    </section>
  );
}
