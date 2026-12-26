# Log das etapas

O que foi feito em cada etapa, da mais nova para a mais antiga. Começa em 2026-12-26, com o fluxo
contínuo; antes disso, veja os commits.

## 1c. Notas do acorde no braço e troca de tom (2026-12-26)
- **Feito:** modo "Estudar" na música: cifra no tom escolhido, acorde anterior e próximo, braço com
  a função de cada nota (T, 3, ♭7...) ou o nome dela. Em acorde com barra, o destaque é o baixo.
- **Escolhas:** o texto da cifra nunca muda; guarda-se só a distância em semitons. Com capotraste, a
  música já abre no tom que soa. A tablatura fica no tom escrito, com aviso.
- **Banco:** migração 3 acrescenta `songs.transpose`, sem mexer no que existe.
- **Verificação:** pendente (testes G).

## 1b-2. Telas de Músicas (2026-12-26)
- **Feito:** lista, colagem e conferência da cifra: correção de acorde, duração por acorde e por
  seção, compasso, BPM, leitura do "9", edição do texto, exclusão com confirmação.
- **Ferramentas:** `npm run app:teste`, `scripts/teste-app/` e o agente verificador.
- **1ª verificação (outro chat):** 38 de 39 testes. Não aprovada.
- **Corrigido:** texto em edição ou colado que se perdia; linha com "N.C." e parecidos que perdia
  os acordes; duas barras de rolagem; música duplicada com o banco lento; palavra longa que
  estourava a tela; aviso de falha que ficava depois de salvar; contador do Cronometrado adiantado.
