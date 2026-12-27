# Log das etapas

O que foi feito em cada etapa, da mais nova para a mais antiga. Começa em 2026-12-26, com o fluxo
contínuo; antes disso, veja os commits.

## Toques do Tap e do Ditado (2026-12-27)
- ESPAÇO segurado conta um toque só.
- Toques, cursor e fim da rodada seguem o som que já saiu na caixa: fone sem fio não atrasa mais os
  acertos. Depende de o sistema informar o atraso do aparelho.
- **Um único toque por nota** (decisão do usuário): a vez da nota vai de meio caminho da anterior até
  meio caminho da seguinte. Com dois toques, ela não vale. Bater sem parar não passa mais.
- Nenhum progresso salvo mudou.
- **Verificação (agente):** 16 de 16, com o atraso do fone simulado. Aprovada.
- **Limite:** em notas muito rápidas (semicolcheias a 120 BPM), quem atrasa mais que meio caminho cai na
  vez da nota seguinte.

## 8. Leitura completa (2026-12-26)
**Plano**
- **8a:** Livre e Cronometrado ganham região do braço, corda e acidentes. Responde-se pelo nome
  (letra com ♭, ♮ ou ♯) ou no braço, na altura certa.
- **8b:** ligadura (nível 9) e síncope (nível 10) no Tap e no Ditado. A nota ligada não pede toque.
- **8c:** 6/8 no Tap (nível 11), com o BPM na semínima pontuada, como na base. O editor de frases
  ganha compasso; nota que passa da barra sai ligada.
- **8d:** semicolcheia, colcheia pontuada, pausa de semicolcheia e tercina, uma por nível (12 a 16).
  As figuras entram no editor de frases e na linha das músicas.

**Escolhas**
- No nome, vale o que está escrito: F# e Gb são respostas diferentes. No braço, vale a altura.
- Tercina começa em um tempo e só aceita outra tercina até fechar o grupo.
- "Ligar à anterior" na linha e nas frases. Trocar a altura leva as ligadas junto.
- O "♩ = 80" saiu de cima das pautas: a tela já mostra o BPM, e em 6/8 os dois números não batiam.
- No Ditado, cada nota agora soa pelo tempo escrito; antes todas duravam 0,3 s.
- O mapa ganhou "Compasso 6/8" e "Semicolcheias e tercinas", e a síncope ganhou exercícios.
- **Banco:** nada mudou.
- **1ª verificação (agente):** 65 de 67. Não aprovada.
- **Corrigido:** acidente escolhido continuava valendo depois de voltar a "Só naturais"; nome cortado
  em "Mais figuras"; mudar a duração desfazia a ligadura nas frases; primeira nota um pouco
  adiantada era descartada no Tap e no Ditado; nota longa do improviso era cortada ao virar linha.
- **2ª verificação (agente):** 16 de 16. Aprovada.
- **Limite:** apagar ou mover notas no meio de uma tercina deixa o grupo incompleto na pauta.

## 7. Improviso (2026-12-26)
**Plano**
- **7a:** níveis 8 (cerco), 9 (começar na 3ª ou na 5ª) e 10 (marcos próximos) na leitura da linha;
  sugestão e levada com cerco; preencher a seção com a 3ª, a 5ª ou os marcos.
- **7b:** nível 11 (frase: um ritmo que volta e uma pausa) e desafios opcionais com limites.
- **7c:** modo "Improviso" na música: tocar no braço (mouse) ou no teclado do computador sobre a
  base, gravar as notas, ouvir de volta e ler o que foi tocado, com o atraso de cada nota. O
  improviso fica guardado e uma volta pode virar versão da linha.

**Feito**
- **7a:** níveis 8, 9 e 10. No banco de levadas entrou "Tríade com cerco"; na seção vazia, dá para
  começar com a 3ª, a 5ª ou marcos próximos. Quem começa o acorde na 3ª ou na 5ª prepara essa nota.
- **7b:** nível 11 e 6 desafios, na linha escrita e no improviso.
- **7c:** modo Improviso, com 1, 2 ou 4 voltas. A base da gravação não tem baixo.
- **Escolhas:** guarda-se a nota e o instante, não o áudio. O improviso leva os acordes da hora, então
  editar a cifra não o estraga. O instante desconta o atraso da saída de som.
- **Banco:** tabela nova `song_takes`; nada do que existe muda.
- **1ª verificação (agente):** 72 de 73. Não aprovada.
- **Corrigido:** ouvindo, a tela voltava ao cursor depois de o usuário rolar pela barra ou pelo
  teclado; volta sem nota virava linha vazia; anel aceso durante a pausa; improviso que o banco não
  gravou agora avisa e deixa tentar de novo; desafio repetia a mesma frase.
- **2ª verificação (agente):** 8 de 9. Em "Ambas", a rolagem atrasava um compasso.
- **Corrigido:** a tela segue a posição do destaque, e não a conta do compasso.
- **3ª verificação (agente):** 3 de 3. Aprovada.

## 6. Estudo guiado (2026-12-26)
**Plano**
- **6a:** Cronometrado (rodada de 10 notas) e Ditado entram no Progresso; BPM no Ditado.
- **6b:** mapa de teoria: 31 tópicos com pré-requisitos, texto curto e exercícios. O resultado de um
  exercício atualiza o tópico; o usuário também pode marcar à mão.
- **6c:** Teoria e Escalas ganha posições no braço, com dedo, grau ou nota, e sequências.
- **6d:** exercícios respondidos no braço, para quase todos os tópicos do mapa; acordes do tom,
  com sétima, mostrados sobre a escala.
- **6e:** sessão guiada de 20 minutos em 4 blocos, e BPM sugerido ao registrar no Diário.

**6a, feito**
- Só a primeira reprodução de cada ritmo do Ditado conta: depois a partitura já apareceu.
- O formato contínuo do Cronometrado mede sequência, não acerto, e fica fora do Progresso.
- Corrigido antes de aparecer: dispensar a sugestão de um nível do Tap dispensaria também a do
  Ditado, porque os dois usam o mesmo id.

**6b a 6e, feito**
- **Mapa:** 31 tópicos em 4 voltas. Passou em todos os exercícios do tópico: praticado. 90% em todos
  e 3 tentativas em cada um: dominado. A ordem é sugestão; nada fica trancado. "Ligadura e síncope",
  "Marcos e condução" e "Motivo, resposta e pausa" ainda não têm exercício: marcam-se à mão.
- **Exercícios no braço:** 25. Erro ou "Mostrar" faz a pergunta não contar, mas ela continua até o
  fim. Só a rodada completa entra no Progresso.
- **Teoria:** posições de uma oitava com dedo, grau ou nota; 5 sequências; BPM ajustável; acorde do
  tom sobre a escala; campo harmônico com sétimas.
- **Sessão guiada:** 4 blocos de 5 minutos. O bloco não troca sozinho, para não cortar o exercício.
- **Diário:** nota 4 ou 5 sobe 4 BPM, 1 ou 2 desce 4, até o alvo.
- **Banco:** a migração 5 preenche o mapa uma vez com o que já foi praticado. Os 26 textos novos
  entram na Central como não revisados, sem mexer nos 12 antigos.
- **1ª verificação (agente):** 37 de 39. Não aprovada.
- **Corrigido:** os exercícios aceitavam a nota certa na direção errada (uma 5ª para baixo valia como
  5ª para cima); o mapa abria nível trancado do Tap; a mensagem ao repetir a mesma altura não dizia
  para mudar de oitava; dois botões "Encerrar" ao mesmo tempo; jônio e eólio sem campo harmônico.
- **2ª verificação (agente):** 12 de 13. Não aprovada.
- **Corrigido:** "Mostrar" não marcava nada quando o lugar certo já estava aceso por outra nota.
- **3ª verificação (agente):** 4 de 4. Aprovada.

## 5. Ouvido em contexto (2026-12-26)
- **5a:** módulo "Ouvido". Graus sobre a tônica sustentada, respondidos no braço, em 5 conjuntos.
- **5b:** intervalos subindo, descendo ou os dois. No erro toca a certa, a escolhida e a certa.
- **5c:** quatro acordes seguidos de uma música salva, no tom escolhido, com um escondido.
- **5d:** 20 perguntas (8 nas progressões). O que foi trocado fica guardado; a sessão seguinte
  começa pelas duas maiores confusões, e o item errado volta umas 3 perguntas depois.
- **Escolhas:** a tônica muda a cada 5 perguntas. Trocar 3 por 5 e 5 por 3 contam juntas. Acertar
  diminui o peso, mas não o do que foi errado na mesma sessão. Sessão encerrada antes do fim não
  entra no Progresso. A aprovação é com 80%.
- **Banco:** tabela nova `ear_confusions`.
- **Verificação (agente):** 16 de 16. Aprovada.
- **Ajustado depois:** "um trítono"; item errado não cai mais na pergunta seguinte.

## 4. Levada e tríade (2026-12-26)
- **4a:** semínima pontuada e pausa de colcheia no Tap (níveis 7 e 8), no Ditado, no editor de
  frases e na linha. O gerador não cria mais nota longa no contratempo: isso é síncope, da etapa 8.
- **4b:** 7 levadas em 4/4, 3 em 3/4 e 2 em 6/8, todas nossas; versões por seção; "Travar ritmo" e
  "Travar notas".
- **4c:** nível 7, tríade com aproximação.
- **Escolhas:** a levada vale para a seção inteira; troca de acorde no meio de uma figura corta a
  figura. Trocar uma nota mantém a duração dela.
- **Defeito antigo corrigido:** um acorde de D# (3ª = F##) quebrava a tela de Estudar.
- **Verificação (agente):** 11 de 13. Não aprovada.
- **Corrigido:** partitura em branco nos tons de D# e G# maiores; níveis 7 e 8 que às vezes saíam sem
  a figura que ensinam; trava que ficava presa em seção vazia.
- **Reverificação (agente):** as três passaram. Aprovada.
- **Limite:** em D# e G# maiores a partitura escreve com bemóis (Eb, Ab), e a grade com sustenidos.

## 3. Linha simples (2026-12-26)
- **3a:** modo "Linha" na música: escreve pelo braço, compasso a compasso, em partitura, tablatura
  ou ambas. Salva com a música, por seção. Dá para começar pela tônica ou copiar de seção igual.
- **3b e 3c:** função de cada nota, aproximações, níveis 1 a 6, o que falta em cada nível e
  sugestões para o próximo acorde. O texto descreve; não há nota de certo ou errado.
- **3d:** gravação do computador tocada junto, com velocidade e trecho repetido.
- **Escolhas:** mexer em uma nota só afeta o compasso dela. O ritmo de cada nível é sugestão, não
  exigência. Linha escrita em um tom acompanha a troca de tom. A gravação fica só neste computador,
  uma por música, e é independente da base (acertar as duas é da etapa 10).
- **Banco:** migração 4 acrescenta `songs.lines`, sem mexer no que existe.
- **Verificação (agente):** 14 de 16 na linha e 8 de 8 na gravação. Não aprovada.
- **Corrigido:** inverter seções no texto trocava as linhas de lugar; linha de 4/4 estourava em 3/4 e
  6/8; "Desfazer" mexia em outra seção sem mostrar; arquivo que não é áudio apagava a gravação
  boa; tocando em 800×600, a tela voltava para a grade. A linha de seção apagada já volta desde a
  etapa 4.
- **Reverificação (agente):** as 7 passaram. Aprovada.

## 2. Base que toca (2026-12-26)
- **Feito:** 2a, sons de acorde, baixo e bateria; 2b, contagem, andamento, trecho e repetição, em
  4/4, 3/4 e 6/8; 2c, bateria simples por compasso. O acorde que soa acende na cifra e no braço.
- **Escolhas:** o andamento do estudo não muda o da música. Em 6/8 o BPM conta a semínima
  pontuada. Acorde não entendido fica em silêncio, com a bateria.
- **Medido em Chrome, fora do tempo real:** pico de 0,57 (o limite é 1), sem saltos bruscos.
- **Defeito antigo corrigido:** o metrônomo e as notas podiam dar um estalo no ataque.
- **Verificação (agente):** 12 de 12. Aprovada.

## 1c. Notas do acorde no braço e troca de tom (2026-12-26)
- **Feito:** modo "Estudar" na música: cifra no tom escolhido, acorde anterior e próximo, braço com
  a função de cada nota (T, 3, ♭7...) ou o nome dela. Em acorde com barra, o destaque é o baixo.
- **Escolhas:** o texto da cifra nunca muda; guarda-se só a distância em semitons. Com capotraste, a
  música já abre no tom que soa. A tablatura fica no tom escrito, com aviso.
- **Banco:** migração 3 acrescenta `songs.transpose`, sem mexer no que existe.
- **Verificação (agente):** 12 de 12. Aprovada.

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
