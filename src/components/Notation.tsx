import { useEffect, useRef } from "react";
import * as alphaTab from "@coderline/alphatab";
import { singleNoteScale, staffDisplay, staffNotation, staffScale } from "./staff-look";

/**
 * Renderiza notação (clave/notas) a partir de uma string alphaTex, re-renderizando quando o
 * `tex` muda. Player desativado — é só visualização. Generaliza o antigo AlphaTabViewer.
 */
export function Notation({
  tex,
  singleNote = false,
}: {
  tex: string;
  /** Nota única: pauta grande e curta no centro da chapa, em vez de esticada. */
  singleNote?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<alphaTab.AlphaTabApi | null>(null);

  const singleNoteRef = useRef(singleNote);

  // Inicializa a API uma vez.
  useEffect(() => {
    if (!containerRef.current) return;

    const api = new alphaTab.AlphaTabApi(containerRef.current, {
      core: {
        fontDirectory: "/font/",
        scriptFile: "/alphatab/alphaTab.worker.mjs",
        logLevel: alphaTab.LogLevel.Warning,
      },
      display: {
        layoutMode: alphaTab.LayoutMode.Page,
        ...staffDisplay(singleNoteRef.current ? singleNoteScale() : staffScale()),
        staveProfile: alphaTab.StaveProfile.Score, // só notação (sem tablatura)
      },
      notation: staffNotation(),
      player: {
        enablePlayer: false,
      },
    });
    apiRef.current = api;

    return () => {
      api.destroy();
      apiRef.current = null;
    };
  }, []);

  // Atualiza a partitura quando o tex muda.
  useEffect(() => {
    apiRef.current?.tex(tex);
  }, [tex]);

  return (
    <div className="paper p-3">
      <div ref={containerRef} className={`overflow-hidden ${singleNote ? "mx-auto max-w-96 tall:max-w-xl" : ""}`} />
    </div>
  );
}
