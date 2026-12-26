import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { playNoteByName } from "../engine/audio-engine";
import { noteAtFret, parseNote, pitchClassName, pitchClassOf } from "../engine/note-utils";
import { describeMark, type FretMark } from "../engine/chord-fretboard";
import type { FretPosition } from "../engine/theory-tex";

/** Um lugar marcado no braço; os outros lugares da mesma nota ficam como estão. */
export interface FretSpot extends FretPosition {
  label: string;
  kind: FretMark["kind"] | "wrong";
}

export interface FretboardProps {
  /** Afinação grave→agudo (ex.: ['E1','A1','D2','G2']). O nº de cordas vem do tamanho do array. */
  tuning: string[];
  /** Quantos trastes exibir (além da corda solta). */
  fretCount?: number;
  /**
   * Nomes das notas: em todo lugar; só nas marcas ("marked"); ou "hidden", que também tira o nome
   * do texto lido por leitor de tela, porque ali ele é a resposta do exercício.
   */
  names?: "all" | "marked" | "hidden";
  /** Nomes de nota a destacar (octave-agnostic), ex.: ['E','G']. Usado depois para escalas. */
  highlightedNotes?: string[];
  /**
   * Nota em evidência entre as destacadas (cor de lâmpada): a tônica com o som parado, ou a
   * nota que soa durante o playback. Também é comparada por classe de altura.
   */
  focusNote?: string | null;
  /**
   * Notas de um acorde com a função de cada uma. Quando vem, substitui os destaques acima e
   * as posições fora do acorde ficam sem texto.
   */
  marks?: readonly FretMark[];
  /** O que escrever nas posições de `marks`: a função ("T", "3") ou o nome da nota. */
  markText?: "role" | "note";
  /** Lugares exatos marcados, cada um com o seu texto. */
  spots?: readonly FretSpot[];
  /** Posição exata em uso: a nota escolhida ou a que soa. Ganha um anel. */
  current?: FretPosition | null;
  /**
   * Disparado ao clicar numa posição, com o nome completo da nota (ex.: 'A1') e a
   * posição exata (corda/casa — 2.6, usada pela tablatura do editor de frases).
   */
  onNotePlayed?: (note: string, position: FretPosition) => void;
  /** false = o clique não soa; quem usa cuida do som. */
  sound?: boolean;
  /**
   * Tocar ao vivo: chamado ao APERTAR (não ao soltar), devolve o que fazer ao soltar. Quando vem,
   * substitui `sound` e `onNotePlayed`.
   */
  onPress?: (note: string, position: FretPosition) => () => void;
}

// Geometria (unidades do viewBox). Cores ficam nos tokens de index.css.
const BOARD_LENGTH = 800;
const STRING_SPACING = 42;
const PAD_TOP = 28;
const PAD_BOTTOM = 48; // cordas + números das casas
const NUT_X = 58; // espaço à esquerda para as notas das cordas soltas
const PAD_RIGHT = 12;
const OPEN_X = 28;
const NOTE_RADIUS = 17;

// Casas com marcador; múltiplos de 12 levam marcador duplo.
const INLAY_FRETS = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];

export function Fretboard({
  tuning,
  fretCount = 12,
  names = "all",
  highlightedNotes = [],
  focusNote = null,
  marks,
  markText = "role",
  spots = [],
  current = null,
  onNotePlayed,
  sound = true,
  onPress,
}: FretboardProps) {
  const release = useRef<(() => void) | null>(null);
  const letGo = () => {
    release.current?.();
    release.current = null;
  };
  // Soltar pode acontecer fora do braço.
  useEffect(() => {
    const ends = ["pointerup", "pointercancel"];
    ends.forEach((e) => window.addEventListener(e, letGo));
    return () => ends.forEach((e) => window.removeEventListener(e, letGo));
  }, []);
  const stringCount = tuning.length;
  const svgRef = useRef<SVGSVGElement>(null);
  // Uma parada de Tab só para o braço inteiro; dentro dele, setas andam por corda e casa.
  const [cursor, setCursor] = useState<FretPosition>({ stringIndex: 0, fret: 0 });

  // Conjunto de classes de altura destacadas (enarmônico-aware: 'F#' ≡ 'Gb').
  const highlightSet = useMemo(
    () => new Set(highlightedNotes.map((n) => pitchClassOf(n))),
    [highlightedNotes]
  );
  const markByClass = useMemo(
    () => marks && new Map(marks.map((m) => [pitchClassOf(m.note), m])),
    [marks]
  );
  // Se a afinação ou o nº de casas diminuir, a parada de Tab continua existindo.
  const tabStop = {
    stringIndex: Math.min(cursor.stringIndex, stringCount - 1),
    fret: Math.min(cursor.fret, fretCount),
  };
  const focusClass = focusNote ? pitchClassOf(focusNote) : null;

  const width = NUT_X + BOARD_LENGTH + PAD_RIGHT;
  const height = PAD_TOP + (stringCount - 1) * STRING_SPACING + PAD_BOTTOM;

  // y da corda i (0 = mais grave) — grave embaixo (convenção de tablatura).
  const stringY = (i: number) => PAD_TOP + (stringCount - 1 - i) * STRING_SPACING;
  // Casas em proporção real de braço: a distância da pestana ao traste n é L·(1 − 2^(−n/12)).
  const neckFraction = 1 - 2 ** (-fretCount / 12);
  const fretWireX = (n: number) => NUT_X + (BOARD_LENGTH * (1 - 2 ** (-n / 12))) / neckFraction;
  // x da nota: corda solta à esquerda do nut; trastada no meio da casa.
  const noteX = (fret: number) =>
    fret === 0 ? OPEN_X : (fretWireX(fret - 1) + fretWireX(fret)) / 2;

  const topY = stringY(stringCount - 1);
  const bottomY = stringY(0);
  const centerY = (topY + bottomY) / 2;
  const boardTop = topY - 20;
  const boardBottom = bottomY + 20;

  const moveCursor = (e: KeyboardEvent, from: FretPosition) => {
    const step: Record<string, [number, number]> = {
      ArrowRight: [0, 1],
      ArrowLeft: [0, -1],
      ArrowUp: [1, 0],
      ArrowDown: [-1, 0],
    };
    const delta = step[e.key];
    if (!delta) return;
    e.preventDefault();
    const next = {
      stringIndex: Math.min(stringCount - 1, Math.max(0, from.stringIndex + delta[0])),
      fret: Math.min(fretCount, Math.max(0, from.fret + delta[1])),
    };
    setCursor(next);
    svgRef.current
      ?.querySelector<SVGGElement>(`[data-pos="${next.stringIndex}-${next.fret}"]`)
      ?.focus();
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      role="group"
      aria-label="Braço do baixo"
    >
      <rect
        x={NUT_X}
        y={boardTop}
        width={BOARD_LENGTH}
        height={boardBottom - boardTop}
        fill="var(--color-surface)"
      />

      {/* Marcadores de posição */}
      {INLAY_FRETS.filter((n) => n <= fretCount).map((n) =>
        n % 12 === 0 ? (
          <g key={`inlay-${n}`} fill="var(--color-fret)">
            <circle cx={noteX(n)} cy={topY + STRING_SPACING * 0.5} r={5} />
            <circle cx={noteX(n)} cy={bottomY - STRING_SPACING * 0.5} r={5} />
          </g>
        ) : (
          <circle
            key={`inlay-${n}`}
            cx={noteX(n)}
            cy={centerY}
            r={5}
            fill="var(--color-fret)"
          />
        )
      )}

      {/* Trastes verticais (0 = pestana, mais grossa) */}
      {Array.from({ length: fretCount + 1 }, (_, n) => (
        <line
          key={`fret-${n}`}
          x1={fretWireX(n)}
          y1={boardTop}
          x2={fretWireX(n)}
          y2={boardBottom}
          stroke={n === 0 ? "var(--color-lilac)" : "var(--color-fret)"}
          strokeWidth={n === 0 ? 8 : 2.5}
        />
      ))}

      {/* Números das casas */}
      {Array.from({ length: fretCount }, (_, i) => i + 1).map((n) => (
        <text
          key={`num-${n}`}
          x={noteX(n)}
          y={boardBottom + 19}
          textAnchor="middle"
          fontSize={14}
          fontWeight={INLAY_FRETS.includes(n) ? 800 : 500}
          fill="var(--fg-soft)"
          aria-hidden
        >
          {n}
        </text>
      ))}

      {/* Cordas horizontais (as mais graves são mais grossas) */}
      {tuning.map((_, i) => (
        <line
          key={`string-${i}`}
          x1={0}
          y1={stringY(i)}
          x2={fretWireX(fretCount)}
          y2={stringY(i)}
          stroke="var(--color-string)"
          strokeWidth={1.5 + (stringCount - 1 - i) * 0.8}
        />
      ))}

      {/* Posições clicáveis (corda × traste) */}
      {tuning.map((openNote, i) =>
        Array.from({ length: fretCount + 1 }, (_, fret) => {
          const note = noteAtFret(openNote, fret);
          const name = pitchClassName(note);
          const pitchClass = pitchClassOf(name);
          const mark = markByClass?.get(pitchClass);
          const spot = spots.find((s) => s.stringIndex === i && s.fret === fret);
          const kind = spot?.kind ?? mark?.kind;
          const highlighted = markByClass || spot ? !!kind : highlightSet.has(pitchClass);
          const focused = kind ? kind === "main" : highlighted && pitchClass === focusClass;
          const text =
            spot?.label ??
            (markByClass ? (markText === "role" ? mark?.label : mark?.note) : names === "all" ? name : undefined);
          const role = spot ? `, ${spot.label}` : mark ? `, ${describeMark(mark)}` : "";
          const cx = noteX(fret);
          const cy = stringY(i);
          const cellLeft = fret === 0 ? 0 : fretWireX(fret - 1);
          const cellRight = fret === 0 ? NUT_X - 4 : fretWireX(fret);

          const handlePlay = () => {
            if (sound) playNoteByName(name, parseNote(note).octave);
            onNotePlayed?.(note, { stringIndex: i, fret });
          };

          return (
            <g
              key={`${i}-${fret}`}
              role="button"
              aria-label={`${openNote} traste ${fret}${names === "hidden" ? "" : ` — ${note}`}${role}`}
              tabIndex={tabStop.stringIndex === i && tabStop.fret === fret ? 0 : -1}
              data-pos={`${i}-${fret}`}
              className={`fret-pos ${fret === 0 ? "fret-pos-open" : ""} ${focused ? "fret-pos-on fret-pos-root" : highlighted ? "fret-pos-on" : ""} ${kind === "optional" || kind === "wrong" ? `fret-pos-${kind}` : ""} ${current?.stringIndex === i && current.fret === fret ? "fret-pos-current" : ""}`}
              onPointerDown={(e) => {
                if (!onPress || e.button > 0) return;
                letGo();
                release.current = onPress(note, { stringIndex: i, fret });
              }}
              onKeyUp={letGo}
              onClick={(e) => {
                setCursor({ stringIndex: i, fret });
                if (!onPress) handlePlay();
                else if (e.detail === 0) onPress(note, { stringIndex: i, fret })(); // leitor de tela
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  if (!onPress) handlePlay();
                  else if (!e.repeat) {
                    letGo();
                    release.current = onPress(note, { stringIndex: i, fret });
                  }
                } else {
                  moveCursor(e, { stringIndex: i, fret });
                }
              }}
            >
              <rect
                className="fret-hit"
                x={cellLeft}
                y={cy - STRING_SPACING / 2}
                width={cellRight - cellLeft}
                height={STRING_SPACING}
              />
              <circle className="fret-mark" cx={cx} cy={cy} r={NOTE_RADIUS} />
              {text !== undefined && (
                <text x={cx} y={cy + 1} textAnchor="middle" dominantBaseline="central">
                  {text}
                </text>
              )}
            </g>
          );
        })
      )}
    </svg>
  );
}
