# Log das etapas

O que foi feito em cada etapa, da mais nova para a mais antiga. Começa em 2026-12-26, com o fluxo
contínuo; antes disso, veja os commits.

## 2. Base que toca (2026-12-26)
- **Feito:** 2a, sons de acorde, baixo e bateria; 2b, contagem, andamento, trecho e repetição, em
  4/4, 3/4 e 6/8; 2c, bateria simples por compasso. O acorde que soa acende na cifra e no braço.
- **Escolhas:** o andamento do estudo não muda o da música. Em 6/8 o BPM conta a semínima
  pontuada. Acorde não entendido fica em silêncio, com a bateria.
- **Medido em Chrome, fora do tempo real:** pico de 0,57 (o limite é 1), sem saltos bruscos.
- **Defeito antigo corrigido:** o metrônomo e as notas podiam dar um estalo no ataque.
- **Verificação:** pendente (testes H).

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
- **2ª verificação (agente):** 27 de 30. As correções acima passaram.
- **Corrigido:** a pauta ficava em branco na versão compilada (o worker do AlphaTab não ia junto; o
  instalador teria o mesmo defeito); acorde com "bis", "2 vezes" ou ponto virava letra; "(Bis)"
  virava acorde; "E  A  VIDA" virava acorde; aviso de falha que continuava depois de sair da tela e
  salvar; `npm run app:teste` não abria.
