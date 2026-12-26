import { describe, expect, it } from "vitest";
import { BASS_4_STRING } from "../config/instrument";
import { drillById, drillRound, drills, matchesStep, playedSound, stepPlaces } from "./theory-drill";
import type { FretPosition } from "./theory-tex";

const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const many = (id: string) =>
  Array.from({ length: 150 }, (_, i) => drillRound(drillById(id)!, BASS_4_STRING, seeded(i + 1))).flat();
const answerTo = (id: string, prompt: string) => {
  const question = many(id).find((q) => q.prompt === prompt);
  if (!question) throw new Error(`não sorteado: ${prompt}`);
  return question.steps.map((s) => `${s.label}=${s.note}`).join(" ");
};

describe("todos os exercícios", () => {
  it.each(drills.map((d) => d.id))("%s: rodada cheia, sem repetir, e toda resposta existe no braço", (id) => {
    const drill = drillById(id)!;
    for (let seed = 1; seed <= 20; seed++) {
      const round = drillRound(drill, BASS_4_STRING, seeded(seed));
      expect(round).toHaveLength(drill.count);
      expect(new Set(round.map((q) => q.prompt)).size).toBe(drill.count);
      for (const { steps } of round) {
        const played: FretPosition[] = [];
        while (played.length < steps.length) {
          const places = stepPlaces(steps, BASS_4_STRING, played);
          expect(places.length).toBeGreaterThan(0);
          played.push(places[0]);
        }
      }
    }
  });
});

describe("respostas conhecidas", () => {
  it.each([
    ["triades", "Toque as notas de Am", "T=A ♭3=C 5=E"],
    ["sus-e-nona", "Toque as notas de D4", "T=D 4=G 5=A"],
    ["linha-1-5-8", "Sobre Em7, toque T, 5ª e T de novo em outra oitava", "T=E 5=B T=E"],
    ["aprox-cromatica", "Chegue em D por um semitom abaixo", "−1=C# alvo=D"],
    ["aprox-escala", "Tom de G: chegue em D pela nota da escala logo abaixo", "vizinha=C alvo=D"],
    ["aprox-dominante", "Chegue em F pela dominante", "5 do alvo=C alvo=F"],
    ["campo-triades", "Tom de G: toque o acorde do 7º grau (vii°)", "T=F# ♭3=A ♭5=C"],
    ["campo-setimas", "Tom de C: toque o acorde do 5º grau (V7)", "T=G 3=B 5=D ♭7=F"],
    ["setimas", "Toque as notas de Bbm7(b5)", "T=Bb ♭3=Db ♭5=Fb ♭7=Ab"],
    ["inversoes", "Toque G/B, do baixo para cima", "3=B 5=D T=G"],
    ["cerco", "Cerque D: um semitom acima, um abaixo e D", "+1=Eb −1=C# alvo=D"],
    ["acorde-escala", "Tom de G, acorde C7M: toque a escala do tom a partir de C", "T=C 2=D 3=E ♯4=F# 5=G 6=A 7=B"],
    ["dominante-secundario", "Tom de C: toque o acorde com 7 que prepara Am", "T=E 3=G# 5=B ♭7=D"],
    ["menores-harm-mel", "Toque A menor melódica", "T=A 2=B ♭3=C 4=D 5=E 6=F# 7=G#"],
    ["extensoes", "Sobre G7, toque a tônica e a 13ª", "T=G 13=E"],
  ])("%s: %s", (id, prompt, expected) => expect(answerTo(id, prompt)).toBe(expected));
});

it("o que o enunciado diz sobre direção vira distância", () => {
  const rises = (id: string, prompt: string) => many(id).find((q) => q.prompt === prompt)!.steps.map((s) => s.rise);
  expect(rises("aprox-cromatica", "Chegue em D por um semitom acima")).toEqual([undefined, -1]);
  expect(rises("cerco", "Cerque D: um semitom acima, um abaixo e D")).toEqual([undefined, -2, 1]);
  expect(rises("inversoes", "Toque G/B, do baixo para cima")).toEqual([undefined, 3, 5]);
  expect(rises("aprox-escala", "Tom de G: chegue em D pela nota da escala logo abaixo")).toEqual([undefined, 2]);
  expect(rises("triades", "Toque as notas de Am")).toEqual([undefined, undefined, undefined]);
});

describe("conferir a nota tocada", () => {
  const at = (stringIndex: number, fret: number) => ({ stringIndex, fret });
  it("aceita qualquer oitava e o nome enarmônico", () => {
    const step = { label: "T", note: "Bb" };
    expect(matchesStep(step, at(1, 1), BASS_4_STRING, [])).toBe(true);
    expect(matchesStep(step, at(3, 3), BASS_4_STRING, [])).toBe(true);
    expect(matchesStep(step, at(1, 2), BASS_4_STRING, [])).toBe(false);
  });
  it("corda pedida, lugar exato e outra oitava", () => {
    expect(matchesStep({ label: "C", note: "C", string: 0 }, at(1, 3), BASS_4_STRING, [])).toBe(false);
    expect(matchesStep({ label: "C", note: "C", place: at(1, 3) }, at(0, 8), BASS_4_STRING, [])).toBe(false);
    const octave = { label: "8", note: "C", otherOctave: true };
    expect(matchesStep(octave, at(0, 8), BASS_4_STRING, [at(1, 3)])).toBe(false); // mesma altura, outra corda
    expect(matchesStep(octave, at(3, 5), BASS_4_STRING, [at(1, 3)])).toBe(true);
  });
  it("quando há direção, só vale a distância exata", () => {
    const fifth = { label: "5", note: "E", rise: 7 };
    expect(matchesStep(fifth, at(2, 2), BASS_4_STRING, [at(1, 0)])).toBe(true);
    expect(matchesStep(fifth, at(0, 0), BASS_4_STRING, [at(1, 0)])).toBe(false);
    expect(matchesStep(fifth, at(3, 9), BASS_4_STRING, [at(1, 0)])).toBe(false);
  });
  it("escala que sobe só começa onde a oitava cabe", () => {
    const steps = ["C", "D", "E", "F", "G", "A", "B"].map((note, i) => ({ label: note, note, ...(i && { rise: i === 3 ? 1 : 2 }) }));
    expect(stepPlaces(steps, BASS_4_STRING, [])).toEqual([at(0, 8), at(1, 3)]);
  });
  it("o som repete os lugares tocados", () => {
    expect(playedSound([at(0, 0), at(1, 3)], BASS_4_STRING).map((e) => "midi" in e && e.midi)).toEqual([28, 36]);
  });
});
