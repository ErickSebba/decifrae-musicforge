import { useMemo, useState } from "react";
import { clearDbFailure, DbError } from "../db/failure";
import { createSong, SONG_BPM_MAX, SONG_BPM_MIN, updateSong } from "../db/songs";
import { songChords, type PlacedChord } from "../engine/chord-sheet";
import { beatsPerBar } from "../engine/rhythm-engine";
import {
  buildSongChart,
  setSectionBeats,
  SONG_TIME_SIGNATURES,
  type ChartChord,
} from "../engine/song-chart";
import {
  beatChoices,
  changeBeats,
  changeChord,
  changeText,
  describeBars,
  describeBeats,
  draftFromSong,
  draftToInput,
  hasUnsaved,
  ninthModeMatters,
  readDraft,
  sectionBeats,
  type SongDraft,
} from "../engine/song-draft";
import { useAppStore } from "../store/useAppStore";
import { RecordingPlayer } from "./RecordingPlayer";
import { SheetLines } from "./SheetLines";
import { SongImprov } from "./SongImprov";
import { SongLine } from "./SongLine";
import { SongStudy } from "./SongStudy";
import { Button, Deck, Segmented } from "./ui";

/** Músicas com gravação que falhou; fora do componente para lembrar depois de sair da tela. */
const failedSaves = new Set<string>();

const signatureId = (ts: SongDraft["timeSignature"]) => `${ts.count}/${ts.unit}`;
const SIGNATURES = SONG_TIME_SIGNATURES.map((ts) => ({ id: signatureId(ts), label: signatureId(ts) }));

/**
 * Música aberta. "Conferir" mostra a cifra como foi escrita, para corrigir; "Estudar" mostra
 * no tom escolhido, com o braço; "Linha" escreve o baixo de cada seção; "Improviso" grava o que se
 * toca sobre a base. Música já guardada abre em Estudar.
 */
export function SongEditor({ draft }: { draft: SongDraft }) {
  const setSongDraft = useAppStore((s) => s.setSongDraft);
  const [view, setView] = useState<"study" | "line" | "improv" | "review">(
    draft.stored && !hasUnsaved(draft) ? "study" : "review"
  );
  const [selected, setSelected] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const textEdit = draft.editingText;
  const unsaved = hasUnsaved(draft);

  const ts = draft.timeSignature;
  const { text, ninthMode, beats } = draft;
  const sheet = useMemo(() => readDraft({ text, ninthMode }), [text, ninthMode]);
  const chart = useMemo(() => buildSongChart(sheet, ts, beats), [sheet, ts, beats]);
  const showNinth = useMemo(() => ninthModeMatters(text), [text]);
  const byPlaced = useMemo(
    () => new Map<PlacedChord, ChartChord>(chart.flatMap((s) => s.chords.map((c) => [c.placed, c] as const))),
    [chart]
  );
  const unknown = songChords(sheet).flatMap((c, i) => (c.chord ? [] : [i]));
  const current = chart.flatMap((s) => s.chords).find((c) => c.index === selected);

  const change = (next: SongDraft) => {
    setError("");
    setConfirmLeave(false);
    setSongDraft(next);
  };
  /** Abrir, digitar e fechar o editor de texto não muda a música: só aplicar muda. */
  const setTextEdit = (editingText: string | null) => change({ ...draft, editingText });
  const patch = (fields: Partial<SongDraft>) => change({ ...draft, ...fields, dirty: true });
  /** Ação que pode ser recusada: a mensagem aparece e o rascunho fica como estava. */
  const attempt = (action: () => SongDraft): boolean => {
    try {
      change(action());
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  const fixNext = () => {
    const next = unknown.find((i) => selected === null || i > selected) ?? unknown[0];
    setSelected(next);
    document.getElementById(`chord-${next}`)?.scrollIntoView?.({ block: "center" });
  };

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const input = draftToInput(draft);
      const song = draft.stored
        ? await updateSong(draft.id, input)
        : await createSong({ ...input, id: draft.id });
      if (failedSaves.delete(draft.id)) clearDbFailure(); // o aviso era desta música
      // Mudança feita enquanto gravava continua no rascunho, ainda por gravar.
      const latest = useAppStore.getState().songDraft;
      if (latest === draft) setSongDraft(draftFromSong(song));
      else if (latest?.id === draft.id) setSongDraft({ ...latest, stored: true });
    } catch (e) {
      // A falha do banco já aparece no aviso global.
      if (e instanceof DbError) failedSaves.add(draft.id);
      else setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const leave = () => {
    if (unsaved && !confirmLeave) setConfirmLeave(true);
    else setSongDraft(null);
  };

  const errorMessage = error && (
    <p role="alert" className="w-full font-semibold text-bad">
      {error}
    </p>
  );
  const saveControls = (
    <>
          <span role="status" className="text-sm text-fg-soft">
            {saving ? "Salvando…" : textEdit !== null && textEdit !== text ? "Texto não aplicado" : draft.dirty ? "Não salva" : "Salva"}
          </span>
          <Button
            look="primary"
            disabled={saving || !draft.dirty || textEdit !== null}
            onClick={() => void save()}
          >
            Salvar música
          </Button>
    </>
  );

  return (
    <div className="page">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="min-w-0 flex-1 text-2xl font-semibold wrap-anywhere">{draft.title || "Música sem título"}</h2>
        {confirmLeave ? (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Sair sem salvar">
            <span className="text-sm">Há mudanças não salvas.</span>
            <Button size="small" onClick={leave}>
              Descartar e sair
            </Button>
            <Button look="bare" size="small" autoFocus onClick={() => setConfirmLeave(false)}>
              Continuar aqui
            </Button>
          </div>
        ) : (
          <Button disabled={saving} onClick={leave}>
            Voltar à lista
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Modo"
          options={[
            { id: "study", label: "Estudar", disabled: textEdit !== null },
            { id: "line", label: "Linha", disabled: textEdit !== null },
            { id: "improv", label: "Improviso", disabled: textEdit !== null },
            { id: "review", label: "Conferir" },
          ]}
          value={view}
          onChange={setView}
        />
        {view !== "review" && draft.dirty && saveControls}
      </div>

      {view !== "review" ? (
        <>
          {errorMessage}
          {draft.stored && view !== "improv" && <RecordingPlayer songId={draft.id} />}
          {view === "study" ? (
            <SongStudy draft={draft} onTranspose={(transpose) => patch({ transpose })} />
          ) : view === "improv" ? (
            <SongImprov draft={draft} onLines={(lines) => patch({ lines })} />
          ) : (
            <SongLine draft={draft} onLines={(lines) => patch({ lines })} />
          )}
        </>
      ) : (
        <>
      <section className="panel flex flex-wrap items-end gap-4 px-5 py-4" aria-label="Dados da música">
        <label className="field-label min-w-48 flex-2">
          Título
          <input className="field" value={draft.title} onChange={(e) => patch({ title: e.target.value })} />
        </label>
        <label className="field-label min-w-36 flex-1">
          Artista
          <input className="field" value={draft.artist} onChange={(e) => patch({ artist: e.target.value })} />
        </label>
        <label className="field-label w-20">
          Tom
          <input className="field" value={draft.key} onChange={(e) => patch({ key: e.target.value })} />
        </label>
        <label className="field-label w-20">
          BPM
          <input
            className="field"
            inputMode="numeric"
            title={`De ${SONG_BPM_MIN} a ${SONG_BPM_MAX}; pode ficar vazio`}
            value={draft.bpm}
            onChange={(e) => patch({ bpm: e.target.value })}
          />
        </label>
        <div className="field-label">
          <span>Compasso</span>
          <Segmented
            label="Compasso"
            options={SIGNATURES}
            value={signatureId(ts)}
            onChange={(id) =>
              patch({ timeSignature: SONG_TIME_SIGNATURES.find((s) => signatureId(s) === id)! })
            }
          />
        </div>
        {showNinth && (
          <div className="field-label">
            <span>Acorde com 9 e sem 7 (D9)</span>
            <Segmented
              label="Acorde com 9 e sem 7"
              options={[
                { id: "added", label: "Só a nona" },
                { id: "dominant", label: "Nona e sétima" },
              ]}
              value={ninthMode}
              onChange={(mode) => patch({ ninthMode: mode })}
            />
          </div>
        )}
      </section>

      {sheet.capo !== null && sheet.capo > 0 && (
        <p className="text-sm text-fg-soft">
          A cifra pede capotraste na casa {sheet.capo}. Em Estudar, os acordes aparecem no tom que
          soa. Aqui eles ficam como foram escritos.
        </p>
      )}

      {textEdit === null ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-fg-soft">
            O número ao lado do acorde é a duração, em {ts.unit === 8 ? "colcheias" : "tempos"}.
            Clique no acorde para mudar.
          </p>
          <Button size="small" onClick={() => setTextEdit(text)}>
            Editar texto
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <label className="field-label">
            Texto da cifra
            <textarea
              className="field font-mono text-sm whitespace-pre"
              rows={14}
              wrap="off"
              spellCheck={false}
              value={textEdit}
              onChange={(e) => setTextEdit(e.target.value)}
            />
          </label>
          <div className="flex gap-3">
            <Button
              look="solid"
              onClick={() => {
                if (attempt(() => ({ ...changeText(draft, textEdit), editingText: null }))) {
                  setSelected(null);
                }
              }}
            >
              Aplicar texto
            </Button>
            <Button look="bare" onClick={() => setTextEdit(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {textEdit === null &&
        sheet.sections.map((section, i) => {
          const info = chart[i];
          const common = sectionBeats(info);
          const bar = beatsPerBar(ts);
          const name = section.name || "Sem nome";
          const choices = [bar / 2, bar, 2 * bar, 4 * bar];
          if (typeof common === "number" && !choices.includes(common)) choices.unshift(common);
          return (
            <section key={i} className="panel flex flex-col gap-3 px-5 py-4" aria-label={name}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <h3 className="text-lg font-semibold">{name}</h3>
                {info.chords.length > 0 && (
                  <>
                    <span className="text-sm text-fg-soft">{describeBars(info.bars)}</span>
                    <label className="ml-auto flex items-center gap-2 text-sm text-fg-soft">
                      Cada acorde
                      <select
                        className="field text-sm"
                        aria-label={`Duração de cada acorde em ${name}`}
                        value={common ?? "auto"}
                        onChange={(e) => {
                          const value = e.target.value === "auto" ? null : Number(e.target.value);
                          patch({ beats: setSectionBeats(chart, beats, i, value) });
                        }}
                      >
                        <option value="auto">Sugestão do app</option>
                        {common === "mixed" && (
                          <option value="mixed" disabled>
                            Ajustes diferentes
                          </option>
                        )}
                        {choices.map((b) => (
                          <option key={b} value={b}>
                            {b === bar / 2 ? "Meio compasso" : describeBars(b / bar)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
              </div>
              {!info.closed && (
                <p className="text-sm text-notice">
                  Esta seção termina no meio de um compasso. Confira as durações.
                </p>
              )}
              <SheetLines
                lines={section.lines}
                timeSignature={ts}
                chordInfo={byPlaced}
                selected={selected}
                onSelect={(index) => {
                  setError("");
                  setSelected(index === selected ? null : index);
                }}
              />
            </section>
          );
        })}

      <Deck label="Conferência">
        {current && textEdit === null && (
          <ChordControls
            key={`${current.index}:${current.placed.symbol}`}
            chord={current}
            choices={beatChoices(ts, current.beats)}
            describe={(b) => describeBeats(b, ts)}
            onSymbol={(symbol) => attempt(() => changeChord(draft, current.placed, symbol))}
            onBeats={(value) => attempt(() => changeBeats(draft, current.index, value))}
          />
        )}
        {errorMessage}
        <div className="ml-auto flex flex-wrap items-center gap-3">
          {unknown.length > 0 && textEdit === null && (
            <Button onClick={fixNext}>
              {unknown.length === 1 ? "1 acorde não entendido" : `${unknown.length} acordes não entendidos`}
            </Button>
          )}
          {saveControls}
        </div>
      </Deck>
        </>
      )}
    </div>
  );
}

/** Acorde escolhido: corrigir o símbolo e mudar a duração. */
function ChordControls({
  chord,
  choices,
  describe,
  onSymbol,
  onBeats,
}: {
  chord: ChartChord;
  choices: number[];
  describe: (beats: number) => string;
  onSymbol: (symbol: string) => void;
  onBeats: (beats: number | null) => void;
}) {
  const [symbol, setSymbol] = useState(chord.placed.symbol);
  const notes = chord.placed.chord?.tones.map((t) => t.note).join(" ");
  const changed = symbol.trim() !== "" && symbol.trim() !== chord.placed.symbol;
  return (
    <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Acorde escolhido">
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (changed) onSymbol(symbol);
        }}
      >
        <input
          className="field w-28"
          aria-label="Acorde"
          spellCheck={false}
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
        />
        <Button type="submit" disabled={!changed}>
          Trocar
        </Button>
      </form>
      <select
        className="field"
        aria-label="Duração do acorde"
        value={chord.beats}
        onChange={(e) => onBeats(Number(e.target.value))}
      >
        {choices.map((b) => (
          <option key={b} value={b}>
            {describe(b)}
          </option>
        ))}
      </select>
      {chord.edited && (
        <Button look="bare" onClick={() => onBeats(null)}>
          Usar sugestão
        </Button>
      )}
      <span className="text-sm text-fg-soft">{notes ? `Notas: ${notes}` : "Acorde não entendido"}</span>
    </div>
  );
}
