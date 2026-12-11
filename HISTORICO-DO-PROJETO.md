# SAGA – Sistema Autônomo de Gestão Acadêmica
## Histórico, decisões e memorial técnico do projeto

> Projeto de mestrado de Jamil Salim. O SAGA é a evolução do SGP (Sistema de Gestão Pedagógica, registrado no INPI). O nome antigo não é mais usado no sistema.
> Instituição: IFRO – Campus Cacoal, Departamento de Apoio ao Ensino (DAPE).
> Última atualização deste documento: 11/12/2026 (versão v23 do sistema).

**Como usar este documento.** Ele é atualizado a cada versão, e cada pedido do autor fica registrado na seção 18. Ele e registra o que foi feito, por que foi feito e como foi verificado. As seções 2 a 4, 8 a 12 e 15 servem de rascunho para a introdução, a metodologia, o desenvolvimento e as considerações finais da dissertação. As seções 13 e 14 trazem a cronologia e as decisões, para citar com datas.
Itens marcados com **[a confirmar]** são propostas de redação ou hipóteses que ainda dependem do autor.

---

## 1. Identificação

| Item | Descrição |
|---|---|
| Nome | SAGA – Sistema Autônomo de Gestão Acadêmica |
| Antecessor | SGP – Sistema de Gestão Pedagógica (registro INPI) |
| Local de uso | IFRO Campus Cacoal – DAPE |
| Público | Estudantes, professores, coordenações, DAPE e direção de ensino |
| Publicação | Site estático (GitHub Pages: `jamilsalim-afk.github.io/relatorio`) |
| Dados | Planilhas do Google, lidas em CSV; área restrita no Google Apps Script |
| Custo de infraestrutura | Zero (serviços gratuitos já usados pela instituição) |

## 2. Contexto e problema

O horário de aulas do campus é montado e mantido pelo DAPE em planilhas do Google, uma para os cursos integrados e outra para os superiores. Cada linha da planilha é um horário de um dia letivo, e cada coluna é uma turma. As planilhas são boas para montar e editar o horário, mas ruins para consulta e controle:

- estudantes e professores precisam abrir planilhas grandes para descobrir onde e quando há aula;
- contar aulas por professor, disciplina ou semestre (para a RAD, por exemplo) é manual e sujeito a erro;
- não há como comparar o que foi planejado (a matriz e a carga horária designada) com o que de fato aconteceu;
- pedidos de aula vaga e as respostas do DAPE circulam por mensagens, sem registro único;
- a consulta precisa funcionar bem no celular e ser acessível a pessoas com deficiência.

**Pergunta norteadora [a confirmar]:** como transformar as planilhas que o DAPE já usa em um sistema de consulta, controle e acompanhamento da carga horária, sem custo de infraestrutura e sem mudar a rotina de quem monta o horário?

## 3. Objetivos [a confirmar]

**Geral.** Desenvolver e avaliar um sistema web autônomo que use as planilhas de horário já existentes para oferecer consulta pública acessível e ferramentas de gestão e controle da carga horária docente.

**Específicos:**
1. Publicar horários, turmas, laboratórios e estatísticas em uma interface pensada primeiro para o celular e acessível (WCAG 2.1 AA e eMAG).
2. Automatizar relatórios acadêmicos (por disciplina, turma e professor, RAD, carga horária oficial, ranking e aulas diárias) com PDF padronizado.
3. Comparar o horário realizado com a matriz e a designação oficial, para medir o cumprimento da carga horária e o débito de aulas.
4. Organizar o pedido de aula vaga com autenticação, aprovação pelo DAPE, notificação por e-mail e registro (log).
5. Detectar automaticamente as alterações no horário e avisar quem está com o sistema aberto.

## 4. Visão geral do sistema

**Área pública (sem login)**
- **Horários:** a semana inteira, dia a dia. Tem busca por professor ou disciplina e a caixa "Quero ver apenas os sábados", que substituiu a antiga aba Sábados. Gera PDF.
- **Turmas:** a ficha semanal de cada turma, que vira uma agenda por dia no celular.
- **Laboratórios:** a ocupação dos laboratórios.
- **Estatísticas:** as disciplinas e as aulas por modalidade.
- **Dashboard:** dias letivos, quantidade de aulas, sábados letivos, recuperações e exames, com o andamento do período letivo.

**Área restrita (SIAPE e senha)**
- **Fichas dos professores.**
- **Relatórios:** Disciplina, Turma, Professor, RAD (anual, 1º e 2º semestre), Carga horária oficial, Ranking de aulas e Aulas diárias. Todos têm PDF.
- **Solicitações:** o professor pede uma aula vaga, e o DAPE aprova ou recusa cada aula no Painel do DAPE.

**Recursos transversais**
- seletor de ano letivo (pela planilha mestra);
- aviso automático de alterações a cada 1 minuto (era 3 até a v17);
- painel de acessibilidade e VLibras;
- tema escuro;
- instalação como aplicativo (manifest).

## 5. Arquitetura e tecnologias

```
 Planilhas Google (DAPE)            Navegador (celular ou computador)
 ┌──────────────────────┐   CSV    ┌──────────────────────────────────┐
 │ Planilha mestra      │ ───────► │ SAGA (HTML + CSS + JavaScript)   │
 │  ├ INTEGRADO         │          │  • leitura e processamento        │
 │  ├ SUPERIOR          │          │  • telas, relatórios, PDF (jsPDF) │
 │  ├ PROFESSORES       │          │  • aviso de alterações            │
 │  ├ DESIGNACAO        │          └──────────────┬───────────────────┘
 │  └ MATRIZ_*          │                         │ login e pedidos (HTTPS)
 └──────────────────────┘                         ▼
                                   ┌──────────────────────────────────┐
                                   │ Google Apps Script (área restrita)│
                                   │  planilha privada: Acesso,        │
                                   │  Solicitacoes, Notificar, Log     │
                                   │  e-mail (MailApp)                 │
                                   └──────────────────────────────────┘
```

| Camada | Tecnologia | Por quê |
|---|---|---|
| Interface | HTML, CSS e JavaScript puros (sem framework) | Hospedagem estática gratuita, sem etapa de compilação, fácil de manter pela equipe |
| Hospedagem | GitHub Pages | Gratuita, HTTPS, versionamento pelo próprio GitHub |
| Dados públicos | Google Planilhas exportadas em CSV | O DAPE já monta o horário nelas; o sistema não muda a rotina de trabalho |
| Área restrita | Google Apps Script (Web App) | Gratuito, roda na conta institucional, envia e-mail, guarda dados numa planilha privada |
| PDF | jsPDF + jsPDF-AutoTable | O PDF é gerado no próprio navegador, sem servidor |
| Fonte | Atkinson Hyperlegible Next | Feita para leitura por pessoas com baixa visão |
| Acessibilidade | VLibras (governo federal) | Tradução para Libras |

**Módulos do código (pasta `js/`):**
- `core.js`: leitura de CSV e regra do que é aula.
- `base.js`: planilha mestra, ano e carregamento.
- `horario.js`: horários, sábados e PDF do horário.
- `professor.js`, `turma.js` e `laboratorios.js`: fichas.
- `relatorios.js`: relatórios acadêmicos.
- `rad.js`: RAD.
- `carga-horaria.js`: carga horária oficial, ranking e aulas diárias.
- `dashboard.js` e `projecao.js`.
- `pdf-padrao.js`: cabeçalho e rodapé comuns a todos os PDFs.
- `monitor-alteracoes.js`: aviso de alterações.
- `area-restrita.js`: login e solicitações.
- `ui.js`: navegação, acessibilidade e tema.

O backend fica em `apps-script/Codigo.gs`.

## 6. Fontes de dados (planilha mestra)

A planilha mestra tem as colunas **Chave | Ano | Link | Ativo**. Ao trocar o ano no seletor, o sistema carrega só os links daquele ano.

| Chave | Conteúdo | Formato |
|---|---|---|
| INTEGRADO / SUPERIOR | Horário realizado | Col. A = data, B = horário, demais = turmas; célula "DISCIPLINA - PROFESSOR" |
| PROFESSORES | Nome completo e nome curto | Nome curto = como aparece no horário |
| DESIGNACAO | Carga horária oficial | DISCIPLINA, PROFESSOR, TURMA, CH (em aulas). Integrado = CH anual; Superior = CH do semestre |
| MATRIZ_INTEGRADO / MATRIZ_SUPERIOR | Horário original (planejado) | Igual ao horário. Cada semana copiada vale da sua segunda-feira até a próxima versão mais abaixo |

Marcações usadas nas células:
- [R] ou [REP]: reposição;
- [+]: aula extra;
- [REC]: recuperação;
- [EX]: exame;
- *: marcação avulsa.

O sistema aceita qualquer link do Google Planilhas e o converte sozinho para CSV (v16).

## 7. Regras de negócio

1. **O que é aula:** a célula "DISCIPLINA - PROFESSOR".
   - Não contam: Reserva ensino, Estudos individuais, PPS/Atendimento, Reunião, CAED/Pré-conselho, eventos, o nome da turma e "*".
   - **Recuperação e exame contam**, porque são aulas ministradas (v15).
2. **Sábado letivo:** só conta se houver pelo menos uma aula prevista. Um sábado só com [R], [+] ou * não torna o dia letivo.
3. **Aula vaga (solicitação):**
   - só de segunda a sexta, porque o sábado complementa a carga horária;
   - nas próximas 3 semanas, fora de feriados;
   - em Estudos individuais, Reserva ensino ou célula vazia dentro do turno da turma;
   - até 6 aulas seguidas, e o intervalo não interrompe a sequência;
   - a disciplina vem da lista anual do professor;
   - o DAPE decide cada aula separadamente;
   - ao aprovar, os pedidos concorrentes do mesmo horário são recusados automaticamente.
4. **RAD:** total de aulas e média semanal (total ÷ semanas letivas), no ano e por semestre. Semestre pela data: 1º até 15/07, 2º a partir de 16/07.
5. **Carga horária oficial:**
   - dadas = até hoje, fora de feriado;
   - previstas = depois de hoje;
   - % cumprido = dadas ÷ CH;
   - saldo = (dadas + previstas) − CH.
6. **Débito pela matriz:** semana a semana, compara as aulas que o professor tinha na matriz vigente com as que ele deu.
   - Conta como dada aparecer normal, com [+], com [R] ou em outro horário.
   - Se ele não aparecer, a diferença vira débito. Feriado em semana letiva também gera débito.
   - As reposições [R] abatem o débito.
7. **Ranking:** usa o mesmo total da RAD anual, só com nomes da lista de professores. Todos os autenticados veem.
8. **Aulas diárias:** a lista do ano inteiro, dia a dia. "1ª aula" é a primeira aula do professor naquele dia, em ordem de horário.
9. **PRD e PGD (implantado na v20; pedidos nº 40 a 42):**
   - duas marcações cada (DIA + CEDO/TARDE); duas no mesmo dia = dia inteiro;
   - não existe à noite;
   - PRD e PGD podem estar na mesma semana, nunca no mesmo turno;
   - aula em turno de PRD/PGD aparece em outra cor, para confirmar com o professor;
   - aula vaga em turno de PRD/PGD é permitida, com alerta;
   - depois de aprovada pelo DAPE, vira aula regular e o destaque de conflito some (pedido nº 42).
10. **Aula vaga (regra única, v20):** Estudos individuais, Reserva ensino e célula vazia dentro do turno em que a turma tem aula; nunca no sábado. A mesma regra vale para a tela, o PDF, as mensagens prontas e o pedido de aula vaga.

## 8. Requisitos

**Funcionais (implementados)**

| Código | Requisito |
|---|---|
| RF01 | Exibir o horário semanal por modalidade, com busca por professor ou disciplina |
| RF02 | Filtrar apenas os sábados letivos do ano |
| RF03 | Exibir as fichas de turma, de professor e dos laboratórios |
| RF04 | Gerar estatísticas e o dashboard do período letivo |
| RF05 | Gerar relatórios por disciplina, turma, professor e RAD |
| RF06 | Gerar o relatório de carga horária oficial (designação, cumprimento e débito pela matriz) |
| RF07 | Gerar o ranking de aulas dos professores |
| RF08 | Gerar o relatório de aulas diárias do professor |
| RF09 | Exportar todos os relatórios em PDF padronizado |
| RF10 | Autenticar por SIAPE e senha, com troca obrigatória no primeiro acesso |
| RF11 | Solicitar aula vaga e aprovar ou recusar no Painel do DAPE, com e-mail e log |
| RF12 | Detectar alterações no horário e mostrar o que mudou |
| RF13 | Selecionar o ano letivo pela planilha mestra |
| RF14 | Mostrar só as aulas vagas da semana, na grade e em PDF (v20) |
| RF15 | Registrar PRD e PGD, mostrar na ficha e gerar relatórios por dia, com conflitos (v20) |
| RF16 | Cobrar a regularização de disciplinas em débito por e-mail, com registro (v20) |
| RF17 | Gerar link e QR Code por turma e cartaz para a porta da sala (v20) |
| RF18 | Funcionar sem internet com a última cópia guardada (v20) |
| RF19 | Ler dados da instituição, datas, feriados/eventos e sábados de planilhas (v20) |
| RF20 | Ler planilhas privadas por meio do Apps Script (v20) |
| RF21 | Atender várias instituições num mesmo endereço (lista suspensa) (v20) |
| RF22 | Enviar pacotes de relatórios por e-mail a professores e coordenações, à mão ou automaticamente (v21; semanal e cumulativo desde a v22) |
| RF23 | Acompanhar as etapas (bimestres) de cada disciplina, em aulas, com datas atingidas, previsões e atrasos (v22) |
| RF24 | Conferir o calendário por dia da semana (dias + sábados que o representam = 20 semanas por semestre) (v22) |
| RF25 | Cadastrar eventos por turma, horário e dia, que contam ou não como aula, com aviso de conflito ao DAPE (v22) |
| RF26 | Enviar os pacotes automáticos só no primeiro dia útil da semana, conferindo feriados e calendário letivo (v23) |
| RF27 | Combinar troca, substituição e devolução de aula entre professores, com aceite do colega e comunicação ao DAPE (v23) |
| RF28 | Mostrar as informações gerais da instituição e o calendário acadêmico (v23) |
| RF29 | Mostrar no Dashboard os dias letivos por dia da semana e o ranking de professores por aulas (v23) |

**Não funcionais**

| Código | Requisito | Como foi atendido |
|---|---|---|
| RNF01 | Acessibilidade WCAG 2.1 AA e eMAG | Testes automáticos com axe-core sem violações; navegação por teclado; atalhos Alt+1/2/3; VLibras |
| RNF02 | Pensado primeiro para o celular | Barra de navegação inferior; tabelas viram cartões ou agenda; testes em 390 px e 1366 px |
| RNF03 | Custo zero | GitHub Pages + Google Planilhas + Apps Script |
| RNF04 | Não mudar a rotina do DAPE | O sistema só lê as planilhas que já existem |
| RNF05 | Segurança das senhas | Senhas fora do site e cifradas (seção 10) |
| RNF06 | Relatórios estáveis | Regra do projeto: não mudar relatórios sem pedido; testes de regressão a cada versão |

## 9. Acessibilidade e inclusão

- Padrões seguidos: WCAG 2.1 nível AA e eMAG (Modelo de Acessibilidade em Governo Eletrônico).
- Recursos:
  - link "pular para o conteúdo" e atalhos Alt+1 (conteúdo), Alt+2 (menu) e Alt+3 (busca);
  - abas com papéis ARIA, foco sempre visível e avisos para leitores de tela;
  - painel de acessibilidade: tamanho do texto, alto contraste, espaçamento maior e redução de movimento;
  - tema escuro;
  - VLibras;
  - a fonte Atkinson Hyperlegible Next.
- Verificação: axe-core com as regras wcag2a, wcag2aa, wcag21a e wcag21aa, sem violações. Testado no tema claro, no escuro e no alto contraste, em 390 px (celular) e 1366 px (computador), nas áreas pública e restrita.
- Cor nunca é a única informação: nos PDFs do horário, os cursos têm cor e também o nome na faixa; as marcações têm legenda.

## 10. Segurança e privacidade

- As senhas nunca ficam nas planilhas públicas nem no site, só numa planilha privada lida pelo Apps Script.
- As senhas são guardadas com SHA-256, sal único por pessoa e 500 iterações.
- Depois de 5 senhas erradas, o acesso fica bloqueado por 15 minutos.
- A sessão dura até 6 horas e termina ao fechar o navegador.
- Textos digitados são gravados como texto puro, o que neutraliza fórmulas maliciosas na planilha.
- O Log registra entradas, erros de senha, trocas de senha, pedidos e decisões.
- **LGPD [a confirmar]:** os dados pessoais tratados são nome, SIAPE e e-mail institucional dos servidores, com a finalidade de gestão acadêmica. Os horários públicos mostram apenas o nome curto do professor.

## 11. Metodologia de desenvolvimento

- **Desenvolvimento iterativo e incremental com o usuário-chave** (o próprio DAPE): cada pedido vira uma versão pequena, entregue e validada antes da próxima. As decisões ficam registradas na seção 14.
- **Regras do projeto definidas pelo usuário:**
  - não alterar relatórios sem pedido;
  - todos os PDFs iguais em cabeçalho, rodapé e cores;
  - pensado primeiro para o celular;
  - acessibilidade para PCD;
  - cursos sempre diferenciados por cor.
- **Verificação a cada versão:**
  1. **Testes automatizados de interface (Playwright):** o sistema roda num navegador real, com planilhas simuladas.
  2. **Regressão dos relatórios:** o texto de cada relatório e de cada PDF é comparado com a versão anterior. Só podem mudar os relatórios que o usuário pediu para mudar.
  3. **Acessibilidade:** axe-core, como na seção 9.
  4. **Backend:** o Apps Script roda num simulador local, com 48 verificações (login, bloqueio, troca de senha, pedidos, sábado bloqueado, aprovação e recusa automática).
  5. **Conferência independente dos números:** os totais da carga horária e do débito são recalculados por um programa separado, e os resultados precisam ser iguais. Exemplo, na v15: dadas 2032, previstas 111, repostas 40, débito 149. Sem considerar a troca da matriz em julho, o débito seria 165, o que mostra que as versões da matriz são necessárias.
- **Dados de teste:** simulados, com uma grade fixa por turma que se repete o ano inteiro, feriados, reposições e aulas faltantes. Os números dos PDFs de exemplo não são reais.

## 12. Métricas do código (v16)

| Medida | SGP (original recebido) | SAGA v16 |
|---|---|---|
| Linhas (HTML + CSS + JS do site) | cerca de 10.250 | cerca de 19.000 (v22) |
| Arquivos JavaScript | 12 | 31 + service worker (v23) |
| Backend | não havia | cerca de 1.250 linhas (Apps Script, v23) |
| Tipos de relatório | 3 (disciplina, turma, professor) | 10 (+ RAD, carga horária oficial, ranking, aulas diárias, PRD, PGD, Painel de débitos, Etapas e calendário) + PDFs de aulas vagas e cartaz da turma |
| PDFs padronizados | não | sim, todos (`pdf-padrao.js`) |
| Área restrita | não | sim |

## 13. Linha do tempo

**Fase 1 – Relatórios e correções (início de dez/2026)**
- Relatório RAD por professor e semestre, depois ANUAL, com as médias do 1º semestre, do 2º semestre e anual.
- Dashboard: corrigida a contagem de sábados letivos no Superior 2º semestre, que tinha 2 a mais. Sábado só com [R]/[+] não conta.

**Fase 2 – Redesenho, acessibilidade e padronização**
- Novo layout pensado primeiro para o celular, com tema claro, escuro e alto contraste, painel de acessibilidade, VLibras e eMAG.
- Todos os PDFs com o mesmo cabeçalho, rodapé e verde (`pdf-padrao.js`).
- Aviso automático de alterações a cada 3 minutos, com "Ver o que mudou" e "Atualizar agora".

**Fase 3 – Área restrita**
- Divisão entre público e restrito. Login com SIAPE e senha pelo Apps Script.
- Solicitação de aula vaga, Painel do DAPE, e-mails para DAPE, Denise, Andreia, Leandro e Jamil, e log.
- Lista automática de disciplinas do professor e pedido de aulas seguidas, com o DAPE decidindo cada aula.

**Fase 4 – Consolidação (06/12/2026)**
- v12: a aba Sábados virou a caixa "Quero ver apenas os sábados" em Horários; aula vaga bloqueada no sábado.
- v13: novo PDF do horário, com 2 ou mais dias por folha, faixa de curso colorida e legenda.
- v14: novo nome SAGA. O dashboard passou a contar só "disciplina - professor". Novos relatórios: carga horária oficial, ranking e aulas diárias. Designação e matriz entraram na planilha mestra.
- v15: recuperação e exame passaram a contar como aulas no dashboard e na RAD. Matriz com versões por data.
- v16: a planilha mestra aceita qualquer link do Google e avisa claramente quando a planilha não está compartilhada. Corrigiu a lista de anos cheia de código do Google no site publicado.
- v17: letras ~12,5% menores; Entrar só na barra de baixo no celular; dia fixo ao rolar; intervalo em faixa única; sábados do Superior por semestre; "REFERENTE A …" nos sábados; semana atual igual em todas as abas.
- v18: aviso de alterações a cada 1 minuto; calendário no celular descartado.
- v19: o quadro de alterações volta a aparecer aos domingos (mesma regra de semana das abas).
- v20 (11/12/2026): pacote acumulado (itens A a K). Coluna Horário; aulas vagas na grade e em PDF; PRD/PGD; cobrança de regularização e Painel de débitos; link e QR Code por turma; uso sem internet; planilhas INSTITUICAO, DATAS, FERIADOS e SABADOS; planilhas privadas pelo Apps Script; lista de instituições; verificação a cada 30 s.
- v21 (11/12/2026): pacotes de relatórios por e-mail (professor: disciplinas + carga horária; coordenação: turmas vigentes + débitos do curso; cópia ao DAPE) e envio automático todo dia 1º de madrugada pelo robô do GitHub.
- v21.1 (11/12/2026): envio automático passa para as 07:07 do dia 1º (decisão do DAPE com os colegas).
- v22 (11/12/2026): envio **semanal e cumulativo** (toda segunda às 07:07, aulas até o domingo anterior); painel de **Etapas (bimestres)** e **balanço do calendário** por dia da semana, com aviso ao DAPE; **eventos por turma** (planilha EVENTOS) que contam ou não como aula; textos curtos "Ver sábados" e "Ver aulas vagas". Conferência com o SUAP suspensa (pedido nº 76).
- v23 (11/12/2026): envio automático só no primeiro dia útil da semana (feriados e calendário letivo); **trocas, substituições e devoluções de aula** entre professores com aceite do colega; aba **Informações**; **Dashboard** unificado com dias da semana e ranking de professores.

## 14. Registro de decisões

| Data | Decisão | Alternativas consideradas | Motivo |
|---|---|---|---|
| dez/2026 | Usar as planilhas do DAPE como base de dados | Banco de dados próprio | Não mudar a rotina de quem monta o horário; custo zero |
| dez/2026 | Área restrita no Google Apps Script | Firebase; servidor próprio | Gratuito, roda na conta institucional, envia e-mail, senhas numa planilha privada |
| dez/2026 | Senha inicial definida pelo DAPE e troca obrigatória | Senha escolhida no cadastro | Controle do DAPE sobre quem entra |
| dez/2026 | Aviso de alterações a cada 3 minutos (1 minuto a partir da v18) | Recarregar a página sozinho | Não interromper quem está lendo; o usuário escolhe quando atualizar |
| dez/2026 | Aula vaga: o DAPE decide cada aula separadamente | Aprovar o pedido inteiro | Permite aprovar só parte de um pedido de aulas seguidas |
| dez/2026 | Intervalo não interrompe a sequência de aulas | Intervalo quebra a sequência | Corresponde à prática do campus |
| 06/12/2026 | Sem aula vaga no sábado | Permitir | O sábado complementa a carga horária de segunda a sexta |
| 06/12/2026 | Sábados como filtro dentro de Horários | Aba própria | Menos processamento e uma tela a menos |
| 06/12/2026 | PDF do horário com 2 dias por folha e cores por curso | 1 dia por folha | Melhor aproveitamento do papel; cursos fáceis de distinguir |
| 06/12/2026 | Débito pela comparação semanal com a matriz | Só a CH total; só os feriados | A CH total não mostra em que semana a aula se perdeu; a matriz mostra |
| 06/12/2026 | Recuperação e exame contam como aula | Contar à parte | São aulas ministradas |
| 06/12/2026 | Matriz com versões por data, no formato do horário | Várias chaves (_1, _2...) | O DAPE só copia a semana-modelo quando o horário muda |
| 06/12/2026 | Ranking visível para todos os autenticados | Só o DAPE | Decisão do DAPE |
| 06/12/2026 | Domingo mostra a semana seguinte | Mostrar a semana que termina | Domingo não tem aula; a próxima semana é a que interessa; uniformiza as abas |
| 06/12/2026 | "Referente a" do sábado: escrito na planilha ou dia mais parecido | Só digitado à mão | Funciona sem trabalho extra do DAPE; o texto escrito sempre tem prioridade |
| 06/12/2026 | Sábados do Superior separados por semestre | Ano inteiro junto | Cada semestre tem turmas diferentes; juntos, as colunas ficavam ilegíveis |
| 11/12/2026 | Envio mensal por robô do GitHub que abre o próprio SAGA | Montar os relatórios no Apps Script | PDFs idênticos aos do site, sem duplicar regras; custo zero |
| 06/12/2026 | Nome SAGA | Manter SGP | O SGP está registrado no INPI; o SAGA é o novo projeto de mestrado |

## 15. Limitações conhecidas e trabalhos futuros

**Limitações**
- O sistema depende de as planilhas estarem compartilhadas ("qualquer pessoa com o link") e de as células seguirem o padrão "DISCIPLINA - PROFESSOR". Erros de digitação nos nomes afetam a contagem.
- O ranking segue a RAD, que conta aulas lançadas em data de feriado. As aulas diárias e a carga horária oficial não contam essas aulas. Se a planilha deixa o feriado sem aula, os números coincidem.
- O relatório Professor (antigo) ainda deixa recuperação e exame fora do TOTAL. Falta a decisão do usuário.
- A área restrita ainda não foi instalada em produção, e os testes usaram dados simulados.
- O item H (domínio próprio) aguarda o registro do domínio.
- Planilhas privadas (item G) dependem do Apps Script também na parte pública; é preciso acompanhar as cotas do Google nas primeiras semanas.
- A lista de feriados do `config.js` vira só um padrão: com a planilha FERIADOS, valem os feriados dela (v20).

**Trabalhos futuros**
- **Cobrança de regularização pelo DAPE** (pedidos nº 43 e 44): botão "Cobrar regularização" e Painel de débitos; e-mail ao professor, ao coordenador e ao DAPE, com registro; contatos de preferência na planilha privada (LGPD).
- **Escolhidos pelo autor para implementar (pedido nº 35):**
  1. **Link e QR Code por turma:** endereço próprio por turma (ex.: `?turma=1-A-AGROPECUÁRIA`) que abre direto o horário dela, e um QR Code para imprimir e colar na porta da sala.
  2. ~~**Horário no calendário do celular:**~~ **Descartado pelo autor (pedido nº 37)** porque o Google Agenda demora a atualizar. botão "Adicionar ao meu calendário" para a turma ou o professor, compatível com Google Agenda e iPhone, com lembrete antes da aula. É uma **assinatura** (pedido nº 36), não um arquivo importado: as alterações chegam sozinhas no iPhone em minutos e no Google Agenda em até 12–24 h. Cada aula leva o link "ver no SAGA".
  3. **Uso sem internet:** o site guarda o último horário carregado e funciona sem sinal, avisando a data da última atualização.
- **SAGA genérico para várias instituições** (pedido nº 33, seção 19): todos os dados institucionais e calendários vindos da planilha mestra.
- Planilha de sábados letivos (pedido nº 32): DATA e DIA QUE REPRESENTA, cadastrada na planilha mestra; substitui a identificação automática do "REFERENTE A …".
- Feriados e eventos lidos de planilhas cadastradas na planilha mestra.
- Conferir que tudo é recarregado ao trocar de ano.
- Uma coluna de CH oficial no relatório Professor (depende do usuário).
- Um card no dashboard com os sábados de reposição e de aulas extras.
- **Avaliação com usuários [a confirmar]:** questionário de usabilidade (por exemplo, SUS) com professores, estudantes e DAPE; teste com usuários de leitor de tela; e comparação do tempo para gerar a RAD antes e depois do sistema.

## 16. Regras permanentes do projeto

1. Nunca alterar o conteúdo dos relatórios. Só as cores podem mudar, a não ser que o Jamil peça outra coisa.
2. Acessibilidade para PCD: WCAG 2.1 AA, eMAG, VLibras e painel de acessibilidade.
3. Os PDFs seguem o mesmo padrão de cores, cabeçalho e rodapé (`js/pdf-padrao.js`, verde 46,125,50).
4. O layout é pensado primeiro para o celular, mas também funciona no tablet.
5. Nos horários, os cursos são sempre diferenciados por cor, e as colunas do mesmo curso usam a mesma cor.
6. Este histórico é atualizado a cada versão, e **todo pedido do Jamil é registrado na seção 18**, com a data, o que foi feito e a versão (pedido do autor em 06/12/2026).

## 17. Glossário

| Termo | Significado |
|---|---|
| DAPE | Departamento de Apoio ao Ensino |
| RAD | Relatório de Atividades Docentes (declaração de carga horária) |
| CH | Carga horária, em número de aulas |
| Designação | Distribuição oficial de disciplina, professor, turma e CH |
| Matriz | Horário semanal original (planejado), com versões por data |
| Débito | Aulas da matriz que não aconteceram na semana e ainda não foram repostas |
| [R] / [REP] | Reposição |
| [+] | Aula extra |
| [REC] / [EX] | Recuperação / exame |
| SIAPE | Matrícula do servidor federal |

## 18. Registro de solicitações do autor

Cada pedido do Jamil é registrado aqui, com a data, um resumo fiel do que foi pedido e o que foi feito. Os pedidos anteriores a 06/12/2026 foram reconstituídos a partir do histórico da conversa.

| Nº | Data | Pedido do autor (resumo) | O que foi feito | Versão |
|---|---|---|---|---|
| 01 | início dez/2026 | Relatório para a RAD: escolher professor e semestre e ver aulas por semana, dias trabalhados por semana, total do semestre, aulas do Integrado e do Superior e média semanal | Criado o relatório RAD (`rad.js`) | Fase 1 |
| 02 | início dez/2026 | Receber apenas o arquivo necessário, sem substituir o sistema inteiro | Entrega em arquivo único e independente | Fase 1 |
| 03 | início dez/2026 | Dashboard contando errado os dias e sábados letivos (2 sábados a mais no Superior 2º sem.) | Sábado só com [R]/[+] não conta como letivo | Fase 1 |
| 04 | início dez/2026 | Aulas marcadas depois do calendário: "deixar para o futuro" | Registrado como trabalho futuro (card de sábados de reposição/extras) | — |
| 05 | início dez/2026 | Na RAD, as opções ANUAL, 1º e 2º semestre | Seletor de período com consolidação anual | Fase 1 |
| 06 | início dez/2026 | Mostrar a média semanal do 1º semestre, do 2º semestre e a anual | Cards e quadro de médias por semestre e anual | Fase 1 |
| 07 | dez/2026 | Layout mais tecnológico. Diretrizes: não modificar relatórios (só cores); adaptar para PCD; PDFs idênticos em cores, cabeçalho e rodapé; pensado primeiro para o celular e o tablet. No futuro: planilha mestra e seletor de ano | Redesenho completo, acessibilidade (WCAG/eMAG/VLibras) e `pdf-padrao.js` | Fase 2 |
| 08 | dez/2026 | Em vez de só o botão Atualizar, recarregar sozinho a cada 3 a 5 minutos com aviso "novas alterações detectadas" | Monitor a cada 3 min, com "Ver o que mudou" e "Atualizar agora" | Fase 2 |
| 09 | dez/2026 | Dividir o sistema em público (horários, sábados, turmas, laboratórios, estatísticas, dashboard) e restrito (fichas dos professores, relatórios, solicitar aula vaga), com SIAPE e senha, notificação a DAPE, Denise, Andreia, Leandro e Jamil, e logs | Área restrita no Apps Script: login, solicitações, Painel do DAPE, e-mails e Log | Fase 3 |
| 10 | dez/2026 | Senha inicial pelo DAPE e troca pelo professor; DAPE aprova e o professor vê a resposta; vagas em estudos individuais, reserva ensino e células vazias dentro do horário | Implementado como pedido | Fase 3 |
| 11 | dez/2026 | Trazer automaticamente as disciplinas anuais do professor (Integrado e Superior) | Lista de disciplinas a partir do horário | Fase 3 |
| 12 | dez/2026 | Pedido: selecionar a turma, ver as aulas vagas, informar a disciplina e a quantidade de aulas seguidas; intervalo não interrompe; DAPE decide cada aula | Implementado como pedido | Fase 3 |
| 13 | 06/12/2026 | Professor não pode pedir aula vaga aos sábados; juntar sábados aos horários com a caixa "QUERO VER APENAS OS SÁBADOS"; eliminar a aba Sábados, mantendo Integrado/Superior, busca e PDF | Bloqueio no site e no servidor; filtro em Horários; aba removida | v12 |
| 14 | 06/12/2026 | Não está instalando, está redesenhando; guardar tudo; limpar a memória só quando o autor pedir | Versões guardadas no ambiente de trabalho e este histórico criado | v13 |
| 15 | 06/12/2026 | PDFs do horário semanal e de sábados mais modernos e verdes; cursos diferenciados, com as colunas do mesmo curso na mesma identificação; 2 dias por folha | Novo PDF do horário | v13 |
| 16 | 06/12/2026 | Planilha de designação (disciplina, professor, turma, CH) para comparar o designado com o horário: aulas faltando, aulas dadas, % da CH oficial, aulas a repor; relatório para o professor acompanhar; ranking de professores pelas aulas do ano (só professores); conferir se o dashboard conta só "disciplina - professor"; relatório de aulas diárias do ano inteiro | Relatórios Carga horária oficial, Ranking e Aulas diárias; dashboard corrigido | v14 |
| 17 | 06/12/2026 | CH em aulas (40 a 160), para ano e semestre | Leitura da coluna CH; Integrado anual, Superior semestral | v14 |
| 18 | 06/12/2026 | Aula perdida: comparar o horário semanal com uma matriz (o horário original); aparecer de qualquer forma ([+] etc.) conta, não aparecer é débito. O modelo da designação já existe. O ranking é visível para todos os autenticados | Débito semanal pela matriz; leitura da designação pelo nome das colunas; ranking aberto a todos os autenticados | v14 |
| 19 | 06/12/2026 | Novo nome: SAGA – Sistema Autônomo de Gestão Acadêmica. O SGP está no INPI; o SAGA é o projeto de mestrado e precisa ficar "redondo" | Renomeado em todo o sistema, e-mails e documentos | v14 |
| 20 | 06/12/2026 | O dashboard deve contar recuperação e exame (são aulas ministradas); na RAD também, só somando, sem mudar o relatório; a matriz muda ao longo do ano: MATRIZ_INTEGRADO_1/_2 ou a data na lateral, valendo até a próxima data | REC/EX somados no dashboard e na RAD; matriz com versões por data (e _1/_2 aceitas) | v15 |
| 21 | 06/12/2026 | Erro na versão publicada: lista de anos com código estranho | Causa: CONFIG_URL com link de edição. O sistema passou a converter qualquer link para CSV e a avisar quando a planilha não está compartilhada | v16 |
| 22 | 06/12/2026 | Continuar o HISTORICO para dar subsídio ao mestrado | Documento ampliado em memorial técnico (seções 1 a 17) | v16 |
| 23 | 06/12/2026 | "Sempre que eu te der um comando, inclua no histórico" | Criada esta seção 18 e incluída a regra permanente nº 6 | v16 |
| 24 | 06/12/2026 | Em "Apenas sábados", separar o 1º e o 2º semestre nos cursos superiores (o Integrado fica como está). "Não modifique nada ainda" | Liberado em 06/12/2026 (pedido nº 30). Seletor 1º/2º semestre no Superior, só com as turmas ativas no semestre; PDF por semestre | v17 |
| 25 | 06/12/2026 | "O sistema está perfeito." Diminuir todas as letras proporcionalmente (ex.: de 14 para 12) | Base das letras de 16 px para 14 px (−12,5%) e tamanhos fixos em px passados para rem, para tudo diminuir junto. No celular, os campos ficam com 16 px para o iPhone não dar zoom ao tocar | v17 |
| 26 | 06/12/2026 | No celular, o ícone ENTRAR aparece em cima e embaixo; em cima não precisa | Botão do topo oculto no celular. "Trocar senha" e "Sair" foram para a folha "Mais" | v17 |
| 27 | 06/12/2026 | Nos cards dos dias (semana e sábado), deixar o dia da semana e o dia do mês fixos ao rolar para o lado | Título do dia e faixa do intervalo ficam fixos à esquerda; a coluna Horário já era fixa. A grade rola para o lado também no computador quando há muitas turmas | v17 |
| 28 | 06/12/2026 | No sábado letivo, mostrar "SÁBADO - 30/01/2026 - REFERENTE A TERÇA-FEIRA" | Vale o que estiver escrito na planilha ("REFERENTE A TERÇA"); senão, o sistema compara o sábado com os dias úteis das 3 semanas antes e depois e usa o mais parecido (mínimo 50% das aulas iguais). Aparece na tela e no PDF | v17 |
| 29 | 06/12/2026 | Bug: em 06/12/2026 (domingo), Horários e Turmas mostravam a semana de 30/11 e Laboratórios a de 07/12 | Regra única para todas as abas: no domingo vale a semana seguinte (domingo não tem aula), a mesma das datas da planilha | v17 |
| 30 | 06/12/2026 | Fazer as modificações pendentes e estas | Pedidos 24 a 29 implementados e testados | v17 |
| 31 | 06/12/2026 | Continuar a resposta anterior | Concluído o registro no histórico e o pacote v17 | v17 |
| 32 | 06/12/2026 | "Em relação ao sábado: farei uma planilha Google para especificar os sábados letivos e quais dias eles representam. Guarde esta informação para uma alteração futura" | **Pendente (alteração futura).** Plano: nova chave na planilha mestra (ex.: SABADOS), com DATA do sábado e DIA QUE REPRESENTA. Ela passa a ser a fonte oficial do "REFERENTE A …" e da lista de sábados letivos, no lugar da comparação automática da v17 | — |
| 33 | 06/12/2026 | Planilha mestra com links para: dados da instituição; datas gerais (início e fim do Integrado, Superior 1 e 2, recuperação e exames); horário Integrado; horário Superior; matriz; professores e demais dados; designações; feriados e eventos. O sistema deve ser genérico no futuro, para várias instituições. "Guarde tudo isso para alterações futuras" | **Pendente (alteração futura).** Registrado na seção 19, com o levantamento de tudo o que ainda está fixo no código | — |
| 34 | 06/12/2026 | Pedir sugestões para ampliar relatórios, acessibilidade e informações para a comunidade | Sugestões apresentadas em 3 grupos: gestão (uso de salas e laboratórios, janelas do professor, carga por turma, débito do campus, indicadores das solicitações, comparativo entre anos, exportação em planilha); acessibilidade (leitura em voz, modo fácil leitura, cores seguras para daltonismo, versão acessível dos PDFs, validação com o NAPNE); comunidade (link e QR Code por turma, calendário no celular, painel de TV, horários de atendimento ao estudante, calendário acadêmico, uso sem internet, compartilhar no WhatsApp, dados abertos). Escolhidas no pedido nº 35 | — |
| 35 | 06/12/2026 | "1, 2 e 5 funcionam bem pra mim… guarde para implementar" | **Pendente (a implementar):** (1) link e QR Code por turma; (2) horário no calendário do celular; (5) uso sem internet. Detalhes em "Trabalhos futuros" | — |
| 36 | 06/12/2026 | "Ao adicionar as aulas no Google Agenda ou iPhone… e quando houver alterações?" | Definido para o item 2 do pedido nº 35: usar **assinatura de calendário** (endereço gerado pelo Apps Script, por turma ou professor), e não um arquivo importado, que nunca se atualiza. O celular busca de novo sozinho: o iPhone em minutos, o Google Agenda em até 12–24 h, sem como forçar. Cada aula traz o link "ver no SAGA" para conferir mudanças do próprio dia | — |
| 37 | 06/12/2026 | "Vamos descartar incluir o calendário… modifiquei para verificar a cada 1 minuto; 3 minutos é muito tempo" | Calendário no celular **descartado**. Aviso de alterações a cada **1 minuto**, a mesma alteração que o autor fez na cópia dele. A área restrita continua conferindo respostas a cada 3 minutos | v18 |
| 38 | 06/12/2026 | "O quadro de alterações que aparecia ao abrir o sistema não está aparecendo mais. Houve alteração nele?" | Causa: a função que escolhe os dias a comparar (`deveCompararDia`) ainda tratava o domingo como fim da semana anterior, e a v17 tinha mudado as abas para mostrar a semana seguinte. No domingo, nenhum dia era comparado. Corrigido com a mesma regra. Teste: alteração simulada em 10/12 aparece no domingo e na quarta; antes, só na quarta | v19 |
| 39 | 06/12/2026 | "A coluna de horário no PC e no tablet extrapola a coluna; no celular fica bom. Guarde essa alteração para acumular com outra" (fotos do tablet e do PC) | **Pendente (acumular com a próxima alteração).** Diagnóstico: no PC e no tablet, a coluna Horário tem largura fixa de 92 px e não deixa o texto quebrar linha. O texto "11:10 - 12:00", em negrito e com números largos, passa da borda e invade a 1ª turma. No celular já há uma regra própria (76 px, com quebra de linha), por isso fica bom. Correção planejada: largura mínima que acompanha o tamanho da letra (em rem, não em px) e quebra permitida depois do hífen ("11:10 –" / "12:00"), testando em 768, 1024, 1366 e 1920 px | — |
| 40 | 06/12/2026 | Na planilha dos professores, indicar a **PRD** (Preparação Didática) e o **PGD** (Programa de Gestão de Desempenho, trabalho remoto), com 2 marcações cada, entre SEGUNDA CEDO / SEGUNDA TARDE … SEXTA CEDO / SEXTA TARDE. A PRD normalmente ocupa 1 dia inteiro (manhã e tarde), mas pode ser dividida (manhã + manhã, manhã + tarde, tarde + tarde em dias diferentes); o PGD segue a mesma lógica. Mostrar na ficha do professor. Criar o **relatório de PRD** e o **relatório de PGD**: quem está de PRD (ou PGD) em cada dia, de segunda a sexta. "Guarde para a próxima alteração" | **Pendente (próxima alteração, junto com o nº 39).** Plano: na planilha de professores, colunas PRD 1, PRD 2, PGD 1 e PGD 2, cada uma com um valor do tipo "SEGUNDA CEDO" ou "QUINTA TARDE". Duas marcações no mesmo dia = dia inteiro. Na ficha do professor, uma faixa "PRD" ou "PGD" no(s) turno(s) correspondente(s). Relatórios novos na área restrita: PRD por dia e PGD por dia (segunda a sexta), indicando manhã, tarde ou dia inteiro, com PDF padrão. Dúvidas respondidas no pedido nº 41 | — |
| 41 | 06/12/2026 | Respostas sobre PRD/PGD: (a) **não existe PRD nem PGD à noite**; (b) o professor **pode** pedir aula vaga num turno de PRD/PGD, mas o sistema avisa; (c) se o professor tiver aula num turno marcado como PRD/PGD, o dia aparece com outra cor, para confirmar com ele; (d) o mesmo professor pode ter PRD e PGD na mesma semana, **nunca no mesmo turno** (ex.: 3 dias de aula + PRD e PGD nos outros 2) | **Pendente (próxima alteração, junto com os nº 39 e 40).** Regras definidas: só turnos CEDO e TARDE; conflito aula × PRD/PGD destacado em outra cor na ficha do professor, nos relatórios de PRD/PGD e no horário; pedido de aula vaga em turno de PRD/PGD é permitido, com alerta ao professor antes de enviar e aviso para o DAPE no pedido; PRD e PGD no mesmo turno é erro de cadastro, mostrado como aviso no relatório para o DAPE corrigir na planilha | — |
| 42 | 06/12/2026 | "Se houver pedido de aula em turno de PRD ou PGD e o DAPE liberar, o alerta some? Se não, precisamos de uma estratégia para sumir, pois o professor solicitou: será aula regular" | **Pendente (próxima alteração, junto com os nº 39 a 41).** Estratégia: a cor de conflito só aparece para aula em turno de PRD/PGD **sem pedido aprovado**. Ao montar a ficha e os relatórios (área restrita), o sistema consulta as solicitações aprovadas no Apps Script. A aula que coincidir com um pedido aprovado (mesmo professor, data, horário e turma) vira aula regular, sem destaque de conflito, só com uma marca discreta "aula vaga aprovada". Se o DAPE cancelar a aprovação, o destaque volta. O alerta ao professor aparece só no momento do pedido | — |
| 43 | 06/12/2026 | Funcionalidade do DAPE: ao abrir um relatório (turma, professor, disciplina) e detectar disciplina em débito de carga horária, poder enviar uma comunicação ao professor, ao coordenador do curso e ao DAPE, cobrando a regularização para não acumular no fim do ano. Quem envia: qualquer membro do setor, não só o chefe. Ideia do autor: e-mail do professor na lista de professores e uma lista de coordenadores (curso, nome, e-mail). "É possível? Do que precisa?" | **No pacote acumulado (pedido nº 45), com todas as sugestões aceitas.** É possível com o que já existe (Apps Script envia e-mail; perfil DAPE já existe para vários membros). Proposta: (1) botão "Cobrar regularização" nas linhas com débito ou "Repor" do relatório de carga horária, e um **Painel de débitos** com todas as disciplinas em débito do campus; (2) mensagem montada sozinha (disciplina, turma, CH, dadas, débito, semanas com débito), editável antes de enviar, com prévia e confirmação; (3) envio pelo Apps Script ao professor, ao coordenador e ao DAPE, com cópia para quem enviou; (4) registro no Log e "última cobrança em …" na tela, para evitar cobranças repetidas. **Recomendação de privacidade (LGPD):** e-mails na planilha privada do Apps Script (abas Acesso e nova aba Coordenadores: CURSO, NOME, E-MAIL), não na lista pública de professores, que qualquer pessoa pode ler. Necessário: e-mail de cada professor, a aba de coordenadores e a ligação turma → curso | — |
| 44 | 06/12/2026 | "Isso não é pra fazer agora, guarde para fazer pra frente" (sobre o pedido nº 43) | Corrigido pelo pedido nº 45: entra no pacote acumulado | — |
| 45 | 06/12/2026 | "Todas as alterações não feitas ficam acumuladas para quando eu autorizar (fazer tudo junto). Suas sugestões ficaram maravilhosas; sobre as disciplinas pendentes, pode incorporar todas as suas sugestões" | Criada a seção 20, **Pacote acumulado**, com tudo o que está pendente. Na cobrança de regularização (nº 43), entram todas as sugestões: Painel de débitos, mensagem automática editável com prévia, cópia a quem envia, registro e "última cobrança", e-mails na planilha privada. Nada será feito até a autorização do autor | — |
| 46 | 06/12/2026 | "Eu não trabalhei com o script; quero deixar tudo redondo ao máximo, para daí só implementar a parte restrita" | Registrado: a área restrita (Apps Script) **ainda não foi instalada**; a instalação será feita uma única vez, depois do pacote acumulado. Ao fazer o pacote, o `Codigo.gs` e o guia de instalação já sairão com tudo o que ele precisa (abas Acesso com e-mail, Solicitacoes, Notificar, Log e Coordenadores; regras de PRD/PGD; cobrança de regularização), para não reinstalar depois | — |
| 47 | 06/12/2026 | "É possível esconder todas as planilhas para que ninguém acesse, apenas o sistema?" | Resposta: sim, com o Apps Script como intermediário. Proposta (item G do pacote, aguardando o "sim" do autor): planilhas privadas, compartilhadas só com a conta do DAPE dona do script. O site pede os dados ao script, e não mais ao Google Planilhas. Dados públicos (horários) servidos a todos; dados de gestão (designação, matriz, PRD/PGD) só com login. Cache de 30–60 s no script para aguentar a verificação a cada minuto. Custos: área restrita passa a ser obrigatória para o site funcionar; carregamento um pouco mais lento; depende das cotas do Google | — |
| 48 | 06/12/2026 | "Qual a limitação do script, para saber se o campus comporta?" | Consultada a página oficial de cotas do Apps Script (06/12/2026). Limites que importam: **30 execuções simultâneas por usuário** (com o script rodando como o DAPE, todo acesso conta nesse limite); 6 min por execução; e-mails 100 destinatários/dia (conta comum) ou **1.500/dia (Google Workspace)**. Estimativa: 500 pessoas com o site aberto, cada uma conferindo a cada 1 min, dá cerca de 8 pedidos por segundo; a 0,3–0,5 s cada com cache, ficam uns 3 a 4 simultâneos, bem abaixo de 30. Risco nos picos de abertura (todos ao mesmo tempo). Medidas para o item G: cache, verificação leve (só um "número da versão"), horários de verificação espalhados entre os usuários, nova tentativa automática e site mostrando a última cópia guardada se o script estiver ocupado | — |
| 49 | 06/12/2026 | "Preciso de um site/provedor para hospedar o sistema e mudar o caminho da URL, para ficar mais profissional." Informação: o e-mail e o Workspace do IFRO são do Google | Confirmado: **Google Workspace**, com cota de 1.500 destinatários de e-mail por dia, suficiente para avisos e cobranças. Hospedagem: o site é estático, então o GitHub Pages (gratuito, com HTTPS) continua adequado; o que muda é o endereço. Opções: (1) subdomínio institucional, ex.: `saga.cacoal.ifro.edu.br`, pedido à TI do IFRO (um registro CNAME), sem custo e o mais institucional; (2) domínio próprio, ex.: `sagaacademico.com.br`, no Registro.br (~R$ 40/ano), adequado à versão para várias instituições; (3) imediato e gratuito: renomear o repositório para `saga`, ficando `jamilsalim-afk.github.io/saga`. Ao trocar o endereço: atualizar `SITE_URL` no `Codigo.gs` e o manifest (item H do pacote) | — |
| 50 | 06/12/2026 | "Gostei do sagaacademico.com.br. Onde vou hospedar o código?" | Decisão: domínio **sagaacademico.com.br** (Registro.br). O código continua no GitHub, publicado pelo GitHub Pages, sem custo de hospedagem; o domínio só aponta para ele. Passos: registrar no Registro.br; verificar o domínio na conta do GitHub (evita sequestro); configurar o domínio em Settings → Pages; no DNS do Registro.br, quatro registros A (185.199.108.153, .109.153, .110.153, .111.153) e o CNAME `www` → `jamilsalim-afk.github.io`; ativar Enforce HTTPS. Atenção: no plano gratuito, o Pages exige repositório **público**; não há segredos no código, e com o item G os links das planilhas também saem do site | — |
| 51 | 06/12/2026 | "Quando a pessoa digitar cacoal.sagaacademico.com.br, a URL continua essa e o código vem do GitHub? Ou aparece o GitHub na barra?" | Esclarecido: a barra mostra **cacoal.sagaacademico.com.br**; o GitHub fica invisível, só entrega os arquivos. Para o subdomínio: CNAME `cacoal` → `jamilsalim-afk.github.io` no Registro.br e `cacoal.sagaacademico.com.br` em Settings → Pages. Cada repositório do Pages tem um único domínio próprio. Para várias instituições: um repositório por instituição (mesmo código, configuração diferente) ou, no futuro, um site único que identifica a instituição pelo subdomínio (seção 19) | — |
| 52 | 06/12/2026 | Como tornar o SAGA amplo para várias instituições: clonar o repositório para cada uma, ou um código único que primeiro identifica a instituição e depois abre as opções, com cada consulta indo para o "diretório" dela? | Recomendação registrada na seção 19: **código único, dados separados.** Um só repositório e um só site; uma lista de instituições (`instituicoes.json`: sigla, nome, endereço do Apps Script ou da planilha mestra, logotipo). A instituição é identificada pelo endereço (`cacoal.sagaacademico.com.br`) ou escolhida na página inicial (`sagaacademico.com.br`). Cada instituição mantém as próprias planilhas e o próprio Apps Script na conta Google dela. Clonar por instituição foi descartado: cada correção teria de ser repetida em todas as cópias. Hospedagem para vários subdomínios num só site: Cloudflare Pages (gratuito, vários domínios por projeto); o GitHub Pages aceita só um domínio por repositório | — |
| 53 | 06/12/2026 | "Ainda estou com problemas para entender como fazer tudo funcionar no mesmo código, no GitHub ou no Cloudflare; preciso ler mais. E ainda preciso do script, que vai ser mais pra frente" | Registrado: arquitetura multi-instituição e hospedagem ficam **em estudo pelo autor**, sem decisão. Ordem combinada: (1) pacote acumulado; (2) instalação do Apps Script; (3) domínio; (4) versão para várias instituições. Oferecido um guia em linguagem simples, quando o autor quiser | — |
| 54 | 06/12/2026 | "O melhor seria não ter endereço digitado; todos escolhem na lista suspensa de instituições, o sistema reconhece e vai para a instituição. E não teríamos problemas com o GitHub" | **Decisão: escolha da instituição numa lista suspensa**, num único endereço (`sagaacademico.com.br`), funcionando no GitHub Pages sem subdomínios. Complementos: o navegador lembra a última instituição escolhida; botão "Trocar instituição"; links e QR Codes levam a instituição no próprio link (ex.: `?inst=cacoal`), para abrir direto sem passar pela lista. Subdomínios e Cloudflare Pages descartados por ora | — |
| 55 | 06/12/2026 | "Ok, anote para implementar no futuro" (sobre a lista suspensa de instituições) | Incluído no pacote como **item I**, para o futuro: depende do item F (tirar do código os dados do IFRO Cacoal) e do domínio (item H) | — |
| 56 | 06/12/2026 | O autor quer ter outros sistemas além do SAGA: um app de estudo para provas (perguntas de várias áreas, para treino) e um app "SOS" de farmácias e clínicas abertas para emergências. Por isso precisa de um **domínio mais neutro, com subdomínios** | Nova estratégia de endereço (revê os pedidos nº 50 e 54): um **domínio neutro** do autor, com um subdomínio por sistema (ex.: `saga.<domínio>`, `estudos.<domínio>`, `sos.<domínio>`). Cada sistema num repositório próprio no GitHub, cada repositório com o seu subdomínio, o que o GitHub Pages permite. A raiz do domínio pode ser uma página de apresentação dos projetos. A escolha da instituição no SAGA continua pela lista suspensa (nº 54). Nome do domínio: **a definir pelo autor** | — |
| 57 | 06/12/2026 | "Poderia me ajudar a pensar em opções de registro?" (domínio neutro) | Consulta ao Registro.br em 06/12/2026. **Livres:** jamilsalim.com.br, salim.app.br, salim.dev.br, jamil.app.br, salimlab.com.br, salimtec.com.br, farolapps.com.br, lab69.com.br. **Já registrados:** jsalim.com.br, bussola.app.br, alicerce.app.br, rumo.app.br, semente.app.br, nortelab.com.br, trilhalab.com.br. Escolha **a definir pelo autor**; confirmar a disponibilidade no momento do registro | — |
| 58 | 06/12/2026 | "Quero algo com tech, net, info" (domínio neutro) | Nova consulta ao Registro.br em 06/12/2026. **Livres:** salim.tec.br, salim.inf.br, jamilsalim.tec.br, jsalim.tec.br, jamiltech.com.br, techsalim.com.br, saliminfo.com.br, salimnet.com.br. **Já registrados:** salimtech.com.br, salim.net.br. Não verificados (limite de consultas): jsalim.net.br, jamil.tec.br. Escolha **a definir pelo autor** | — |
| 59 | 06/12/2026 | "Labtech é legal" | Consulta ao Registro.br em 06/12/2026: labtech.com.br **já registrado**; **livres:** labtech.tec.br, labtech.app.br, salimlabtech.com.br; labtech.net.br com situação especial (não disponível para registro direto). Alerta: "LabTech" é um nome comum, então convém pesquisar a marca no INPI antes de adotar; "salimlabtech" reduz o risco de conflito. Escolha **a definir pelo autor** | — |
| 60 | 06/12/2026 | "Me dê uma lista, por favor" (domínios) | Lista consolidada das consultas ao Registro.br em 06/12/2026. **LabTech livres:** labtech.app.br, labtech.tec.br, labtech.dev.br, labtech.inf.br, salimlabtech.com.br, jslabtech.com.br. **Tech/info/net livres:** salim.tec.br, jamilsalim.tec.br, jsalim.tec.br, salim.inf.br, jamiltech.com.br, techsalim.com.br, saliminfo.com.br, salimnet.com.br. **Outros livres:** jamilsalim.com.br, salim.app.br, salim.dev.br, jamil.app.br, salimlab.com.br, salimtec.com.br. Indisponíveis ou em situação especial: labtech.com.br, labtech.net.br, labtechro.com.br, salimtech.com.br, salim.net.br | — |
| 61 | 06/12/2026 | "Eu não quero nada relacionado ao meu nome, por favor" | Regra para o domínio: **nenhuma referência ao nome do autor**. Descartadas as opções com Jamil, Salim ou JS. Consulta ao Registro.br em 06/12/2026, **livres:** labtech.app.br, labtech.tec.br, labtech.dev.br, labtech.inf.br, labtec.app.br, infolab.app.br, netlab.app.br, labtechbrasil.com.br, labtechnorte.com.br, novalabtech.com.br, farolapps.com.br, lab69.com.br. **Já registrados:** techlab.app.br, infotech.app.br, labtech.com.br | — |
| 62 | 06/12/2026 | "Precisa ser profissional, para ter validade de cobrança de mensalidade das instituições, se eu por ventura comercializar o SAGA" | Orientação registrada: para venda, o domínio deve ser **.com.br** e neutro, registrado no CNPJ da empresa que vender. Livres em 06/12/2026: labtechsistemas.com.br, labtechbrasil.com.br, novalabtech.com.br, labtechnorte.com.br (labtechsolucoes.com.br já registrado). A validade da cobrança vem de **CNPJ, contrato, nota fiscal e registro do software e da marca no INPI**, não do domínio. **Alerta (não é parecer jurídico):** pela Lei 9.609/98, art. 4º, salvo estipulação em contrário, o software criado durante vínculo estatutário pertence ao órgão público quando ligado às atribuições do servidor ou feito com recursos do órgão. O SAGA nasceu no DAPE/IFRO e é projeto de mestrado, então antes de comercializar é preciso consultar o **NIT (Núcleo de Inovação Tecnológica) do IFRO** e um advogado. Vender à própria instituição em que trabalha também exige cuidado (conflito de interesses) | — |
| 63 | 10/12/2026 | Diminuir a verificação de alterações de 1 minuto para **30 segundos**, depois que a página estiver aberta. "Isso vai consumir muita memória?" | Incluído no pacote como **item J**. Resposta registrada: memória não é o problema, porque o site guarda só a versão anterior e a atual, sempre substituídas. O custo real está em duas coisas: (1) **dados móveis**, porque hoje cada verificação baixa todas as planilhas do ano (a 30 s, o consumo dobra em relação a 1 min, e só cai quando a aba fica em segundo plano); (2) **pedidos ao Google**, que também dobram e aumentam o risco de recusa por excesso. Proposta: 30 s junto com a **verificação leve** do item G (o script responde só um número de versão, e as planilhas só são baixadas quando algo mudou). Enquanto o item G não existir: conferir a cada 30 s só a planilha da modalidade aberta, manter as demais a cada 1 min e voltar a 1 min sozinho se o Google recusar | — |
| 64 | 10/12/2026 | "Perfeito, faça do jeito que você sugeriu. Mas não faça agora, apenas guarde as alterações" | Item J **aprovado como proposto** (verificação leve com o item G; até lá, modalidade aberta a cada 30 s, demais a cada 1 min, volta a 1 min se o Google recusar). Continua no pacote acumulado, aguardando a autorização para executar | — |
| 65 | 11/12/2026 | Ideia: no Horários, em vez dos botões de datas "Aulas vagas" (tags), uma caixa "ver apenas as aulas vagas", igual à dos sábados, mostrando as vagas da semana dentro da grade, como na busca por nome, para um visual mais limpo. Pensar também no PDF. "O que acha?" | Proposta registrada como **item K** do pacote, aguardando a aprovação do autor. Caixa "Quero ver apenas as aulas vagas": as vagas ficam destacadas e as aulas apagadas, como na busca; contagem por dia; os botões de datas saem da tela. A mensagem pronta "Olá Professores…" de cada dia continua, num botão "Copiar mensagem do dia". Vaga = Estudos individuais, Reserva ensino e célula vazia dentro do turno da turma (mesma regra do pedido de aula vaga). Não combina com "apenas sábados" (sábado não tem aula vaga): uma caixa desmarca a outra. Combina com a busca por nome. PDF: "AULAS VAGAS – SEMANA DE …", com as vagas destacadas e as aulas em cinza claro, 2 dias por folha, cores dos cursos e legenda | — |
| 66 | 11/12/2026 | "Adorei tudo, marque para fazer as devidas alterações. Na verdade, execute todas as alterações, por favor" | **Pacote acumulado executado (v20).** A coluna Horário; B PRD/PGD (ficha, relatórios por dia, conflito que some com pedido aprovado, alerta no pedido); C cobrança de regularização (botão Cobrar, Painel de débitos, e-mail ao professor, coordenador e DAPE, aba Cobrancas); D link e QR Code por turma (cartaz em PDF) e uso sem internet; E planilha SABADOS; F planilhas INSTITUICAO, DATAS e FERIADOS e cores automáticas para cursos novos; G planilhas privadas pelo Apps Script, com cache; H preparado; I lista de instituições; J verificação a cada 30 s com recuo automático; K caixa de aulas vagas com PDF. Testes: relatórios antigos idênticos; 48 + 19 verificações do servidor; acessibilidade sem violações | v20 |
| 67 | 11/12/2026 | Pacote de relatórios por e-mail: (1) para as coordenações de curso, os relatórios de todas as turmas vigentes (anual e semestral), para o coordenador cobrar os professores; (2) para cada professor, os relatórios de todas as disciplinas dele, juntos (ex.: Matemática e Cálculo). Automático **todo dia 1º do mês, de madrugada**, cerca de 80 e-mails a professores e 8 a coordenadores | Definido no pedido nº 68 | v21 |
| 68 | 11/12/2026 | Respostas: professor recebe **Relatório de Disciplina** (uma por disciplina/turma/período) e **Carga horária oficial**; coordenador recebe **Relatório de Turma** (todas as turmas vigentes do curso) e **Débitos do curso**; automação com **PDFs idênticos aos do site**, por um robô do GitHub que abre o SAGA de madrugada; o DAPE recebe **cópia de tudo** | Implementado na v21 | v21 |
| 69 | 11/12/2026 | (execução do pedido nº 67/68) | **v21: pacotes de relatórios por e-mail.** Tela "Pacotes de relatórios por e-mail (DAPE)" para enviar para todos, um professor ou uma coordenação, ou gerar para conferir. Robô no GitHub Actions todo dia 1º (02:07 na v21; 07:07 a partir da v21.1, pedido nº 70), que entra com um segredo (ROBO_SEGREDO) e usa os mesmos geradores do site, com PDFs idênticos (conferido por texto). Apps Script: loginRobo, coordenadores, enviarPacote (anexos e cópia ao DAPE) e resumoPacote. Testes: 27 verificações novas do servidor; robô de ponta a ponta (16 professores e 2 coordenações em 22 s com dados de teste); relatórios antigos idênticos; acessibilidade sem violações | v21 |
| 70 | 11/12/2026 | "Depois de deliberar com os colegas, vamos alterar o horário para expedir os relatórios às 7 da manhã" | Robô reagendado para **todo dia 1º às 07:07 (Cacoal)**, cron `7 11 1 * *` em UTC. Minuto 7 porque o GitHub atrasa mais na hora cheia. Guia e tela atualizados | v21.1 |
| 71 | 11/12/2026 | Comparar as aulas do SAGA com os diários do **SUAP** (onde os professores lançam datas, quantidade de aulas, conteúdo e notas), hoje conferidos à mão, dia a dia, e emitir relatório/parecer de **aulas inseridas indevidamente**, **semanalmente**, para não acumular problemas no fim do semestre | **Em estudo, aguardando um arquivo de exemplo.** Proposta: (1) o DAPE exporta do SUAP o registro de aulas, só data, quantidade, professor e diário, sem dados de estudantes (LGPD), e coloca numa planilha cadastrada na mestra (chave SUAP_AULAS); (2) uma tabela de correspondência diário do SUAP → turma e disciplina do SAGA; (3) o SAGA compara dia a dia e aponta: aula no SUAP em dia sem aula no SAGA, quantidade a mais, aula em feriado ou sábado não letivo, aula do SAGA sem lançamento no SUAP; (4) parecer semanal (ex.: segunda 07:07) ao professor, ao coordenador e ao DAPE, pelo mesmo robô. Integração direta com o SUAP só por acesso oficial concedido pela TI do IFRO; robô com senha pessoal descartado (segurança, LGPD e termos de uso) | — |
| 72 | 11/12/2026 | Esclarecimento sobre o nº 71: **o horário correto é o do SAGA**; o SUAP é falho porque depende do lançamento dos professores, que nem sempre lançam corretamente | **Registrado; regra de projeto.** O SAGA é o gabarito e o SUAP é o que se confere. Toda divergência é tratada como lançamento a corrigir no SUAP pelo professor, nunca como erro do horário. O parecer usa a linguagem "lançamento em desacordo com o horário oficial" e indica a correção esperada (data e quantidade certas segundo o SAGA). Continua aguardando o arquivo de exemplo exportado do SUAP | — |
| 73 | 11/12/2026 | Enviou amostra do SUAP: `Relatorio.xlsx` (Listagem de Diários) | **Analisado e guardado** (cópia em /home/claude/suap_amostra). São 552 diários e 74 turmas (408 de 2026.1, 144 de 2026.2; 261 Médio, 291 Graduação), com colunas Diário, Sigla, Componente, Professores (com SIAPE), CH Aula, Turma (código e nome, ex.: "20261.1.0804.123.1I - 1A Agropecuária") e Curso. **Não traz as aulas lançadas** (data e quantidade). Serve para a tabela de correspondência diário → turma e disciplina do SAGA e para conferir professor e CH contra designação e matriz. Falta o relatório com as aulas lançadas por data | — |
| 74 | 11/12/2026 | Informou que o SUAP **não emite** um relatório com todos os diários e as aulas lançadas (data e quantidade); a consulta é diário por diário | **Proposta revista, aguardando escolha.** (a) **Conferência por colagem:** o DAPE abre a aba de aulas do diário no SUAP, copia (Ctrl+A/Ctrl+C) e cola numa caixa do SAGA, que lê as datas e quantidades e compara na hora com o horário oficial (cerca de 20 s por diário, sem senha nem robô); (b) **Registro esperado:** o SAGA envia toda semana a cada professor a lista das datas e quantidades certas de cada diário, para lançar já correto (preventivo); (c) **Pedido formal à DTI do IFRO** de uma exportação semanal ou acesso oficial (o SUAP tem API), para automatizar no futuro. Robô com senha pessoal continua descartado. Pede-se ao usuário colar o texto da aba de aulas de um diário para montar o leitor | — |
| 75 | 11/12/2026 | O relatório enviado aos professores às 07:07 (pacote do dia 1) já é, na prática, o **registro esperado**. Trocar para envio **semanal** e **cumulativo**: a cada semana o relatório vai aumentando | **Executado na v22 (pedido nº 84).** O professor recebe toda semana o Relatório de Disciplina de cada turma, cumulativo do início do período letivo até o fim da semana anterior, com as datas e quantidades que devem estar no SUAP. O robô passa da execução mensal (dia 1) para a semanal, às 07:07. Confirmado pelo usuário: **toda segunda-feira às 07:07** (cron `7 11 * * 1`), cobrindo do início do período até o domingo anterior; **coordenação e DAPE também passam a ser semanais** (Relatório de Turma + Débitos do curso; cópia de tudo e resumo ao DAPE) | v22 |
| 76 | 11/12/2026 | Abandonar **por enquanto** a conferência com o SUAP; depois buscar uma maneira melhor | **Suspenso.** Os itens nº 71, 72, 73 e 74 (comparação SAGA × SUAP, conferência por colagem, pedido à DTI) ficam arquivados para retomar no futuro. Ficam guardados a regra do nº 72 (o SAGA é o gabarito) e a amostra da Listagem de Diários (/home/claude/suap_amostra). **Continua valendo o nº 75:** envio semanal e cumulativo, toda segunda às 07:07, a professores, coordenação e DAPE, acumulado até autorização | — |
| 77 | 11/12/2026 | Como o SAGA já conta as aulas do professor, informar ao DAPE (ou a quem tem perfil DAPE) quando cada disciplina **atinge a quantidade de aulas de uma etapa (bimestre)**. Integrado: 4 etapas; ex.: disciplina de 80 aulas → cada 20 aulas é uma etapa | **Executado na v22 (pedido nº 84).** Base já existente: CH da DESIGNACAO (em aulas) e a contagem de aulas dadas do relatório de Carga horária (REC/EX e reposições contam, feriado não). Proposta: painel **Etapas** só para o perfil DAPE (turma, disciplina, professor, aulas dadas/CH, barra com as etapas, data em que cada etapa foi atingida, previsão da próxima pela projeção); avisos de etapa atingida no painel e no resumo semanal do DAPE; opcional: cruzar com as datas de fim de bimestre (planilha DATAS) para apontar disciplina atrasada ou adiantada. Número de etapas por nível configurável na planilha INSTITUICAO. **Confirmado:** integrado 4 etapas (CH ÷ 4), superior 2 etapas (CH ÷ 2 no semestre). Forma de aviso não respondida; assumido: os três (aviso ao entrar, resumo semanal de segunda e comparação com as datas de fim de bimestre), ajustável | v22 |
| 78 | 11/12/2026 | São **200 dias letivos no integrado** e **100 no superior** | **Revisto pelo nº 79 (a regra dos 50 dias foi descartada).** Cada etapa equivale a 50 dias letivos (integrado 200 ÷ 4; superior 100 ÷ 2). O SAGA conta os dias letivos pelo calendário (dias úteis sem feriado/recesso + sábados letivos da planilha SABADOS) e calcula sozinho o fim de cada etapa (50º, 100º, 150º, 200º dia), sem precisar digitar datas de bimestre. Compara o andamento das aulas com o dos dias (ex.: no 50º dia a disciplina deveria ter 25% da CH no integrado). Alerta o DAPE se o calendário não fecha 200/100 dias letivos. Totais configuráveis na planilha INSTITUICAO | — |
| 79 | 11/12/2026 | Correção: **não dá para contar 50 dias por etapa.** No integrado de 2026 houve 16 segundas, 17 terças, 18 quartas, 18 quintas, 16 sextas e 15 sábados. Uma disciplina de segunda tem só 16 segundas para 20 semanas teóricas; os 4 que faltam vêm dos sábados letivos. Se contar 50 dias, o calendário não bate | **Executado na v22 (pedido nº 84); regra corrigida.** A etapa é **por disciplina e por aulas**, não por dias: atinge-se a etapa quando as aulas dadas chegam a CH ÷ nº de etapas, contando as aulas dos sábados que representam aquele dia da semana. A previsão de cada etapa usa o calendário real de cada dia da semana (ocorrências + sábados que o representam). Novo: **balanço do calendário por dia da semana** (ex.: segunda 16 + 4 sábados = 20; terça 17 + 3; quarta 18 + 2; quinta 18 + 2; sexta 16 + 4; total 100 dias = 85 dias úteis + 15 sábados), com alerta ao DAPE se algum dia da semana não fechar 20 semanas no semestre, e quais disciplinas seriam afetadas | v22 |
| 80 | 11/12/2026 | A mesma sistemática (etapa por disciplina, em aulas; balanço por dia da semana com os sábados completando) vale para o **integrado** e para o **superior**; a diferença é que o superior é **por semestre** | **Executado na v22 (pedido nº 84).** Integrado: ano letivo de 200 dias, 4 etapas (CH anual ÷ 4), balanço de cada dia da semana fechando 40 semanas no ano (20 por semestre). Superior: cada semestre separado, 100 dias, 2 etapas (CH do semestre ÷ 2), balanço de cada dia da semana fechando 20 semanas no semestre; calendário e sábados de cada semestre conferidos à parte (usa o corte do semestre já existente) | v22 |
| 81 | 11/12/2026 | Na aba Horários, encurtar os textos das caixas de seleção para ganhar espaço: "Quero ver apenas os sábados" → **"Ver sábados"**; "Quero ver apenas as aulas vagas" → **"Ver aulas vagas"** | **Executado na v22 (pedido nº 84).** Alteração só de texto em index.html (linhas 182 e 187); o funcionamento das caixas não muda. Conferir o layout no PC, tablet e celular e manter o rótulo acessível | v22 |
| 82 | 11/12/2026 | **Eventos por turma:** palestras e eventos institucionais que atingem todas as turmas ou só algumas, o dia inteiro ou só certos horários, e que **contam ou não** como aula. O evento aparece na turma; a aula continua saindo para o professor nos relatórios, com o tipo **NORMAL (EVENTO "XXXXXX")**, para lembrar que foi registrada mas não ministrada por causa do evento | **Executado na v22 (pedido nº 84), com o nº 83.** Proposta: planilha **EVENTOS** na mestra (DATA, DATA_FIM opcional, HORARIO_INICIO e HORARIO_FIM ou TURNO, vazio = dia inteiro; TURMAS: TODAS, INTEGRADO, SUPERIOR, nome do curso ou lista de turmas; EVENTO; CONTA_AULA SIM/NÃO). Hoje a planilha FERIADOS com TIPO=EVENTO só mostra um aviso para todos; passa a ser substituída/ampliada. No horário: faixa colorida do evento nas células atingidas, com a aula original visível embaixo; a célula não entra em aulas vagas. CONTA_AULA=SIM: conta como dada, tipo NORMAL (EVENTO "…"). CONTA_AULA=NÃO: não conta; pendente definir se gera débito (reposição) ou se é abatida como feriado. Aparece também na visão do professor, no link/QR da turma e no quadro de alterações | v22 |
| 83 | 11/12/2026 | Evento que **não conta** aula: o certo é a aula **nem aparecer** no horário, com a célula da planilha **vazia**. Notificar o DAPE para retirar a aula da planilha ou trocar o evento para CONTAR | **Executado na v22 (pedido nº 84).** CONTA_AULA=NÃO + célula vazia: o horário mostra só a faixa do evento; nada sai no relatório do professor. CONTA_AULA=NÃO + célula com aula: **inconsistência**, aviso ao DAPE (ao entrar, no painel e no resumo de segunda) listando data, horário, turma, disciplina e professor, com as duas saídas: retirar a aula da planilha ou mudar o evento para CONTA_AULA=SIM; enquanto não corrigir, a aula aparece marcada como "em conflito com evento" e não é contada. Assumido: a célula esvaziada por evento não gera débito (tratada como feriado para aquelas turmas e horários) e entra no balanço de dias por semana dessas turmas | v22 |
| 84 | 11/12/2026 | "Claude, por favor, execute todas as alterações pendentes." | **v22 executada.** (1) Envio **semanal e cumulativo** (nº 75): robô toda segunda às 07:07 (cron `7 11 * * 1`, arquivos `pacote-semanal`); Relatórios de Disciplina e de Turma do pacote com as aulas do início do período até o domingo anterior (o relatório em si não muda; só as aulas depois do corte ficam de fora na geração); e-mails "Relatórios da semana (até dd/mm/aaaa)"; resumo do DAPE com etapas da semana, disciplinas atrasadas, balanço do calendário e conflitos de eventos. (2) **Etapas e calendário** (nº 77 a 80): novo relatório só do DAPE "Etapas (bimestres) e calendário", etapa por disciplina em aulas (Integrado CH ÷ 4 no ano; Superior CH ÷ 2 no semestre), datas atingidas e previstas, situação (atrasada se houver fim de etapa na planilha DATAS, CH que não fecha, concluída), filtros, PDF; balanço por dia da semana (dias + sábados que o representam = 20 por semestre) com disciplinas afetadas; aviso ao entrar (etapas atingidas desde o último acesso, conflitos de eventos, calendário). (3) **Eventos por turma** (nº 82 e 83): planilha EVENTOS (DATA, DATA_FIM, HORARIO, TURMAS, EVENTO, CONTA_AULA); faixa do evento no dia e células marcadas no Horários e no PDF; aviso da semana nas abas Turmas e Professores; evento que conta: relatório mostra NORMAL (EVENTO "…"); evento que não conta com aula ainda na planilha: conflito avisado ao DAPE e aula fora da contagem até corrigir; horário de evento não é aula vaga nem gera débito. Eventos antigos da planilha FERIADOS ficam só como aviso no dia. (4) "Ver sábados" e "Ver aulas vagas" (nº 81). **Testes:** relatórios antigos idênticos à v21 (10 telas e 10 PDFs); 27 verificações novas na tela (eventos, etapas, balanço, pacote semanal, acessibilidade claro/escuro/390 px sem violações); servidor 48 + 27 + 5 verificações; robô de ponta a ponta numa segunda-feira (2 professores e 2 coordenações, 22 s); uso sem internet ok | v22 |
| 85 | 11/12/2026 | No envio automático, **se a segunda-feira for feriado, passa para o primeiro dia útil seguinte**; os relatórios não podem ser enviados indistintamente: comparar com o calendário letivo cadastrado e com os feriados; se for feriado, não envia | **Executado na v23 (pedido nº 89).** Proposta: o robô passa a acordar de segunda a sexta às 07:07 (cron `7 11 * * 1-5`) e, antes de gerar qualquer PDF, o SAGA decide se hoje é o dia do envio: (1) hoje é dia útil (segunda a sexta, fora dos feriados da planilha FERIADOS); (2) é o **primeiro dia útil da semana** (todos os dias anteriores da semana foram feriado); (3) a semana relatada (segunda a domingo anteriores) teve **ao menos um dia letivo** pelo calendário cadastrado (planilha DATAS). Se não, encerra sem enviar e registra o motivo (ex.: "21/04 é feriado (Tiradentes); o envio fica para 22/04"). Corte continua no domingo anterior. Férias e recesso sem dia letivo: nenhum envio; a última semana letiva ainda é enviada. Execução manual no GitHub ganha a opção "forçar envio"; o botão "Enviar agora" do DAPE continua livre | v23 |
| 86 | 11/12/2026 | Informou que **ainda não substituiu o sistema**: segue com a primeira versão e não instalou nada, porque ainda há muitas alterações a fazer. Pergunta se o **professor consegue trocar aula com outro professor pelo próprio sistema, registrando o motivo** | **Executado na v23 (pedido nº 89).** Viável com a área restrita que já existe (mesmo caminho do pedido de aula vaga). Proposta: (1) o professor A escolhe a aula dele, o colega B e a aula de B (troca) ou só pede que B assuma (substituição, com devolução registrada); (2) motivo obrigatório por categoria + texto; motivo de saúde ou pessoal visível só ao DAPE (LGPD); (3) conferências automáticas: B livre no horário de A e A livre no de B, PRD/PGD, mesma turma ou aviso de mudança de CH, antecedência mínima; (4) B aceita ou recusa no sistema; (5) DAPE aprova; (6) a planilha de horário é atualizada e a turma vê no quadro de alterações; (7) aba privada Trocas e relatório de trocas por professor/mês para o DAPE. **Definido pelo autor:** (a) **o aceite do colega basta**; o DAPE só recebe a comunicação depois que os dois aceitaram (não aprova); enquanto o colega não aceita, o pedido **fica piscando** para quem pediu, como pendente; (b) **quem altera a planilha de horário é o DAPE**; o sistema mostra ao DAPE o que mudar e a troca fica "a lançar" até o DAPE marcar como lançada; (c) tipos: **troca, substituição e devolução** (a devolução quita uma substituição anterior entre os mesmos professores) | v23 |
| 87 | 11/12/2026 | Uma aba com as **informações gerais**, igual à imagem enviada: estrutura organizacional (instituição, campus, departamento, coordenação), contato e localização (endereço, telefone, e-mail) e calendário acadêmico do ano (Integrado anual, Superior 1º e 2º semestres) | **Executado na v23 (pedido nº 89).** Nova aba **Informações** (pública), lida das planilhas INSTITUICAO e DATAS, com os padrões do IFRO Cacoal: estrutura organizacional, contato, calendário acadêmico do ano escolhido, recuperação e exames (as datas que estavam fixas no Dashboard) e próximos feriados e eventos. Campos novos na INSTITUICAO: NOME_CURTO, COORDENACAO, CIDADE. Observação: a imagem mostra o telefone (69) 3443-9501, e o sistema usa (69) 3443-2445; vale o que estiver na planilha INSTITUICAO | v23 |
| 88 | 11/12/2026 | O **Dashboard** unificar dias, aulas, sábados e quantas segundas, terças, quartas, quintas e sextas; e outro campo com o **ranking de professores** por aulas (mais aulas para menos aulas) | **Executado na v23 (pedido nº 89).** Um painel por modalidade (Integrado anual; Superior 1º e 2º semestres) com dias letivos (e a barra de progresso), aulas, sábados letivos e os dias letivos por dia da semana, com os sábados que representaram cada dia. Ranking de professores do que tem mais aulas para o que tem menos (mesma contagem da RAD anual e do relatório de ranking), com filtro Todas/Integrado/Superior; aparece só para quem está logado, como o relatório de ranking. Os números de dias, aulas e sábados conferem com os da v22 | v23 |
| 89 | 11/12/2026 | "Por favor, faça as devidas alterações; vou instalar o sistema completo quando você terminar, para fazer os testes" (os nº 87 e 88 chegaram durante a execução e entraram no mesmo pacote) | **v23 executada.** (1) **Dia do envio automático** (nº 85): robô de segunda a sexta às 07:07 (cron `7 11 * * 1-5`); o SAGA só envia no primeiro dia útil da semana, fora de feriado, e se a semana relatada teve dia letivo; nos outros dias encerra e registra o motivo; execução manual com a opção "forçar". (2) **Trocas de aula** (nº 86): troca (mesma turma), substituição (com saldo a devolver) e devolução; conferência de horários livres e PRD/PGD; aceite do colega basta; pedido piscando para quem pediu (cartão, aviso e selo, sem animação no modo de movimento reduzido); e-mail ao colega, ao solicitante e ao DAPE (com o que mudar na planilha); DAPE marca como lançada; relatório de trocas em PDF; motivo de saúde/pessoal reservado ao DAPE; aba privada Trocas. (3) Aba **Informações** (nº 87). (4) **Dashboard** unificado e ranking (nº 88). **Testes:** relatórios e PDFs antigos idênticos à v22 (o dashboard mudou de propósito, com os mesmos números); 42 verificações novas na tela, sem erros; servidor 48 + 27 + 5 + 37 verificações; robô numa segunda (envia) e numa quarta (não envia); acessibilidade sem violações em claro, escuro, alto contraste e 390 px | v23 |

## 19. Arquitetura futura: SAGA genérico para várias instituições (pedido nº 33)

**Objetivo do autor:** o mesmo sistema deve servir, no futuro, a várias instituições diferentes. Tudo o que hoje é próprio do IFRO Cacoal passa a vir de planilhas indicadas na planilha mestra. Para adotar o SAGA, outra instituição só troca o link da planilha mestra, sem mexer no código.

**Planilha mestra planejada (links para):**

| Planilha | Conteúdo |
|---|---|
| Dados da instituição | Nome, campus, departamento, endereço, telefone, e-mail, site e logotipo, para o cabeçalho e rodapé dos PDFs e para o topo do sistema |
| Datas gerais | Início e fim do Integrado; início e fim do Superior no 1º e no 2º semestre; períodos de recuperação e de exames |
| Horário Integrado | Já existe (chave INTEGRADO) |
| Horário Superior | Já existe (chave SUPERIOR) |
| Horário matriz | Já existe (MATRIZ_*), com versões por data |
| Professores e demais dados | Já existe (PROFESSORES); pode receber outros dados de servidores |
| Designações | Já existe (DESIGNACAO) |
| Feriados e eventos | Hoje a lista de feriados está fixa em `js/config.js` |
| Sábados letivos | Pedido nº 32: data do sábado e dia que representa |

**O que ainda está fixo no código e precisa sair para planilhas (levantamento de 06/12/2026):**
- Nome e endereço do IFRO Cacoal: `js/pdf-padrao.js` (cabeçalho e rodapé), `index.html`, `js/ui.js`, `js/rad.js`, `js/projecao.js`, `manifest.webmanifest` e `apps-script/Codigo.gs`.
- Calendário letivo (início e fim por modalidade e semestre): `CALENDARIO_LETIVO` em `js/dashboard.js`.
- Feriados: `FERIADOS` em `js/config.js`.
- Data de corte entre os semestres (15/07): `js/horario.js` e `js/rad.js`. Passará a vir das datas gerais.
- Cursos e suas cores (Agroecologia, Agropecuária, Informática etc.): `getCursoInfo` em `index.html` e `PDF_CURSOS` em `js/horario.js`. Proposta: uma lista de cursos com nome, sigla e cor, ou cores automáticas para cursos novos.
- Nome do sistema e link do site no backend: `SITE_URL` em `Codigo.gs`. Os destinatários dos e-mails já ficam numa planilha (aba Notificar).

**Princípios para a versão genérica:**
1. Nenhum dado de instituição no código; só na planilha mestra e nas que ela indica.
2. Valores-padrão seguros quando uma planilha opcional faltar, com aviso claro, como já acontece com a designação e a matriz.
3. Um modelo de planilha mestra para copiar, com instruções de preenchimento.
4. Cada instituição com o próprio Apps Script, mantendo as senhas e os pedidos separados.

**Relevância para o mestrado:** o SAGA deixa de ser uma solução local e vira um produto replicável para a Rede Federal, adaptável por configuração e sem custo de infraestrutura.

**Proposta de arquitetura multi-instituição (pedido nº 52; em estudo pelo autor, pedido nº 53): código único, dados separados.**

```
              sagaacademico.com.br  (página inicial: escolher a instituição)
                         │
   ┌─────────────────────┼─────────────────────┐
cacoal.sagaacademico   portovelho.sagaacademico   ...   ← mesmo código, mesmo site
   │                          │
   ▼                          ▼
Apps Script + planilhas    Apps Script + planilhas          ← na conta Google de cada instituição
do IFRO Cacoal             da outra instituição
```

- **Um só código:** cada correção ou novidade vale para todas as instituições de uma vez.
- **Lista de instituições** (`instituicoes.json`, mantida pelo autor): sigla, nome, endereço do Apps Script, logotipo. Entrar uma instituição nova é acrescentar uma linha, sem copiar código.
- **Identificação (decisão do pedido nº 54):** lista suspensa de instituições num único endereço; o navegador lembra a escolha; botão "Trocar instituição"; links e QR Codes com `?inst=sigla` abrem direto a instituição.
- **Dados separados:** cada instituição tem as próprias planilhas e o próprio Apps Script. Ninguém vê os dados de outra; as cotas do Google e a LGPD ficam por conta de cada uma.
- **Hospedagem (decisão do pedido nº 54):** GitHub Pages com um único domínio (`sagaacademico.com.br`). Subdomínios e Cloudflare Pages não são necessários.
- **Descartado:** um repositório clonado por instituição, porque o código se multiplicaria e cada correção teria de ser repetida em todas as cópias.

## 20. Pacote acumulado: aguardando autorização do autor (pedido nº 45)

**Situação em 11/12/2026: autorizado e executado na v20 (pedido nº 66).** Itens A a G e I a K prontos e testados. O item H ficou preparado (`SITE_PUBLICO` no config.js e `SITE_URL` no Codigo.gs) e depende só do domínio. Regra anterior: nenhuma destas alterações era feita antes da autorização. A área restrita (Apps Script) ainda não foi instalada (pedido nº 46): o pacote entrega o `Codigo.gs` e o guia completos, para uma instalação única. Quando o autor autorizar, tudo é feito junto numa única versão, testado e registrado.

| Item | Pedido(s) | O que será feito | Depende de |
|---|---|---|---|
| A | 39 | Coluna Horário no PC e no tablet: largura acompanha o tamanho da letra e o horário quebra depois do hífen; testes em 768, 1024, 1366 e 1920 px | — |
| B | 40, 41, 42 | PRD e PGD: colunas PRD 1/2 e PGD 1/2 na planilha de professores (DIA + CEDO/TARDE; duas no mesmo dia = dia inteiro; sem noite; PRD e PGD nunca no mesmo turno, com aviso de erro de cadastro). Faixa na ficha do professor. Relatórios de PRD e de PGD por dia, com PDF. Aula em turno de PRD/PGD em outra cor, que some quando houver pedido aprovado pelo DAPE. Pedido de aula vaga nesses turnos permitido, com alerta ao professor e indicação para o DAPE | Colunas novas na planilha de professores |
| C | 43, 44, 45 | Cobrança de regularização pelo DAPE: botão "Cobrar regularização" nas disciplinas em débito; **Painel de débitos** do campus; mensagem automática editável, com prévia e confirmação; envio ao professor, ao coordenador e ao DAPE, com cópia a quem envia; registro no Log e "última cobrança em …"; qualquer membro com perfil DAPE pode enviar; e-mails na planilha privada (aba Acesso + nova aba Coordenadores: CURSO, NOME, E-MAIL) | E-mails dos professores e lista de coordenadores |
| D | 35 | Link e QR Code por turma; uso sem internet | — |
| E | 32 | Planilha de sábados letivos (DATA e DIA QUE REPRESENTA) como fonte do "REFERENTE A …" | Planilha a ser criada pelo autor |
| F | 33 | SAGA genérico para várias instituições (seção 19): dados da instituição, datas gerais, feriados e eventos vindos da planilha mestra | Planilhas a serem criadas pelo autor |
| G | 47 | **Planilhas privadas:** todas as planilhas fechadas; o site lê os dados pelo Apps Script (com cache). Horários públicos para todos; designação, matriz e PRD/PGD só com login. A planilha mestra e os links deixam de aparecer no site | Instalação do Apps Script; **confirmar se entra no pacote** |
| H | 49, 50, 56 | **Endereço profissional:** subdomínio `saga.` num domínio neutro do autor (nome a definir; pedido nº 56). Configurar o domínio (arquivo CNAME do GitHub Pages, `SITE_URL` no `Codigo.gs`, manifest, links do guia) | Registro do domínio no Registro.br pelo autor |
| I | 52–55 | **Várias instituições com lista suspensa:** `instituicoes.json` (sigla, nome, logotipo, endereço do Apps Script); tela de escolha num único endereço; navegador lembra a escolha; botão "Trocar instituição"; links e QR Codes com `?inst=sigla`; dados e Apps Script separados por instituição | Itens F e H prontos; estudo do autor (pedido nº 53) |
| J | 63 | **Verificação a cada 30 segundos** com a página aberta: verificação leve pelo Apps Script (com o item G); até lá, só a planilha da modalidade aberta a cada 30 s, as demais a cada 1 min, e volta a 1 min se o Google recusar | Aprovado (pedido nº 64); melhor junto com o item G |
| K | 65 | **Caixa "Quero ver apenas as aulas vagas"** no Horários: vagas destacadas na grade, aulas apagadas, contagem por dia, botão "Copiar mensagem do dia"; substitui os botões de datas; exclusiva com "apenas sábados"; PDF próprio de aulas vagas | Aprovada (pedido nº 66) |

## 21. Versão v22: envio semanal, etapas, calendário e eventos (pedido nº 84)

- **Envio semanal e cumulativo.** O robô roda toda segunda-feira às 07:07 (Cacoal). Cada envio traz as aulas do início do período letivo até o domingo anterior, então o relatório cresce a cada semana e funciona como o "registro esperado" que o professor confere no diário. Os relatórios não mudam: durante a geração do pacote, as aulas posteriores ao corte ficam de fora.
- **Etapas (bimestres).** Contadas por disciplina, em aulas, nunca em dias corridos (pedido nº 79: 16 segundas + 4 sábados = 20). Integrado: 4 etapas no ano; Superior: 2 etapas no semestre. A CH vem da designação. A data de cada etapa é a da aula que completa o número; se ainda é futura, é previsão pelo horário.
- **Balanço do calendário.** Em cada semestre, cada dia da semana precisa fechar 20 semanas, somando os sábados que o representam. Só vira alerta quando a planilha do semestre está completa, para não acusar falta em semanas ainda não preenchidas.
- **Eventos por turma.** Planilha EVENTOS na mestra. O horário do SAGA continua sendo o oficial: evento que não conta exige a célula vazia; se não estiver, o DAPE é avisado e a aula não conta até a correção.
- **Configuração para outras instituições:** número de etapas e dias letivos na planilha INSTITUICAO; fins de etapa opcionais na planilha DATAS.
- **Instalação:** apagar do repositório os arquivos antigos `.github/workflows/pacote-mensal.yml` e `robo/pacote-mensal.mjs` (substituídos pelos `pacote-semanal`) e publicar o novo `Codigo.gs` (nova versão da implantação).

## 22. Versão v23: dia do envio, trocas de aula, Informações e Dashboard (pedido nº 89)

- **Dia do envio.** O robô acorda de segunda a sexta às 07:07; o SAGA decide: só envia no primeiro dia útil da semana (feriado na segunda → terça), e só se a semana relatada teve dia letivo pelo calendário cadastrado. Assim nenhum relatório sai em feriado, férias ou recesso, e a última semana letiva ainda é enviada.
- **Trocas de aula.** Feitas pelo próprio professor na área restrita. O horário do SAGA continua sendo o oficial e quem altera a planilha é o DAPE: o sistema só organiza o combinado, confere conflitos e avisa. O saldo de substituições entre dois professores fica registrado até a devolução.
- **Privacidade.** O motivo é obrigatório, mas a descrição de saúde e de compromisso pessoal só aparece ao DAPE; o colega vê apenas a categoria.
- **Informações e Dashboard.** A aba Informações reúne o que estava fixo no Dashboard (semestres, recuperação, exames), agora lido das planilhas. O Dashboard mostra os números por modalidade e o ranking de professores (só com login).
