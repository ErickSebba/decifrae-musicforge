import { useEffect, useState } from "react";
import {
  addChapter,
  addExercise,
  createBook,
  deleteBook,
  getChapters,
  getExercises,
  getStudyBooks,
  importSyllabus,
  moveBook,
  moveChapter,
  moveExercise,
  removeChapter,
  removeExercise,
  renameChapter,
  renameExercise,
  setChapterOwnStatus,
  setExerciseStatus,
  updateBook,
  type StudyBook,
  type StudyChapter,
  type StudyExercise,
} from "../db/study-track";
import { ignoreDbError } from "../db/failure";
import {
  deriveBookStatus,
  deriveChapterStatus,
  parseSyllabus,
  type StudyStatus,
} from "../engine/study-track";

import { Button, Dot, Icon, type DotState, type IconName } from "./ui";

/**
 * Trilha de estudo externa (3.2) — aba do Progresso. UI sobre o CRUD de study-track
 * (livros/capítulos/exercícios NO BANCO) e o parser de importação. Carrega TUDO no mount
 * (volume pequeno) pra computar os status DERIVADOS (capítulo/livro) e recarrega após
 * cada mutação (padrão dos módulos 5a/5b). Status por exercício e own_status de capítulo
 * sem exercícios são clicáveis (ciclo de 3 estados). A importação mostra preview antes de
 * confirmar e o resultado é sempre editável — rede de segurança pra qualquer classificação
 * errada do parser. Tokens do @theme, sem cor solta.
 */

const STATUS_LABELS: Record<StudyStatus, string> = {
  nao_iniciado: "Não iniciado",
  em_andamento: "Em andamento",
  concluido: "Concluído",
};
/** O ponto enche conforme o estudo anda: o estado se lê pela forma, não só pela cor. */
const STATUS_DOTS: Record<StudyStatus, DotState> = {
  nao_iniciado: "empty",
  em_andamento: "half",
  concluido: "full",
};
const STATUS_CYCLE: Record<StudyStatus, StudyStatus> = {
  nao_iniciado: "em_andamento",
  em_andamento: "concluido",
  concluido: "nao_iniciado",
};

function StatusPill({ status, onClick }: { status: StudyStatus; onClick?: () => void }) {
  const content = (
    <>
      <Dot state={STATUS_DOTS[status]} />
      {STATUS_LABELS[status]}
    </>
  );
  if (!onClick) {
    return (
      <span
        className="inline-flex shrink-0 items-center gap-2 px-2 text-xs text-fg-soft"
        title="Status derivado dos exercícios"
      >
        {content}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-control px-2 text-xs font-bold hover:bg-well"
      title="Clique para alternar o status"
    >
      {content}
    </button>
  );
}

function IconBtn({ icon, onClick, title }: { icon: IconName; onClick: () => void; title: string }) {
  return (
    <Button look="bare" size="icon" title={title} aria-label={title} onClick={onClick}>
      <Icon name={icon} size={18} />
    </Button>
  );
}

function ExpandBtn({ open, label, onClick }: { open: boolean; label: string; onClick: () => void }) {
  return (
    <Button look="bare" size="icon" aria-expanded={open} aria-label={label} onClick={onClick}>
      <Icon name="chevron" size={18} className={open ? "rotate-90" : ""} />
    </Button>
  );
}

/** Campo de renomear na própria linha: Enter ou sair do campo salva, Esc cancela. */
function RenameField({
  draft,
  onDraft,
  onCommit,
  onCancel,
}: {
  draft: string;
  onDraft: (draft: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  return (
    <input
      autoFocus
      aria-label="Novo nome"
      value={draft}
      onChange={(e) => onDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onCommit();
        if (e.key === "Escape") onCancel();
      }}
      onBlur={onCommit}
      className="field min-w-0 flex-1"
    />
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Confirmação na própria linha (mesmo padrão do Diário) — remover apaga em cascata. */
function ConfirmRemove({
  message,
  onConfirm,
  onCancel,
}: {
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <span className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirmar remoção">
      <span className="text-sm font-bold text-bad">{message}</span>
      <Button size="small" onClick={onConfirm}>
        Sim
      </Button>
      <Button size="small" look="solid" onClick={onCancel}>
        Não
      </Button>
    </span>
  );
}

/** Chave de edição inline (renomear) — um estado só pra livro/capítulo/exercício. */
type EditKey = string; // `b:${id}` | `c:${id}` | `e:${id}`

export function StudyTrackPanel() {
  const [books, setBooks] = useState<StudyBook[]>([]);
  const [chaptersByBook, setChaptersByBook] = useState<Map<string, StudyChapter[]>>(new Map());
  const [exercisesByChapter, setExercisesByChapter] = useState<Map<string, StudyExercise[]>>(
    new Map()
  );
  const [loaded, setLoaded] = useState(false);

  const [expandedBooks, setExpandedBooks] = useState<Set<string>>(new Set());
  const [expandedChapters, setExpandedChapters] = useState<Set<string>>(new Set());

  // Formulários / edição inline.
  const [newBookTitle, setNewBookTitle] = useState("");
  const [newBookAuthor, setNewBookAuthor] = useState("");
  const [editing, setEditing] = useState<{ key: EditKey; draft: string } | null>(null);
  const [chapterDraft, setChapterDraft] = useState<Record<string, string>>({}); // bookId → título novo
  const [exerciseDraft, setExerciseDraft] = useState<Record<string, string>>({}); // chapterId → label novo
  const [importText, setImportText] = useState<Record<string, string>>({}); // bookId → textarea
  const [importOpen, setImportOpen] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<EditKey | null>(null);

  async function loadAll() {
    const bs = await getStudyBooks();
    const chByBook = new Map<string, StudyChapter[]>();
    const exByCh = new Map<string, StudyExercise[]>();
    for (const b of bs) {
      const chs = await getChapters(b.id);
      chByBook.set(b.id, chs);
      for (const ch of chs) exByCh.set(ch.id, await getExercises(ch.id));
    }
    setBooks(bs);
    setChaptersByBook(chByBook);
    setExercisesByChapter(exByCh);
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const bs = await getStudyBooks();
      const chByBook = new Map<string, StudyChapter[]>();
      const exByCh = new Map<string, StudyExercise[]>();
      for (const b of bs) {
        const chs = await getChapters(b.id);
        chByBook.set(b.id, chs);
        for (const ch of chs) exByCh.set(ch.id, await getExercises(ch.id));
      }
      if (cancelled) return;
      setBooks(bs);
      setChaptersByBook(chByBook);
      setExercisesByChapter(exByCh);
      setLoaded(true);
    })().catch(ignoreDbError);
    return () => {
      cancelled = true;
    };
  }, []);

  /** Envolve uma mutação: limpa erro, roda, recarrega; erros de negócio viram mensagem. */
  const run = async (fn: () => Promise<unknown>): Promise<boolean> => {
    setError("");
    try {
      await fn();
      await loadAll();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro na operação");
      // Operação em vários passos pode ter parado no meio: mostra o que ficou guardado.
      await loadAll().catch(() => {});
      return false;
    }
  };

  const chapterStatus = (ch: StudyChapter): StudyStatus =>
    deriveChapterStatus(
      ch.ownStatus,
      (exercisesByChapter.get(ch.id) ?? []).map((e) => e.status)
    );
  const bookStatus = (b: StudyBook): StudyStatus =>
    deriveBookStatus((chaptersByBook.get(b.id) ?? []).map(chapterStatus));

  /** Itens que o usuário marca: exercícios, ou o próprio capítulo quando não tem nenhum. */
  const bookProgress = (b: StudyBook) => {
    const items = (chaptersByBook.get(b.id) ?? []).flatMap((ch) => {
      const exercises = exercisesByChapter.get(ch.id) ?? [];
      return exercises.length > 0 ? exercises.map((e) => e.status) : [chapterStatus(ch)];
    });
    return { done: items.filter((s) => s === "concluido").length, total: items.length };
  };

  const removeBookMessage = (b: StudyBook): string => {
    const chs = chaptersByBook.get(b.id) ?? [];
    if (chs.length === 0) return `Remover "${b.title}"?`;
    const exCount = chs.reduce((n, c) => n + (exercisesByChapter.get(c.id) ?? []).length, 0);
    const chText = plural(chs.length, "capítulo", "capítulos");
    const exText = plural(exCount, "exercício", "exercícios");
    return `Remover "${b.title}", ${chText} e ${exText}?`;
  };

  const toggle = (set: Set<string>, id: string): Set<string> => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };

  const startEdit = (key: EditKey, current: string) => setEditing({ key, draft: current });
  const commitEdit = async (fn: (draft: string) => Promise<unknown>) => {
    if (!editing) return;
    const draft = editing.draft;
    setEditing(null);
    await run(() => fn(draft));
  };

  if (!loaded) return null;

  const someImportPreview = (bookId: string) => {
    const text = importText[bookId] ?? "";
    if (text.trim() === "") return null;
    const parsed = parseSyllabus(text);
    const exCount = parsed.reduce((n, c) => n + c.exercises.length, 0);
    return { parsed, chapters: parsed.length, exercises: exCount };
  };

  const overall = books.map(bookProgress).reduce(
    (sum, b) => ({ done: sum.done + b.done, total: sum.total + b.total }),
    { done: 0, total: 0 }
  );

  const setDraft = (draft: string) => setEditing((e) => (e ? { ...e, draft } : e));

  return (
    <div className="flex flex-col gap-5">
      <p className="text-fg-soft">
        Marque onde você está nos seus livros físicos. Cadastre os capítulos à mão ou cole o
        sumário; tudo continua editável depois.
      </p>

      {error && (
        <p className="font-bold text-bad" role="alert">
          {error}
        </p>
      )}

      {overall.total > 0 && (
        <div className="flex items-center gap-4">
          <div className="bar flex-1" aria-hidden>
            <span style={{ width: `${(overall.done / overall.total) * 100}%` }} />
          </div>
          <span className="text-sm text-fg-soft">
            {overall.done} de {overall.total} itens concluídos
          </span>
        </div>
      )}

      {/* Novo livro */}
      <div className="flex flex-wrap items-end gap-2">
        <input
          value={newBookTitle}
          onChange={(e) => setNewBookTitle(e.target.value)}
          placeholder="Título do livro"
          aria-label="Título do livro"
          className="field min-w-48 flex-1"
        />
        <input
          value={newBookAuthor}
          onChange={(e) => setNewBookAuthor(e.target.value)}
          placeholder="Autor (opcional)"
          aria-label="Autor (opcional)"
          className="field min-w-48 flex-1"
        />
        <Button
          look="solid"
          onClick={() => {
            if (!newBookTitle.trim()) return;
            void run(() => createBook(newBookTitle, newBookAuthor)).then((ok) => {
              if (!ok) return; // mantém o que foi digitado
              setNewBookTitle("");
              setNewBookAuthor("");
            });
          }}
        >
          Novo livro
        </Button>
      </div>

      {books.length === 0 && (
        <p className="text-fg-soft">Nenhum livro ainda. Cadastre o primeiro acima.</p>
      )}

      {/* Lista de livros */}
      <div className="trail">
        {books.map((book) => {
          const progress = bookProgress(book);
          const status = bookStatus(book);
          const chapters = chaptersByBook.get(book.id) ?? [];
          const isOpen = expandedBooks.has(book.id);
          const editingBook = editing?.key === `b:${book.id}`;
          const preview = someImportPreview(book.id);
          return (
            <div key={book.id} className="panel flex flex-col gap-3 px-4 py-3">
              <span aria-hidden className={`trail-mark trail-mark-${status}`}>
                {status === "concluido" && <Icon name="check" size={14} />}
                {status === "em_andamento" && <Dot state="half" />}
              </span>
              {/* Cabeçalho do livro */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <div className="flex min-w-60 flex-1 items-center gap-2">
                  <ExpandBtn
                    open={isOpen}
                    label={isOpen ? "Recolher" : "Expandir"}
                    onClick={() => setExpandedBooks(toggle(expandedBooks, book.id))}
                  />
                  {editingBook ? (
                    <RenameField
                      draft={editing.draft}
                      onDraft={setDraft}
                      onCommit={() => void commitEdit((d) => updateBook(book.id, { title: d }))}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <div className="min-w-0">
                      <span className="block text-lg leading-tight font-semibold">
                        {book.title}
                      </span>
                      {book.author && (
                        <span className="block text-sm text-fg-soft">{book.author}</span>
                      )}
                      {progress.total > 0 && (
                        <span className="block text-sm text-fg-soft">
                          {progress.done} de {progress.total}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <StatusPill status={status} />
                {confirmRemove === `b:${book.id}` ? (
                  <ConfirmRemove
                    message={removeBookMessage(book)}
                    onConfirm={() => {
                      setConfirmRemove(null);
                      void run(() => deleteBook(book.id));
                    }}
                    onCancel={() => setConfirmRemove(null)}
                  />
                ) : (
                  <div className="flex items-center">
                    <IconBtn icon="edit" title="Renomear livro" onClick={() => startEdit(`b:${book.id}`, book.title)} />
                    <IconBtn icon="up" title="Mover para cima" onClick={() => void run(() => moveBook(book.id, "up"))} />
                    <IconBtn icon="down" title="Mover para baixo" onClick={() => void run(() => moveBook(book.id, "down"))} />
                    <IconBtn icon="trash" title="Remover livro" onClick={() => setConfirmRemove(`b:${book.id}`)} />
                  </div>
                )}
              </div>

              {isOpen && (
                <div className="flex flex-col gap-3 border-t border-rule pt-3">
                  {/* Capítulos */}
                  {chapters.length === 0 ? (
                    <span className="pl-11 text-fg-soft">Sem capítulos ainda.</span>
                  ) : (
                    chapters.map((ch) => {
                      const exercises = exercisesByChapter.get(ch.id) ?? [];
                      const chOpen = expandedChapters.has(ch.id);
                      const derived = chapterStatus(ch);
                      const editingCh = editing?.key === `c:${ch.id}`;
                      return (
                        <div key={ch.id} className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <div className="flex min-w-60 flex-1 items-center gap-2">
                              <ExpandBtn
                                open={chOpen}
                                label={`${chOpen ? "Recolher" : "Expandir"} capítulo ${ch.title}`}
                                onClick={() => setExpandedChapters(toggle(expandedChapters, ch.id))}
                              />
                              {editingCh ? (
                                <RenameField
                                  draft={editing.draft}
                                  onDraft={setDraft}
                                  onCommit={() => void commitEdit((d) => renameChapter(ch.id, d))}
                                  onCancel={() => setEditing(null)}
                                />
                              ) : (
                                <span className="font-bold">{ch.title}</span>
                              )}
                            </div>
                            {/* Com exercícios: status derivado read-only; sem: own_status clicável */}
                            {exercises.length > 0 ? (
                              <StatusPill status={derived} />
                            ) : (
                              <StatusPill
                                status={ch.ownStatus ?? "nao_iniciado"}
                                onClick={() =>
                                  void run(() =>
                                    setChapterOwnStatus(ch.id, STATUS_CYCLE[ch.ownStatus ?? "nao_iniciado"])
                                  )
                                }
                              />
                            )}
                            {confirmRemove === `c:${ch.id}` ? (
                              <ConfirmRemove
                                message={`Remover "${ch.title}" e ${plural(exercises.length, "exercício", "exercícios")}?`}
                                onConfirm={() => {
                                  setConfirmRemove(null);
                                  void run(() => removeChapter(ch.id));
                                }}
                                onCancel={() => setConfirmRemove(null)}
                              />
                            ) : (
                              <div className="flex items-center">
                                <IconBtn icon="edit" title="Renomear capítulo" onClick={() => startEdit(`c:${ch.id}`, ch.title)} />
                                <IconBtn icon="up" title="Mover para cima" onClick={() => void run(() => moveChapter(ch.id, "up"))} />
                                <IconBtn icon="down" title="Mover para baixo" onClick={() => void run(() => moveChapter(ch.id, "down"))} />
                                <IconBtn
                                  icon="trash"
                                  title="Remover capítulo"
                                  onClick={() => {
                                    // Capítulo vazio não perde nada além do título: remove direto.
                                    if (exercises.length > 0) setConfirmRemove(`c:${ch.id}`);
                                    else void run(() => removeChapter(ch.id));
                                  }}
                                />
                              </div>
                            )}
                          </div>

                          {chOpen && (
                            <div className="flex flex-col gap-1 pl-11">
                              {exercises.map((ex) => {
                                const editingEx = editing?.key === `e:${ex.id}`;
                                return (
                                  <div key={ex.id} className="flex flex-wrap items-center gap-x-3">
                                    <div className="flex min-w-48 flex-1 items-center">
                                      {editingEx ? (
                                        <RenameField
                                          draft={editing.draft}
                                          onDraft={setDraft}
                                          onCommit={() => void commitEdit((d) => renameExercise(ex.id, d))}
                                          onCancel={() => setEditing(null)}
                                        />
                                      ) : (
                                        <span>{ex.label}</span>
                                      )}
                                    </div>
                                    <StatusPill
                                      status={ex.status}
                                      onClick={() => void run(() => setExerciseStatus(ex.id, STATUS_CYCLE[ex.status]))}
                                    />
                                    <div className="flex items-center">
                                      <IconBtn icon="edit" title="Renomear exercício" onClick={() => startEdit(`e:${ex.id}`, ex.label)} />
                                      <IconBtn icon="up" title="Mover para cima" onClick={() => void run(() => moveExercise(ex.id, "up"))} />
                                      <IconBtn icon="down" title="Mover para baixo" onClick={() => void run(() => moveExercise(ex.id, "down"))} />
                                      <IconBtn icon="trash" title="Remover exercício" onClick={() => void run(() => removeExercise(ex.id))} />
                                    </div>
                                  </div>
                                );
                              })}
                              <div className="flex items-center gap-2 pt-1">
                                <input
                                  value={exerciseDraft[ch.id] ?? ""}
                                  onChange={(e) => setExerciseDraft({ ...exerciseDraft, [ch.id]: e.target.value })}
                                  placeholder="Novo exercício"
                                  aria-label="Novo exercício"
                                  className="field max-w-80 min-w-0 flex-1"
                                />
                                <Button
                                  title="Adicionar exercício"
                                  onClick={() => {
                                    const label = exerciseDraft[ch.id] ?? "";
                                    if (!label.trim()) return;
                                    void run(() => addExercise(ch.id, label)).then((ok) => {
                                      if (ok) setExerciseDraft({ ...exerciseDraft, [ch.id]: "" });
                                    });
                                  }}
                                >
                                  + Exercício
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}

                  {/* Ações do livro */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-rule pt-3">
                    <input
                      value={chapterDraft[book.id] ?? ""}
                      onChange={(e) => setChapterDraft({ ...chapterDraft, [book.id]: e.target.value })}
                      placeholder="Novo capítulo"
                      aria-label="Novo capítulo"
                      className="field max-w-80 min-w-0 flex-1"
                    />
                    <Button
                      title="Adicionar capítulo"
                      onClick={() => {
                        const title = chapterDraft[book.id] ?? "";
                        if (!title.trim()) return;
                        void run(() => addChapter(book.id, title)).then((ok) => {
                          if (ok) setChapterDraft({ ...chapterDraft, [book.id]: "" });
                        });
                      }}
                    >
                      + Capítulo
                    </Button>
                    <Button
                      look="bare"
                      title="Colar sumário para importar"
                      aria-expanded={importOpen.has(book.id)}
                      onClick={() => setImportOpen(toggle(importOpen, book.id))}
                    >
                      {importOpen.has(book.id) ? "Fechar importação" : "Importar sumário"}
                    </Button>
                  </div>

                  {/* Importação (textarea + preview) */}
                  {importOpen.has(book.id) && (
                    <div className="flex flex-col gap-2">
                      <textarea
                        value={importText[book.id] ?? ""}
                        onChange={(e) => setImportText({ ...importText, [book.id]: e.target.value })}
                        rows={6}
                        aria-label="Sumário para importar"
                        placeholder={"Cole o sumário aqui.\nEx.:\nCapítulo 1 — Fundamentos\n    Postura\n    Afinação"}
                        className="field resize-y whitespace-pre"
                      />
                      {preview ? (
                        <div className="flex flex-wrap items-center gap-3">
                          <span>
                            {preview.chapters} capítulo{preview.chapters === 1 ? "" : "s"},{" "}
                            {preview.exercises} exercício{preview.exercises === 1 ? "" : "s"} detectados
                          </span>
                          <Button
                            look="solid"
                            onClick={() => {
                              void run(() => importSyllabus(book.id, preview.parsed)).then((ok) => {
                                if (!ok) return;
                                setImportText({ ...importText, [book.id]: "" });
                                setImportOpen(toggle(importOpen, book.id));
                                setExpandedBooks(new Set(expandedBooks).add(book.id));
                              });
                            }}
                          >
                            Importar
                          </Button>
                        </div>
                      ) : (
                        <span className="text-sm text-fg-soft">
                          Cole um sumário para ver o que será importado.
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
