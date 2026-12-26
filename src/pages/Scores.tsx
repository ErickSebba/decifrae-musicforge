/** Módulo 4 — Partituras. Ainda sem função: a tela diz o que virá, sem simular nada. */
export function Scores() {
  return (
    <div className="page">
      <h2 className="text-2xl font-bold">Partituras</h2>
      <div className="panel flex flex-col gap-6 px-8 py-8">
        {/* Pauta vazia: o lugar existe, a música ainda não. */}
        <div aria-hidden className="flex flex-col gap-4 border-x-2 border-edge">
          {Array.from({ length: 5 }, (_, i) => (
            <span key={i} className="h-0.5 bg-edge" />
          ))}
        </div>
        <p className="text-xl font-semibold">Em construção</p>
        <p className="max-w-prose">
          Aqui vai ficar a sua biblioteca de tablaturas: importar, criar e organizar músicas, com
          reprodução e estudo trecho a trecho.
        </p>
      </div>
    </div>
  );
}
