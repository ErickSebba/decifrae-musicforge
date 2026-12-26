import { useSyncExternalStore } from "react";
import { clearDbFailure, getDbFailure, subscribeDbFailure } from "../db/failure";

/**
 * Aviso global de falha do banco. Falha de LEITURA oferece recarregar a tela; na de ESCRITA
 * não, porque recarregar descartaria o que está digitado — o usuário repete a ação.
 */
export function DbFailureNotice({ onReload }: { onReload: () => void }) {
  const failure = useSyncExternalStore(subscribeDbFailure, getDbFailure);
  if (!failure) return null;

  const buttonStyle = {
    color: "var(--color-text-primary)",
    border: "1px solid var(--color-border)",
  } as const;

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-lg p-3 mb-6 text-sm"
      style={{
        background: "var(--color-bg-card)",
        color: "var(--color-text-primary)",
        border: "1px solid var(--color-accent-pink)",
      }}
    >
      <span className="flex-1">{failure.message}</span>
      {failure.operation === "read" && (
        <button
          onClick={() => {
            clearDbFailure();
            onReload();
          }}
          className="px-3 py-1 rounded-md"
          style={buttonStyle}
        >
          Tentar de novo
        </button>
      )}
      <button onClick={clearDbFailure} className="px-3 py-1 rounded-md" style={buttonStyle}>
        Fechar aviso
      </button>
    </div>
  );
}
