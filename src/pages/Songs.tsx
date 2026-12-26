import { useEffect, useState } from "react";
import { SongEditor } from "../components/SongEditor";
import { Button } from "../components/ui";
import { ignoreDbError } from "../db/failure";
import { deleteRecording } from "../db/recordings";
import { deleteSongTakes } from "../db/takes";
import { deleteSong, getSongs, readSong, type Song } from "../db/songs";
import { songChords } from "../engine/chord-sheet";
import { draftFromSong, draftFromText } from "../engine/song-draft";
import { useAppStore } from "../store/useAppStore";

/**
 * Módulo 4: Músicas (etapa 1b-2). Lista, colagem e conferência da cifra. O rascunho fica na
 * store: trocar de módulo no meio da conferência não perde o que foi colado.
 */
export function Songs() {
  const draft = useAppStore((s) => s.songDraft);
  const pasted = useAppStore((s) => s.pastedSheet);
  const setPasted = useAppStore((s) => s.setPastedSheet);

  if (draft) return <SongEditor draft={draft} />;
  if (pasted !== null) return <PasteSheet text={pasted} onChange={setPasted} />;
  return <SongList onPaste={() => setPasted("")} />;
}

function PasteSheet({ text, onChange }: { text: string; onChange: (text: string | null) => void }) {
  const setSongDraft = useAppStore((s) => s.setSongDraft);
  const [error, setError] = useState("");

  const read = () => {
    try {
      const draft = draftFromText(text, crypto.randomUUID());
      onChange(null); // ao fechar a música, a página volta para a lista
      setSongDraft(draft);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="page">
      <h2 className="text-2xl font-semibold">Colar cifra</h2>
      <label className="field-label">
        Copie a cifra inteira do site ou do PDF e cole aqui
        <textarea
          className="field min-h-64 font-mono text-sm whitespace-pre"
          rows={12}
          wrap="off"
          spellCheck={false}
          autoFocus
          value={text}
          onChange={(e) => {
            onChange(e.target.value);
            setError("");
          }}
        />
      </label>
      {error && (
        <p role="alert" className="font-semibold text-bad">
          {error}
        </p>
      )}
      <div className="flex gap-3">
        <Button look="solid" disabled={text.trim() === ""} onClick={read}>
          Ler cifra
        </Button>
        <Button look="bare" onClick={() => onChange(null)}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}

function songDetails(song: Song): string {
  const count = songChords(readSong(song)).length;
  return [
    song.artist,
    song.key && `tom ${song.key}`,
    `${song.timeSignature.count}/${song.timeSignature.unit}`,
    song.bpm !== null && `${song.bpm} BPM`,
    `${count} acorde${count === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join(", ");
}

function SongList({ onPaste }: { onPaste: () => void }) {
  const setSongDraft = useAppStore((s) => s.setSongDraft);
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSongs()
      .then((list) => !cancelled && setSongs(list))
      .catch(ignoreDbError);
    return () => {
      cancelled = true;
    };
  }, []);

  const remove = async (id: string) => {
    setConfirmId(null);
    try {
      await deleteSong(id);
      deleteSongTakes(id).catch(ignoreDbError);
      deleteRecording(id).catch((e) => console.warn("[recordings] gravação não apagada", e));
      setSongs(await getSongs());
    } catch (e) {
      ignoreDbError(e);
    }
  };

  return (
    <div className="page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold">Músicas</h2>
        <Button look="solid" onClick={onPaste}>
          Colar cifra
        </Button>
      </div>

      {songs?.length === 0 && (
        <div className="panel flex flex-col gap-2 px-6 py-6">
          <p className="text-xl font-semibold">Nenhuma música ainda</p>
          <p className="max-w-prose text-fg-soft">
            Cole a cifra que você vai ensaiar. O app separa as seções, mostra os acordes sobre a
            letra e deixa você acertar a duração de cada um.
          </p>
        </div>
      )}

      {songs && songs.length > 0 && (
        <ul className="flex flex-col gap-3">
          {songs.map((song) => (
            <li key={song.id} className="panel flex flex-wrap items-center gap-3 px-4 py-3">
              <button
                type="button"
                className="min-w-48 flex-1 rounded-control px-2 py-1 text-left hover:bg-well"
                onClick={() => setSongDraft(draftFromSong(song))}
              >
                <span className="block text-lg font-semibold wrap-anywhere">{song.title}</span>
                <span className="block text-sm wrap-anywhere text-fg-soft">{songDetails(song)}</span>
              </button>
              {confirmId === song.id ? (
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Excluir ${song.title}`}>
                  <span className="text-sm">Excluir esta música?</span>
                  <Button size="small" onClick={() => void remove(song.id)}>
                    Sim, excluir
                  </Button>
                  <Button look="bare" size="small" autoFocus onClick={() => setConfirmId(null)}>
                    Não
                  </Button>
                </div>
              ) : (
                <Button
                  look="bare"
                  size="small"
                  aria-label={`Excluir ${song.title}`}
                  onClick={() => setConfirmId(song.id)}
                >
                  Excluir
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
