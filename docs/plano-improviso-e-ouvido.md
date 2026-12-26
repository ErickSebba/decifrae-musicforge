# Plano — Improviso e Treino de Ouvido

> PROPOSTA, ainda não aprovada. Criado em 2026-12-26. Nada aqui está implementado.
> As regras vêm dos métodos em `docs/livros/` (fora do repositório), reescritas e
> adaptadas. Não copiar exercícios dos livros: usar só os princípios e a ordem.

## 1. Decisões do usuário

- O improviso é tocado **no braço do app**; o baixo real fica para depois. Não precisa de microfone.
- O material chega como **cifra do Cifra Club** ou **PDF/texto**, às vezes com áudio.
- O código do Decifraê está disponível para uso.

Caso de uso: receber a cifra antes do ensaio da igreja e criar uma linha que vá além das tônicas.

## 2. O que os livros ensinam

| Princípio | Fonte | Uso no app |
|---|---|---|
| A tônica no início de cada acorde vem primeiro; tocar só ela já é uma linha válida | Friedland, p. 126 | Nível 1, sem tratar como "errado" |
| Tônica, 5ª e oitava servem para quase todo acorde | Friedland, p. 126–128 | Níveis 2 e 3 (exceção: 5ª alterada, como em m7b5) |
| Notas de aproximação levam ao próximo acorde: cromática, da escala ou dominante | Friedland, p. 129–131 | Níveis 4 a 6 |
| Tríade nos tempos 1–3 e aproximação no tempo 4 | Friedland, p. 132–133 | Nível 7 |
| Cada conceito passa por exemplo, ritmo dado e criação livre | Friedland, p. 126–135 | Etapas Ouvir → Completar → Sua vez |
| Primeiro travar o ritmo com a tônica, depois variar as notas | Friedland, p. 134–135 | Escolher a levada antes das notas |
| Notas-marco no tempo 1 podem não ser a tônica, se o compasso anterior preparar | Sher, cap. 7 (p. 114+) | Níveis 9 e 10 |
| No acorde novo, ir para a nota mais próxima (no máximo um tom) | Erskine, p. 43 | Níveis 9 e 10 |
| Motivo repetido; pergunta/resposta é outro exercício, por contraste | Sher, cap. 7 | Nível 11 |
| Usar pausas; correr escalas sem parar não é música | Erskine, p. 136–137 | Nível 11 e aviso de excesso de notas |
| Limitar casas, cordas ou região para sair do conforto | Erskine, p. 64 e 143 | Desafios opcionais |
| Cantar antes de tocar; intervalos sobre nota pedal; associar a melodias | Sher, cap. 12 (p. 168+) | Treino de Ouvido |
| Em C/E o baixo toca E, e a "5ª" de E não é a 5ª do acorde | Erskine, p. 144 | Regra para acordes com barra |

## 3. Níveis de linha

> Versão final, depois da análise dos livros (2026-12-26). Fontes, com página impressa:
> HL = Hal Leonard, DE = Erskine, CS = Sher. [N] = escolha nossa.

**Definições [N].** *Alvo*: a tônica do próximo acorde, ou o baixo escrito, se houver barra. *Aproximação*: o último ataque antes da troca. *Escala*: a do tom, com as notas do acorde no lugar das de mesma letra (em Sol, o acorde E troca G por G#).

| Nível | Regra verificável | Ritmo exigido | Fonte |
|---|---|---|---|
| 1. Tônica | Toda nota é T; há ataque no início de cada acorde; até 12 semitons entre tônicas vizinhas | Qualquer figura atual | HL 126 |
| 2. Oitava | Só T, com ao menos um salto de 12 semitons | Colcheias retas | HL 126 |
| 3. Quinta | Início em T; demais notas T ou 5ª do acorde, acima ou abaixo | Mínimas ou colcheias | HL 127–128 |
| 4. Cromática | Aproximação a exatamente 1 semitom da nota de chegada | Mínima, pausa de semínima, semínima | HL 129 |
| 5. Da escala | Aproximação é a vizinha da escala: 1 ou 2 semitons. Aceita também a escala do tipo do acorde; antes de acorde 7, por baixo, a b7 | Igual ao 4 | HL 130 |
| 6. Dominante | Aproximação é a 5ª justa do alvo, em qualquer oitava | Igual ao 4 | HL 131 |
| 7. Tríade | T, 3 e 5 aparecem antes da aproximação; ordem livre | Quatro semínimas; depois pontuada + colcheia | HL 132–133 |
| 8. Cerco | Os dois últimos ataques são alvo +1 e −1, em qualquer ordem | Duas colcheias no fim | DE 137 |
| 9. Começar na 3ª ou 5ª | Primeiro ataque de cada acorde é o grau escolhido | Já praticado | DE 36–42 |
| 10. Marcos | Primeiro ataque é nota do acorde a até 2 semitons do marco anterior. Tocar só os marcos; depois preencher | Um ataque por acorde; depois livre | CS 116–117; DE 43 |
| 11. Frase | Um ritmo volta em 2 ou mais compassos e há ao menos uma pausa. Pergunta/resposta é modo separado: compassos **contrastantes** | Pausa de colcheia; pontuada | CS 95, 121–122; DE 136 |

Nos níveis 4 a 8, a 5ª do acorde atual também pode ser alvo no meio do compasso (HL 129–131). Os níveis 9 e 10 mudam a inversão que a banda ouve; o app avisa.

Os níveis se somam: cada um permite as notas dos anteriores, salvo a restrição da própria regra.

**Exceções:**

| Caso | Regra |
|---|---|
| Sus4 | Notas 1, 4, 5; não inventar b7. No nível 7, a 4ª substitui a 3ª |
| "9" sem sétima | Notas 1, 3, 5, 9; b7 não é nota do acorde. A 3ª leva aviso: o violão pode omiti-la, como no D9 da introdução |
| Acorde com barra | O baixo escrito vale como T nos níveis 1–8. Oitava é a do baixo; 5ª é a do **acorde**: em C/E, usar G, não B (DE 144). Nível 6 é opcional |
| m7b5 e dim | A "5ª" é a b5. No nível 3, sugerir oitava primeiro. No nível 10, aceitar até 3 semitons na tríade diminuta |
| Tônica repetida (D9 → D4 → D) | Sem aproximação obrigatória. Conta como um só trecho |
| Tônica atual já é a 5ª do alvo (Am → D, E → A) | O nível 6 é cumprido com a própria T (HL 131) |
| A aproximação é igual à tônica atual (C → D, por baixo) | Não conta como movimento; sugerir o outro lado ou C# |
| Acorde com menos de 2 tempos | Só a tônica é exigida |
| Último acorde | Alvo é o início da repetição; sem repetição, dispensado |

### Exemplo em G – D – Em – C (volta para G), nota do último tempo

| Tipo | → D | → Em | → C | → G |
|---|---|---|---|---|
| Cromática | C# ou D# | D# ou F | B ou C# | F# ou G# |
| Da escala de Sol | C ou E | D ou F# | B ou D | F# ou A |
| Dominante | A | B | G | D |

A sugestão segue o tom da música. C# para chegar a D também é aceito: é cromático e pertence à escala de Ré.

## 4. Retorno ao usuário

Como as notas são clicadas no app, ele sabe exatamente o que foi tocado e pode rotular cada
uma: T, 3, 5, 7, 8, aproximação ou fora. O retorno **descreve** ("tônica no tempo 1 em 7 de 8
acordes; 2 aproximações; nenhuma pausa"), sem nota de certo/errado: nota "fora" que resolve é válida.

Clicar com o mouse no tempo é difícil. A primeira versão é passo a passo (editor de frases);
tocar ao vivo com ajuste ao tempo vem depois.

## 5. Decifraê: o que existe hoje

| | `decifrae-backend` (Django) | `Decifra-Violao-publico` (Python) |
|---|---|---|
| Entrada | Upload de áudio (`/api/audio/upload/`) | Arquivo de áudio local |
| Acordes | Só maior e menor | maior, menor, 7, maj7, m7 |
| Tempo | Janelas de 2 s a cada 1 s | Sincronizado por batida |
| BPM | Campo existe, não é preenchido | Não devolvido; as batidas são calculadas internamente |
| Tom | Usa o primeiro acorde, nem sempre certo | Não devolve |

**Escolha:** usar o motor do violão, rodando no computador (mantém o app offline). O README dele
registra 98,2% e 90,6% de acerto maior/menor, mas em apenas duas músicas. O resultado entra como
sugestão para o usuário corrigir.

## 6. Etapas

A sequência oficial está em [ROTEIRO.md](ROTEIRO.md).

## 7. Fora do escopo por enquanto

- Buscar a página do Cifra Club automaticamente: copiar e colar resolve e não depende do site.
- Ler partitura em PDF escaneado ou foto.
- Avaliar o baixo real pelo microfone (Módulo 6).
