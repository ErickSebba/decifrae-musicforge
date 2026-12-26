import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMinutes } from "../engine/home-summary";
import { EAR_PASS, parseEarExercise } from "../engine/ear-training";
import { CURATED_LEVELS } from "../engine/levels";
import {
  buildHeatmapWeeks,
  classifyExercise,
  mergePracticeDayCounts,
} from "../engine/progress-stats";
import {
  averageRatio,
  getExerciseProgress,
  getPracticeDays,
  localDayString,
  type ExerciseProgressRecord,
  type PracticeDayRecord,
} from "../db/exercise-progress";
import { ignoreDbError } from "../db/failure";
import { getSessions, type PracticeSession } from "../db/practice-diary";
import { SuggestionsPanel } from "./SuggestionsPanel";
import { Icon } from "./ui";

/**
 * Aba "Exercícios" da página Progresso (3.1). Lê SÓ o que existe (agregado + contagem
 * por dia — seção 12.2 do brief: NÃO há curva de evolução por tentativa, não inventar):
 * stats compactos, tabela por exercício, BarChart Melhor×Média (estreia do Recharts,
 * série validada pelo validador da skill dataviz contra o card escuro) e heatmap de
 * calendário de 12 semanas (grade própria — calendário não é forma nativa do Recharts).
 *
 * Heatmap = merge de DUAS fontes disjuntas por construção (3+5.0): practice_days
 * (exercícios do app) + practice_sessions.practiced_on (diário M5) — soma direta.
 * "Distribuição por kind" ficou FORA por decisão: com um único kind persistindo ('tap'),
 * o gráfico é degenerado; volta quando timed/dictation persistirem.
 */

const HEATMAP_WEEKS = 12;
/** Degraus de intensidade: 0, 1, 2–3, 4+. O ponto cresce E clareia (não depende de cor). */
type HeatStep = 0 | 1 | 2 | 3;
const HEAT_STEPS: HeatStep[] = [0, 1, 2, 3];

function heatStep(count: number): HeatStep {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  return 3;
}

const WEEKDAY_LABELS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

interface Row {
  record: ExerciseProgressRecord;
  /** Nome legível do catálogo; id cru quando órfão (nunca ocultar tentativas reais). */
  label: string;
  orphan: boolean;
  passThreshold: number | null;
  stagnant: boolean;
  stale: boolean;
}

function buildRows(records: ExerciseProgressRecord[], today: Date): Row[] {
  const levelOrder = new Map(CURATED_LEVELS.map((l, i) => [l.id, i]));
  return records
    .map((record) => {
      // Rótulos vêm do catálogo do kind: níveis do Tap ou exercícios de ouvido.
      const level =
        record.kind === "tap" ? CURATED_LEVELS.find((l) => l.id === record.exerciseId) : undefined;
      const ear = record.kind === "ear" ? parseEarExercise(record.exerciseId) : null;
      const orphan = (record.kind === "tap" && !level) || (record.kind === "ear" && !ear);
      const badges = classifyExercise(
        {
          passed: record.passed,
          attemptsCount: record.attemptsCount,
          lastAttemptedAt: record.lastAttemptedAt,
          orphan,
        },
        today
      );
      return {
        record,
        label: level?.name ?? ear?.label ?? record.exerciseId,
        orphan,
        passThreshold: level?.passThreshold ?? (ear ? EAR_PASS : null),
        stagnant: badges.stagnant,
        stale: badges.stale,
      };
    })
    .sort((a, b) => {
      const ia = levelOrder.get(a.record.exerciseId) ?? Number.MAX_SAFE_INTEGER;
      const ib = levelOrder.get(b.record.exerciseId) ?? Number.MAX_SAFE_INTEGER;
      return ia - ib || a.record.exerciseId.localeCompare(b.record.exerciseId);
    });
}

const pct = (ratio: number) => Math.round(ratio * 100);

export function ExerciseProgressPanel() {
  const [records, setRecords] = useState<ExerciseProgressRecord[]>([]);
  const [days, setDays] = useState<PracticeDayRecord[]>([]);
  const [sessions, setSessions] = useState<PracticeSession[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Carga única das 3 fontes com guard de corrida (padrão do marco).
  useEffect(() => {
    let cancelled = false;
    void Promise.all([getExerciseProgress(), getPracticeDays(), getSessions()]).then(
      ([progressResult, daysResult, sessionsResult]) => {
        if (cancelled) return;
        setRecords(progressResult);
        setDays(daysResult);
        setSessions(sessionsResult);
        setLoaded(true);
      }
    ).catch(ignoreDbError);
    return () => {
      cancelled = true;
    };
  }, []);

  const today = useMemo(() => new Date(), []);
  const rows = useMemo(() => buildRows(records, today), [records, today]);
  const dayCounts = useMemo(() => mergePracticeDayCounts(days, sessions), [days, sessions]);
  const weeks = useMemo(() => buildHeatmapWeeks(today, HEATMAP_WEEKS), [today]);
  const todayKey = localDayString(today);

  const chartData = rows.map((row) => ({
    name: row.label,
    melhor: pct(row.record.bestRatio),
    media: (() => {
      const avg = averageRatio(row.record);
      return avg === null ? null : pct(avg);
    })(),
  }));

  // Linha de referência só quando TODOS os níveis presentes compartilham o threshold
  // (hoje: 0.8 uniforme). Thresholds mistos → sem linha (uma linha só mentiria).
  const thresholds = new Set(rows.map((r) => r.passThreshold).filter((t) => t !== null));
  const referencePct = thresholds.size === 1 ? pct([...thresholds][0]!) : null;

  const totalAttempts = rows.reduce((sum, r) => sum + r.record.attemptsCount, 0);
  // Média de todas as tentativas com nota (linha migrada sem histórico não entra).
  const rated = records.reduce((n, r) => n + r.ratioCount, 0);
  const accuracy = rated > 0 ? pct(records.reduce((n, r) => n + r.ratioSum, 0) / rated) : null;
  const minutes = sessions.reduce((n, s) => n + (s.durationMin ?? 0), 0);
  const activeDays = [...dayCounts.values()].filter((n) => n > 0).length;

  if (!loaded) return null;

  return (
    <div className="flex flex-col gap-6">
      <SuggestionsPanel />

      {/* Stats compactos (a "distribuição por kind" volta quando houver mais de um kind). */}
      <dl className="panel grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-x-6 gap-y-4 px-6 py-5">
        {[
          { label: "Taxa de acerto", value: accuracy === null ? "—" : `${accuracy}%` },
          { label: "Tempo no Diário", value: formatMinutes(minutes) },
          { label: "Exercícios praticados", value: rows.length },
          { label: "Tentativas totais", value: totalAttempts },
          { label: "Dias com prática", value: activeDays },
        ].map((stat) => (
          <div key={stat.label} className="flex flex-col-reverse justify-end">
            <dt className="text-sm text-fg-soft">{stat.label}</dt>
            <dd className="text-3xl font-bold">{stat.value}</dd>
          </div>
        ))}
      </dl>

      {/* Heatmap de frequência (12 semanas, dia LOCAL, merge app+diário) */}
      <section className="flex flex-col gap-3">
        <h3 className="text-xl font-semibold">Frequência de prática</h3>
        <div className="panel flex flex-col gap-3 overflow-x-auto px-5 py-4">
          <div className="flex justify-between gap-1" data-testid="heatmap">
            <div className="mr-1 flex flex-col gap-1" aria-hidden>
              {WEEKDAY_LABELS.map((label) => (
                <span key={label} className="flex h-6 items-center text-xs text-fg-soft">
                  {label}
                </span>
              ))}
            </div>
            {weeks.map((week, w) => (
              <div key={w} className="flex flex-col gap-1">
                {week.map((date) => {
                  const key = localDayString(date);
                  const future = key > todayKey;
                  const count = dayCounts.get(key) ?? 0;
                  return (
                    <div
                      key={key}
                      title={future ? undefined : `${key}: ${count} prática${count === 1 ? "" : "s"}`}
                      data-day={future ? undefined : key}
                      data-count={future ? undefined : count}
                      className={`grid size-6 place-items-center ${future ? "invisible" : ""}`}
                    >
                      <span className={`heat heat-${heatStep(count)}`} />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5 self-end text-xs text-fg-soft">
            menos
            {HEAT_STEPS.map((step) => (
              <span key={step} className="grid size-6 place-items-center">
                <span className={`heat heat-${step}`} />
              </span>
            ))}
            mais
          </div>
          {activeDays === 0 && (
            <span className="text-fg-soft">
              Nenhuma prática registrada ainda. Os dias se preenchem conforme você pratica.
            </span>
          )}
        </div>
      </section>

      {/* Tabela por exercício */}
      <section className="flex flex-col gap-3">
        <h3 className="text-xl font-semibold">Por exercício</h3>
        {rows.length === 0 ? (
          <p className="text-fg-soft">
            Nenhum exercício praticado ainda. Passe por um nível do Tap, em Leitura e Ritmo, e ele
            aparece aqui.
          </p>
        ) : (
          <div className="panel overflow-x-auto p-1">
            <table className="table">
              <thead>
                <tr>
                  <th>Exercício</th>
                  <th>Melhor</th>
                  <th>Média</th>
                  <th>Tentativas</th>
                  <th>Aprovado</th>
                  <th>Última prática</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const avg = averageRatio(row.record);
                  return (
                    <tr key={`${row.record.kind}:${row.record.exerciseId}`}>
                      <td>
                        <span className={row.orphan ? "text-fg-soft" : "font-bold"}>
                          {row.label}
                        </span>
                        {row.stagnant && (
                          <span className="ml-2 rounded-control border-2 border-bad px-1.5 text-xs font-bold text-bad">
                            estagnado
                          </span>
                        )}
                        {row.stale && (
                          <span className="ml-2 rounded-control border-2 border-edge px-1.5 text-xs font-bold text-fg-soft">
                            parado
                          </span>
                        )}
                      </td>
                      <td className="font-bold">{pct(row.record.bestRatio)}%</td>
                      <td>{avg === null ? "—" : `${pct(avg)}%`}</td>
                      <td>{row.record.attemptsCount}</td>
                      <td>
                        {row.record.passed ? (
                          <span className="flex items-center gap-1 text-good">
                            <Icon name="check" size={18} />
                            <span className="sr-only">sim</span>
                          </span>
                        ) : (
                          <span className="text-fg-soft">ainda não</span>
                        )}
                      </td>
                      <td>{new Date(row.record.lastAttemptedAt).toLocaleDateString("pt-BR")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* BarChart Melhor × Média (some sem dados) */}
      {rows.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="text-xl font-semibold">Melhor × Média por exercício</h3>
          <div className="panel p-4" data-testid="progress-chart">
            <ResponsiveContainer width="100%" height={rows.length * 56 + 60}>
              <BarChart data={chartData} layout="vertical" barGap={2}>
                <CartesianGrid horizontal={false} stroke="var(--color-divider)" />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  unit="%"
                  stroke="var(--color-snow-soft)"
                  tickLine={false}
                  axisLine={false}
                  fontSize={14}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={170}
                  stroke="var(--color-snow)"
                  tickLine={false}
                  axisLine={false}
                  fontSize={14}
                />
                <Tooltip
                  cursor={{ fill: "var(--color-raised-high)" }}
                  contentStyle={{
                    background: "var(--color-raised)",
                    border: "2px solid var(--color-outline)",
                    borderRadius: "var(--radius-control)",
                    color: "var(--color-snow)",
                    fontSize: 14,
                  }}
                  itemStyle={{ color: "var(--color-snow)" }}
                  formatter={(value, name) => [
                    value == null ? "—" : `${String(value)}%`,
                    name === "melhor" ? "Melhor" : "Média",
                  ]}
                />
                <Legend
                  itemSorter={null}
                  formatter={(value: string) => (
                    <span className="text-sm text-fg">
                      {value === "melhor" ? "Melhor" : "Média"}
                    </span>
                  )}
                />
                {referencePct !== null && (
                  <ReferenceLine
                    x={referencePct}
                    stroke="var(--color-snow)"
                    strokeDasharray="4 4"
                  />
                )}
                {/* Séries validadas (validate_palette) contra o painel: claridades bem distintas */}
                <Bar dataKey="melhor" fill="var(--color-series-1)" barSize={12} radius={[0, 4, 4, 0]} />
                <Bar dataKey="media" fill="var(--color-series-2)" barSize={12} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
            {referencePct !== null && (
              <p className="text-sm text-fg-soft">
                A linha tracejada marca o mínimo para passar: {referencePct}%.
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
