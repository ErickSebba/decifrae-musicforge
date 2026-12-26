/**
 * Gravação que acompanha a música (etapa 3d): um arquivo de áudio por música, só neste
 * computador. Fica no IndexedDB da janela, e não no SQLite, porque são megabytes de áudio.
 * Falha aqui nunca impede de tocar: a gravação só não estará lá na próxima vez.
 */

export interface RecordingMarks {
  /** Trecho que repete, em segundos; null = começo ou fim da gravação. */
  from: number | null;
  to: number | null;
  /** Velocidade: 1 = original. */
  rate: number;
}

export interface Recording {
  name: string;
  file: Blob;
  marks: RecordingMarks;
}

export const NO_MARKS: RecordingMarks = { from: null, to: null, rate: 1 };

const STORE = "recordings";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("musicforge-audio", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

// O arquivo e as marcas ficam separados: mudar uma marca não regrava o áudio inteiro.
const marksKey = (songId: string) => `${songId}:marks`;

export async function getRecording(songId: string): Promise<Recording | null> {
  const saved = await run<{ name: string; file: Blob } | undefined>("readonly", (s) => s.get(songId));
  if (!saved) return null;
  const marks = await run<RecordingMarks | undefined>("readonly", (s) => s.get(marksKey(songId)));
  return { ...saved, marks: { ...NO_MARKS, ...marks } };
}

export async function saveRecording(songId: string, name: string, file: Blob): Promise<void> {
  await run("readwrite", (s) => {
    s.delete(marksKey(songId)); // as marcas eram da gravação anterior
    return s.put({ name, file }, songId);
  });
}

export async function saveMarks(songId: string, marks: RecordingMarks): Promise<void> {
  await run("readwrite", (s) => s.put(marks, marksKey(songId)));
}

export async function deleteRecording(songId: string): Promise<void> {
  await run("readwrite", (s) => {
    s.delete(marksKey(songId));
    return s.delete(songId);
  });
}
