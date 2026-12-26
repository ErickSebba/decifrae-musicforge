import { useEffect, useMemo, useRef, useState } from "react";
import { Fretboard } from "../components/Fretboard";
import { PhraseEditor } from "../components/PhraseEditor";
import { RhythmStaff, type RhythmStaffHandle } from "../components/RhythmStaff";
import { StaveDisplayToggle } from "../components/StaveDisplayToggle";
import { Button, Deck, Icon, Segmented } from "../components/ui";
import { useAppStore } from "../store/useAppStore";
import { useScalePlayback } from "../hooks/useScalePlayback";
import { BASS_4_STRING } from "../config/instrument";
import {
  MODES,
  MODE_LABELS,
  majorScale,
  naturalMinorScale,
  modeScale,
  majorPentatonic,
  minorPentatonic,
  bluesScale,
  diatonicTriads,
  intervalBetween,
  INTERVAL_LABELS,
  TRIAD_QUALITY_LABELS,
  type ContentEntry,
} from "../engine/theory-engine";
import {
  scalePlaybackSchedule,
  scaleToFrettedTex,
  scaleToHighlight,
  scaleToTex,
  type FretPosition,
} from "../engine/theory-tex";
import {
  THEORY_CONTENT,
  THEORY_SECTION_LABELS,
  THEORY_SECTION_ORDER,
  type TheoryTopicId,
} from "../data/theory-content-seed";
import { getContentEntryByTopic } from "../db/content-entries";
import { ignoreDbError } from "../db/failure";
import { pitchClassName, pitchClassOf } from "../engine/note-utils";

/** Tônicas oferecidas: as 12 com armadura padrão (mesmo conjunto validado nos testes do motor). */
const TONICS = ["C", "G", "D", "A", "E", "B", "F#", "F", "Bb", "Eb", "Ab", "Db"];

/** BPM fixo do playback (controle ajustável está fora do escopo da 2.3). */
const PLAYBACK_BPM = 90;

/**
 * Oitava ESCRITA da 1ª nota (clave de Fá). 3 desde a 2.6 (decisão do usuário):
 * escrita c3.., soante C2.. — resolve o registro grave demais da 2.3 E torna a
 * tablatura possível (soante abaixo de E1 não existe no baixo).
 */
const SCALE_START_OCTAVE = 3;

/** O "tipo" do seletor É o topic da Central de Conteúdo — definição única no seed. */
type ScaleKind = TheoryTopicId;

const KIND_OPTIONS: { id: ScaleKind; label: string }[] = [
  { id: "major", label: "Maior" },
  { id: "naturalMinor", label: "Menor natural" },
  { id: "majorPentatonic", label: "Pentatônica maior" },
  { id: "minorPentatonic", label: "Pentatônica menor" },
  { id: "blues", label: "Blues" },
  ...MODES.map((m) => ({ id: m as ScaleKind, label: `Modo ${MODE_LABELS[m]}` })),
];

function scaleNotes(tonic: string, kind: ScaleKind): string[] {
  if (kind === "major") return majorScale(tonic);
  if (kind === "naturalMinor") return naturalMinorScale(tonic);
  if (kind === "majorPentatonic") return majorPentatonic(tonic);
  if (kind === "minorPentatonic") return minorPentatonic(tonic);
  if (kind === "blues") return bluesScale(tonic);
  return modeScale(tonic, kind);
}

/** Relação da nota tocada com a escala: "3ª maior", "tônica" ou "fora da escala". */
function describeNote(note: string, tonic: string, scale: string[]): string {
  const pitch = pitchClassOf(pitchClassName(note)); // o braço entrega com oitava
  if (pitch === pitchClassOf(tonic)) return "tônica";
  const inScale = scale.find((n) => pitchClassOf(n) === pitch);
  if (!inScale) return "fora da escala";
  const { quality, number } = intervalBetween(tonic, inScale);
  return INTERVAL_LABELS[`${quality}${number}`];
}

const TABS = [
  { id: "scales", label: "Explorar escalas" },
  { id: "phrase", label: "Editor de frases" },
] as const;

/**
 * Módulo 2 — Teoria e Escalas (sub-etapa 2.2): explorador estático de escala/modo.
 * Pauta (clave GLOBAL do store, como no Módulo 1) + braço com highlight + campo
 * harmônico em lista. Sem playback/cursor (2.3), sem editor (2.5), sem persistência (2.4).
 */
export function TheoryAndScales() {
  const clef = useAppStore((s) => s.clef);
  const staveDisplay = useAppStore((s) => s.staveDisplay);
  const setStaveDisplay = useAppStore((s) => s.setStaveDisplay);
  // Abas locais (2.5): "Explorar escalas" (Teoria + Prática) e "Editor de frases".
  // Aba desmonta a outra — evita 2 instâncias AlphaTab + 2 braços SVG simultâneos, e o
  // cleanup dos hooks já cancela qualquer playback ao trocar.
  const [tab, setTab] = useState<"scales" | "phrase">("scales");
  const [tonic, setTonic] = useState("C");
  const [kind, setKind] = useState<ScaleKind>("major");
  const [lastNote, setLastNote] = useState<{ note: string; at: FretPosition } | null>(null);

  // Cursor da pauta dirigido pelo clock do playback (updatePosition; nunca api.play()).
  const staffRef = useRef<RhythmStaffHandle>(null);
  const playback = useScalePlayback({
    onFrame: (elapsedMs) => staffRef.current?.updatePosition(elapsedMs),
    onStop: () => staffRef.current?.updatePosition(0), // cursor volta ao início, nunca fica preso
  });

  // Escala + tex + highlight + agenda num memo só: modeScale/scaleToTex LANÇAM quando a
  // grafia correta exigiria acidente duplo (ex.: Db frígio → mãe Bbb maior) — nunca
  // regrafamos pra "caber"; a tela avisa e pede outra tônica. O tex leva \tempo igual ao
  // BPM da agenda (eixo MIDI do AlphaTab = clock — mecânica validada nº 3).
  const view = useMemo(() => {
    try {
      const notes = scaleNotes(tonic, kind);
      return {
        notes,
        // "score" = tex pitched original; tab/ambas = tex fretted (2.6) com digitação
        // automática — a partitura fica visualmente igual via \displaytranspose.
        tex:
          staveDisplay === "score"
            ? scaleToTex(notes, clef, { tempo: PLAYBACK_BPM, startOctave: SCALE_START_OCTAVE })
            : scaleToFrettedTex(notes, clef, {
                tempo: PLAYBACK_BPM,
                tuning: BASS_4_STRING,
                startOctave: SCALE_START_OCTAVE,
              }),
        highlight: scaleToHighlight(notes),
        schedule: scalePlaybackSchedule(notes, PLAYBACK_BPM, {
          startOctave: SCALE_START_OCTAVE,
        }),
        unwritable: false,
      };
    } catch {
      return {
        notes: [] as string[],
        tex: null,
        highlight: [] as string[],
        schedule: null,
        unwritable: true,
      };
    }
  }, [tonic, kind, clef, staveDisplay]);

  // Trocar tônica/tipo/clave NUNCA sobrepõe playbacks: para o atual antes da nova escala.
  const stopRef = useRef(playback.stop);
  stopRef.current = playback.stop;
  useEffect(() => {
    stopRef.current();
  }, [tonic, kind, clef, staveDisplay]);

  // Seção Teoria: entrada da Central de Conteúdo do topic selecionado (mesmo seletor da
  // Prática — trocar o tipo troca o texto). Guard de corrida: resposta de topic antigo
  // não sobrescreve a atual.
  const [entry, setEntry] = useState<ContentEntry | null>(null);
  useEffect(() => {
    let cancelled = false;
    setEntry(null);
    void getContentEntryByTopic(kind).then((result) => {
      if (!cancelled) setEntry(result);
    }).catch(ignoreDbError);
    return () => {
      cancelled = true;
    };
  }, [kind]);

  // Durante o playback o braço destaca SÓ a nota soando; parado, a escala inteira (2.2).
  const activeNote =
    playback.playing && playback.activeIndex !== null && view.schedule
      ? view.schedule.notes[playback.activeIndex]?.name
      : null;
  const fretboardHighlight = playback.playing ? (activeNote ? [activeNote] : []) : view.highlight;

  const triads = useMemo(
    () => (kind === "major" || kind === "naturalMinor" ? diatonicTriads(tonic, kind) : null),
    [tonic, kind]
  );

  const kindIndex = KIND_OPTIONS.findIndex((k) => k.id === kind);
  const kindLabel = KIND_OPTIONS[kindIndex].label;
  const stepKind = (step: number) =>
    setKind(KIND_OPTIONS[(kindIndex + step + KIND_OPTIONS.length) % KIND_OPTIONS.length].id);

  return (
    <div className="page">
      {/* Em janela baixa o título fica só para leitor de tela: a pauta precisa da altura. */}
      <h2 className="page-title">Teoria e Escalas</h2>
      <div
        className={`flex flex-wrap items-end gap-x-4 gap-y-2 ${playback.playing ? "away-while-playing" : ""}`}
      >
        <Segmented label="Ferramenta" options={TABS} value={tab} onChange={setTab} />
        {tab === "scales" && (
          <>
            <label className="field-label">
              Tônica
              <select
                className="field text-lg font-semibold"
                value={tonic}
                onChange={(e) => setTonic(e.target.value)}
              >
                {TONICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>

            <label className="field-label">
              Tipo
              <select
                className="field text-lg font-semibold"
                value={kind}
                onChange={(e) => setKind(e.target.value as ScaleKind)}
              >
                {KIND_OPTIONS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex gap-1">
              <Button aria-label="Escala anterior" title="Escala anterior" onClick={() => stepKind(-1)}>
                <Icon name="left" />
              </Button>
              <Button aria-label="Próxima escala" title="Próxima escala" onClick={() => stepKind(1)}>
                <Icon name="right" />
              </Button>
            </div>
          </>
        )}
      </div>

      {tab === "phrase" ? (
        <PhraseEditor />
      ) : (
        <>
          <section className="flex flex-col gap-4">
            <h3 className="sr-only">Prática</h3>
            <div
              className={`flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 ${playback.playing ? "away-while-playing" : ""}`}
            >
              <p className="text-xl font-semibold">
                {tonic} {kindLabel.toLowerCase()}
              </p>
              {view.notes.length > 0 && (
                <p className="text-xl font-semibold whitespace-pre text-lilac">
                  {view.notes.join("  ")}
                </p>
              )}
            </div>

            {view.unwritable ? (
              <p className="panel px-5 py-5 text-lg">
                A grafia correta desta combinação exige acidentes duplos (como dois bemóis na
                mesma nota), que a pauta ainda não suporta. Escolha outra tônica para este modo.
              </p>
            ) : (
              <RhythmStaff ref={staffRef} tex={view.tex!} displayMode={staveDisplay} live={playback.playing} />
            )}

            <Fretboard
              tuning={BASS_4_STRING}
              highlightedNotes={fretboardHighlight}
              focusNote={playback.playing ? activeNote : tonic}
              onNotePlayed={(note, at) => setLastNote({ note, at })}
            />
          </section>

          <div className="grid items-start gap-6 pb-6 lg:grid-cols-[1fr_20rem]">
            <section className="flex flex-col gap-3">
              <h3 className="text-xl font-semibold">Teoria</h3>
              {entry ? (
                <div className="panel flex flex-col gap-4 px-6 py-5">
                  <h4 className="text-xl font-semibold">{entry.title}</h4>
                  {THEORY_SECTION_ORDER.map((key) => {
                    const text = THEORY_CONTENT[kind].sections[key];
                    if (!text) return null;
                    return (
                      <p key={key} className="max-w-prose whitespace-pre-line">
                        <span className="block font-semibold">{THEORY_SECTION_LABELS[key]}:</span>
                        {text}
                      </p>
                    );
                  })}
                </div>
              ) : (
                <p className="text-fg-soft">Carregando conteúdo…</p>
              )}
            </section>

            {triads && (
              <section className="flex flex-col gap-3">
                <h3 className="text-xl font-semibold">Campo harmônico</h3>
                <ul className="flex flex-col">
                  {triads.map((t) => (
                    <li
                      key={t.degree}
                      className="grid grid-cols-[2.75rem_4rem_1fr] items-baseline border-t border-rule py-2"
                    >
                      <span className="text-fg-soft">{t.roman}</span>
                      <span className="text-xl font-semibold">{t.symbol}</span>
                      <span className="text-sm">
                        {t.notes.join(" – ")} ({TRIAD_QUALITY_LABELS[t.quality]})
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <Deck label="Controles da escala">
            <Button
              look={playback.playing ? "line" : "primary"}
              size="play"
              disabled={view.unwritable}
              onClick={() => {
                if (playback.playing) {
                  playback.stop();
                } else if (view.schedule) {
                  playback.start(view.schedule);
                }
              }}
            >
              <Icon name={playback.playing ? "stop" : "play"} size={28} />
              {playback.playing ? "Parar" : "Tocar"}
            </Button>
            <StaveDisplayToggle value={staveDisplay} onChange={setStaveDisplay} />
            <p className="ml-auto text-right leading-tight">
              {playback.playing ? (
                <>
                  <span className="block text-sm text-fg-soft">Soando</span>
                  <span className="text-3xl font-bold">{activeNote ?? "—"}</span>
                </>
              ) : lastNote ? (
                <>
                  <span className="text-2xl font-bold">{lastNote.note}</span>{" "}
                  <span className="text-lilac">{describeNote(lastNote.note, tonic, view.notes)}</span>
                  <span className="block text-sm text-fg-soft">
                    corda {BASS_4_STRING[lastNote.at.stringIndex].replace(/\d/, "")},{" "}
                    {lastNote.at.fret === 0 ? "solta" : `casa ${lastNote.at.fret}`}
                  </span>
                </>
              ) : (
                <span className="text-sm text-fg-soft">Clique no braço para conhecer uma nota</span>
              )}
            </p>
          </Deck>
        </>
      )}
    </div>
  );
}
