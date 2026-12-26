import { useState } from "react";
import { Button, Icon } from "./ui";

const BPM_MIN = 40;
const BPM_MAX = 200;
const BPM_STEP = 5;

const clampBpm = (v: number) => Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(v)));

/** Andamento: menos, valor digitável e mais. Solta o foco, porque Tap e Ditado escutam ESPAÇO. */
export function BpmStepper({
  bpm,
  onChange,
  disabled = false,
}: {
  bpm: number;
  onChange: (bpm: number) => void;
  disabled?: boolean;
}) {
  // Texto em digitação: só vira BPM quando está na faixa (ou ao sair do campo).
  const [draft, setDraft] = useState<string | null>(null);
  const change = (next: number) => {
    setDraft(null);
    onChange(clampBpm(next));
  };

  return (
    <div className="flex items-center gap-1.5">
      <Button
        size="icon"
        className="min-h-control min-w-control"
        aria-label={`Diminuir ${BPM_STEP} BPM`}
        releaseFocus
        disabled={disabled}
        onClick={() => change(bpm - BPM_STEP)}
      >
        <Icon name="minus" />
      </Button>
      <label className="flex items-baseline gap-1.5">
        <input
          type="number"
          min={BPM_MIN}
          max={BPM_MAX}
          disabled={disabled}
          value={draft ?? bpm}
          onChange={(e) => {
            setDraft(e.target.value);
            const v = Number(e.target.value);
            if (v >= BPM_MIN && v <= BPM_MAX) onChange(clampBpm(v));
          }}
          onBlur={() => {
            if (draft !== null && draft.trim() !== "") change(Number(draft));
            else setDraft(null);
          }}
          className="field field-number w-20 text-center text-2xl font-semibold"
        />
        <span className="text-sm text-fg-soft">BPM</span>
      </label>
      <Button
        size="icon"
        className="min-h-control min-w-control"
        aria-label={`Aumentar ${BPM_STEP} BPM`}
        releaseFocus
        disabled={disabled}
        onClick={() => change(bpm + BPM_STEP)}
      >
        <Icon name="plus" />
      </Button>
    </div>
  );
}
