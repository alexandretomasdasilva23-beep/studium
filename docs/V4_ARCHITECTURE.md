# Studium V4 — arquitetura académica (decisões e estado)

## Mapeamento do modelo existente para o modelo V4
| Conceito V4 | Implementação | Notas |
|---|---|---|
| Disciplina do catálogo (`SubjectDefinition`) | `subject_definitions` (id estável, área, nome PT/EN, aliases, níveis indicativos, cor, estado, versão) | 99 definições iniciais em `src/server/catalog/data.ts`. Seed **versionada e idempotente** (`ensureCatalog`): só reescreve se `CATALOG_VERSION` muda; nunca apaga (marca `deprecated`). Sem dados pessoais. |
| Disciplina da escola (`SchoolSubject`) | `school_subjects` (org, definição opcional, nome, código, nível) | Pode ser local (sem catálogo) — nunca altera o catálogo partilhado. Única por (escola, definição). |
| Turma administrativa | `class_groups` (já existia) | `school_year` continua texto livre; **não há ainda entidade Ano letivo**. |
| Sala de disciplina (`CourseOffering`) | `subjects` com `scope='org'` (já existia) + `definition_id`, `school_subject_id` | Única por (turma, disciplina da escola) enquanto não arquivada. Salas antigas ficam intactas; `linkSubjectsToCatalog` liga-as ao catálogo **apenas por nome exato** (sem adivinhar equivalências) e é idempotente. |
| Matrícula (`Enrollment`) | `class_group_members` (já existia) | **Lacuna:** o acesso do aluno a uma sala deriva da pertença à turma. Não existe matrícula por sala (opcionais, exceções, estados, datas). |
| Disciplina pessoal | `subjects` com `scope='personal'` + `definition_id` | Privada; nunca visível à escola. Escolher do catálogo não cria matrícula. |
| Código de adesão | `join_codes` (hash SHA-256, últimos 2 caracteres, validade, máx. utilizações, revogação) | Escopo **turma**, papel **aluno**. 10 caracteres de um alfabeto de 32 (≈ 50 bits), mostrado **uma só vez**. |

## Mudança de autorização (regressão controlada)
`subjectAccess` mudou: numa sala **com titular atribuído**, só o titular (e gestores) a gerem; antes, qualquer professor da turma geria todas as salas da turma. Salas **sem titular** mantêm a regra antiga da turma. A listagem de salas (`listOrgSubjects`, `myRooms`) segue a mesma regra. Coberto por testes (`tests/v4.test.ts`) e pelo E2E de isolamento. Os 98 testes anteriores continuaram a passar.

## Fluxos implementados
1. **Aluno independente:** `/app/disciplinas/adicionar` — pesquisa sem acentos (PT/EN/sinónimos), filtro por área e nível, escolha múltipla, já-adicionadas desativadas, reativa arquivadas, sem duplicados; criação personalizada continua disponível.
2. **Gestor:** `Gestão › Estrutura` — oferta da escola (catálogo + local), criação de salas **em massa** para uma turma (disciplinas obrigatórias + professor de cada uma; opcionais não atribuídas; existentes ignoradas), geração/revogação de códigos de adesão por turma.
3. **Aluno:** `/app/turmas` — «Minhas turmas» (cartões por escola) e «Aderir a uma turma» com pré-visualização mínima (escola e turma) antes de confirmar.

## Segurança dos códigos
- Só o hash fica na base de dados; o código em claro aparece uma vez ao gerar.
- Erro único para inválido/expirado/revogado/esgotado/escola suspensa (sem enumeração); limite de 10 tentativas por utilizador em 15 min (pré-visualização e adesão); limite de 20 códigos/hora por docente.
- Adesão idempotente (não gasta utilizações se já é membro); nunca eleva papéis: professor/gestor que use um código de aluno mantém o papel e não é inscrito como aluno; encarregados e membros suspensos são recusados.
- O código de uma escola não funciona noutra (o hash resolve para uma única turma/escola).
- **Limite conhecido:** o limite de tentativas é por utilizador autenticado, não por IP. Um atacante com muitas contas descartáveis poderia tentar mais; mitigação futura: limite global e por IP.

## Fora do âmbito desta fatia (não implementado)
Ano letivo como entidade; assistente de configuração; importação CSV de turmas/disciplinas/matrículas (só existe a de convites); transferência de alunos com pré-visualização; arquivo de turma/sala e duplicação de modelos; matrícula por sala e opcionais; co-docentes/substituições; códigos de sala (só de turma); pedidos de adesão com aprovação; convites por email (sem fornecedor); validação do catálogo contra a DGE (os níveis são **indicativos**); tópicos nas disciplinas pessoais; ligação inteligente destaque→flashcard→agenda; horários recorrentes.
