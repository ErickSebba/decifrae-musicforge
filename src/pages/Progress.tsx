import { useState } from "react";
import { ContentReviewCenter } from "../components/ContentReviewCenter";
import { ExerciseProgressPanel } from "../components/ExerciseProgressPanel";
import { StudyTrackPanel } from "../components/StudyTrackPanel";
import { Segmented } from "../components/ui";

/**
 * Módulo 3 — Progresso. Estrutura em ABAS locais (decisão da 3.4, mesmo padrão da
 * TheoryAndScales): as 4 partes do módulo viverão aqui; cada sub-etapa futura só troca
 * o `disabled` da sua aba pelo componente, sem reorganizar a página.
 * Aba é estado LOCAL (não vai pro store — igual TheoryAndScales).
 */

type ProgressTab = "exercises" | "studyTrack" | "theoryMap" | "central";

const TABS: { id: ProgressTab; label: string; ready: boolean }[] = [
  { id: "exercises", label: "Exercícios", ready: true }, // 3.1
  { id: "studyTrack", label: "Trilha de estudo", ready: true }, // 3.2
  { id: "theoryMap", label: "Mapa de teoria", ready: false }, // 3.3
  { id: "central", label: "Central de Conteúdo", ready: true }, // 3.4
];

export function Progress() {
  // Default re-decidido na 3.1: visão de progresso é a landing natural do módulo.
  const [tab, setTab] = useState<ProgressTab>("exercises");

  return (
    <div className="page">
      <h2 className="page-title">Progresso</h2>
      <div>
        <Segmented
          label="Seções"
          options={TABS.map((t) => ({
            id: t.id,
            label: t.ready ? t.label : `${t.label} (em breve)`,
            disabled: !t.ready,
          }))}
          value={tab}
          onChange={setTab}
        />
      </div>

      {tab === "exercises" && <ExerciseProgressPanel />}
      {tab === "studyTrack" && <StudyTrackPanel />}
      {tab === "central" && <ContentReviewCenter />}
    </div>
  );
}
