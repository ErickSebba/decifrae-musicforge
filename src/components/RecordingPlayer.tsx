import { useEffect, useRef, useState } from "react";
import {
  deleteRecording,
  getRecording,
  NO_MARKS,
  saveMarks,
  saveRecording,
  type RecordingMarks,
} from "../db/recordings";
import { Button, Icon } from "./ui";

const RATES = [0.5, 0.6, 0.7, 0.8, 0.9, 1];
const LOOP_CHECK_MS = 40;

const clock = (seconds: number) => {
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

/** true = o navegador consegue abrir o arquivo como áudio. */
function opens(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = new Audio();
    probe.onloadedmetadata = () => resolve(true);
    probe.onerror = () => resolve(false);
    probe.src = url;
    probe.load();
  });
}

/**
 * Gravação tocada junto (etapa 3d): cover, versão sem baixo ou o próprio violão. É independente
 * da base; acertar a gravação com os compassos é da etapa 10.
 */
export function RecordingPlayer({ songId }: { songId: string }) {
  const [audio, setAudio] = useState<{ name: string; url: string } | null>(null);
  const [marks, setMarks] = useState<RecordingMarks>(NO_MARKS);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [notice, setNotice] = useState("");
  const player = useRef<HTMLAudioElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    getRecording(songId)
      .then((saved) => {
        if (cancelled || !saved) return;
        setMarks(saved.marks);
        setAudio({ name: saved.name, url: URL.createObjectURL(saved.file) });
      })
      .catch((error) => console.warn("[recordings] não foi possível abrir a gravação", error));
    return () => {
      cancelled = true;
    };
  }, [songId]);
  useEffect(() => () => {
    if (audio) URL.revokeObjectURL(audio.url);
  }, [audio]);

  // A velocidade volta a 1 quando o arquivo carrega; o tom não muda com ela.
  useEffect(() => {
    if (player.current) player.current.playbackRate = marks.rate;
  }, [marks.rate, audio, duration]);

  const start = marks.from ?? 0;
  const end = marks.to ?? duration;
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      const element = player.current;
      if (!element) return;
      if (marks.to !== null && element.currentTime >= marks.to) element.currentTime = start;
      setTime(element.currentTime);
    }, LOOP_CHECK_MS);
    return () => window.clearInterval(timer);
  }, [playing, marks.to, start]);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setNotice("");
    // Confere antes de trocar: um arquivo errado não pode apagar a gravação que já estava aqui.
    const url = URL.createObjectURL(file);
    if (!(await opens(url))) {
      URL.revokeObjectURL(url);
      setNotice(
        `Não foi possível abrir "${file.name}". Tente MP3, WAV ou M4A.${audio ? " A gravação anterior continua aqui." : ""}`
      );
      return;
    }
    setPlaying(false);
    setTime(0);
    setDuration(0);
    setMarks(NO_MARKS);
    setAudio({ name: file.name, url });
    try {
      await saveRecording(songId, file.name, file);
    } catch {
      setNotice("Não foi possível guardar a gravação. Ela toca agora, mas não estará aqui na próxima vez.");
    }
  };
  const remove = async () => {
    setAudio(null);
    setPlaying(false);
    setMarks(NO_MARKS);
    setNotice("");
    try {
      await deleteRecording(songId);
    } catch {
      setNotice("Não foi possível apagar a gravação guardada.");
    }
  };
  const mark = (change: Partial<RecordingMarks>) => {
    const next = { ...marks, ...change };
    // Fim antes do início não faz sentido: vale a marca mais nova.
    if (next.from !== null && next.to !== null && next.to <= next.from) {
      if (change.from !== undefined) next.to = null;
      else next.from = null;
    }
    setMarks(next);
    saveMarks(songId, next).catch(() => setNotice("Não foi possível guardar as marcas da gravação."));
  };
  const seek = (to: number) => {
    if (player.current) player.current.currentTime = to;
    setTime(to);
  };
  const toggle = () => {
    const element = player.current;
    if (!element) return;
    if (!element.paused) return element.pause();
    if (element.currentTime < start || element.currentTime >= end - 0.05) seek(start);
    element.play().catch(() => setNotice("Não foi possível tocar este arquivo. Tente MP3, WAV ou M4A."));
  };

  return (
    <section className="panel flex flex-col gap-3 px-5 py-3" aria-label="Gravação">
      <input
        ref={picker}
        type="file"
        accept="audio/*"
        hidden
        aria-label="Arquivo de áudio"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {!audio ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="small" onClick={() => picker.current?.click()}>
            Escolher gravação
          </Button>
          <span className="text-sm text-fg-soft">
            Um áudio do computador para tocar junto: cover, versão sem baixo ou seu violão.
          </span>
        </div>
      ) : (
        <>
          <audio
            ref={player}
            src={audio.url}
            preload="auto"
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => {
              // Sem marca de fim, o trecho acaba com o arquivo.
              if (marks.from === null) return setPlaying(false);
              seek(start);
              void player.current?.play();
            }}
            onError={() => setNotice("Não foi possível abrir este arquivo. Tente MP3, WAV ou M4A.")}
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button size="small" onClick={toggle}>
              <Icon name={playing ? "stop" : "play"} size={16} />
              {playing ? "Pausar gravação" : "Tocar gravação"}
            </Button>
            <input
              type="range"
              className="min-w-40 flex-1 accent-lilac"
              aria-label="Posição na gravação"
              aria-valuetext={clock(time)}
              min={0}
              max={duration || 1}
              step={0.1}
              value={Math.min(time, duration || 1)}
              onChange={(e) => seek(Number(e.target.value))}
            />
            <span className="text-sm tabular-nums">
              {clock(time)} de {clock(duration)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <select
              className="field text-sm"
              aria-label="Velocidade da gravação"
              value={marks.rate}
              onChange={(e) => mark({ rate: Number(e.target.value) })}
            >
              {RATES.map((r) => (
                <option key={r} value={r}>
                  {Math.round(r * 100)}% da velocidade
                </option>
              ))}
            </select>
            <Button size="small" onClick={() => mark({ from: player.current?.currentTime ?? 0 })}>
              Marcar início
            </Button>
            <Button size="small" onClick={() => mark({ to: player.current?.currentTime ?? 0 })}>
              Marcar fim
            </Button>
            {(marks.from !== null || marks.to !== null) && (
              <>
                <span role="status">
                  Repete de {clock(start)} a {clock(end)}
                </span>
                <Button look="bare" size="small" onClick={() => mark({ from: null, to: null })}>
                  Tirar marcas
                </Button>
              </>
            )}
            <span className="ml-auto max-w-60 truncate text-fg-soft" title={audio.name}>
              {audio.name}
            </span>
            <Button look="bare" size="small" onClick={() => picker.current?.click()}>
              Trocar
            </Button>
            <Button look="bare" size="small" onClick={() => void remove()}>
              Tirar gravação
            </Button>
          </div>
        </>
      )}
      {notice && (
        <p role="alert" className="text-sm font-semibold text-bad">
          {notice}
        </p>
      )}
    </section>
  );
}
