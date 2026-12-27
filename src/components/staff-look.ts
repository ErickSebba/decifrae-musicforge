/**
 * Aparência da pauta (cores e escala) para as duas instâncias do AlphaTab. As cores são
 * lidas dos tokens de src/index.css, porque o AlphaTab desenha com valores próprios e não
 * herda CSS. Só apresentação: nada de player, cursor ou relógio aqui.
 */

const RESOURCE_TOKENS = {
  mainGlyphColor: "--color-ink",
  secondaryGlyphColor: "--color-ink-soft",
  staffLineColor: "--color-ink-line",
  barSeparatorColor: "--color-ink-soft",
  barNumberColor: "--color-ink-soft",
  scoreInfoColor: "--color-ink",
} as const;

function staffColors(): Record<string, string> {
  const styles = getComputedStyle(document.documentElement);
  const colors: Record<string, string> = {};
  for (const [resource, token] of Object.entries(RESOURCE_TOKENS)) {
    const value = styles.getPropertyValue(token).trim();
    if (value) colors[resource] = value; // sem CSS (jsdom) fica o padrão do AlphaTab
  }
  return colors;
}

/** Parte de `display` comum às pautas: cores, tamanho e uso da largura inteira da chapa. */
export function staffDisplay(scale: number) {
  return {
    scale,
    resources: staffColors(),
    padding: [8, 4],
    justifyLastSystem: true,
  };
}

/**
 * O AlphaTab escreve sozinho uma dinâmica ("f") e o nome da afinação em inglês. Nenhum dos
 * dois faz parte do exercício, e o "f" parece instrução para o aluno: ficam ocultos. O andamento
 * também: a pauta conta sempre semínimas, e em 6/8 desmentiria o BPM que a tela já mostra.
 */
export function staffNotation() {
  return {
    elements: new Map<"EffectDynamics" | "EffectTempo" | "GuitarTuning", boolean>([
      ["EffectDynamics", false],
      ["EffectTempo", false],
      ["GuitarTuning", false],
    ]),
  };
}

/**
 * Escalas decididas ao montar a pauta, conforme a janela (a mínima é 800×600). Não seguem o
 * redimensionamento de propósito: redesenhar no meio da execução recriaria o cursor.
 */

/** Pauta de exercício: maior que o padrão, para ler com o baixo no colo. */
export const staffScale = () => (window.innerWidth >= 1200 ? 1.5 : 1.25);

/** Nota única (Livre/Cronometrado): é a pergunta da tela, então ocupa o palco. */
export const singleNoteScale = () => (window.innerHeight >= 700 ? 2.8 : 1.9);
