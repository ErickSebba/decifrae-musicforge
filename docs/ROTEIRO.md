# Roteiro único do Decifrae-MusicForge

> **Versão 2, aprovada em 2026-12-26.** Junta as etapas novas (improviso e treino de
> ouvido) com tudo o que estava em aberto, já revisado com a análise dos livros.
> Níveis da linha de baixo: [plano-improviso-e-ouvido.md](plano-improviso-e-ouvido.md).
> Base da pesquisa, só no disco: `docs/pesquisa-teoria/analise-livros/00-sintese.md`.

## Critérios da ordem

1. O que serve ao próximo ensaio vem primeiro.
2. O que outras etapas usam vem antes delas.
3. Cada etapa termina com algo que dá para usar.
4. Fluxo contínuo, uma sub-etapa por vez: plano no log, código, testes unitários, verificação no app por um agente, correções, commit. As regras estão em [TESTES-NO-APP.md](TESTES-NO-APP.md).
5. Registro em [LOG-DAS-ETAPAS.md](LOG-DAS-ETAPAS.md); o que só o usuário pode avaliar fica em [CONFERIR-DEPOIS.md](CONFERIR-DEPOIS.md).

## Visão geral

| Etapa | O que você ganha | Depende de |
|---|---|---|
| 0. Arrumar a casa | Base confiável, com mais testes e visual definido | nada |
| 1. Cifra na tela | Colar a cifra e ver as notas de cada acorde no braço | 0 |
| 2. Base que toca | Ouvir a música com acorde, baixo e bateria | 1 |
| 3. Linha simples | Criar e salvar uma linha com aproximações, e tocar junto com uma gravação | 1 e 2 |
| 4. Levada e tríade | Linhas com mais ritmo | 3 |
| 5. Ouvido em contexto | Reconhecer graus, intervalos e progressões | 2 (só a 5c) |
| 6. Estudo guiado | Mapa de teoria ligado a exercícios | 1; a 6b usa a 6a |
| 7. Improviso | Tocar sobre a base, gravar e ouvir | 3, 4 e 6d |
| 8. Leitura completa | Acidentes, síncope, 6/8 e figuras rápidas | 4 |
| 9. Importar arquivos | Guitar Pro e MusicXML | 3 |
| 10. Áudio real | Grade sincronizada com a gravação e acordes sugeridos | 3d |

## Etapas

### 0. Arrumar a casa
- [x] **0a.** Atualizar ESTADO-DO-PROJETO e CONTEXTO: a Trilha (3.2) está pronta, não bloqueada.
- [x] **0b.** Pedir confirmação antes de apagar um livro da Trilha, ou um capítulo com exercícios.
- [x] **0c.** Testes do que a documentação diz que funciona, e correção dos defeitos que eles acharam: perda de registros após falha do banco, Cb e B# uma oitava fora, BPM do Tap, datas e estagnação nas sugestões, abertura dupla do banco. Validado pelo usuário no app.
- [x] **0d.** Redesenho visual: aprovada a versão roxa, com tela de Início e navegação lateral ([redesign.md](redesign.md)). Conferida no app Tauri com uma cópia do banco real em 26/12/2026.
- [x] Deixar `docs/Cifras/` fora do repositório público.

**Pronta quando:** apagar um livro pede confirmação, os testes novos passam, os documentos estão certos e o redesenho foi aprovado ou descartado.

### 1. Cifra na tela
- [x] **1a.** Tipo geral de acorde (sétimas, sus, nona, baixo separado) e leitor de cifra: `src/engine/chord.ts` e `chord-sheet.ts`, ainda sem tela.
- [x] **1b.** Colar, conferir, informar compasso e duração dos acordes, salvar.
  - [x] **1b-1.** Sem tela: duração sugerida e ajustada, correção de acorde e gravação no banco (`song-chart.ts`, `src/db/songs.ts`).
  - [x] **1b-2.** Telas de lista, colagem e conferência (`pages/Songs.tsx`, `components/SongEditor.tsx`). "Partituras" virou "Músicas".
- [x] **1c.** Notas do acorde no braço, por função, e troca de tom (`SongStudy.tsx`, `song-key.ts`, `chord-fretboard.ts`).

**Pronta quando:** "Glória a Deus nas Alturas" é colada, nenhum acorde se perde, a tablatura fica separada e a música reabre depois de fechar o app.

O que essa cifra real exige:

| Caso | Exemplo | Tratamento |
|---|---|---|
| "9" sem sétima | `D9`, `C9` | Nona adicionada, não dominante. A tablatura e o desenho do acorde confirmam: D9 é D–A–D–E, sem sétima e sem terça |
| Acordes de passagem | `( D4  D )` | Ler os dois e marcar como passagem; `D4` é sus4 |
| Tablatura de violão no meio | bloco `[Tab - Intro]` | Separar e não ler `E`, `B` e `G` como acordes |
| Seção e acordes na mesma linha | `[Intro] D9  C9  D9` | Ler os dois |
| Caracteres invisíveis | início de várias linhas | Remover sem perder a posição do acorde sobre a letra |
| Alongamento | `louva__mos` | Manter a posição e limpar ao mostrar |
| Acordes fora do tom | `E` e `A` com tom G | Aceitar; o braço segue o acorde |
| Sem compassos | a cifra inteira | O usuário informa; o app sugere um valor inicial |

### 2. Base que toca
- [x] **2a.** Som de acorde e de baixo sem distorção.
- [x] **2b.** Tocar com contagem, BPM e repetição de trecho, em 4/4, 3/4 e 6/8.
- [x] **2c.** Bateria simples.

**Pronta quando:** um trecho repete no andamento escolhido e o acorde aceso acompanha o som.

### 3. Linha simples
- [x] **3a.** Editor com compassos e acordes, salvo por seção, em partitura e tablatura.
- [x] **3b.** Níveis 1 a 3 (tônica, oitava, 5ª) e a função de cada nota.
- [x] **3c.** Níveis 4 a 6 (aproximações), sugestões e retorno descritivo.
- [x] **3d.** Tocar uma gravação junto, a partir de um arquivo de áudio do computador (antiga 10a): cover de violão, versão sem baixo ou o próprio usuário ao violão.

**Pronta quando:** há uma linha própria salva para a música inteira, com ao menos uma aproximação, e dá para tocá-la junto com uma gravação.

### 4. Levada e tríade
- [x] **4a.** Pausa de colcheia e semínima pontuada no Tap, no gerador e no editor.
- [x] **4b.** Levadas prontas; travar o ritmo para variar as notas, ou o contrário.
- [x] **4c.** Nível 7 (tríade com aproximação).

**Pronta quando:** a mesma seção tem duas versões salvas, com levadas diferentes.

### 5. Ouvido em contexto
- [x] **5a.** Graus sobre nota pedal, respondidos no braço.
- [x] **5b.** Intervalos, com comparação sonora no erro.
- [x] **5c.** Progressões das músicas salvas.
- [x] **5d.** Repetição do que o usuário mais confunde.

**Pronta quando:** uma sessão de 5 minutos mostra as duas maiores confusões, e a próxima começa por elas.

### 6. Estudo guiado
- **6a.** Salvar Cronometrado e Ditado; BPM no Ditado.
- **6b.** Mapa de teoria (3.3): 31 tópicos com pré-requisitos já propostos na síntese.
- **6c.** Digitação por posição e sequências de escala.
- **6d.** Exercícios de sétimas, inversões e acorde com sua escala.
- **6e.** Sessão guiada e sugestão de BPM no Diário.

**Pronta quando:** um tópico do mapa abre um exercício, e o resultado atualiza o mapa.

### 7. Improviso
- **7a.** Níveis 8 a 10 (cerco, começar na 3ª ou 5ª, notas-marco).
- **7b.** Nível 11 (frase) e desafios com limites.
- **7c.** Tocar no braço sobre a base, gravar e ouvir de volta.

**Pronta quando:** um improviso é gravado, ouvido e descrito pelo app.

### 8. Leitura completa
- **8a.** Acidentes e regiões do braço.
- **8b.** Ligadura e síncope.
- **8c.** 6/8 na pauta.
- **8d.** Semicolcheia e tercina.

**Pronta quando:** cada figura nova tem um nível no Tap e funciona no editor.

### 9. Importar arquivos
- **9a.** Guitar Pro e MusicXML.
- **9b.** Biblioteca com etiquetas.

**Pronta quando:** um arquivo importado reabre e aceita uma linha própria.

### 10. Áudio real
- **10a.** Sincronizar a gravação com a grade.
- **10b.** Sugerir acordes com o motor do Decifraê.

**Pronta quando:** a grade acompanha uma gravação e os acordes sugeridos podem ser corrigidos.

### Depois
Versão web integrada ao Decifraê, menor harmônica e melódica, microfone (Módulo 6).

## Regras didáticas para todas as etapas
- **Lição:** ouvir → completar com ritmo e função dados → criar → aplicar na música salva → rever.
- **Uma regra nova por vez**, sobre a mesma progressão.
- **Ajuda diminui aos poucos**, e o usuário pode voltar atrás sem perder progresso.
- **Retorno descreve** o que foi tocado. Nota de fora que resolve é válida.
- **80% para avançar** vale só para resposta objetiva. É escolha nossa: nenhum livro dá porcentagem.

## Pendências menores
Entram quando a tela correspondente for mexida:
- avisos do lint (12) e gerador único de alphaTex;
- limite na lista de sessões do Diário;
- lembrar a escolha entre partitura e tablatura.

## Decisões do usuário
Respondidas em 2026-12-26:
1. **"9" sem sétima** é nona adicionada, podendo mudar por música.
2. **Linha simples antes das figuras novas:** sim.
3. **Níveis trancados:** não. O app mostra o que vem antes e deixa entrar.
4. **Gravações:** o usuário ensaia sobre covers e às vezes grava o próprio violão. Por isso tocar com a gravação subiu para a 3d.

Em aberto:
- **As músicas usam muito 6/8?** Ainda não sabe. A base toca 6/8 desde a etapa 2; a leitura (8c) fica onde está até ele decidir.
