import { useEffect, useState } from "react";
import type { ContentEntry } from "../engine/theory-engine";
import { getContentEntries, updateContentEntryReview } from "../db/content-entries";
import { ignoreDbError } from "../db/failure";
import { Button, Icon, Segmented } from "./ui";

/**
 * Central de Conteúdo — tela de revisão (3.4, UI pura sobre o CRUD da 3+5.0).
 *
 * ENQUADRAMENTO (decisão do usuário): ferramenta de revisão de PROPÓSITO GERAL, não
 * fila de verificação de conteúdo gerado. As 12 entradas atuais são de autoria do
 * próprio usuário (nascem 'confirmado' — ele marca erro se encontrar depois); conteúdo
 * realmente gerado pelo app, quando existir, nascerá 'nao_revisado' e passa pelo mesmo
 * fluxo. Os três status valem nos dois casos.
 *
 * O detalhe exibe o BODY PERSISTIDO (o que está no banco), não as seções tipadas do
 * seed — a Central revisa o dado que o status qualifica; a renderização estruturada
 * é papel da tela do Módulo 2. Sem parser/markdown (regra da 2.4).
 */

type ReviewStatus = ContentEntry["reviewStatus"];

const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  nao_revisado: "Não revisado",
  confirmado: "Confirmado",
  contem_erro: "Contém erro",
};

const STATUS_OPTIONS: ReviewStatus[] = ["nao_revisado", "confirmado", "contem_erro"];

/** Status com desenho próprio; a cor só reforça. */
function StatusMark({ status }: { status: ReviewStatus }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs">
      {status === "confirmado" && <Icon name="check" size={14} className="text-good" />}
      {status === "contem_erro" && <Icon name="close" size={14} className="text-bad" />}
      <span>{REVIEW_STATUS_LABELS[status]}</span>
    </span>
  );
}

export function ContentReviewCenter() {
  const [entries, setEntries] = useState<ContentEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Estado de edição LOCAL da entrada selecionada (trocar seleção descarta edição não salva).
  const [editStatus, setEditStatus] = useState<ReviewStatus>("nao_revisado");
  const [editNote, setEditNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<"saved" | "error" | null>(null);

  // Carga única com guard de corrida (padrão TheoryAndScales): resposta atrasada de um
  // mount antigo não sobrescreve o estado atual (StrictMode monta 2× em dev).
  useEffect(() => {
    let cancelled = false;
    void getContentEntries().then((result) => {
      if (cancelled) return;
      setEntries(result);
      setLoaded(true);
    }).catch(ignoreDbError);
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = entries.find((e) => e.id === selectedId) ?? null;
  const dirty =
    selected !== null && (editStatus !== selected.reviewStatus || editNote !== selected.note);

  const select = (entry: ContentEntry) => {
    setSelectedId(entry.id);
    setEditStatus(entry.reviewStatus);
    setEditNote(entry.note);
    setFeedback(null); // edição/seleção nova limpa o "Salvo"
  };

  const save = async () => {
    if (!selected || !dirty || saving) return;
    setSaving(true);
    try {
      await updateContentEntryReview(selected.id, editStatus, editNote);
      // Atualiza a lista local (sem re-fetch) — chip e estado "sujo" refletem na hora.
      setEntries((current) =>
        current.map((e) =>
          e.id === selected.id ? { ...e, reviewStatus: editStatus, note: editNote } : e
        )
      );
      setFeedback("saved");
    } catch {
      setFeedback("error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-fg-soft">
        Tudo que o app ensina de teoria está aqui para você conferir: confirme o que está certo e
        anote o que tem erro.
      </p>

      <div className="flex flex-wrap items-start gap-5">
        {/* Lista (master) */}
        <nav aria-label="Entradas de conteúdo" className="flex min-w-64 flex-1 flex-col">
          {loaded && entries.length === 0 && (
            <span className="text-fg-soft">Nenhum conteúdo registrado.</span>
          )}
          {entries.map((entry) => {
            const isSelected = entry.id === selectedId;
            return (
              <button
                key={entry.id}
                type="button"
                aria-current={isSelected ? "true" : undefined}
                onClick={() => select(entry)}
                className={`flex min-h-control flex-wrap items-center justify-between gap-x-3 rounded-control px-3 py-1.5 text-left text-sm font-bold ${
                  isSelected ? "panel" : "hover:bg-well"
                }`}
              >
                <span>{entry.title}</span>
                <StatusMark status={entry.reviewStatus} />
              </button>
            );
          })}
        </nav>

        {/* Detalhe */}
        {selected ? (
          <article className="panel flex min-w-80 flex-[2] flex-col gap-4 px-6 py-5">
            <header>
              <h4 className="text-xl font-semibold">{selected.title}</h4>
              <span className="text-sm text-fg-soft">topic: {selected.topic}</span>
            </header>

            {/* Body PERSISTIDO, cru (pre-wrap) — é o dado que a revisão qualifica. */}
            <div className="max-w-prose text-sm whitespace-pre-wrap">{selected.body}</div>

            <div className="flex flex-col items-start gap-3 border-t border-rule pt-4">
              <Segmented
                label="Revisão"
                options={STATUS_OPTIONS.map((id) => ({ id, label: REVIEW_STATUS_LABELS[id] }))}
                value={editStatus}
                onChange={(status) => {
                  setEditStatus(status);
                  setFeedback(null);
                }}
              />

              <label className="field-label w-full">
                Observação
                <textarea
                  value={editNote}
                  onChange={(e) => {
                    setEditNote(e.target.value);
                    setFeedback(null);
                  }}
                  rows={3}
                  placeholder="Onde está o erro, qual fonte você consultou"
                  className="field resize-y"
                />
              </label>

              <div className="flex items-center gap-3" aria-live="polite">
                <Button look="solid" onClick={() => void save()} disabled={!dirty || saving}>
                  Salvar
                </Button>
                {feedback === "saved" && <span className="font-bold text-good">Salvo ✓</span>}
                {feedback === "error" && (
                  <span className="font-bold text-bad">Erro ao salvar. Tente de novo.</span>
                )}
              </div>
            </div>
          </article>
        ) : (
          <p className="panel min-w-80 flex-[2] px-6 py-8 text-lg">
            Selecione uma entrada para ler o texto e registrar a revisão.
          </p>
        )}
      </div>
    </div>
  );
}
