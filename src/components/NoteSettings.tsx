import { BASS_4_STRING } from "../config/instrument";
import { NOTE_REGIONS, type NoteRange, type RegionId } from "../engine/reading-engine";
import { pitchClassName } from "../engine/note-utils";
import { useAppStore } from "../store/useAppStore";

/** Que notas treinar e como responder. Vale para o Livre e o Cronometrado. */
export function NoteSettings() {
  const range = useAppStore((s) => s.noteRange);
  const setRange = useAppStore((s) => s.setNoteRange);
  const answerOn = useAppStore((s) => s.noteAnswer);
  const setAnswerOn = useAppStore((s) => s.setNoteAnswer);
  const change = (part: Partial<NoteRange>) => setRange({ ...range, ...part });

  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Notas do treino">
      <select
        className="field text-sm"
        aria-label="Região"
        value={range.region}
        onChange={(e) => change({ region: e.target.value as RegionId })}
      >
        {NOTE_REGIONS.map((r) => (
          <option key={r.id} value={r.id}>
            Casas {r.from} a {r.to}
          </option>
        ))}
      </select>
      <select
        className="field text-sm"
        aria-label="Corda"
        value={range.string ?? ""}
        onChange={(e) => change({ string: e.target.value === "" ? null : Number(e.target.value) })}
      >
        <option value="">Todas as cordas</option>
        {BASS_4_STRING.map((open, i) => (
          <option key={open} value={i}>
            Só a corda {pitchClassName(open)}
          </option>
        ))}
      </select>
      <select
        className="field text-sm"
        aria-label="Acidentes"
        value={range.accidentals ? "sim" : "nao"}
        onChange={(e) => change({ accidentals: e.target.value === "sim" })}
      >
        <option value="nao">Só naturais</option>
        <option value="sim">Com ♯ e ♭</option>
      </select>
      <select
        className="field text-sm"
        aria-label="Responder"
        value={answerOn}
        onChange={(e) => setAnswerOn(e.target.value as "name" | "fret")}
      >
        <option value="name">Responder o nome</option>
        <option value="fret">Responder no braço</option>
      </select>
    </div>
  );
}
