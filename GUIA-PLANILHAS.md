# SAGA – Guia das planilhas (planilha mestra)

A planilha mestra tem as colunas **Chave | Ano | Link | Ativo**. Cada linha aponta para uma planilha.
O link pode ser copiado direto do navegador. Ao trocar o ano no seletor, o SAGA só usa as linhas daquele ano.
As chaves marcadas como opcionais podem faltar: o sistema segue funcionando com os valores-padrão.

| Chave | Obrigatória? | Formato da planilha |
|---|---|---|
| **INTEGRADO** | sim | Horário realizado. Coluna A = data, B = horário, demais colunas = turmas; célula `DISCIPLINA - PROFESSOR` |
| **SUPERIOR** | sim | Igual ao Integrado |
| **PROFESSORES** | sim | `Nome` (completo), `Curto` (como aparece no horário) e, opcionais, `PRD 1`, `PRD 2`, `PGD 1`, `PGD 2` |
| **DESIGNACAO** | opcional | `DISCIPLINA`, `PROFESSOR`, `TURMA`, `CH` (em aulas). Integrado = CH anual; Superior = CH do semestre |
| **MATRIZ_INTEGRADO** / **MATRIZ_SUPERIOR** | opcional | Horário original, igual ao horário, com a data na coluna A. Cada semana colada vale da segunda-feira dela até a próxima semana mais abaixo |
| **INSTITUICAO** | opcional | `CAMPO`, `VALOR`: NOME, SIGLA, CAMPUS, DEPARTAMENTO, DEPARTAMENTO_SIGLA, ENDERECO, TELEFONE, EMAIL, DESENVOLVEDOR. Desde a v22 também: ETAPAS_INTEGRADO (padrão 4), ETAPAS_SUPERIOR (2), DIAS_LETIVOS_INTEGRADO (200, no ano), DIAS_LETIVOS_SUPERIOR (100, no semestre). Desde a v23, para a aba Informações: NOME_CURTO (ex.: Instituto Federal de Rondônia), COORDENACAO, CIDADE (ex.: Cacoal - RO) |
| **DATAS** | opcional | `CAMPO`, `VALOR`: INTEGRADO_1_INICIO, INTEGRADO_1_FIM, INTEGRADO_2_INICIO, INTEGRADO_2_FIM, SUPERIOR_1_INICIO, SUPERIOR_1_FIM, SUPERIOR_2_INICIO, SUPERIOR_2_FIM, RECUPERACAO_INICIO, RECUPERACAO_FIM, EXAME_INICIO, EXAME_FIM, CORTE_SEMESTRE. Datas de recuperação e exames aparecem na aba Informações; com mais de um período, numere: RECUPERACAO_1_INICIO / RECUPERACAO_1_FIM, RECUPERACAO_2_…, EXAME_INTEGRADO_INICIO / EXAME_INTEGRADO_FIM, EXAME_SUPERIOR_1_…, EXAME_SUPERIOR_2_…. Opcionais (v22), para apontar etapa atrasada: INTEGRADO_ETAPA_1_FIM a INTEGRADO_ETAPA_4_FIM, SUPERIOR_1_ETAPA_1_FIM, SUPERIOR_1_ETAPA_2_FIM, SUPERIOR_2_ETAPA_1_FIM, SUPERIOR_2_ETAPA_2_FIM |
| **FERIADOS** | opcional | `DATA`, `DESCRICAO`, `TIPO` (FERIADO ou EVENTO). Substitui a lista fixa do sistema. Um EVENTO aqui aparece só como aviso no dia; para atingir turmas e horários, use a planilha EVENTOS |
| **EVENTOS** | opcional | `DATA`, `DATA_FIM`, `HORARIO`, `TURMAS`, `EVENTO`, `CONTA_AULA` (v22). Ver a seção abaixo |
| **SABADOS** | opcional | `DATA`, `REFERENTE` (ex.: `14/03/2026`, `TERÇA-FEIRA`). Com esta planilha, só os sábados listados são letivos, e o "REFERENTE A" vem dela |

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
