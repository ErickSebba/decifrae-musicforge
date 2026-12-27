# Testes no app

Roteiro para verificar o app Tauri aberto, do jeito que o usuário usa. Quem executa é um agente
separado, que não conhece a conversa de quem programou. Os testes unitários (`npm test`) cobrem a lógica; aqui se confere o
que só aparece com tudo junto: janela, SQLite, áudio agendado, mouse, teclado e aparência.

## Regra ao fechar cada etapa

1. Criar os testes unitários do que foi feito e deixar a suíte inteira passando.
2. Acrescentar aqui os testes da etapa e apontar os antigos que ela pode ter afetado.
3. Chamar o agente verificador com a etapa e os testes a rodar. Ele testa e relata; não corrige.
4. Corrigir as falhas, com teste unitário para cada defeito que puder ter um, e verificar de novo
   o que falhou.
5. Aprovada a etapa, fazer o commit e registrar em [LOG-DAS-ETAPAS.md](LOG-DAS-ETAPAS.md).
6. O que o agente não pode julgar vai para [CONFERIR-DEPOIS.md](CONFERIR-DEPOIS.md), para o usuário.

## Preparar

Só no Windows, na raiz do projeto, com `npm install` já feito.

| Comando | O que faz |
|---|---|
| `npm run app:teste` | Abre com uma **cópia** do banco real |
| `npm run app:teste -- --vazio` | Abre com banco novo, como na primeira vez |
| `npm run app:teste -- --manter` | Reabre com o banco do teste anterior |
| `npm run app:teste -- --limpar` | Apaga as pastas de teste |
| `node scripts/teste-app/travar-banco.mjs 15` | Prende o banco de teste por 15 s |

- Os três primeiros ficam em execução até a janela fechar: rode em segundo plano.
- O app de teste usa a pasta `com.decifrae.musicforge.teste`. O banco real só é lido, para a
  cópia. Ao fechar, o comando diz "Banco real intacto."
- O app aberto é uma versão congelada do código: mudanças feitas depois não aparecem nele.
  `--manter` reabre a mesma versão; os outros modos compilam de novo.
- A porta 1420 precisa estar livre. Se já houver um processo nela que você não abriu, pergunte
  ao usuário antes de encerrar.
- Para controlar o app, escreva um roteiro Node **fora do repositório** com
  [controle.mjs](../scripts/teste-app/controle.mjs). Os comandos estão explicados no arquivo.
- A cifra dos testes é [cifra.txt](../scripts/teste-app/cifra.txt), inventada para isso.
- Chame `app.quit()` no fim. No fim de tudo, rode `--limpar`.

## Como julgar

- **Passou:** o resultado esperado apareceu na tela ou no banco. Olhe também a captura.
- **Falhou:** apareceu outra coisa. Repita uma vez para separar defeito do app de erro no roteiro.
- **Não testado:** não deu para executar. Diga o motivo; nunca conte como passou.
- Em toda tela: `app.errors` sem erro, `app.overflows()` falso, nada cortado ou sobreposto. O
  aviso do AlphaTab "container was invisible while autosizing" é conhecido, e
  "database is locked" é esperado só nos testes que prendem o banco (A4 e F17).
- Som bonito, sensação de tempo e gosto visual são do usuário: não julgue, só anote.

## Testes

### A. Geral
| ID | Fazer | Esperado |
|---|---|---|
| A1 | Abrir com `--vazio` e passar pelos seis módulos | Todos abrem; nenhum número inventado; listas vazias explicam o que fazer |
| A2 | Abrir com a cópia do banco e passar pelos seis módulos | Os registros do usuário aparecem |
| A3 | Repetir A2 com a janela em 1366×768 | Nada estoura; a navegação mostra ícone e nome lado a lado |
| A4 | Em Diário de Prática, prender o banco e cadastrar um exercício | Aviso "Não foi possível salvar"; o texto digitado continua no formulário |
| A5 | Esperar soltar o banco e cadastrar de novo | Grava uma vez só |

### B. Início
| ID | Fazer | Esperado |
|---|---|---|
| B1 | Com a cópia do banco, comparar "Sua semana" com as datas do Diário e de Progresso | Dias, minutos e tentativas só dos últimos 7 dias |
| B2 | Terminar um nível do Tap e voltar ao Início | Tentativas da semana sobem 1; hoje aparece como praticado |
| B3 | Clicar no botão principal e em cada atalho | Cada um abre a tela que promete |

### C. Leitura e Ritmo
| ID | Fazer | Esperado |
|---|---|---|
| C1 | Tap, nível 1: tocar todas as notas com ESPAÇO no tempo certo | Cerca de 100%, "Passou!", e o resultado aparece no nível |
| C2 | Tap: iniciar e não tocar nada | 0%, todas "sem toque", não passa |
| C3 | Tap: iniciar e clicar em Parar no meio | Para na hora; nada é gravado |
| C4 | Cronometrado: responder uma certa e uma errada | Retorno correto nas duas; a certa é mostrada no erro |
| C5 | Ditado: ouvir e repetir com ESPAÇO | A pauta não aparece antes da resposta; o resultado aparece no fim |
| C6 | Trocar entre clave de Fá e de Sol | A pauta muda; a nota pedida continua coerente |

### D. Teoria e Escalas
| ID | Fazer | Esperado |
|---|---|---|
| D1 | Tocar a escala em "Ambas" | Cursor, nome da nota e braço mudam juntos até o fim |
| D2 | Clicar em uma nota do braço | Nome, função, corda e casa certos |
| D3 | Trocar tônica e tipo de escala durante a reprodução | Para e mostra a escala nova |

### E. Diário e Progresso
| ID | Fazer | Esperado |
|---|---|---|
| E1 | Cadastrar exercício, registrar sessão com BPM, minutos e nota | Aparece na tabela e nos números do exercício |
| E2 | Excluir a sessão: primeiro "Não", depois "Sim" | Só some no "Sim" |
| E3 | Na Trilha, criar um livro e pedir para remover | Pede confirmação antes |
| E4 | Fechar e reabrir com `--manter` | Tudo o que foi criado continua lá |

### F. Músicas (etapa 1b-2)
Antes: menu Músicas, "Colar cifra", colar `cifra.txt`, "Ler cifra".

| ID | Fazer | Esperado |
|---|---|---|
| F1 | Olhar o resultado da colagem | "Rua de Teste", "Banda Inventada", tom G; 19 acordes; seções Intro, Tab - Intro, Primeira Parte, Refrão e Final; nenhum "_" na letra |
| F2 | Conferir `D9 ( D4 D )` na Primeira Parte | D9 com 2 tempos; D4 e D entre parênteses, com 1 cada |
| F3 | Abrir "Tablatura de violão" | Começa fechada; aberta, G e D9 ficam sobre as colunas certas |
| F4 | Clicar em "1 acorde não entendido", trocar `C7x` por `C7` | A tela vai até ele; depois da troca o botão some |
| F5 | Escolher Em7 e trocar por `xyz` | "Acorde não reconhecido"; a cifra não muda |
| F6 | Mudar Em7 para 2 tempos, depois "Usar sugestão" | 3,5 compassos e aviso de seção que não fecha; depois volta a 4 e o aviso some |
| F7 | Em Intro, "Cada acorde": 2 compassos | Intro passa a 8 compassos; as outras não mudam |
| F8 | Trocar para 3/4 e para 6/8 | O que não foi ajustado passa a 3 tempos ou 6 colcheias; volta em 4/4 |
| F9 | Escolher D9 e alternar "Só a nona" e "Nona e sétima" | Notas D F# A E; depois D F# A C E |
| F10 | "Editar texto", pôr um acorde novo na Intro, "Aplicar texto" | O novo entra; as durações ajustadas dos outros continuam |
| F11 | Pôr BPM 72, salvar, voltar, fechar o app, reabrir com `--manter` | A música reabre em Estudar; em Conferir estão a correção, as durações e o BPM |
| F12 | Mudar o título e "Voltar à lista" | Pergunta antes de descartar; "Continuar aqui" mantém tudo |
| F13 | Colar uma cifra, ir a outro módulo sem salvar e voltar | O rascunho continua aberto |
| F14 | Salvar sem título; depois com BPM 5 | Cada erro diz o motivo e nada é gravado |
| F15 | Colar um texto sem acordes | Diz que não encontrou acordes; o texto continua no campo |
| F16 | Excluir: primeiro "Não", depois "Sim, excluir" | Só some no "Sim" |
| F17 | Prender o banco e salvar | Aviso de falha; a música continua na tela como "Não salva"; salvar depois funciona, sem duplicar |
| F18 | Colar cada arquivo de `docs/Cifras/`, se a pasta existir | Nenhum acorde perdido nem trocado. Não copie letra ou cifra para o relatório |
| F19 | Mudar o texto em "Editar texto" sem aplicar; ir a outro módulo e voltar; depois "Voltar à lista" | O texto continua; a tela diz "Texto não aplicado"; sair pergunta antes |
| F20 | Colar uma cifra, não ler, ir a outro módulo e voltar | O texto colado continua no campo |
| F21 | Colar `G  N.C.  D  H7  (riff)  C` sobre uma linha de letra | G, D e C são acordes; H7 fica para corrigir; N.C. e riff aparecem no fim da linha |
| F22 | Prender o banco por 3 s, salvar música nova, ir ao Início, voltar e salvar de novo | Uma música só |
| F23 | Título de 300 letras sem espaço | Quebra em linhas; nada rola para o lado nem cobre botões, também na lista |
| F24 | Colar, uma por vez, `G  bis`, `G  D  (2 vezes)`, `G  D  (Bis)`, `G  D.` e `E  A  VIDA` sob `[Verso]` | Só os acordes de verdade, sem nenhum "não entendido"; a última é letra |
| F25 | Prender o banco, salvar, ir ao Início, voltar e salvar de novo | O aviso de falha some |
| A6 | Rolar até o fim em Diário, Progresso e Músicas | Uma barra de rolagem só; o menu não se move |

### G. Estudar uma música (etapa 1c)
Antes: ter `cifra.txt` salva. Música salva abre em "Estudar"; "Conferir" mostra a tela da parte F.

| ID | Fazer | Esperado |
|---|---|---|
| G1 | Abrir a música e clicar em Em7 | No braço: E = T, G = ♭3, B = 5, D = ♭7 em todas as casas; nada escrito nas outras |
| G2 | Clicar em D9 | F# só com contorno, e o texto diz que pode faltar |
| G3 | Clicar em G/B | O destaque mais forte está no B, não no G |
| G4 | Trocar "Função" por "Nota" | Os mesmos pontos mostram E, G, B, D |
| G5 | Clicar em uma casa do braço | Nenhum erro; o acorde escolhido não muda |
| G6 | "Próximo acorde" do primeiro ao último | A página acompanha e o acorde escolhido nunca fica atrás da barra |
| G7 | Subir 2 meios tons | "Tocar em A"; G vira A, D9 vira E9, G/B vira A/C#; a tablatura não muda e há um aviso |
| G8 | Salvar, fechar, reabrir com `--manter` | Continua em A; em Conferir, a cifra está como foi escrita, em G |
| G9 | "Voltar ao tom da cifra" | Todos os acordes iguais aos originais |
| G10 | Colar `Tom: A (forma dos acordes no tom de G)`, `Capotraste na 2ª casa`, `G  D  Em` (uma por linha) e abrir Estudar | Já aparece em A, com A, E e F#m |
| G11 | Atualizar o banco: abrir com a cópia do banco real | Nada do usuário se perde; Músicas funciona |
| G12 | Olhar em 800×600 e 1366×768 | O braço inteiro aparece e sobra espaço para ler a cifra |

### H. Tocar a base (etapa 2)
Antes: `cifra.txt` aberta em Estudar. O áudio só dá para conferir pelo que a tela mostra; não julgue o som.

| ID | Fazer | Esperado |
|---|---|---|
| H1 | "Tocar base" com 80 BPM | Botão conta de 1 a 4, depois os acordes acendem na ordem, um a cada 3 s, com o braço junto |
| H2 | Medir 8 trocas de acorde pelo relógio | Cada uma no tempo da duração dela; sem atraso acumulado |
| H3 | Escolher um acorde no meio e tocar | Começa nele, depois da contagem |
| H4 | Trecho = Refrão, com Repetir ligado | Depois do último acorde do Refrão volta ao primeiro, sem parar |
| H5 | Desligar Repetir enquanto toca | Para no fim da volta |
| H6 | Clicar em outro acorde enquanto toca | Pula para ele na hora |
| H7 | Desligar e ligar Acordes, Baixo e Bateria enquanto toca | A música segue sem tropeço |
| H8 | Em Conferir, trocar para 3/4 e 6/8 e tocar | Contagem de 3 e de 6; as trocas seguem a nova duração |
| H9 | Mudar o tom, ir para Conferir ou para outro módulo enquanto toca | A base para; nada fica tocando (`app.errors` vazio) |
| H10 | Acorde não entendido no caminho | A música passa por ele e continua |
| H11 | Olhar em 800×600 enquanto toca | O acorde que soa fica sempre visível acima da barra |
| H12 | Tocar por 3 minutos em repetição | Continua no tempo; nenhum erro |

### I. Linha de baixo (etapa 3a a 3c)
Antes: `cifra.txt` salva, em G. Modo "Linha". Compasso 4/4.

| ID | Fazer | Esperado |
|---|---|---|
| I1 | Na Intro, escolher "mínima" e clicar na corda E, casa 3; depois "semínima", corda A casa 5 e corda A casa 4 | Compasso 1: G (T), D (5), C# (aprox.); o próximo clique já escreve no compasso 2 |
| I2 | Olhar a partitura; trocar para Tablatura e Ambas | Mesmas notas; casas 3, 5 e 4 nas cordas clicadas; nome do acorde sobre a entrada dele; pausas completam os compassos |
| I3 | Clicar em uma nota já escrita e em outra casa do braço | Troca só aquela nota; os outros compassos não mudam |
| I4 | Mudar a duração, mover, apagar e "Desfazer" até o começo | Cada passo volta; duração que não cabe fica desligada |
| I5 | Seção vazia: "Preencher com a tônica" | Uma nota por acorde, na entrada dele; em G/B a nota é B |
| I6 | Cursor no último tempo do compasso de G, antes de D9 | Sugestões C#, D# (cromática), C, E (da escala), A (dominante); clicar escreve a nota |
| I7 | Níveis 1 a 6 na linha de tônicas | O 1 é cumprido; nos outros a lista diz o que falta, com o compasso certo |
| I8 | Escrever C# antes de D9 e escolher o nível 4 | A contagem de trocas preparadas sobe |
| I9 | "Tocar" | Conta um compasso; a nota que soa acende na grade, no braço e o cursor anda na pauta; repete a seção; o braço não escreve enquanto toca |
| I10 | Salvar, fechar, reabrir com `--manter` | A linha volta igual |
| I11 | Em Estudar, subir 2 meios tons e voltar a Linha | As notas subiram junto (G vira A) e as funções são as mesmas |
| I12 | Em Estudar, tocar com e sem "Minha linha" | A música segue sem tropeço; sem linha escrita, o botão não aparece |
| I13 | Em Conferir, inserir uma seção nova antes das outras no texto e aplicar | A linha continua na seção dela |
| I14 | Mudar para 3/4 e para 6/8 em Conferir | A grade e a pauta seguem o compasso; nada quebra |
| I15 | Escrever uma linha inteira em 800×600 | O compasso em uso fica sempre visível acima da barra |
| I16 | Prender o banco e salvar a linha | Aviso de falha; a linha continua na tela; salvar depois funciona |
| I17 | Colar `[Parte A]` com `G D` e `[Parte B]` com `C Am`; escrever uma linha em cada; inverter as seções no texto | Cada linha continua na sua seção |
| I18 | Escrever em uma seção, trocar o Trecho e "Desfazer" | Volta à seção da mudança e a desfaz ali |
| I19 | Linha em 4/4, mudar para 3/4 e voltar | Em 3/4 os compassos fecham e um aviso explica o que ficou de fora; em 4/4 a linha volta inteira |
| I20 | 800×600: "Tocar" e rolar até a partitura | A tela fica onde você deixou |

### J. Gravação junto (etapa 3d)
Antes: música salva. Crie um WAV curto na pasta temporária (tom puro) e escolha pelo campo de arquivo (CDP `DOM.setFileInputFiles`).

| ID | Fazer | Esperado |
|---|---|---|
| J1 | Escolher o arquivo e tocar | Duração certa; a posição anda |
| J2 | Marcar início e fim com a gravação tocando | Repete só o trecho marcado |
| J3 | Velocidade 50% | A posição anda na metade do ritmo |
| J4 | Fechar e reabrir com `--manter` | Gravação, marcas e velocidade continuam |
| J5 | Alternar Estudar e Linha com a gravação tocando | Não para |
| J6 | Escolher um arquivo que não é áudio | Mensagem clara; o app continua |
| J7 | "Tirar gravação"; depois excluir uma música que tem gravação | Some; nenhum erro |
| J8 | Música ainda não salva | O painel da gravação não aparece |
| J9 | Com uma gravação guardada, "Trocar" por um `.txt`; reabrir a música | Mensagem clara; a gravação anterior, as marcas e a velocidade continuam |

### K. Figuras, levadas e versões (etapa 4)
Antes: `cifra.txt` salva, em G, 4/4. Modo "Linha", seção Intro.

| ID | Fazer | Esperado |
|---|---|---|
| K1 | Leitura e Ritmo, Tap: ver os níveis 7 e 8 (podem estar trancados; no Ditado eles abrem) | "Pausa de colcheia" e "Semínima pontuada"; a pauta mostra a pausa e o ponto; cada compasso fecha |
| K2 | Teoria, editor de frases: um passo com semínima pontuada e outro com pausa de colcheia; tocar | Aparecem certos na pauta e o cursor passa por eles |
| K3 | Aplicar cada levada à Intro | Compassos cheios, cada acorde começa na tônica; a pauta concorda com a grade |
| K4 | Levada "Balada"; "Nova versão"; levada "Oitavas"; alternar as versões | Cada versão guarda a sua levada |
| K5 | Salvar, reabrir com `--manter` | As duas versões estão lá, com a mesma escolhida; Estudar toca a escolhida |
| K6 | "Travar ritmo" e clicar em casas do braço | Só as notas mudam, pulando as pausas; duração e levada ficam desligadas |
| K7 | "Travar notas" e trocar a levada ou a duração | O ritmo muda e as notas continuam; o braço toca, mas não escreve |
| K8 | Levada "Tríade com aproximação" e nível 7 | O nível é cumprido na Intro; apagar uma nota da tríade diz qual falta |
| K9 | "Apagar versão" e "Desfazer" | Volta; ao apagar a única, a seção fica vazia |
| K10 | Seção com acorde de passagem ("D9 ( D4  D )") e levada "Respiro" | A nota entra junto com cada acorde |
| K11 | Compasso 3/4 e 6/8: aplicar as levadas | Lista própria de cada compasso; compassos cheios |
| K12 | Apagar no texto (Conferir) uma seção que tem linha; voltar a Linha | Botão "Trazer linha de seção apagada" devolve a linha |
| K13 | Colar `[Verso]` e `D#  G#m`, abrir Estudar e Linha e aplicar uma levada | Nada quebra; a 3ª de D# aparece no braço; a partitura aparece |
| K14 | Ditado, níveis 7 e 8: "Novo ritmo" várias vezes | Sempre aparece a pausa de colcheia (7) ou a semínima pontuada (8) |
| K15 | Seção vazia: levada, "Travar ritmo", "Desfazer" | Volta para "Livre" e o braço escreve |

### L. Ouvido em contexto (etapa 5)
Antes: `cifra.txt` salva. Módulo "Ouvido". O agente não ouve: a resposta certa aparece depois de responder.

| ID | Fazer | Esperado |
|---|---|---|
| L1 | Graus, "T, 3 e 5", Começar | A tônica aparece; o braço destaca a tônica e contorna os outros graus |
| L2 | Clicar em uma nota sem contorno | Não responde; "Próxima" continua desligada |
| L3 | Clicar em um grau, em qualquer oitava | Diz certo ou "Era... Você respondeu..."; a nota certa fica cheia e a clicada ganha anel; Enter vai para a próxima |
| L4 | Errar de propósito e contar as perguntas | O item errado volta umas 3 perguntas depois, não na hora; nunca três iguais seguidas |
| L5 | Terminar as 20, sempre trocando 3 por 5 | Porcentagem certa; "3 e 5" entre as maiores confusões, com as vezes |
| L6 | "Outra sessão" | As duas primeiras perguntas são 3 e 5 |
| L7 | Fechar e reabrir com `--manter` | A tela diz por onde começa, e começa por lá |
| L8 | "Encerrar" no meio | Mostra o parcial; não entra no Progresso; a confusão fica |
| L9 | Intervalos, "Todos até a oitava", nas três direções | 12 respostas; depois de responder, diz se subiu ou desceu |
| L10 | Progressões com a música salva | 4 acordes, um escondido, nunca o primeiro; o nome aparece depois da resposta |
| L11 | Mudar o tom da música em Estudar, salvar e voltar a Progressões | Os acordes vêm no tom novo |
| L12 | Banco vazio, Progressões | Explica o que falta; "Começar" desligado |
| L13 | Sair do módulo com o som tocando | O som para; nenhum erro |
| L14 | Progresso, depois de uma sessão completa | O exercício aparece com nome legível; "Praticar" na sugestão abre o Ouvido no mesmo conjunto |
| L15 | Prender o banco e responder | Aviso de falha; a sessão continua |
| L16 | Tudo em 800×600 | Nada cortado; os botões ficam à mão |

### M. Estudo guiado (etapa 6)
O exercício no braço diz a nota pedida; "Mostrar" revela os lugares certos.

| ID | Fazer | Esperado |
|---|---|---|
| M1 | Leitura, Cronometrado: rodada de 10 notas até o fim; abrir Progresso, Exercícios | O resultado aparece com nome legível; formato contínuo não entra |
| M2 | Leitura, Ditado: mudar o BPM, ouvir e responder; ouvir o mesmo ritmo de novo | O ritmo toca no BPM escolhido; só a primeira reprodução de cada ritmo conta |
| M3 | Banco vazio, Progresso, "Mapa de teoria" | 33 tópicos em 4 voltas; "Notas no braço" é o próximo; o texto explica praticado e dominado |
| M4 | Abrir "Tríades" e clicar em "Intervalos", no que vem antes | O painel abre logo abaixo da volta e vai para o outro tópico; nada fica trancado |
| M5 | Praticar "Tríades" até o fim, com tudo certo; "Ver no mapa" | 100%; o mapa abre em Tríades, agora "Praticado", com melhor % e tentativas |
| M6 | Em uma rodada: errar uma pergunta e usar "Mostrar" em outra | Cada uma diz que não conta; as duas aparecem em "Para rever", com a resposta certa |
| M7 | "Encerrar" no meio da rodada | Volta à escolha; nada entra no Progresso |
| M8 | "Achar a nota" e "Tônica e oitava" | O braço não mostra nomes; em outra oitava, repetir a mesma altura não vale |
| M9 | "Escala em posição": tocar a nota certa em outro lugar | Avisa que o lugar pedido é outro |
| M10 | Abrir cada um dos 25 exercícios e responder uma pergunta | O enunciado faz sentido, a resposta aceita está certa e nada quebra |
| M11 | Marcar "Ligadura e síncope" como Dominado, reabrir com `--manter` e voltar a "Não iniciado" | O estado fica guardado; a contagem acompanha |
| M12 | Tópico "Pausa de colcheia e pontuada" com o Tap no começo | Avisa que o nível está trancado e abre o nível atual |
| M13 | Abrir com a cópia do banco real (sem opção) | O mapa já mostra o que foi praticado antes; nada se perde nos outros módulos |
| M14 | Teoria, "Posição": trocar a posição, "Notas", "Graus" e "Dedos", e tocar cada sequência | Uma oitava marcada; o anel, a pauta e o som andam juntos até o fim; a tablatura mostra a mesma posição |
| M15 | "Acorde do tom", com tríades e com sétima, em maior e em menor | Notas do acorde cheias, as outras da escala só no contorno; escala sem campo harmônico desliga a opção |
| M16 | Mudar o BPM em Teoria e tocar | Pauta e som no BPM novo |
| M17 | Diário: exercício com alvo 100; sessão a 98 com 5 estrelas; escolher o exercício de novo | Sugere 100 (não passa do alvo); com 2 estrelas a 80, sugere 76; o botão preenche o BPM |
| M18 | Início, "Começar sessão"; "Próximo" até o fim | Braço, Ritmo, Ouvido e Música abrem no exercício dito; a barra fica em todas as telas |
| M19 | Deixar um bloco passar de 5 minutos | "Tempo cumprido"; não troca sozinho nem interrompe o exercício |
| M20 | "Encerrar sessão" e "Registrar no Diário", duas vezes | Uma sessão nova em cada vez, no mesmo exercício "Sessão guiada", com os minutos |
| M21 | Central de Conteúdo | 38 textos; os 26 do mapa como não revisados; os 12 antigos com o estado de antes |
| M22 | Prender o banco ao terminar um exercício e ao mudar um estado no mapa | Aviso de falha; a tela continua |
| M23 | Tudo em 800×600 | Nada cortado; os botões ficam à mão; tocando, pauta e braço aparecem juntos |
| M24 | Intervalos, aproximações, cerco, inversões e escalas: tocar a nota certa na direção contrária à pedida | Não aceita e diz para subir ou descer; a pergunta não conta |
| M26 | "Tríade com aproximação", "De Db para Ab", na corda E: casas 9, 1, 4 e 3; "Mostrar" | A casa 4, já acesa, passa a mostrar a marca com "Ab"; tocá-la termina a pergunta |
| M25 | Uma escala que sobe, começando em uma tônica aguda demais | Avisa que a próxima não cabe no braço, sem contar erro |

### N. Improviso (etapa 7)
Use uma música salva em 4/4, com BPM e pelo menos uma seção de 4 acordes. O som do improviso é o do
app; não há microfone. Teclas: fila do Z = corda E, A = corda A, Q = corda D, 1 = corda G.

| ID | Fazer | Esperado |
|---|---|---|
| N1 | Linha, levada "Tríade com cerco" em uma seção com trocas de acorde; nível 8 | Meio tom acima e meio tom abaixo da tônica seguinte, em colcheias; o nível diz quantas trocas têm cerco |
| N2 | Linha: no último tempo de um acorde, usar uma sugestão de "cerco" | Entram duas colcheias no lugar daquele tempo; o resto do compasso e o seguinte não mudam; "Desfazer" volta |
| N3 | Seção vazia: "Com a 3ª", "Com a 5ª", "Com marcos próximos"; níveis 9 e 10 | Cada preenchimento cumpre o nível dele; no 9, trocar 3ª e 5ª muda o que falta |
| N4 | Nível 11 em uma linha com o mesmo ritmo em dois compassos, com e sem pausa | Sem pausa, diz que falta; com pausa, a linha segue o nível |
| N5 | Cada um dos 6 desafios, com uma linha que cumpre e outra que não | Aponta o compasso certo e o motivo; nada é bloqueado |
| N6 | Improviso: "Gravar", tocar pelo teclado depois da contagem, deixar chegar ao fim | Para sozinho, mostra a pauta e a descrição; as notas e os tempos são os tocados |
| N7 | Gravar apertando e segurando no braço, com o mouse | A nota começa ao apertar e dura até soltar; na pauta, nota longa sai ligada |
| N8 | "Ouvir", em "Como toquei" e em "No tempo" | O primeiro mantém os atrasos; o segundo cai nas colcheias; o cursor e o anel acompanham |
| N9 | "Parar" no meio; "Parar" sem tocar nada; tocar só na contagem | Guarda até onde foi; sem notas, avisa e não guarda; nota da contagem não entra |
| N10 | "Nota a nota" | Compasso, tempo, nota, função e diferença em ms de cada nota |
| N11 | Fechar e reabrir com `--manter` | Os improvisos continuam lá e tocam |
| N12 | Gravar 2 voltas e guardar a segunda como linha; abrir Linha; salvar e reabrir | Vira uma versão nova na seção certa; as versões antigas continuam |
| N13 | Mudar o tom em Estudar e voltar ao Improviso | O antigo toca no tom em que foi gravado, mas não vira linha; um novo grava no tom novo |
| N14 | Escolher um desafio antes de gravar | A descrição diz se ficou dentro do limite |
| N15 | "Apagar" um improviso; excluir a música | Pede confirmação; os improvisos da música saem do banco |
| N16 | Gravar em 3/4 e em 6/8 | Contagem, compassos e pauta certos |
| N17 | Trocar de modo ou de módulo gravando e ouvindo | O som para; nenhum erro; ao voltar, a tela está normal |
| N18 | Prender o banco ao terminar uma gravação | Aviso de falha; o improviso continua na tela |
| N19 | Digitar em campos e usar as listas com o teclado | Nenhuma nota soa enquanto o foco está no campo |
| N20 | Improviso de 4 voltas em 800×600 | Nada cortado; ouvindo, a pauta segue o cursor até o usuário rolar a tela |
| N22 | Gravar 2 voltas tocando só na primeira | Só a volta 1 pode virar linha |
| N23 | Depois do N18, soltar o banco e usar "Tentar gravar de novo" | O aviso some; o improviso continua lá depois de reabrir |
| N21 | Música ainda não salva, Improviso | Pede para salvar antes |

### O. Leitura completa (etapa 8)

| # | Fazer | Esperado |
|---|---|---|
| O1 | Livre: trocar região, corda e acidentes | A nota muda e sempre existe na região e na corda escolhidas |
| O2 | Livre "Com ♯ e ♭": responder certo, com o acidente errado e com o outro nome da mesma nota | Só o nome escrito vale; o retorno diz qual era ou que o som é o mesmo |
| O3 | Livre "Responder no braço": lugar certo, outra oitava, nota errada; conferir também na clave de Sol | Os nomes ficam escondidos até responder; vale qualquer lugar com aquela altura; depois os lugares certos acendem |
| O4 | Cronometrado com acidentes, por nome e no braço, até o fim | 10 notas; o tempo por nota e o resumo estão certos; o resultado entra no Progresso |
| O5 | Cronometrado em uma corda só | Avisa e não entra no Progresso |
| O6 | Passar das opções do Livre para o Cronometrado e voltar | As escolhas são as mesmas nos dois |
| O7 | Tap e Ditado: ver os 16 níveis (no Ditado todos abrem) | Nomes legíveis; cada nível mostra a figura que o nome promete e uma frase de ajuda no Tap |
| O8 | Nível 9, Ligadura, no Tap e no Ditado: tocar só as notas atacadas | A ligada não pede toque; tocar todas as atacadas dá 100%; no Ditado são 2 compassos, 2 vezes |
| O9 | Nível 10, Síncope | Aparece colcheia, semínima, colcheia a partir do tempo 1 ou do 3 |
| O10 | Nível 11, 6/8 | Contagem de 6; cliques mais fortes no 1 e no 4; a 50 BPM cada pulso dura 1,2 s; o cursor acompanha até o fim |
| O11 | Níveis 12 a 16: tocar nos tempos certos | Compassos fechados; cursor e cliques juntos; 100% é possível |
| O12 | Quem já tinha passado do nível 8 | O nível 9 abre; o progresso antigo continua; Início mostra "de 16 níveis" |
| O13 | Editor de frases: todas as figuras, em 4/4, 3/4 e 6/8, nas três visões | Barras certas; nota que passa da barra sai ligada; o som e o cursor acompanham |
| O14 | Editor de frases: "Ligar à anterior" em passo vazio, em passo igual e em passo diferente | Continua a nota sem novo ataque; desfaz; em nota diferente fica desligado |
| O15 | Linha: escrever com "Mais figuras" | Tercina aberta só aceita outra até fechar o grupo; o compasso soma certo; a pauta mostra as figuras |
| O16 | Linha: "Ligar à anterior" atravessando o compasso; tocar; trocar a altura da primeira; "Desfazer"; salvar e reabrir com `--manter` | Um ataque só; as ligadas acompanham a altura; tudo volta igual |
| O17 | Linha em 6/8 e troca de compasso com figuras rápidas | Nada estoura o compasso |
| O18 | Mapa: "Ligadura e síncope", "Compasso 6/8" e "Semicolcheias e tercinas" | Texto e exercícios; cada exercício abre o nível certo ou diz que está trancado |
| O19 | Todas as telas acima em 800×600 | Nada cortado nem sobreposto; na Linha, a grade continua visível sobre o braço |
| O20 | Trocar de modo ou de módulo com o Tap, o Ditado e as frases tocando | O som para; nenhum erro |
| O21 | Livre: escolher ♯, voltar para "Só naturais" e responder | O acidente escolhido antes não vale |
| O22 | Frases: mudar a duração de um passo ligado | Continua ligado |
| O23 | Tap: tocar a primeira nota até 0,1 s antes do tempo, com ESPAÇO | Conta como acerto |
| O24 | Improviso: segurar uma nota por cima da barra e guardar a volta como linha | A nota sai ligada e soa inteira |
| O25 | Tap e Ditado: segurar ESPAÇO durante a rodada | Conta um toque só; a página não rola |
| O26 | Tap com fone sem fio, tocando junto do que se ouve | Os acertos não saem atrasados; o cursor anda com o som ouvido; a última nota ainda conta |
| O27 | Tap e Ditado: bater ESPAÇO sem parar; tocar o dobro das notas | Não passa; aparece "Toque a mais" e o resumo conta essas notas |
| O28 | Tap: tocar tudo certo, com um toque a mais no meio e outro em uma pausa | Cada toque a mais tira uma nota; o resto vale; os números do resumo somam o total |

## Registro das verificações

O verificador acrescenta uma linha por rodada.

| Data | Commit (ou "sem commit") | Etapa | Testes rodados | Resultado |
|---|---|---|---|---|
| 2026-12-26 | sem commit (sobre 59dad74) | 1b-2 | A1–A5, B1–B3, C1–C6, D1–D3, E1–E4, F1–F18 e uso livre | 38 de 39 passaram. A3 falhou: segunda barra de rolagem em Diário e Progresso. Uso livre em Músicas: texto em edição se perde sem aviso; linha com "N.C." perde os acordes; salvamento lento pode duplicar. Não aprovada ainda |
| 2026-12-26 | sem commit na abertura; 5cdbaf2 e posteriores ao fim | 1b-2 (rodada 2) | A1–A6, C4, F1–F23 e uso livre | 27 de 30 passaram. A1, A2 e C4 falharam: pauta em branco na versão compilada. Uso livre: acorde com anotação vira letra; "(Bis)" vira acorde; aviso de falha continua após sair da tela. `npm run app:teste` não abre (aspas). Não aprovada |
| 2026-12-26 | 167311b (falhas 1 e 4 repetidas em 4bf8d77) | 1c, 2 e 3 | G1–G12, H1–H12, I1–I16, J1–J8, A1, A2, C4, F11, F12, F24, F25 e uso livre | 53 de 55 passaram. I14 falhou: linha estoura os compassos em 3/4 e 6/8. I9 falhou em 800×600: a pauta não fica visível tocando. Uso livre: reordenar seções troca as linhas de lugar; "Desfazer" age em outra seção; arquivo não-áudio substitui a gravação; linha de seção apagada não volta. Não aprovada |
| 2026-12-26 | 3eabf6a | 4 e 5 | K1–K13, L1–L16, I9, I14, I17–I20, J9, A1, A2, C4, F24, F25, H e uso livre | 40 de 42 passaram. K13 falhou: partitura em branco em tom de D# ou G#. K1 falhou: nível 8 sai muitas vezes sem semínima pontuada. Uso livre: trava da linha fica presa em seção vazia. Etapa 4 não aprovada; etapa 5 aprovada |
| 2026-12-26 | 2c517aa | 4 (correções) | K13, K14, K15, L3 e L4 | 5 de 5 passaram. Partitura em D# e G#, figura dos níveis 7 e 8 e trava em seção vazia corrigidas. Etapa 4 aprovada |
| 2026-12-26 | 04e2aba | 6 | M1–M23, A1–A3, B1–B3, C4, C5, D1–D3, E1, E2, E4, L14, K1 e uso livre | 37 de 39 passaram. M10 falhou: exercícios no braço aceitam a direção contrária à pedida. M12 falhou: "Abrir o Tap" abre o nível trancado. Não aprovada |
| 2026-12-26 | 320a24f | 6 (rodada 2) | M5, M6, M8, M9, M10, M12, M15, M18, M20, M24, M25, C4, L14 e uso livre | 12 de 13 passaram. Direção e nível trancado corrigidos. M10 falhou: em "Tríade com aproximação", "Mostrar" às vezes não marca nada (a marca fica sob uma nota já tocada). Não aprovada |
| 2026-12-26 | 0416899 | 6 (rodada 3) | M6, M25, M26, "Mostrar" em todas as notas de quatro exercícios e uso livre | 4 de 4 passaram. "Mostrar" sempre marca ao menos um lugar, inclusive sobre casa já acesa. Aprovada |
| 2026-12-26 | 24f936a | 7 | N1–N21, I1–I20, K1, K3–K11, K15, H1–H12, G1–G6, G12, C4, M8 e uso livre | 72 de 73 passaram. N20 falhou: rolar pela barra ou pelo teclado não impede a tela de voltar ao cursor. Uso livre: volta sem nota vira versão vazia da linha. Não aprovada |
| 2026-12-26 | ae42605 | 7 (rodada 2) | N5, N6, N8, N12, N18, N20, N22, N23, I9 e uso livre | 8 de 9 passaram. F1 e F2 da rodada 1 corrigidas. N20 falhou só em "Ambas": no começo de cada linha da pauta a tablatura do compasso fica atrás do braço. Não aprovada |
| 2026-12-26 | 74014c1 | 7 (rodada 3) | N20 (três visões, 800×600 e 1366×768), N8, apagar improviso não gravado e uso livre | 3 de 3 passaram. A tela acompanha o compasso em "Ambas" e o aviso some ao apagar. Aprovada |
| 2026-12-26 | 160ca42 | 8 (rodada 1) | O1–O20, C1–C6, D1–D3, I1–I20, K1, K3–K8, L14, M3, M8, N6, N7, N12, H3, H4, A1, A2, B1 e uso livre | 65 de 67 passaram. O2: acidente fica preso ao voltar para "Só naturais" e resposta certa conta como erro. O19: "Mais figuras" cortado a 800×600. Uso livre: mudar a duração no editor de frases apaga a ligadura. Não aprovada |
| 2026-12-26 | c9571a9 | 8 (rodada 2) | O2, O8, O10, O15, O16, O19, O21–O24, N7, N8, N12, C1, C5, K3 | 16 de 16 passaram. Acidente preso, texto cortado em "Mais figuras" e ligadura perdida no editor de frases corrigidos. Aprovada |
| 2026-12-27 | 5de99e1 | toques do Tap e do Ditado | O8, O10, O23, O25–O28 (O26 simulado), C1–C3, C5, K3, 100% nos níveis, botão, 800×600, progresso salvo | 16 de 16 passaram. Um toque por nota, ESPAÇO segurado e atraso do som corretos. Aprovada |
