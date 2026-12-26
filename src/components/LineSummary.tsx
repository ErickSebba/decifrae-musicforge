import { useState } from "react";
import { isRest, type LineBar } from "../engine/bass-line";
import { checkLevel, describeLine, LINE_LEVELS, type LineLevel, type LineReading } from "../engine/line-analysis";

const LEVELS = Object.keys(LINE_LEVELS).map(Number) as LineLevel[];
const SHOWN = 5;

/** O que a linha faz, em palavras, e o que falta para o nível escolhido. Descreve, sem nota. */
export function LineSummary({
  reading,
  bars,
  barLen,
}: {
  reading: LineReading;
  bars: readonly LineBar[];
  barLen: number;
}) {
  const [level, setLevel] = useState<LineLevel>(1);
  const rests = bars.flat().filter((s) => isRest(s.figure)).length;
  const check = checkLevel(reading, level);
  const { rule, rhythm } = LINE_LEVELS[level];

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
        <span className="min-w-0 flex-1 text-sm text-fg-soft">
          {rule} Ritmo sugerido: {rhythm}.
        </span>
      </div>
      <div className="text-sm" role="status" aria-label="Situação no nível">
        {check.prepared && check.prepared.total > 0 && (
          <p>
            {check.prepared.done} de {check.prepared.total} trocas de acorde com {level === 7 ? "" : "essa "}aproximação.
          </p>
        )}
        {check.met ? (
          <p className="font-semibold text-good">A linha segue este nível.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {check.missing.slice(0, SHOWN).map((m, i) => (
              <li key={i}>
                Compasso {Math.floor(m.beat / barLen) + 1}: {m.text}.
              </li>
            ))}
            {check.missing.length > SHOWN && <li>E mais {check.missing.length - SHOWN}.</li>}
          </ul>
        )}
      </div>
    </section>
  );
}
