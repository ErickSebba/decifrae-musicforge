import { useState, type ComponentType } from "react";
import { DbFailureNotice } from "./components/DbFailureNotice";
import { GuidedBar } from "./components/GuidedBar";
import { Icon, type IconName } from "./components/ui";
import { useAppStore, type ModuleId } from "./store/useAppStore";
import { Home } from "./pages/Home";
import { ReadingAndRhythm } from "./pages/ReadingAndRhythm";
import { Ear } from "./pages/Ear";
import { TheoryAndScales } from "./pages/TheoryAndScales";
import { Progress } from "./pages/Progress";
import { Songs } from "./pages/Songs";
import { PracticeDiary } from "./pages/PracticeDiary";

const MODULES: { id: ModuleId; label: string; icon: IconName }[] = [
  { id: "home", label: "Início", icon: "home" },
  { id: "reading", label: "Leitura e Ritmo", icon: "note" },
  { id: "ear", label: "Ouvido", icon: "ear" },
  { id: "theory", label: "Teoria e Escalas", icon: "fretboard" },
  { id: "library", label: "Músicas", icon: "sheet" },
  { id: "practice", label: "Diário de Prática", icon: "journal" },
  { id: "progress", label: "Progresso", icon: "chart" },
];

const PAGES: Record<ModuleId, ComponentType> = {
  home: Home,
  reading: ReadingAndRhythm,
  ear: Ear,
  theory: TheoryAndScales,
  progress: Progress,
  library: Songs,
  practice: PracticeDiary,
};

export default function App() {
  const { activeModule, setActiveModule } = useAppStore();
  const Page = PAGES[activeModule];
  const [reloads, setReloads] = useState(0); // muda a key → remonta a página e relê o banco
  const reload = () => setReloads((n) => n + 1);

  return (
    <div className="flex h-full">
      <nav className="nav" aria-label="Módulos">
        <h1 className="mb-3 flex flex-col items-center gap-1 text-xs font-semibold wide:flex-row wide:gap-2.5 wide:px-2 wide:text-lg">
          <img src="/musicforge.svg" alt="" className="size-9" />
          <span>
            Music<span className="text-lilac">Forge</span>
          </span>
        </h1>
        {MODULES.map((mod) => (
          <button
            key={mod.id}
            type="button"
            className="nav-item"
            aria-current={activeModule === mod.id ? "page" : undefined}
            onClick={() => setActiveModule(mod.id)}
          >
            <Icon name={mod.icon} size={22} className="shrink-0" />
            <span>{mod.label}</span>
          </button>
        ))}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <DbFailureNotice onReload={reload} />
        {/* Remontar faz a página ler o alvo mesmo quando o bloco abre no módulo já aberto. */}
        <GuidedBar onOpen={reload} />

        {/* key: cada módulo abre do topo. relative: prende os textos sr-only, que são absolutos;
            soltos, criavam uma segunda barra de rolagem na janela. */}
        <main key={activeModule} className="relative flex min-h-0 flex-1 flex-col overflow-auto">
          <Page key={reloads} />
        </main>
      </div>
    </div>
  );
}
