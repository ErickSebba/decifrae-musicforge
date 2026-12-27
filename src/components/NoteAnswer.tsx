import { BASS_4_STRING } from "../config/instrument";
import { pitchClassName } from "../engine/note-utils";
import { isRightReply, notePlaces, type NoteReply } from "../engine/reading-engine";
import { AnswerKeys } from "./AnswerKeys";
import { Fretboard, type FretSpot } from "./Fretboard";

/** Resposta do Livre e do Cronometrado, por nome ou no braço. */
export function NoteAnswer({
  note,
  on,
  accidentals,
  reply,
  answered,
  onReply,
}: {
  /** Nota escrita na pauta. */
  note: string;
  on: "name" | "fret";
  accidentals: boolean;
  reply: NoteReply | null;
  answered: boolean;
  onReply: (reply: NoteReply) => void;
}) {
  const correct = pitchClassName(note);
  if (on === "name") {
    return (
      <AnswerKeys
        answered={answered}
        correct={correct}
        picked={reply && "name" in reply ? reply.name : null}
        accidentals={accidentals}
        onAnswer={(name) => onReply({ name })}
      />
    );
  }

  const right = answered ? notePlaces(note, BASS_4_STRING) : [];
  const pressed = reply && "position" in reply ? reply : null;
  const spots: FretSpot[] = [
    ...right.map((p) => ({ ...p, label: correct, kind: "main" as const })),
    ...(answered && pressed && !isRightReply(note, pressed)
      ? [{ ...pressed.position, label: pitchClassName(pressed.sounding), kind: "wrong" as const }]
      : []),
  ];
  return (
    <div className="min-w-80 max-w-3xl flex-1">
      <Fretboard
        tuning={BASS_4_STRING}
        names={answered ? "marked" : "hidden"}
        spots={spots}
        onNotePlayed={(sounding, position) => {
          if (!answered) onReply({ sounding, position });
        }}
      />
    </div>
  );
}
