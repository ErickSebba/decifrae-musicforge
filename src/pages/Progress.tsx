import { useState } from "react";
import { ContentReviewCenter } from "../components/ContentReviewCenter";
import { ExerciseProgressPanel } from "../components/ExerciseProgressPanel";
import { StudyTrackPanel } from "../components/StudyTrackPanel";
import { TheoryMapPanel } from "../components/TheoryMapPanel";
import { Segmented } from "../components/ui";
import { useAppStore } from "../store/useAppStore";

/** Módulo 3 — Progresso, em quatro abas. A aba é estado local (não vai para a store). */

type ProgressTab = "exercises" | "studyTrack" | "theoryMap" | "central";

const TABS: { id: ProgressTab; label: string }[] = [
  { id: "exercises", label: "Exercícios" }, // 3.1
  { id: "studyTrack", label: "Trilha de estudo" }, // 3.2
  { id: "theoryMap", label: "Mapa de teoria" }, // 3.3
  { id: "central", label: "Central de Conteúdo" }, // 3.4
];

export function Progress() {
  // Default re-decidido na 3.1: visão de progresso é a landing natural do módulo.
  const [tab, setTab] = useState<ProgressTab>(() =>
    useAppStore.getState().mapTarget ? "theoryMap" : "exercises"
  );

  return (
    <div className="page">
      <h2 className="page-title">Progresso</h2>
      <div>
        <Segmented label="Seções" options={TABS} value={tab} onChange={setTab} />
      </div>

      {tab === "exercises" && <ExerciseProgressPanel />}
      {tab === "studyTrack" && <StudyTrackPanel />}
      {tab === "theoryMap" && <TheoryMapPanel />}
      {tab === "central" && <ContentReviewCenter />}
    </div>
  );
}
