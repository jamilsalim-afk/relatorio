# SAGA – Guia das planilhas (planilha mestra)

A planilha mestra tem as colunas **Chave | Ano | Link | Ativo**. Cada linha aponta para uma planilha.
O link pode ser copiado direto do navegador. Ao trocar o ano no seletor, o SAGA só usa as linhas daquele ano.
As chaves marcadas como opcionais podem faltar: o sistema segue funcionando com os valores-padrão.

| Chave | Obrigatória? | Formato da planilha |
|---|---|---|
| **INTEGRADO** | sim | Horário realizado. Coluna A = data, B = horário, demais colunas = turmas; célula `DISCIPLINA - PROFESSOR` |
| **SUPERIOR** | sim | Igual ao Integrado |
| **PROFESSORES** | sim | Coluna A = nome completo; coluna B = como aparece no horário (mais de uma grafia: separe por `;`) e, opcionais, o PRD/PGD em um de dois formatos: colunas `PRD 1`, `PRD 2`, `PGD 1`, `PGD 2` com texto (ex.: `SEXTA CEDO`) **ou** uma coluna por dia e turno marcada com **X** (`PRD - SEG M`, `PRD - SEG T` … `PGD SEX T`; M = manhã, T = tarde), como a planilha do IFRO Cacoal |
| **DESIGNACAO** | opcional | `DISCIPLINA`, `PROFESSOR`, `TURMA`, `CH` (em aulas). Integrado = CH anual; Superior = CH do semestre |
| **MATRIZ_INTEGRADO** / **MATRIZ_SUPERIOR** | opcional | Horário original, igual ao horário, com a data na coluna A. Cada semana colada vale da segunda-feira dela até a próxima semana mais abaixo |
| **INSTITUICAO** | opcional | `CAMPO`, `VALOR`: NOME, SIGLA, CAMPUS, DEPARTAMENTO, DEPARTAMENTO_SIGLA, ENDERECO, TELEFONE, EMAIL, DESENVOLVEDOR. Desde a v22 também: ETAPAS_INTEGRADO (padrão 4), ETAPAS_SUPERIOR (2), DIAS_LETIVOS_INTEGRADO (200, no ano), DIAS_LETIVOS_SUPERIOR (100, no semestre). Desde a v23, para a aba Informações: NOME_CURTO (ex.: Instituto Federal de Rondônia), COORDENACAO, CIDADE (ex.: Cacoal - RO) |
| **DATAS** | opcional | `CAMPO`, `VALOR`: INTEGRADO_1_INICIO, INTEGRADO_1_FIM, INTEGRADO_2_INICIO, INTEGRADO_2_FIM, SUPERIOR_1_INICIO, SUPERIOR_1_FIM, SUPERIOR_2_INICIO, SUPERIOR_2_FIM, RECUPERACAO_INICIO, RECUPERACAO_FIM, EXAME_INICIO, EXAME_FIM, CORTE_SEMESTRE. Datas de recuperação e exames aparecem na aba Informações; com mais de um período, numere: RECUPERACAO_1_INICIO / RECUPERACAO_1_FIM, RECUPERACAO_2_…, EXAME_INTEGRADO_INICIO / EXAME_INTEGRADO_FIM, EXAME_SUPERIOR_1_…, EXAME_SUPERIOR_2_…. Opcionais (v22), para apontar etapa atrasada: INTEGRADO_ETAPA_1_FIM a INTEGRADO_ETAPA_4_FIM, SUPERIOR_1_ETAPA_1_FIM, SUPERIOR_1_ETAPA_2_FIM, SUPERIOR_2_ETAPA_1_FIM, SUPERIOR_2_ETAPA_2_FIM |
| **FERIADOS** | opcional | `DATA`, `DESCRICAO`, `TIPO` (FERIADO ou EVENTO). Substitui a lista fixa do sistema. Um EVENTO aqui aparece só como aviso no dia; para atingir turmas e horários, use a planilha EVENTOS |
| **EVENTOS** | opcional | `DATA`, `DATA_FIM`, `HORARIO`, `TURMAS`, `EVENTO`, `CONTA_AULA` (formato oficial, ver a seção abaixo). O formato antigo `MODALIDADE, TIPO, ALVO, DATA, HORA_INICIO, HORA_FIM, DESCRICAO` também é lido: cada linha vale como evento que **não conta aula** naquele horário, e as linhas seguidas do mesmo evento viram uma só |
| **SABADOS** | opcional | `DATA`, `REFERENTE` (ex.: `14/03/2026`, `TERÇA-FEIRA`). Com esta planilha, só os sábados listados são letivos, e o "REFERENTE A" vem dela |
| **SABADOS_INTEGRADO** / **SABADOS_SUPERIOR** | opcional | Mesmas colunas da SABADOS, uma para cada modalidade (os sábados do Integrado e do Superior são diferentes). Têm prioridade sobre a SABADOS comum |
| **REGRAS** | opcional (v24) | `REGRA`, `MODALIDADE`, `VALOR`, `OBSERVACAO`. Regras do campus: o que é aula vaga, horários especiais, marcas de recuperação e exame, limites de turno (ver a seção abaixo). Sem esta planilha, valem as regras de hoje do IFRO Cacoal |

## PRD e PGD (planilha PROFESSORES)

- Em cada coluna, escreva o dia e o turno, por exemplo `SEGUNDA CEDO` ou `QUINTA TARDE`. Também valem MANHÃ, MATUTINO e VESPERTINO.
- Duas marcações no mesmo dia significam **dia inteiro**.
- Não existe PRD nem PGD à noite.
- PRD e PGD podem estar na mesma semana, mas nunca no mesmo turno. Se a planilha tiver isso, o relatório mostra um aviso.

## Cores dos cursos

Os cursos do IFRO Cacoal já têm cores próprias. Um curso novo, de outra instituição por exemplo, recebe uma cor automática que se mantém sempre a mesma. Assim os cursos continuam diferenciados.

## Eventos por turma (planilha EVENTOS, v22)

| DATA | DATA_FIM | HORARIO | TURMAS | EVENTO | CONTA_AULA |
|---|---|---|---|---|---|
| 15/03/2027 | | | TODAS | Abertura do ano letivo | SIM |
| 22/04/2027 | | 07:30-11:40 | 1A AGROPECUÁRIA; 1B AGROPECUÁRIA | Palestra Uso de Agrotóxicos | SIM |
| 10/05/2027 | 12/05/2027 | MATUTINO | INFORMÁTICA | Semana de Tecnologia | NÃO |

- **DATA_FIM:** opcional, para eventos de vários dias.
- **HORARIO:** vazio = dia inteiro; um intervalo (`07:30-11:40`); ou um turno (`MATUTINO`, `VESPERTINO`, `NOTURNO`).
- **TURMAS:** `TODAS`, `INTEGRADO`, `SUPERIOR`, o nome de um curso (ex.: `INFORMÁTICA`) ou uma lista de turmas separadas por `;`.
- **CONTA_AULA = SIM** (ou vazio): a aula continua na planilha de horário, conta normalmente e sai nos relatórios como `NORMAL (EVENTO "nome")`.
- **CONTA_AULA = NÃO:** a célula da planilha de horário deve ficar **vazia**. Se ainda tiver aula, o SAGA avisa o DAPE (ao entrar, no painel de Etapas e no resumo de segunda). Até corrigir, a aula não é contada. O horário esvaziado pelo evento não gera débito.

## Etapas (bimestres) e balanço do calendário (v22)

- Relatórios → **Etapas (bimestres) e calendário (DAPE)**.
- A etapa é contada por disciplina, em aulas: Integrado CH ÷ 4 no ano; Superior CH ÷ 2 no semestre. A CH vem da planilha DESIGNACAO.
- O balanço mostra, em cada semestre, quantas vezes cada dia da semana acontece mais os sábados letivos que o representam. Cada dia precisa fechar 20 semanas (ex.: 16 segundas + 4 sábados "referente a segunda").
- Para os sábados entrarem no dia certo, use a planilha SABADOS (ou "REFERENTE A …" escrito no horário).

## Trocas de aula entre professores (v23)

Não usa planilha nova da mestra: os pedidos ficam na planilha **privada** do Apps Script, na aba **Trocas** (criada por `configurarPlanilha`). Só aparecem como colegas os professores cadastrados na aba **Acesso**, e os e-mails vêm dela.

- **Troca:** na mesma turma, a aula do professor e a do colega trocam de horário.
- **Substituição:** o colega dá aula no horário do professor (ele escolhe a disciplina); o professor fica devendo 1 aula.
- **Devolução:** quem tem aula a receber pede ao colega que deve.
- O aceite do colega basta. Depois do aceite, a equipe da aba **Notificar** recebe um e-mail com o que mudar na planilha de horário; o DAPE altera a planilha e marca a troca como **lançada** em Solicitações.

## Regras do campus (planilha REGRAS, v24)

| REGRA | MODALIDADE | VALOR | O que faz |
|---|---|---|---|
| TEXTO_VAGA | TODAS | ESTUDOS INDIVIDUAIS | Célula com este texto conta como aula vaga (além da célula vazia). Uma linha por texto |
| TEXTO_NAO_AULA | TODAS | INTERVALO | Texto que não é aula |
| HORARIO_ESPECIAL | TODAS | 13:00-13:50 | (v25) Só aulas com as marcas de MARCAS_HORARIO_ESPECIAL, lançadas pelo DAPE; nunca é vaga; sem pedido nem troca; aula sem marca ali gera aviso |
| HORARIO_ESPECIAL | INTEGRADO | 17:30-18:20 | (v25) Idem, só no Integrado |
| HORARIO_SO_PEDIDO | SUPERIOR | 17:30-18:20 | (v25) Aula normal permitida (Zootecnia); fora da lista pública de vagas, mas pode ser pedido na área restrita |
| MARCAS_HORARIO_ESPECIAL | TODAS | [R] / [+] / [REC] / [EX] | (v25) Marcas aceitas no horário especial (uma linha por marca) |
| HORARIO_NAO_VAGO | (modalidade) | hh:mm-hh:mm | Nunca é vaga nem aceita pedido, mas aula normal é permitida |
| PAUSA_ALMOCO / PAUSA_JANTAR | TODAS | 12:00-13:00 / 18:20-19:00 | (v25) Separadores ALMOÇO e JANTAR nas grades e conferência dos turnos |
| MARCA_REC / MARCA_EX | TODAS | [REC] / [EX] | Como a recuperação e o exame são marcados na célula |
| TURNO_MANHA_ATE / TURNO_TARDE_ATE | TODAS | 12:00 / 18:20 | Aula que começa antes deste horário é da manhã / da tarde (PRD/PGD, vagas, eventos por turno) |

- **MODALIDADE:** INTEGRADO, SUPERIOR ou TODAS (vazio = TODAS).
- O que a planilha trouxer para uma regra substitui o padrão daquela regra. Regra ausente = padrão.
- Os horários das aulas (inclusive dos laboratórios) vêm sempre das planilhas de horário; não há lista de horários no código.
- **Nenhum horário fica no código.** Sem TURNO_ e PAUSA_, o SAGA deduz almoço e jantar pelas maiores lacunas da planilha de horário (o Diagnóstico mostra o que foi deduzido).
- As regras antigas HORARIO_SO_REC_EX e HORARIO_SEM_AULA (v24) continuam aceitas e valem como HORARIO_ESPECIAL.

## Aulas juntas na mesma célula (v25)

- Duas ou mais aulas ao mesmo tempo na mesma turma (visita técnica, aula interdisciplinar): escreva na célula as aulas ligadas por **" + "** (espaço, mais, espaço).
  - `Biologia - Josimar + Química - Paula` → 1 aula de Biologia (Josimar) e 1 de Química (Paula); as duas disciplinas contam na CH.
  - `Biologia - Josimar + Paula` → a mesma disciplina com dois professores: 1 aula para a disciplina e 1 aula para cada professor na RAD.
  - Visita técnica que ocupa a aula de outro professor: escreva todas as aulas envolvidas, ex.: `Matemática - Ana + Biologia - Josimar`.
- A marca **[+]** (aula extra) continua igual e nunca é confundida: só vale o + solto, fora de colchetes. Ex.: `Biologia - Josimar [+] + Química - Paula` = aula extra de Biologia + aula normal de Química.
- Cada parte pode ter a própria marca ([R], [REC], [EX], [+]).

## Recuperação e exame nos relatórios (v24)

- Os relatórios de Disciplina, Turma e Professor mostram **NORMAIS**, **REC**, **EX** e **TOTAL GERAL**.
- A CH da disciplina (40, 60, 80, 100, 120), o débito, a projeção e as etapas contam **só as normais**.
- A aula dada pelo professor (RAD, ranking) conta tudo, com REC e EX em colunas próprias.

## Conferir as planilhas (v24)

Entre como DAPE → Relatórios → **Diagnóstico das planilhas**. Para preparar o ano seguinte, use **Virada de ano**.


---

## v26 (16/12/2026) — abas novas e mudanças

Todas as abas novas seguem o desenho de tabela de banco de dados: uma linha por registro, chave única e colunas fixas. Cada uma entra na planilha mestra com a chave, o ano, o link (com o gid da aba) e Ativo = SIM.

### CURSOS (uma linha por curso)
| Coluna | Para que serve |
|---|---|
| CHAVE | Como o curso aparece no título da turma, sem número e letra (ex.: AGROPECUÁRIA). Única. |
| NOME | Nome completo do curso. |
| ABREVIACAO | Usada onde falta espaço (ex.: AGROP.). |
| MODALIDADE | Chave da modalidade (opcional). |
| COR | Cor forte (#rrggbb): faixa do PDF e borda do cabeçalho. |
| COR_FUNDO | Cor clara das células (opcional; vazia = deduzida da COR). |
| COR_FUNDO_ESCURO | Fundo no tema escuro (opcional). |

O curso é reconhecido pelo nome inteiro: "GEOLOGIA" não vira "GEOGRAFIA". Curso fora da aba recebe nome e cor automáticos.

### MARCACOES (uma linha por atividade que não é disciplina)
| Coluna | Para que serve |
|---|---|
| TEXTO | Como aparece na célula (ex.: RESERVA ENSINO). |
| ROTULO | Nome na legenda e nas mensagens. |
| COR / COR_FUNDO | Cor do texto e do fundo na tela. |
| COR_PDF | Cor da célula no PDF, se for diferente (opcional). |
| CONTA_COMO_AULA | SIM ou NÃO. |
| LEGENDA | SIM ou NÃO (aparece na legenda do PDF). |

No código ficam só as palavras de estrutura: INTERVALO, ALMOÇO, JANTAR, FERIADO, RECESSO e EVENTO. Os textos de **aula vaga** continuam na REGRAS (TEXTO_VAGA).

### MODALIDADES (uma linha por modalidade)
| Coluna | Para que serve |
|---|---|
| CHAVE | Igual à chave da planilha de horário na mestra (INTEGRADO, SUPERIOR, SUBSEQUENTE…). |
| NOME | Nome completo ("Cursos integrados"). |
| ROTULO | Nome curto do botão ("Integrado"). |
| CALENDARIO | ANUAL ou SEMESTRAL. |
| ETAPAS / DIAS_LETIVOS | No ano ou no semestre. |
| ORDEM | Ordem dos botões. |

Sem a aba, o SAGA deduz as modalidades pelas chaves de horário da mestra. Com uma modalidade só, o seletor some; até 4, botões; mais de 4, lista.

### SABADOS_<MODALIDADE>
Uma aba de sábados letivos por modalidade (SABADOS_INTEGRADO, SABADOS_SUPERIOR, SABADOS_SUBSEQUENTE…). A planilha SABADOS comum saiu.

### DATAS — recuperação e exame pelo período
Chaves `RECUPERACAO_<MODALIDADE>[_n]_INICIO/FIM` e `EXAME_<MODALIDADE>[_n]_INICIO/FIM` (ex.: RECUPERACAO_INTEGRADO_1_INICIO). Sem modalidade no nome, o período vale para todas.
- Dentro do período, toda aula conta como RECUPERAÇÃO (ou EXAME), sem escrever nada na célula.
- Aula normal dentro do período leva **[N]** (marca configurável na REGRAS: MARCA_NORMAL).
- Fora do período, [REC] e [EX] continuam valendo.
- A palavra RECUPERAÇÃO, EXAME ou AULA NORMAL aparece por extenso na célula, na tela e nos PDFs.

### EVENTOS
Só o formato DATA | DATA_FIM | HORARIO | TURMAS | EVENTO | CONTA_AULA (o formato antigo de uma linha por horário saiu).

### INSTITUICAO
Nenhum dado de instituição fica no código. Ano sem a aba usa a do ano mais próximo que tiver (o Diagnóstico avisa). A data do RAD usa o campo CIDADE.

### Planilha privada (Apps Script) — abas criadas sozinhas
- **Caderno** (só o DAPE): anotações e programações (Prevista, Confirmada, Não saiu, Cancelada).
- **Avisos** e **AvisosCiente**: mural de avisos do DAPE e quem marcou "Ciente".

## v27 — Geração de horário, Fase 1 (item AP, 17/12/2026)

**DESIGNACAO** ganhou colunas opcionais (o SAGA acha pelo título):
| Coluna | Para que serve |
|---|---|
| JUNCAO | Mesmo código (J1, J2…) = uma aula só para todas as turmas do grupo, no mesmo horário (só na montagem; a contagem não muda) |
| SEPARAR | Mesmo código (S1, S2…) = disciplinas que nunca podem ficar no mesmo horário (alunos em comum). Vários códigos: `S1;S3` |
| AMBIENTE | Chave da aba AMBIENTES (QUADRA, LABINF2, LABINF3, LABINF4) |
| ANP | Quantas aulas da semana são não presenciais (ex.: 1) |

Aulas por semana = CH ÷ GERAR_DIVISOR_CH (INTEGRADO 40, SUPERIOR 20). **Nome de disciplina nunca usa " - "** (o hífen separa disciplina e professor na célula): use ":" (ex.: "Optativa I: Probabilidade"). O Diagnóstico avisa.

**AMBIENTES** (Complementares): CHAVE | NOME | TIPO | USO_EXCLUSIVO | PREFERENCIA_TURNO | OBSERVACAO. USO_EXCLUSIVO = SIM: uma turma por vez.

**REGRAS** — novas regras da geração (nenhum número fica no código): GERAR_PROF_MAX_AULAS_DIA, GERAR_PROF_JORNADA_MAX, GERAR_PROF_INTERJORNADA, GERAR_PROF_MAX_TURNOS, GERAR_TURMA_MAX_AULAS_DIA, GERAR_DISCIPLINA_MAX_DIA, GERAR_DIVISOR_CH, GERAR_EVITAR (ex.: SEX-N), GERAR_ANP (ex.: `AGRONEGÓCIO: SEX-N; SEX-T`), GERAR_AGRUPAR_2, GERAR_AGRUPAR_4.

**Planilha "SAGA 2027 - MATRIZ"** (Drive do DAPE), cadastrada na mestra: MATRIZ (gid 0), VERSOES (1), ACORDOS (2), REC_EXAME (3), EXPORTACOES (4). Precisa estar como "qualquer pessoa com o link pode ver". Nunca guarda motivo pessoal.

**Formulário de demandas**: perguntas novas (agrupamento de 3 e de 5 aulas; "não posso" na 1ª/última aula por dia e turno); o DAPE edita a demanda de um professor ("Editar") e importa respostas de outro formulário ("Importar respostas (arquivo)", .json).

**Turmas: particularidades**: botão "Copiar bloqueios e turno para outras turmas".

**Relatórios → Geração de horário: conferência (DAPE)**: pendências, capacidade das turmas, uso dos ambientes, carga × horários possíveis de cada professor.

## v27 — Geração de horário, Fase 2 (item AQ, 17/12/2026)

**Relatórios → "Geração de horário: gerar matriz (DAPE)"**: escolhe o período, o modo (gerar do zero / ajustar a matriz em vigor mexendo o mínimo) e o número de tentativas; o SAGA monta o horário no próprio navegador (nada sai para fora), mostra por turma, professor ou ambiente, lista o que não coube (com o motivo) e os blocos divididos para caber. Clique numa aula para movê-la (só aparecem lugares que respeitam as regras de ouro) ou em "Procurar lugar" para encaixar o que sobrou. "Aprovar e gravar na MATRIZ" grava uma versão nova (V1, V2…) com a data de vigência; as anteriores ficam guardadas. PDF: uma grade por turma.

**Planilha "SAGA 2027 - MATRIZ" → aba SUGESTOES** (gid 6, cadastrada na mestra): PERIODO | PROFESSOR | DIA | HORARIO | TURMA | DISCIPLINA | OBSERVACAO — horários sugeridos pelos professores; o gerador tenta mantê-los (preferência forte).

**Turno das turmas**: o gerador usa o campo "Turno" das particularidades (Integral, Matutino, Vespertino, Noturno ou combinações). Sem turno informado, a turma pode receber aula em todos os turnos da planilha de horário — preencha antes de gerar.

**CURSOS → coluna TURNOS** (v27, nº 249): turnos em que o curso tem aula (MATUTINO; VESPERTINO; NOTURNO, separados por ";"). O gerador usa o turno das particularidades da turma, se houver; senão, o do curso. Junção (JUNCAO) só acontece no turno em comum das turmas; sem turno em comum, as aulas são montadas separadas e a tela avisa.

**DESIGNACAO → coluna PERIODO** (v27, nº 250): ANUAL (Integrado), SEMESTRE 1 ou SEMESTRE 2 (Superior), com lista suspensa. A conferência e o gerador de AAAA/1 usam ANUAL + SEMESTRE 1; os de AAAA/2 usam ANUAL + SEMESTRE 2. Vazio = vale o ano todo. As disciplinas do 2º semestre do Superior entram como linhas novas com SEMESTRE 2.
