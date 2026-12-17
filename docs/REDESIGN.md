# Redesign do Studium — registo de execução

Ponto de partida: `STUDIUM_Prompt_Redesign_Profissional.md`. Estado: redesign aplicado a todas as áreas principais; ver "Limites" no fim.

## Sistema de design (tokens em `src/app/globals.css`)
- **Cor**: acento teal profundo (`--accent #0d5f6e`; no escuro `#5cc0cf`), texto grafite, neutros frios; estados `--success/--warn/--danger/--info`. Texto secundário `--text-3` cumpre AA (verificado com axe, claro e escuro).
- **Tipografia**: Inter Variable (interface), Fraunces Variable (títulos de landing e autenticação). Números tabulares nas tabelas e métricas.
- **Espaço/forma**: escala `--sp-*`, raios `--r-*`, painéis planos com borda; largura de conteúdo 1360 px, sidebar 248 px (recolhível).
- **Temas**: claro e escuro reais (tokens próprios, sem inversão automática), mais preferência do sistema.
- **Ícones**: conjunto SVG único (`src/components/icons.tsx`); sem emojis.

## Navegação (por papel)
| Papel | Navegação | Página inicial |
|---|---|---|
| Espaço pessoal | Visão geral (Início, Agenda) · Espaço de estudo (Disciplinas, Estúdio, Estudar) · Comunicação e ferramentas · Atalhos | Painel pessoal |
| Aluno (escola) | Início, Agenda · Disciplinas · atalhos | Prazos e entregas |
| Professor | idem + corrigir | Entregas por corrigir |
| Administrador | + Gestão (visão geral, turmas, pessoas, encarregados, convites, académico, auditoria) | Estado da escola |
| Encarregado | Só «Família» | Família |
- Seletor de espaço, pesquisa (`/`), notificações, menu de conta. Telemóvel: barra inferior com 4 itens + «Mais».
- Disciplina com separadores persistentes: Visão geral · Conteúdos · Trabalhos · Avaliações · Ficheiros · Discussões · Aulas.

## Páginas redesenhadas
Landing (capturas reais da app, sem preços/testemunhos inventados), autenticação (layout dividido), painéis por papel, disciplina e separadores, mensagens (lista de canais + conversa + compositor fixo; sem contadores de não lidas falsos; a atualização é por sondagem e está descrita como tal), pauta (barra de filtros, tabela com coluna fixa, estados «Sem avaliação / Por corrigir / Em falta», escala da escola), gestão modular, agenda (dia/semana/mês/lista, grelha horária, linha de agora, mini-calendário), estúdio, estudar, definições, família.

## Dados de demonstração
`npm run db:seed` (base mínima) e `npm run db:seed-demo` (18 alunos fictícios, 2 docentes extra, 5 disciplinas, trabalhos em estados variados, `vazio@demo.test` para estados vazios). Recusa correr em produção. Palavra-passe de desenvolvimento: `demo-password-123`.

## Antes / depois
Capturas anteriores em `e2e/out/vista-*.png` e `e2e/out/v1-*`; novas em `e2e/redesign/` (1440×900 e 390×844; claro e escuro). Problemas encontrados na revisão visual e corrigidos: texto de escala com marcador por interpolar (`0–{{n}}`), botão fantasma branco sobre branco, nomes de linha em maiúsculas, separadores de breadcrumb duplicados, célula vazia na faixa de métricas em ecrã estreito, cabeçalho de página espremido no telemóvel, contraste do texto atenuado, papéis ARIA inválidos na grelha da agenda, rótulo «Aluno» no singular numa contagem.

## Verificação
`tsc` limpo; 91 testes unitários; 80 verificações E2E (inclui axe WCAG 2.2 AA, isolamento entre turmas/escolas, responsivo); build de produção.

## Limites (sem os esconder)
- Não é um produto pronto para vender: sem email real, IA, vídeo próprio, chat/edição em tempo real, nem revisão jurídica/segurança independente.
- Revisão visual feita por capturas em Chromium; não foi testado em Safari/Firefox nem em dispositivos reais.
- Alguns ecrãs secundários (editor de nota, página de baralho, correção) receberam só os tokens novos, sem reestruturação profunda.
