import { useSyncExternalStore } from "react";
import { clearDbFailure, getDbFailure, subscribeDbFailure } from "../db/failure";
import { Button } from "./ui";

/**
 * Aviso global de falha do banco. Falha de LEITURA oferece recarregar a tela; na de ESCRITA
 * não, porque recarregar descartaria o que está digitado — o usuário repete a ação.
 */
export function DbFailureNotice({ onReload }: { onReload: () => void }) {
  const failure = useSyncExternalStore(subscribeDbFailure, getDbFailure);
  if (!failure) return null;

  return (
    <div role="alert" className="panel m-3 flex shrink-0 flex-wrap items-center gap-3 px-5 py-3">
      <span className="min-w-60 flex-1 font-bold text-bad">{failure.message}</span>
      {failure.operation === "read" && (
        <Button
          look="solid"
          onClick={() => {
            clearDbFailure();
            onReload();
          }}
        >
          Tentar de novo
        </Button>
      )}
      <Button onClick={clearDbFailure}>Fechar aviso</Button>
    </div>
  );
}
