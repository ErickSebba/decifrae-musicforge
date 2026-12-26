import { useState } from "react";
import { CHALLENGES, checkChallenge, type ChallengeId, type PlacedNote } from "../engine/challenges";
import {
  checkLevel,
  describeLine,
  LINE_LEVELS,
  type LineLevel,
  type LineReading,
  type StartTone,
} from "../engine/line-analysis";
import { Segmented } from "./ui";

const LEVELS = Object.keys(LINE_LEVELS).map(Number) as LineLevel[];
const SHOWN = 5;

export function ChallengeSelect({
  value,
  onChange,
  disabled = false,
}: {
  value: ChallengeId;
  onChange: (id: ChallengeId) => void;
  disabled?: boolean;
}) {
  return (
    <select
      className="field text-sm"
      aria-label="Desafio"
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value as ChallengeId)}
    >
      {(Object.keys(CHALLENGES) as ChallengeId[]).map((id) => (
        <option key={id} value={id}>
          {CHALLENGES[id].name}
        </option>
      ))}
    </select>
  );
}

function Missing({ missing, barLen }: { missing: { beat: number; text: string }[]; barLen: number }) {
  // A mesma falta, repetida no mesmo compasso, é dita uma vez.
  const texts = [...new Set(missing.map((m) => `Compasso ${Math.floor(m.beat / barLen) + 1}: ${m.text}.`))];
  return (
    <ul className="flex flex-col gap-1">
      {texts.slice(0, SHOWN).map((text) => (
        <li key={text}>{text}</li>
      ))}
      {texts.length > SHOWN && <li>E mais {texts.length - SHOWN}.</li>}
    </ul>
  );
}

/**
 * O que a linha (ou o improviso) faz, em palavras, e o que falta para o nível e o desafio
 * escolhidos. Descreve, sem nota.
 */
export function LineSummary({
  reading,
  rests,
  notes,
  barLen,
  total,
  challenge,
  onChallenge,
}: {
  reading: LineReading;
  rests: number;
  notes: readonly PlacedNote[];
  barLen: number;
  /** Duração do trecho, em semínimas. */
  total: number;
  challenge: ChallengeId;
  /** Ausente = o desafio já foi escolhido antes de tocar. */
  onChallenge?: (id: ChallengeId) => void;
}) {
  const [level, setLevel] = useState<LineLevel>(1);
  const [start, setStart] = useState<StartTone>("3");
  const check = checkLevel(reading, level, { start, barLen });
  const { rule, rhythm } = LINE_LEVELS[level];
  const limit = checkChallenge(challenge, notes, barLen, total);

  return (
    <section className="panel flex flex-col gap-3 px-5 py-4" aria-label="O que a linha faz">
      <p>{describeLine(reading, rests)}</p>
      <div className="flex flex-wrap items-center gap-3">
        <select
          className="field text-sm"
          aria-label="Nível"
          value={level}
          onChange={(e) => setLevel(Number(e.target.value) as LineLevel)}
        >
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {l}. {LINE_LEVELS[l].name}
            </option>
          ))}
        </select>
        {level === 9 && (
          <Segmented
            label="Nota de começo"
            options={[
              { id: "3", label: "3ª" },
              { id: "5", label: "5ª" },
            ]}
            value={start}
            onChange={setStart}
          />
        )}
        <span className="min-w-60 flex-1 text-sm text-fg-soft">
          {rule} Ritmo sugerido: {rhythm}.
        </span>
      </div>
      <div className="text-sm" role="status" aria-label="Situação no nível">
        {check.prepared && check.prepared.total > 0 && (
          <p>
            {check.prepared.done} de {check.prepared.total} trocas de acorde com{" "}
            {level === 8 ? "cerco" : level === 7 ? "aproximação" : "essa aproximação"}.
          </p>
        )}
        {check.met ? (
          <p className="font-semibold text-good">A linha segue este nível.</p>
        ) : (
          <Missing missing={check.missing} barLen={barLen} />
        )}
      </div>
      {(onChallenge || challenge !== "none") && (
        <div className="flex flex-wrap items-center gap-3">
          {onChallenge && <ChallengeSelect value={challenge} onChange={onChallenge} />}
          <span className="min-w-60 flex-1 text-sm text-fg-soft">
            {challenge === "none"
              ? "Um desafio põe um limite na linha, para você sair do costume."
              : `${onChallenge ? "" : `Desafio "${CHALLENGES[challenge].name}": `}${CHALLENGES[challenge].rule}`}
          </span>
        </div>
      )}
      {challenge !== "none" && (
        <div className="text-sm" role="status" aria-label="Situação no desafio">
          {limit.met ? (
            <p className="font-semibold text-good">Dentro do limite do desafio.</p>
          ) : (
            <Missing missing={limit.missing} barLen={barLen} />
          )}
        </div>
      )}
    </section>
  );
}
