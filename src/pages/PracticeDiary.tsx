import { PracticeDiaryPanel } from "../components/PracticeDiaryPanel";

/** Módulo 5 — Diário de Prática (5a): cadastro de exercícios + registro de sessões reais. */
export function PracticeDiary() {
  return (
    <div className="page">
      <div>
        <h2 className="text-2xl font-bold">Diário de Prática</h2>
        <p className="text-fg-soft">
          O que você toca no baixo, fora do app: cadastre os exercícios e lance cada sessão.
        </p>
      </div>
      <PracticeDiaryPanel />
    </div>
  );
}
