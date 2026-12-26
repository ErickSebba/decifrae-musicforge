import { useState, type ReactNode } from "react";
import type { BandPart } from "../engine/band";
import { SONG_BPM_MAX, SONG_BPM_MIN } from "../db/songs";
import { Button } from "./ui";

const PARTS: { id: BandPart; label: string }[] = [
  { id: "chord", label: "Acordes" },
  { id: "bass", label: "Baixo" },
  { id: "drums", label: "Bateria" },
];

interface BackingControlsProps {
  playing: boolean;
  bpm: number;
  onBpm: (bpm: number) => void;
  /** Trechos que dá para repetir: a música inteira e cada seção com acordes. */
  ranges: { id: string; label: string }[];
  range: string;
  onRange: (id: string) => void;
  loop?: boolean;
  onLoop?: (loop: boolean) => void;
  onMute: (part: BandPart, muted: boolean) => void;
  /** false = a base não tem baixo: quem toca é o usuário. */
  bass?: boolean;
  /** false = a base toca o trecho uma vez; some o botão de repetir. */
  repeats?: boolean;
  children?: ReactNode;
}

/** Ajustes da base: andamento, trecho, repetição e o que se quer ouvir. */
export function BackingControls(props: BackingControlsProps) {
  const { playing, bpm, onBpm } = props;
  const [muted, setMuted] = useState<ReadonlySet<BandPart>>(new Set());
  const limit = (value: number) => Math.min(SONG_BPM_MAX, Math.max(SONG_BPM_MIN, value));

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2" role="group" aria-label="Ajustes da base">
      <div className="flex items-center gap-1" role="group" aria-label="Andamento">
        <Button size="icon" aria-label="Mais lento" disabled={playing || bpm <= SONG_BPM_MIN} onClick={() => onBpm(limit(bpm - 5))}>
          −
        </Button>
        <span className="min-w-20 text-center text-sm font-semibold">{bpm} BPM</span>
        <Button size="icon" aria-label="Mais rápido" disabled={playing || bpm >= SONG_BPM_MAX} onClick={() => onBpm(limit(bpm + 5))}>
          +
        </Button>
      </div>
      <select
        className="field max-w-48 text-sm"
        aria-label="Trecho"
        disabled={playing}
        value={props.range}
        onChange={(e) => props.onRange(e.target.value)}
      >
        {props.ranges.map((r) => (
          <option key={r.id} value={r.id}>
            {r.label}
          </option>
        ))}
      </select>
      {props.repeats !== false && (
        <Button aria-pressed={props.loop} look={props.loop ? "solid" : "line"} size="small" onClick={() => props.onLoop?.(!props.loop)}>
          Repetir
        </Button>
      )}
      <div className="flex gap-1" role="group" aria-label="O que tocar">
        {PARTS.filter((p) => p.id !== "bass" || props.bass !== false).map(({ id, label }) => {
          const on = !muted.has(id);
          return (
            <Button
              key={id}
              size="small"
              look={on ? "solid" : "line"}
              aria-pressed={on}
              onClick={() => {
                const next = new Set(muted);
                if (on) next.add(id);
                else next.delete(id);
                setMuted(next);
                props.onMute(id, on);
              }}
            >
              {label}
            </Button>
          );
        })}
      </div>
      {props.children}
    </div>
  );
}
