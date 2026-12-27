/**
 * Mapa de teoria (etapa 6b): tópicos, pré-requisitos, textos e exercícios. O grafo é fixo no
 * código; o banco guarda só o estado de cada id, que não pode mudar. Todo pré-requisito vem antes
 * na lista. Os textos daqui entram na Central de Conteúdo como "não revisado".
 */

import type { TheoryTopicId } from "./theory-content-seed";

export interface ExerciseRef {
  kind: "tap" | "dictation" | "timed" | "ear" | "theory";
  id: string;
}

export interface MapTopic {
  id: string;
  title: string;
  /** Volta do estudo em espiral, 1 a 4. */
  round: number;
  requires: string[];
  exercises: ExerciseRef[];
  /** Texto próprio; ausente quando a Teoria já tem o assunto em `scales`. */
  lesson?: string;
  scales?: TheoryTopicId[];
}

const drill = (id: string): ExerciseRef => ({ kind: "theory", id });
const tap = (id: string): ExerciseRef => ({ kind: "tap", id });
const ear = (id: string): ExerciseRef => ({ kind: "ear", id });

export const THEORY_MAP: MapTopic[] = [
  // ---------- Volta 1 ----------
  {
    id: "notas-braco", title: "Notas no braço", round: 1, requires: [], exercises: [drill("notas-braco")],
    lesson:
      "Cada casa sobe um semitom. Entre as notas naturais há dois semitons (duas casas), menos entre E e F e entre B e C, que são vizinhas.\n\nNo baixo de quatro cordas, a 5ª casa de uma corda soa igual à corda solta seguinte. Na 12ª casa as notas recomeçam, uma oitava acima.\n\nComece pelas cordas E e A: é nelas que você acha a tônica da maioria dos acordes.",
  },
  {
    id: "figuras-basicas", title: "Figuras e compasso", round: 1, requires: [],
    exercises: [tap("l1-seminimas"), tap("l2-minimas"), tap("l5-colcheias")],
    lesson:
      "A figura diz quanto a nota dura. Em 4/4, a semibreve ocupa o compasso inteiro, a mínima metade, a semínima um tempo e a colcheia meio tempo.\n\nNa fórmula de compasso, o número de cima diz quantos tempos há; o de baixo, qual figura vale um tempo (4 = semínima).\n\nNo baixo, a duração importa tanto quanto o ataque: soltar a nota na hora certa muda a levada.",
  },
  {
    id: "tonica-oitava", title: "Tônica e oitava", round: 1, requires: ["notas-braco"], exercises: [drill("tonica-oitava")],
    lesson:
      "A tônica é a nota que dá nome ao acorde. Tocá-la no tempo 1 deixa a harmonia clara para todo mundo.\n\nA oitava é a mesma nota, 12 semitons acima. No braço ela fica duas cordas e duas casas adiante: da 3ª casa da corda A para a 5ª casa da corda G.\n\nAlternar as duas dá movimento sem arriscar nota errada.",
  },
  {
    id: "intervalos", title: "Intervalos", round: 1, requires: ["notas-braco"],
    exercises: [drill("intervalos"), ear("intervals:basico")],
    lesson:
      "Intervalo é a distância entre duas notas. O número conta as letras, incluindo as duas pontas: de C a E são três letras, uma 3ª. A qualidade conta os semitons: 4 formam a 3ª maior, 3 formam a 3ª menor.\n\nNo braço, a 4ª justa fica na mesma casa da corda seguinte. A 5ª justa fica uma corda e duas casas adiante.\n\nCada intervalo tem uma forma fixa no braço: aprendida uma vez, serve para qualquer tônica.",
  },
  { id: "escala-maior", title: "Escala maior e graus", round: 1, requires: ["intervalos"], exercises: [drill("escala-maior")], scales: ["major"] },
  {
    id: "triades", title: "Tríades", round: 1, requires: ["intervalos"], exercises: [drill("triades")],
    lesson:
      "Tríade é o acorde de três notas: tônica, 3ª e 5ª. A 3ª decide o caráter: maior a 4 semitons da tônica, menor a 3.\n\nMaior: T, 3, 5. Menor: T, ♭3, 5. Diminuta: T, ♭3, ♭5.\n\nO baixo sozinho já mostra o acorde quando toca as três notas. A 3ª é a que mais muda a cor; a 5ª é a mais neutra.",
  },
  {
    id: "sus-e-nona", title: "Sus e nona adicionada", round: 1, requires: ["triades"], exercises: [drill("sus-e-nona")],
    lesson:
      "No sus, a 3ª sai e entra a 4ª (sus4, escrito D4 ou Dsus4) ou a 2ª (sus2). Sem a 3ª, o acorde não é maior nem menor, e costuma pedir a volta: D4 e depois D.\n\nNas cifras brasileiras, um 9 sozinho, como D9, costuma ser o acorde maior com a 9ª somada, sem 7ª. O violão muitas vezes deixa a 3ª de fora.\n\nNo baixo: em sus4, evite a 3ª. Em D9, tônica e 5ª são seguras; ouça o violão antes de usar a 3ª.",
  },
  {
    id: "linha-1-5-8", title: "Linha com T, 5ª e 8ª", round: 1, requires: ["tonica-oitava", "intervalos"], exercises: [drill("linha-1-5-8")],
    lesson:
      "Tônica, 5ª e oitava servem para acordes maiores e menores, porque nenhuma delas diz se a 3ª é maior ou menor.\n\nA 5ª pode vir acima ou abaixo da tônica: a de baixo fica na mesma casa da corda anterior.\n\nCuidado com acordes de 5ª alterada, como m7(b5) e dim: neles a 5ª justa bate com a harmonia. Fique na tônica e na oitava.",
  },
  {
    id: "aprox-cromatica", title: "Aproximação cromática", round: 1, requires: ["linha-1-5-8"], exercises: [drill("aprox-cromatica")],
    lesson:
      "Aproximação é a última nota antes da troca de acorde. Na cromática, ela fica a um semitom do alvo: a casa logo abaixo ou logo acima.\n\nDe G para C, tocar B ou C# no fim do compasso puxa o ouvido para o C.\n\nA nota pode não ser do tom. Ela funciona porque é curta, cai em tempo fraco e resolve logo em seguida.",
  },
  {
    id: "pausa-e-pontuada", title: "Pausa de colcheia e pontuada", round: 1, requires: ["figuras-basicas"],
    exercises: [tap("l7-pausa-colcheia"), tap("l8-pontuada")],
    lesson:
      "O ponto soma metade do valor da figura: a semínima pontuada dura um tempo e meio. Ela quase sempre vem com uma colcheia, que completa dois tempos.\n\nA pausa de colcheia é meio tempo de silêncio. Quando cai no começo do tempo, a nota seguinte entra no contratempo.\n\nConte \"1 e 2 e\": a colcheia depois da pontuada entra no \"e\" do 2.",
  },
  {
    id: "ouvido-graus", title: "Ouvir graus", round: 1, requires: ["escala-maior"],
    exercises: [ear("degrees:triade"), ear("degrees:maior")],
    lesson:
      "Ouvir graus é reconhecer a nota pela relação com a tônica, não pelo nome. A 5ª soa estável em qualquer tom; a 7ª maior pede para subir à tônica.\n\nÉ o que permite tirar uma música sem saber o tom antes: achada a tônica, o resto se encaixa.\n\nCante a nota antes de procurá-la no braço.",
  },
  // ---------- Volta 2 ----------
  { id: "menor-natural", title: "Menor natural e relativa", round: 2, requires: ["escala-maior"], exercises: [drill("menor-natural")], scales: ["naturalMinor"] },
  {
    id: "campo-triades", title: "Campo harmônico", round: 2, requires: ["escala-maior", "triades"], exercises: [drill("campo-triades")],
    lesson:
      "Montando uma tríade sobre cada nota da escala, só com notas dela, aparecem os sete acordes do tom.\n\nNo tom maior a ordem é sempre a mesma: I, IV e V maiores; ii, iii e vi menores; vii diminuto. Em G: G, Am, Bm, C, D, Em e F#°.\n\nPensar em graus deixa trocar de tom sem decorar: I, V, vi, IV é o mesmo caminho em qualquer lugar.",
  },
  {
    id: "aprox-escala", title: "Aproximação pela escala", round: 2, requires: ["aprox-cromatica", "menor-natural", "campo-triades"], exercises: [drill("aprox-escala")],
    lesson:
      "Aqui a última nota antes da troca é a vizinha do alvo dentro da escala do tom. Pode ficar a um ou a dois semitons.\n\nNo tom de G, para chegar em D por baixo, a vizinha é C. C# também funciona, mas aí a aproximação é cromática.\n\nSoa mais suave que a cromática, porque nada sai do tom.",
  },
  {
    id: "aprox-dominante", title: "Aproximação dominante", round: 2, requires: ["linha-1-5-8"], exercises: [drill("aprox-dominante")],
    lesson:
      "A 5ª do próximo acorde é a nota que mais puxa para ele. Para chegar em F, toque C; para chegar em D, toque A.\n\nNo braço, ela fica na mesma casa da corda anterior à do alvo, ou duas casas adiante na corda seguinte.\n\nÀs vezes ela já é a tônica em que você está: de Am para D, o próprio A faz a passagem.",
  },
  {
    id: "linha-triade", title: "Tríade com aproximação", round: 2, requires: ["triades", "aprox-cromatica"], exercises: [drill("linha-triade")],
    lesson:
      "Em um compasso de 4/4 cabem quatro semínimas: tônica, 3ª, 5ª e uma aproximação para o próximo acorde. É a base do baixo que caminha.\n\nDe C para F: C, E, G e E, que fica um semitom abaixo de F.\n\nA ordem das notas do acorde é livre. O que segura a linha é a tônica no tempo 1 e a passagem no tempo 4.",
  },
  { id: "pentatonicas", title: "Pentatônicas", round: 2, requires: ["menor-natural"], exercises: [drill("pentatonicas")], scales: ["majorPentatonic", "minorPentatonic"] },
  {
    id: "escala-posicao", title: "Digitação e sequências", round: 2, requires: ["escala-maior"], exercises: [drill("escala-posicao")],
    lesson:
      "Posição é o trecho do braço que a mão alcança sem deslizar: um dedo por casa, quatro casas. Na escala maior, comece com o dedo médio na tônica; na menor, com o indicador.\n\nA mesma fôrma serve para todos os tons: basta mudar a tônica de lugar.\n\nDepois de subir e descer, estude em sequências, saltando uma nota ou em grupos de 3 e 4. É o que solta a mão e evita que tudo soe como escala.",
  },
  {
    id: "setimas", title: "Acordes com sétima", round: 2, requires: ["triades"], exercises: [drill("setimas")],
    lesson:
      "A sétima é a quarta nota do acorde. Os quatro tipos mais comuns:\n\n7M: T, 3, 5, 7. Repousado.\n7: T, 3, 5, ♭7. Tenso, pede resolução.\nm7: T, ♭3, 5, ♭7. Menor, mais macio.\nm7(b5): T, ♭3, ♭5, ♭7. Instável, quase sempre de passagem.\n\nNo baixo, a ♭7 fica duas casas abaixo da oitava; a 7ª maior, uma casa abaixo.",
  },
  {
    id: "inversoes", title: "Inversões e barra", round: 2, requires: ["triades", "linha-1-5-8"], exercises: [drill("inversoes")],
    lesson:
      "O acorde está invertido quando a nota mais grave não é a tônica. Na cifra, ela vem depois da barra: em G/B, a banda toca G e o baixo segura B.\n\nQuem decide a inversão é o baixo. Se a cifra pede G/B e você toca G, o acorde muda de cor para todos.\n\nInversões servem para o baixo andar por grau vizinho: C, G/B, Am desce C, B, A.",
  },
  // ---------- Volta 3 ----------
  {
    id: "cerco", title: "Cerco", round: 3, requires: ["aprox-cromatica"], exercises: [drill("cerco")],
    lesson:
      "No cerco você toca as duas vizinhas do alvo antes dele: um semitom acima e um abaixo, em qualquer ordem. Para D: Eb, C#, D.\n\nCostuma usar duas colcheias no último tempo do compasso, para chegar no alvo no tempo 1.\n\nFunciona melhor quando o alvo é nota do acorde. Use pouco: chama atenção.",
  },
  { id: "blues", title: "Escala blues", round: 3, requires: ["pentatonicas"], exercises: [drill("blues")], scales: ["blues"] },
  {
    id: "sincope", title: "Ligadura e síncope", round: 3, requires: ["pausa-e-pontuada"],
    exercises: [tap("l9-ligadura"), tap("l10-sincope")],
    lesson:
      "Ligadura soma a duração de duas notas da mesma altura: ataca-se só a primeira. É como uma nota atravessa a barra de compasso.\n\nHá síncope quando a nota começa em tempo fraco e continua sobre o tempo forte seguinte. O acento sai do lugar esperado, e a música parece puxar para a frente.\n\nComo o tempo forte passa sem ataque, conte em voz alta enquanto toca.",
  },
  {
    id: "compasso-composto", title: "Compasso 6/8", round: 3, requires: ["pausa-e-pontuada"],
    exercises: [tap("l11-compasso-6-8")],
    lesson:
      "Em 6/8 cabem seis colcheias, sentidas em dois grupos de três. São dois pulsos por compasso, e cada um vale uma semínima pontuada.\n\nÉ diferente de 3/4, que também soma seis colcheias, mas em três grupos de duas.\n\nConte 1-2-3-4-5-6 com peso no 1 e no 4. No baixo, a tônica no 1 e outra nota do acorde no 4 já sustentam a levada.",
  },
  {
    id: "subdivisoes", title: "Semicolcheias e tercinas", round: 3, requires: ["sincope"],
    exercises: [
      tap("l12-semicolcheias"), tap("l13-colcheia-pontuada"), tap("l14-pausa-semicolcheia"),
      tap("l15-tercina"), tap("l16-tercina-pausa"),
    ],
    lesson:
      "O tempo pode ser dividido em quatro partes iguais (semicolcheias) ou em três (tercina).\n\nA colcheia pontuada ocupa três das quatro partes; a semicolcheia que vem depois completa o tempo.\n\nNa tercina, três notas ocupam o espaço de duas colcheias. Sem tocar a do meio, aparece o balanço do shuffle.\n\nMantenha o pulso no pé e mude só a divisão: o tempo não acelera.",
  },
  {
    id: "campo-setimas", title: "Campo com sétimas", round: 3, requires: ["campo-triades", "setimas"], exercises: [drill("campo-setimas")],
    lesson:
      "Somando a sétima da própria escala a cada tríade do tom maior: I7M, ii7, iii7, IV7M, V7, vi7 e viiø.\n\nSó o V tem 3ª maior com sétima menor. Por isso, um acorde com 7 costuma apontar para o tom em que ele é o V: D7 aponta para G.\n\nO viiø é o m7(b5) que aparece antes do acorde de repouso ou a caminho do vi.",
  },
  {
    id: "modos", title: "Modos", round: 3, requires: ["escala-maior", "menor-natural"], exercises: [drill("modos")],
    scales: ["ionian", "dorian", "phrygian", "lydian", "mixolydian", "aeolian", "locrian"],
  },
  {
    id: "acorde-escala", title: "Acorde e escala no tom", round: 3, requires: ["modos", "campo-setimas"], exercises: [drill("acorde-escala")],
    lesson:
      "Sobre um acorde do tom, as notas de passagem são as da escala do tom, contadas a partir da tônica do acorde. No tom de G, sobre C, a escala é C, D, E, F#, G, A, B: C lídio.\n\nNão é preciso trocar de escala a cada acorde. As notas são as mesmas; muda quais são de apoio.\n\nApoie-se nas notas do acorde e use as outras para ligar uma à outra.",
  },
  {
    id: "marcos", title: "Marcos e condução", round: 3, requires: ["inversoes", "aprox-cromatica"], exercises: [],
    lesson:
      "Marco é a nota do acorde que você escolhe para o tempo 1 de cada compasso. Escolha primeiro só os marcos, cada um perto do anterior, e depois preencha o caminho.\n\nEm C, G, Am, F, os marcos C, B, A, A descem quase sem salto.\n\nQuando o marco não é a tônica, a banda ouve uma inversão. É um efeito forte: combine antes ou use em trechos escolhidos.",
  },
  {
    id: "frase", title: "Motivo, resposta e pausa", round: 3, requires: ["pausa-e-pontuada", "linha-triade"], exercises: [],
    lesson:
      "Motivo é uma ideia curta, de ritmo ou de notas, que volta. Repetir o ritmo com outras notas já faz o ouvinte reconhecer a frase.\n\nPergunta e resposta: a primeira parte termina em aberto, por exemplo na 5ª; a segunda repousa na tônica.\n\nA pausa faz parte da frase. Deixe espaço, sobretudo quando há voz.",
  },
  {
    id: "dominante-secundario", title: "Acordes fora do tom", round: 3, requires: ["campo-setimas"], exercises: [drill("dominante-secundario")],
    lesson:
      "Um acorde maior ou com 7 que não é do tom muitas vezes prepara o acorde seguinte: é o dominante dele. No tom de C, E7 prepara Am.\n\nPara achá-lo, suba uma 5ª justa do acorde de chegada e ponha a 7ª menor.\n\nNo baixo, a nota estranha ao tom costuma ser a 3ª desse acorde (G# em E7), um semitom abaixo da tônica seguinte: uma aproximação pronta.",
  },
  // ---------- Volta 4 ----------
  {
    id: "menores-harm-mel", title: "Menor harmônica e melódica", round: 4, requires: ["menor-natural", "setimas"], exercises: [drill("menores-harm-mel")],
    lesson:
      "Na menor natural, a 7ª fica a um tom da tônica e puxa pouco. A harmônica sobe a 7ª um semitom. É dela que vem o V7 dos tons menores: E7 em Am.\n\nIsso deixa um salto de três semitons entre a ♭6 e a 7. A melódica sobe também a 6ª e desfaz o salto.\n\nA fôrma tradicional da melódica desce como menor natural; na música popular, é comum usar a mesma na subida e na descida.",
  },
  {
    id: "extensoes", title: "9ª, 11ª e 13ª", round: 4, requires: ["acorde-escala"], exercises: [drill("extensoes")],
    lesson:
      "Continuando a empilhar terças depois da sétima vêm a 9ª, a 11ª e a 13ª: as mesmas notas da 2ª, da 4ª e da 6ª, uma oitava acima.\n\nElas colorem o acorde sem mudar a função. Sobre acorde maior, a 11ª justa choca com a 3ª, e por isso se usa a ♯11 ou se evita a nota.\n\nNo baixo, deixe as extensões para frases e notas de passagem; na região grave elas embolam.",
  },
];

export const ROUND_LABELS: Record<number, string> = {
  1: "Volta 1: a base",
  2: "Volta 2: ligar os acordes",
  3: "Volta 3: mais cor e movimento",
  4: "Volta 4: harmonia avançada",
};
