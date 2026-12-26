import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteRecording, getRecording, NO_MARKS, saveMarks, saveRecording } from "../db/recordings";
import { RecordingPlayer } from "./RecordingPlayer";

vi.mock("../db/recordings", async (original) => ({
  ...(await original<typeof import("../db/recordings")>()),
  getRecording: vi.fn(),
  saveRecording: vi.fn(),
  saveMarks: vi.fn(),
  deleteRecording: vi.fn(),
}));

const file = new File(["x"], "cover.mp3", { type: "audio/mpeg" });
const button = (name: string) => screen.getByRole("button", { name });
/** O navegador consegue abrir o arquivo escolhido? */
let opens = true;
const element = () => document.querySelector("audio")!;

beforeEach(() => {
  vi.mocked(getRecording).mockResolvedValue(null);
  for (const f of [saveRecording, saveMarks, deleteRecording]) vi.mocked(f).mockReset().mockResolvedValue(undefined);
  URL.createObjectURL = vi.fn(() => "blob:teste");
  URL.revokeObjectURL = vi.fn();
  // O jsdom não toca áudio: só o estado pausado ou tocando.
  let paused = true;
  opens = true;
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(function (this: HTMLMediaElement) {
    if (opens) fireEvent.loadedMetadata(this);
    else fireEvent.error(this);
  });
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(() => paused);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async function (this: HTMLMediaElement) {
    paused = false;
    fireEvent.play(this);
  });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
    paused = true;
    fireEvent.pause(this);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function choose() {
  render(<RecordingPlayer songId="m1" />);
  await act(async () => {
    fireEvent.change(screen.getByLabelText("Arquivo de áudio"), { target: { files: [file] } });
  });
  Object.defineProperty(element(), "duration", { value: 90 });
  fireEvent.loadedMetadata(element());
}

describe("gravação junto da música", () => {
  it("escolher guarda o arquivo e mostra a duração", async () => {
    await choose();
    expect(saveRecording).toHaveBeenCalledWith("m1", "cover.mp3", file);
    expect(screen.getByText("0:00 de 1:30")).toBeInTheDocument();
  });
  it("reabre com a velocidade e o trecho marcados", async () => {
    vi.mocked(getRecording).mockResolvedValue({ name: "a.mp3", file, marks: { from: 10, to: 20, rate: 0.7 } });
    render(<RecordingPlayer songId="m1" />);
    expect(await screen.findByText("Repete de 0:10 a 0:20")).toBeInTheDocument();
    await waitFor(() => expect(element().playbackRate).toBe(0.7)); // o efeito roda logo depois do texto
  });
  it("chegando ao fim marcado, volta ao início marcado", async () => {
    await choose();
    vi.useFakeTimers();
    element().currentTime = 5;
    fireEvent.click(button("Marcar início"));
    element().currentTime = 8;
    fireEvent.click(button("Marcar fim"));
    fireEvent.click(button("Tocar gravação"));
    expect(element().currentTime).toBe(5);
    element().currentTime = 8.01;
    act(() => void vi.advanceTimersByTime(100));
    expect(element().currentTime).toBe(5);
    expect(saveMarks).toHaveBeenLastCalledWith("m1", { from: 5, to: 8, rate: 1 });
  });
  it("fim antes do início desfaz a marca antiga", async () => {
    await choose();
    element().currentTime = 30;
    fireEvent.click(button("Marcar início"));
    element().currentTime = 10;
    fireEvent.click(button("Marcar fim"));
    expect(saveMarks).toHaveBeenLastCalledWith("m1", { from: null, to: 10, rate: 1 });
  });
  it("sem espaço para guardar, avisa e toca assim mesmo", async () => {
    vi.mocked(saveRecording).mockRejectedValue(new Error("cheio"));
    await choose();
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível guardar");
    expect(button("Tocar gravação")).toBeEnabled();
  });
  it("arquivo que não abre não apaga a gravação que já estava aqui", async () => {
    await choose();
    vi.mocked(saveRecording).mockClear();
    opens = false;
    const wrong = new File(["x"], "letra.txt", { type: "text/plain" });
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Arquivo de áudio"), { target: { files: [wrong] } });
    });
    expect(screen.getByRole("alert")).toHaveTextContent('Não foi possível abrir "letra.txt"');
    expect(saveRecording).not.toHaveBeenCalled();
    expect(screen.getByTitle("cover.mp3")).toBeInTheDocument();
  });
  it("tirar apaga do computador", async () => {
    await choose();
    fireEvent.click(button("Tirar gravação"));
    await waitFor(() => expect(deleteRecording).toHaveBeenCalledWith("m1"));
    expect(button("Escolher gravação")).toBeInTheDocument();
    expect(NO_MARKS.rate).toBe(1);
  });
});
