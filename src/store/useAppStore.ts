import { create } from "zustand";
import type { Clef } from "../engine/rhythm-engine";
import type { SongDraft } from "../engine/song-draft";
import type { GuidedSession } from "../engine/guided-session";
import type { TheoryTopicId } from "../data/theory-content-seed";
import { DEFAULT_NOTE_RANGE, type NoteRange } from "../engine/reading-engine";
import type { StaveDisplayMode } from "../components/RhythmStaff";

export type ModuleId = "home" | "reading" | "ear" | "theory" | "progress" | "library" | "practice";

/** Intenção one-shot de abrir o Módulo 1 num modo/nível (deep-link da sugestão, 5b). */
export interface ReadingTarget {
  mode: string;
  levelId?: string;
}

/** O que abrir em Teoria e Escalas: um exercício no braço ou uma escala. */
export type TheoryTarget = { drill: string } | { scale: TheoryTopicId };

interface AppState {
  activeModule: ModuleId;
  setActiveModule: (module: ModuleId) => void;
  /** Clave de escrita do Módulo 1 (global aos 4 modos). Só notação — alturas não mudam. */
  clef: Clef;
  setClef: (clef: Clef) => void;
  /** Notas treinadas no Livre e no Cronometrado, e onde responder. Não persiste. */
  noteRange: NoteRange;
  setNoteRange: (range: NoteRange) => void;
  noteAnswer: "name" | "fret";
  setNoteAnswer: (on: "name" | "fret") => void;
  /**
   * Exibição da pauta no Módulo 2 (2.6): partitura, tablatura ou ambas. Compartilhado
   * entre Explorar escalas e Editor de frases; NÃO persiste entre sessões (decisão).
   */
  staveDisplay: StaveDisplayMode;
  setStaveDisplay: (mode: StaveDisplayMode) => void;

  /** Música aberta em Músicas; null = lista. Na store para sobreviver à troca de módulo. */
  songDraft: SongDraft | null;
  setSongDraft: (draft: SongDraft | null) => void;
  /** Cifra colada e ainda não lida; null = tela de colagem fechada. */
  pastedSheet: string | null;
  setPastedSheet: (text: string | null) => void;

  /**
   * Deep-links da sugestão adaptativa (5b), TODOS em memória de sessão (store Zustand
   * puro, sem persist — some ao fechar o app). São intenções ONE-SHOT: o consumidor lê
   * e limpa (setar null) ao aplicar.
   */
  readingTarget: ReadingTarget | null;
  setReadingTarget: (target: ReadingTarget | null) => void;
  /** Exercício de ouvido a abrir ("degrees:maior"), vindo de uma sugestão. */
  earTarget: string | null;
  setEarTarget: (exerciseId: string | null) => void;
  theoryTarget: TheoryTarget | null;
  setTheoryTarget: (target: TheoryTarget | null) => void;
  /** Tópico do mapa a mostrar aberto em Progresso. */
  mapTarget: string | null;
  setMapTarget: (topicId: string | null) => void;
  /** Sessão guiada em andamento ou recém-terminada; não sobrevive ao fechar o app. */
  guided: GuidedSession | null;
  setGuided: (session: GuidedSession | null) => void;
  diaryPrefillExerciseId: string | null;
  setDiaryPrefillExerciseId: (id: string | null) => void;
  /** Sugestões dispensadas nesta sessão (chave `source:id`); não persiste — reaparece na próxima abertura. */
  dismissedSuggestions: Set<string>;
  dismissSuggestion: (key: string) => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeModule: "home",
  setActiveModule: (module) => set({ activeModule: module }),
  clef: "F",
  setClef: (clef) => set({ clef }),
  noteRange: DEFAULT_NOTE_RANGE,
  setNoteRange: (noteRange) => set({ noteRange }),
  noteAnswer: "name",
  setNoteAnswer: (noteAnswer) => set({ noteAnswer }),
  staveDisplay: "score",
  setStaveDisplay: (staveDisplay) => set({ staveDisplay }),

  songDraft: null,
  setSongDraft: (songDraft) => set({ songDraft }),
  pastedSheet: null,
  setPastedSheet: (pastedSheet) => set({ pastedSheet }),

  readingTarget: null,
  setReadingTarget: (readingTarget) => set({ readingTarget }),
  earTarget: null,
  setEarTarget: (earTarget) => set({ earTarget }),
  theoryTarget: null,
  setTheoryTarget: (theoryTarget) => set({ theoryTarget }),
  mapTarget: null,
  setMapTarget: (mapTarget) => set({ mapTarget }),
  guided: null,
  setGuided: (guided) => set({ guided }),
  diaryPrefillExerciseId: null,
  setDiaryPrefillExerciseId: (diaryPrefillExerciseId) => set({ diaryPrefillExerciseId }),
  dismissedSuggestions: new Set<string>(),
  dismissSuggestion: (key) =>
    set((state) => ({ dismissedSuggestions: new Set(state.dismissedSuggestions).add(key) })),
}));
