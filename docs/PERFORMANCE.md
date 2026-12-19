# Desempenho — o que foi medido e o que não foi

## Medido (local, dados de demonstração, PGlite)
Contagem de consultas à base de dados por pedido de página (`STUDIUM_QUERY_LOG=1`, `e2e/perf.mjs`):

| Página | Antes | Depois |
|---|---|---|
| Painel do aluno de escola | 13 | 9 |
| Sala de disciplina (aluno) | 10 | 6 |
| Gestão › Estrutura | 25 | 12 |
| Gestão › Turmas / Pessoas | 14 | 8 |
| Painel do administrador | 16 | 11 |

Causas corrigidas: a mesma leitura (escolas do utilizador, pertença, disciplina) repetida pelo layout, pela página e por componentes — agora memoizada **por pedido** (`src/server/reqMemo.ts`, invalidada após escritas); as leituras do cabeçalho passaram a correr **em paralelo**; os códigos de adesão deixaram de ser lidos turma a turma.

## Não medido
- **Tempo real no alojamento (Render + Neon):** não há medições. Em PGlite local cada consulta custa microssegundos, por isso estes números só provam a redução de **idas à base de dados**, que é o que pesa quando a base está noutra máquina ou região.
- Cada ida à base de dados paga a latência de rede entre o serviço e a base. Se estiverem em regiões diferentes (ex.: serviço nos EUA, base em Frankfurt), cada página soma dezenas a centenas de milissegundos por consulta sequencial.

## O que depende de decisões/infraestrutura
1. Pôr o serviço e a base de dados **na mesma região**.
2. Planos que não adormecem (serviço e base de dados).
3. Mais CPU/memória no serviço.
Nenhum destes é alterado pelo código.

## Próximos passos de código
Paralelizar mais leituras nas páginas mais pesadas (painel, comunicação), reduzir o tamanho do JavaScript do cliente e medir com um servidor PostgreSQL real e latência simulada.
