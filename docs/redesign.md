# Redesign visual: versão roxa

Proposta na branch `redesign/roxo`, à espera de aprovação. Segue o documento de identidade
escrito pelo usuário em 2026-12-26. A versão verde continua em `redesign/visual`.
Capturas em [`imagens/redesign-roxo/`](imagens/redesign-roxo/), em 1366×768 e 800×600.

## Regras

- Fundo quase preto, superfícies em grafite. Roxo só em ação e no que está ativo.
- **Roxo principal:** botões e navegação. **Roxo vibrante:** tônica, nota soando e progresso.
  **Lilás:** demais notas da escala e detalhes.
- Verde é acerto ou conclusão. Rosa é erro, cor que o documento não definia.
- Gradiente só no botão de tocar ou continuar.
- A pauta é o único plano claro, porque é o que o aluno lê.
- Estado nunca depende só da cor: o ponto fica vazio, meio ou cheio.
- Todos os tokens ficam em `src/index.css`, no bloco `@theme`. Nenhum componente tem cor própria.
- Fonte Inter, em arquivo local com a licença ao lado (SIL OFL 1.1).

## Telas

| Tela do documento | Onde está | O que mudou |
|---|---|---|
| 1. Início | `pages/Home.tsx` (nova) | Próximo passo, sugestões, semana e atalhos. Abre com o app |
| 2. Teoria e escalas | `pages/TheoryAndScales.tsx` | Título e notas da escala, anterior e próxima, função e posição da nota clicada |
| 3. Exercícios | `pages/ReadingAndRhythm.tsx` | Uma pergunta por vez, respostas embaixo |
| 4. Trilha | `components/StudyTrackPanel.tsx` | Linha vertical, estado por livro e total concluído |
| 5. Biblioteca | `pages/Scores.tsx` | Só o visual; a tela real é a etapa 1b-2 |
| 6. Desempenho | `components/ExerciseProgressPanel.tsx` | Taxa de acerto e tempo do Diário junto dos números |

## O que ficou de fora, e por quê

- **Login, conta e notificações:** o app é local e não tem usuários.
- **Tela de configurações:** ainda não há opção suficiente para uma tela própria.
- **Barra superior:** repetiria a navegação lateral. As abas de cada área ficam no topo da página.
- **Treino auditivo de escalas:** é a etapa 5 do roteiro.
- **Curva de desempenho por semana:** o app não guarda cada tentativa, só melhor e média.
- **Trilha de seis etapas (fundamentos a repertório):** é o mapa de teoria, etapa 6b. A trilha
  atual é a dos livros.
- **Ilustrações de baixo:** o próprio documento pede para evitá-las na interface.

## O que falta conferir

- App instalado (Tauri, SQLite real), no Windows e no Linux.
- Leitor de tela e uso com o baixo na mão.
- Trocar as capturas do README, se a proposta for aprovada.
