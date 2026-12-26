import type { StaveDisplayMode } from "./RhythmStaff";
import { Segmented } from "./ui";

const OPTIONS: { id: StaveDisplayMode; label: string }[] = [
  { id: "score", label: "Partitura" },
  { id: "tab", label: "Tablatura" },
  { id: "both", label: "Ambas" },
];

/** Seletor do modo de exibição da pauta (2.6), compartilhado pelas duas telas do Módulo 2. */
export function StaveDisplayToggle({
  value,
  onChange,
}: {
  value: StaveDisplayMode;
  onChange: (mode: StaveDisplayMode) => void;
}) {
  return (
    <Segmented label="Modo de visualização" options={OPTIONS} value={value} onChange={onChange} />
  );
}
