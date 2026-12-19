# Estúdio Visual — Quadros (especificação, arquitetura e estado)

> Estado honesto do módulo. Nada aqui é simulado: o que não está implementado está na secção «Não implementado».

## 1. Objetivo
Um motor de quadro único (tela infinita) com quatro contextos: **pessoal**, **disciplina pessoal**, **disciplina/sala da escola** (aula e brainstorming) e **partilhado por papéis**. Integra-se com Estúdio/Estudar/Tarefas e respeita o isolamento do resto da plataforma.

## 2. Escolha do motor (auditoria de licenças)
| Opção | Licença | Decisão |
|---|---|---|
| tldraw | Licença própria; uso comercial exige licença paga (marca-d'água/chave) | **Rejeitada**: custo e dependência comercial |
| Excalidraw | MIT | Boa, mas modelo e UI próprios dificultam papéis, folhas, molduras e integração visual |
| Konva / Fabric / Pixi | MIT | Canvas bitmap: pior acessibilidade/exportação vetorial |
| **Editor próprio em SVG + React** | código do projeto, **sem novas dependências** | **Escolhida**: exportação SVG/PNG idêntica ao ecrã, miniaturas no servidor, texto acessível, sem custos |
Dependências novas: nenhuma. Nada pago foi contratado.

## 3. Modelo de dados (migração `014_boards.sql`)
`boards` (dono, contexto, definições, `revision`), **`board_objects` (uma linha por objeto, versionada por `rev`, com marcador de remoção)**, `board_members` (papel + validade), `board_favorites`, `board_views` (vista por utilizador), `board_comments`, `board_versions` (instantâneos, máx. 40). Esquema dos objetos validado com zod no cliente e no servidor (`src/lib/board/types.ts`): traço, texto, nota, forma, conector, folha, moldura, nó de mapa mental. Limites: 4 000 objetos/quadro, 3 000 pontos/traço, 400 operações por pedido, 1,5 MB por pedido.

## 4. Gravação e colaboração (assíncrona, honesta)
- O cliente guarda alterações por objeto (`POST /api/boards/:id/sync`, debounce de 0,7 s) e recebe as alterações dos outros desde a última revisão (poll de 5 s, ao voltar ao separador e ao recuperar ligação).
- **Conflito por objeto**: se outra pessoa alterou o objeto depois da revisão que o cliente conhecia, a escrita **não é aplicada**, o servidor devolve a sua versão e o cliente mostra «Conflito». Quem edita o seu próprio objeto noutra janela não gera conflito.
- Objetos **bloqueados** só são alterados por quem gere o quadro; podem ser desbloqueados.
- Sem ligação: estado «Sem ligação — alterações guardadas só neste ecrã», recuperação automática com recuo exponencial; aviso ao fechar com alterações por gravar.
- Histórico: versão automática a cada 10 min de edição, manual com nome; **restaurar guarda primeiro o estado atual** (nunca perde histórico) e propaga como nova revisão.
- **Não é tempo real** (sem cursores nem presença): isso exige um canal persistente (WebSocket/CRDT) e decisão de alojamento. A interface diz-o.

## 5. Permissões (validadas sempre no servidor)
Papéis: **proprietário > co-gestor > editor > comentador > leitor**.
| Ação | Leitor | Comentador | Editor | Co-gestor | Proprietário |
|---|---|---|---|---|---|
| Ver / exportar | ✓ | ✓ | ✓ | ✓ | ✓ |
| Comentar | | ✓ | ✓ | ✓ | ✓ |
| Editar objetos, definições, versões manuais | | | ✓ | ✓ | ✓ |
| Renomear, arquivar, partilhar, restaurar versão, desbloquear/alterar bloqueados | | | | ✓ | ✓ |
| Criar co-gestores, mover para lixeira, apagar | | | | | ✓ |
- **Quadros pessoais**: só o dono e membros explícitos. Administradores da escola e da plataforma **não** têm acesso (404).
- **Quadros de disciplina da escola**: gere quem gere a disciplina (titular, coordenação/admin); alunos da turma têm o acesso definido no quadro (nenhum/ver/comentar/editar, por omissão **ver**); outras turmas e escolas: 404. Encarregados não entram.
- **Sem ligações públicas** (por desenho). Partilha por email exato de conta existente, com validade opcional, limite de 30/hora e mensagem genérica quando não existe.
- API: autenticação por sessão, verificação de `Origin`, tamanho máximo, limite de pedidos, esquema por objeto; respostas 401/403/404/429 sem detalhes internos.

## 6. Matriz de ferramentas
Implementado e testado: selecionar (clique, Shift, marquee), mão/pan, caneta, marcador, borracha de traços, texto, nota adesiva, forma (retângulo/arredondado/elipse/triângulo/losango), conector (reta/ângulo/curva, setas, legenda, ancorado e a seguir os objetos), moldura, folha (A3, A4, A5, Carta, 16:9, quadrado; em branco, pautada, quadriculada, pontilhada, com margem, milimétrica, Cornell, plano cartesiano), mapa mental (filho com Tab/botão, organizar automaticamente), comentário. Edição: mover (a moldura/folha leva o conteúdo), redimensionar, rodar (Shift = 15°), duplicar, copiar/colar/cortar, apagar, bloquear, ordem, alinhar, distribuir, fixar à grelha, desfazer/refazer, atalhos (V H P M E T N R L F S C, Ctrl+Z/Y/D/A/0, setas, +/−, Espaço), menu de contexto, colar lista → várias notas, criação por teclado (Enter).
Integrações: nota → cartão de estudo (baralho «Quadro — nome»), nota → tarefa. Exportar PNG/SVG (tudo ou seleção) e JSON versionado (`studium.board` v1); importar JSON (objetos inválidos ignorados).

## 7. Não implementado (e por isso não aparece na interface)
Imagens, PDF e áudio no quadro (armazenamento privado já existe; falta fluxo de upload/leitura autenticada por quadro); equações LaTeX; tabelas e Kanban como objeto (existe modelo de três molduras); código; pressão da caneta; reconhecimento de formas; régua e laser; agrupar; fixar a objetos; edição em tempo real, presença e cursores; seguir apresentador, temporizador, votações e reações; partilha por turma; PDF multipágina; funcionamento offline com fila persistente; tutor IA; modelos criados pela comunidade. **Nada disto está simulado.**

## 8. Desempenho (limites assumidos)
Só se desenham objetos que intersectam o ecrã; um `<path>` por papel/folha (nunca milhares de elementos); grelha por `<pattern>` com densidade adaptada ao zoom; cache de SVG por objeto. Não foram feitas medições de carga: o limite de 4 000 objetos por quadro é conservador e deve ser validado com dispositivos reais.

## 9. Segurança e privacidade
Texto sempre escapado no SVG (teste de injeção); cores e enumerados por lista; ids por expressão regular; ficheiros importados validados objeto a objeto; notificações sem conteúdo do quadro; conversões para cartões/tarefas só para a conta de quem converte; dados de demonstração fictícios.

## 10. Testes
`tests/boards.test.ts` (23: esquema, escape, modelos, geometria, privacidade, papéis, comentários, revogação/validade, lixeira, sincronização, conflitos, bloqueio, limites, versões, JSON, duplicação, biblioteca, conversões, disciplina da escola). `e2e/boards.mjs` (30 passos em browser real: desenhar, nota, forma, mover/redimensionar/rodar, conector, borracha, folha, zoom/pan, colar lista, bloquear/alinhar, persistência, offline, exportações, versões, apresentação, definições, conversões, leitor/comentador/editor com duas contas, 404/403 na API, revogação, biblioteca, modelos, telemóvel sem overflow, axe, sem erros de consola). Capturas: `e2e/boardshots.mjs`.
