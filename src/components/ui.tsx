import type { ButtonHTMLAttributes, ReactNode } from "react";

/**
 * Peças visuais compartilhadas (ver docs/redesign.md). Só apresentação: nenhuma regra de
 * negócio aqui. Cores vêm dos tokens de src/index.css e mudam sozinhas dentro de `.paper`.
 */

const ICONS = {
  play: <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none" />,
  stop: <rect x="5.5" y="5.5" width="13" height="13" rx="1.5" fill="currentColor" stroke="none" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M4.5 12.5l5 5 10-11" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="1.5" fill="currentColor" stroke="none" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  edit: <path d="M4 20l1-4.5L16 4.5l3.5 3.5-11 11z" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5" />,
  up: <path d="M12 19V5M6 11l6-6 6 6" />,
  down: <path d="M12 5v14M6 13l6 6 6-6" />,
  left: <path d="M19 12H5M11 6l-6 6 6 6" />,
  right: <path d="M5 12h14M13 6l6 6-6 6" />,
  chevron: <path d="M9 5l7 7-7 7" />,
  star: (
    <path
      d="M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2 6.4 20.3l1.2-6.3L3 9.6l6.3-.8z"
      strokeWidth={2}
    />
  ),
  home: <path d="M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z" />,
  note: (
    <>
      <circle cx="8" cy="17.5" r="3" fill="currentColor" />
      <path d="M11 17.5V4l7 3" />
    </>
  ),
  fretboard: (
    <>
      <path d="M3 7h18M3 12h18M3 17h18M8 5v14M15 5v14" />
      <circle cx="11.5" cy="12" r="2" fill="currentColor" stroke="none" />
    </>
  ),
  sheet: <path d="M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7" />,
  journal: <path d="M6 3h13v18H6zM3.5 8H8M3.5 12H8M3.5 16H8M12 8h4M12 12h4" />,
  chart: <path d="M4 20h16M7 16v-5M12 16V5M17 16V9" />,
  pencil: <path d="M4 20l1-4.5L16 4.5l3.5 3.5-11 11zM13.5 7l3.5 3.5" />,
  ear: <path d="M7 10a5 5 0 0 1 10 0c0 4-4 4.5-4 8a2.5 2.5 0 0 1-4.5 1.5M10 10a2 2 0 0 1 4 0c0 1.5-1.5 2-2 3" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

/** Ícone decorativo; quem dá o nome acessível é o botão. */
export function Icon({
  name,
  size = 20,
  filled = false,
  className,
}: {
  name: IconName;
  size?: number;
  filled?: boolean;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name]}
    </svg>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** primary = tocar ou seguir; solid = ação da tela; line = secundária; bare = discreta. */
  look?: "primary" | "solid" | "line" | "bare";
  size?: "normal" | "small" | "icon" | "play";
  /**
   * Solta o foco ao clicar. OBRIGATÓRIO em tela que escuta ESPAÇO (Tap e Ditado): botão
   * focado seria reativado pela barra. Nas demais, manter o foco ajuda quem usa teclado.
   */
  releaseFocus?: boolean;
};

export function Button({
  look = "line",
  size = "normal",
  releaseFocus = false,
  className = "",
  onClick,
  type = "button",
  ...rest
}: ButtonProps) {
  const sizeClass = size === "normal" ? "" : `btn-${size}`;
  return (
    <button
      type={type}
      className={`btn btn-${look} ${sizeClass} ${className}`}
      onClick={(e) => {
        if (releaseFocus) e.currentTarget.blur();
        onClick?.(e);
      }}
      {...rest}
    />
  );
}

export interface SegmentOption<T extends string | number> {
  id: T;
  label: ReactNode;
  disabled?: boolean;
}

/** Escolha única entre poucas opções (abas locais, clave, dificuldade…). */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  releaseFocus = false,
  disabled = false,
  className = "",
}: {
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (id: T) => void;
  releaseFocus?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={`seg ${className}`} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={option.id === value}
          disabled={disabled || option.disabled}
          onClick={(e) => {
            if (releaseFocus) e.currentTarget.blur();
            onChange(option.id);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Barra fixa embaixo: tudo que se usa com o baixo no colo mora aqui. */
export function Deck({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="deck" role="group" aria-label={label}>
      <div className="deck-inner">{children}</div>
    </div>
  );
}

export type DotState = "empty" | "half" | "full";

/** Ponto de marcação: estado em forma (vazio, meio, cheio), nunca só em cor. */
export function Dot({ state, className = "" }: { state: DotState; className?: string }) {
  return <span aria-hidden className={`dot dot-${state} ${className}`} />;
}

/** Contador de tempos. `active` é 1-based; 0 = nenhum aceso. */
export function BeatDots({ count, active }: { count: number; active: number }) {
  return (
    <div className="flex flex-wrap gap-2" aria-hidden data-testid="beat-dots">
      {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
        <span
          key={n}
          className={`beat ${n === active ? "beat-on" : n < active ? "beat-past" : ""}`}
        >
          {n}
        </span>
      ))}
    </div>
  );
}

/** Retorno imediato de um toque, em tamanho legível de longe. */
export function TapFeedback({ feedback }: { feedback: string }) {
  const state: DotState =
    feedback === "Perfeito!" ? "full" : feedback === "Bom" ? "half" : "empty";
  const color =
    feedback === "Perfeito!" ? "text-good" : feedback === "Bom" ? "text-fg" : "text-bad";
  return (
    <span className={`flex items-center gap-3 text-3xl font-semibold ${color}`}>
      <Dot state={state} className="scale-150" />
      {feedback}
    </span>
  );
}
