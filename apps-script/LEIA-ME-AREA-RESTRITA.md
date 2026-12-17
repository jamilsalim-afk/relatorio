# Área restrita do SAGA: como instalar

A área restrita (login de professores e solicitação de aula vaga) usa o **Google Apps Script**, que roda na conta Google do DAPE. É ele que confere as senhas, grava as solicitações e envia os e-mails. Você faz a instalação **uma vez**. Leva cerca de 10 minutos.

> **Por que não guardar as senhas numa planilha comum?** As planilhas de horário precisam ser públicas para o site funcionar. Se as senhas ficassem numa delas, qualquer pessoa poderia baixá-las. Com o Apps Script, a planilha de senhas fica **privada** e o navegador nunca vê as senhas.

---

## 1. Criar a planilha privada

1. No Google Drive da conta do DAPE, crie uma planilha nova chamada **SAGA - Área Restrita**.
2. **Não compartilhe** esta planilha com ninguém, nem por link. Só o DAPE deve ter acesso.

## 2. Colar o código

1. Na planilha, abra **Extensões → Apps Script**.
2. Apague o código de exemplo (`function myFunction() {}`).
3. Cole todo o conteúdo do arquivo **`Codigo.gs`** desta pasta.
4. Na linha `const SITE_URL = ...`, troque pelo endereço do sistema (o link que os alunos abrem). Esse link aparece nos e-mails.
5. Clique em **Salvar** (ícone de disquete).

## 3. Criar as abas

1. Na barra de cima do editor, escolha a função **`configurarPlanilha`** e clique em **Executar**.
2. O Google pede autorização. Clique em **Revisar permissões**, escolha a conta do DAPE e permita.
   - Se aparecer "O Google não verificou este app", clique em **Avançado → Acessar (não seguro)**. O app é seu, criado por você, por isso o aviso.
3. Volte para a planilha. Agora ela tem as abas **Acesso**, **Solicitacoes**, **Notificar**, **Log**, **Coordenadores**, **Cobrancas** e **Trocas**.

(Opcional) Execute a função **`testarEmail`** para conferir se o envio de e-mail funciona. Ela manda uma mensagem de teste para o primeiro e-mail da aba Notificar.

## 4. Cadastrar quem pode entrar (aba Acesso)

| Coluna | O que preencher |
|---|---|
| **Nome** | Nome completo, **igual** ao da lista de professores do sistema |
| **SIAPE** | Número do SIAPE |
| **E-mail** | E-mail institucional. O professor recebe por ele a resposta do DAPE e as cobranças de regularização |
| **Perfil** | `PROFESSOR` ou `DAPE` (quem é DAPE aprova ou recusa as solicitações) |
| **Senha inicial** | Uma senha provisória que você entrega ao professor |
| Senha cifrada, Sal, Último acesso | **Não mexa.** O sistema preenche sozinho |

- No primeiro acesso, o professor é **obrigado a trocar** a senha inicial. A senha nova fica cifrada: nem o DAPE consegue vê-la.
- **Esqueceu a senha?** Escreva uma nova senha inicial na coluna "Senha inicial" daquele professor. Ela passa a valer, e ele cria outra no próximo acesso.
- Cadastre também Denise, Andreia, Leandro, Jamil e o DAPE com perfil **DAPE**, para que possam aprovar pelo sistema.

## 5. Quem recebe o e-mail (aba Notificar)

A aba já vem com os 5 endereços (DAPE, Denise, Andreia, Leandro e Jamil). Para incluir ou tirar alguém, edite a aba. Não precisa mexer no código.

## 5b. Coordenadores de curso (aba Coordenadores)

Usada na **cobrança de regularização**: o e-mail vai ao professor, ao coordenador do curso e ao DAPE.

| Coluna | O que preencher |
|---|---|
| **Curso** | Nome do curso **como aparece no nome das turmas** (ex.: `AGROPECUÁRIA`, `GEOGRAFIA`) |
| **Nome** | Nome do coordenador |
| **E-mail** | E-mail institucional do coordenador |

Se um curso tiver dois coordenadores, cadastre duas linhas. A aba **Cobrancas** é preenchida pelo sistema; ela registra cada cobrança enviada.

> Os e-mails ficam **só nesta planilha privada**. A lista de professores, que é pública, não precisa ter e-mail (LGPD).

## 6. Publicar como App da Web

1. No editor do Apps Script, clique em **Implantar → Nova implantação**.
2. Em "Selecione o tipo", escolha **App da Web**.
3. Preencha:
   - **Descrição:** SAGA área restrita
   - **Executar como:** **Eu** (a conta do DAPE)
   - **Quem pode acessar:** **Qualquer pessoa**
4. Clique em **Implantar** e copie o **URL do app da Web**. Ele termina em `/exec`.

> "Qualquer pessoa" significa que o site consegue conversar com o script. **Não** dá acesso à planilha: sem SIAPE e senha válidos, o script não devolve nada.

## 7. Ligar o site ao script

Abra o arquivo **`js/config.js`** do sistema e cole o URL na linha:

```js
let API_AREA_RESTRITA = "https://script.google.com/macros/s/XXXXXXXX/exec";
```

Publique o site atualizado. Pronto: o botão **Entrar** do cabeçalho já funciona.

Ainda no `Codigo.gs`, preencha também:

```js
const SITE_URL = "https://endereco-do-sistema/";   // aparece como link nos e-mails
```

## 8. (Opcional) Fechar as planilhas: só o sistema lê

Hoje as planilhas precisam estar como "qualquer pessoa com o link pode ver". Para fechá-las:

1. No `Codigo.gs`, preencha o ID da planilha mestra (o trecho entre `/d/` e `/edit` no link):
   ```js
   const PLANILHA_MESTRA_ID = "1u-VjbG2y2fvXTqWKzs3ML7hkj8HcBes3KxftuzwCHwA";
   ```
2. Crie uma nova versão da implantação (veja "Quando eu receber um Codigo.gs novo").
3. No `js/config.js` do site, troque para:
   ```js
   const PLANILHAS_PRIVADAS = true;
   ```
4. Publique o site e confira se tudo abre normalmente.
5. Só então, em cada planilha (mestra, horários, professores, designação, matriz e as demais), mude o compartilhamento para **Restrito** e deixe acesso apenas à conta do DAPE, dona do script.

O que muda:
- o site passa a pedir os dados ao script, que só entrega as planilhas cadastradas na planilha mestra;
- **designação e matriz** só são entregues para quem está logado;
- o script guarda cada leitura por 30 segundos, e todos os aparelhos aproveitam a mesma cópia;
- a cada 30 segundos, o site só pergunta ao script se algo mudou, e as planilhas só são baixadas de novo quando mudam.

**Atenção:** com as planilhas fechadas, o site depende do script também na parte pública. Para voltar atrás, basta pôr `PLANILHAS_PRIVADAS = false` e reabrir o compartilhamento.

---

## Como funciona no dia a dia

1. O professor entra com SIAPE e senha e abre **Solicitações**.
2. Ele escolhe, nesta ordem:
   - a **turma** (as dele aparecem primeiro);
   - a **aula vaga** em que quer começar (Estudos individuais, Reserva ensino ou horário livre dentro do turno em que a turma tem aula, nas próximas 3 semanas). Só aparecem aulas de **segunda a sexta**: o sábado complementa a carga horária e não pode ser pedido. O servidor também recusa pedidos para sábado ou domingo;
   - **quantas aulas seguidas** quer. O sistema só oferece as que estão livres em sequência. O intervalo não interrompe; o fim do turno, sim;
   - a **disciplina**, que já vem marcada com a que ele dá naquela turma.
3. Os endereços da aba Notificar recebem **um** e-mail com todas as aulas do pedido.
4. Alguém com perfil DAPE entra no sistema, abre **Solicitações → Painel do DAPE** e clica em **Aprovar** ou **Recusar** em **cada aula**, com uma resposta opcional. O cartão mostra "Aula 2 de 3 do mesmo pedido", e na planilha as aulas pedidas juntas têm o mesmo número na coluna **Pedido**.
5. O professor vê a resposta no sistema (com um aviso e um selo de contagem) e, se tiver e-mail cadastrado, recebe também por e-mail.
6. Ao aprovar, os outros pedidos pendentes **para o mesmo horário e turma** são recusados automaticamente, com o aviso "Horário concedido a outro professor".

**Importante:** aprovar no sistema **não altera a planilha de horários**. Depois de aprovar, o DAPE lança a aula na planilha como sempre. O aviso automático de alterações mostra a mudança para quem estiver com o site aberto.

Tudo fica registrado:
- **Solicitacoes:** cada pedido, quem decidiu, quando e a resposta.
- **Log:** entradas, senhas erradas, trocas de senha, pedidos, cancelamentos e decisões.

## Segurança já incluída

- As senhas ficam cifradas (SHA-256 com sal único por pessoa).
- Depois de 5 senhas erradas, o SIAPE fica bloqueado por 15 minutos.
- O login dura até 6 horas e termina ao fechar a aba do navegador ou ao clicar em **Sair**.
- Só quem tem perfil DAPE vê e decide os pedidos de todos.
- Textos digitados pelos usuários são gravados como texto puro, sem virar fórmulas na planilha.

## Limites do Google

- **E-mails por dia:** contas Google Workspace (institucional) enviam para até 1.500 destinatários por dia. Contas comuns (@gmail.com), para 100. Cada solicitação conta 5 destinatários, mais 1 quando o professor recebe a resposta.
- O script atende uma pessoa de cada vez em operações de gravação, para evitar que dois membros do DAPE aprovem o mesmo pedido ao mesmo tempo.
- **Acessos ao mesmo tempo:** o Google permite até 30 execuções simultâneas por usuário. Com as planilhas fechadas (passo 8), isso vale para todo acesso ao site. Por isso, o script reaproveita as leituras por 30 segundos, cada aparelho confere num segundo diferente e, se o script estiver ocupado, o site tenta de novo e, sem conexão, mostra a última cópia guardada.
- **Cobranças:** cada cobrança conta 3 a 8 destinatários (professor, coordenador, DAPE e cópia).

## Quando eu receber um Codigo.gs novo

1. Cole o código novo no editor do Apps Script e salve.
2. Vá em **Implantar → Gerenciar implantações → ✏️ (editar) → Versão: Nova versão → Implantar**.

O URL continua o mesmo, então não precisa mexer no `config.js`.


## Trocas de aula (v23)

A aba **Trocas** é criada por `configurarPlanilha` (se a planilha já existia, execute `configurarPlanilha` de novo: ele só cria o que falta). Nada mais precisa ser configurado: os professores precisam estar na aba **Acesso**, com e-mail, para receber os pedidos; a comunicação ao DAPE vai para a aba **Notificar**. Motivos de saúde e compromisso pessoal: a descrição só aparece ao DAPE.

## Cópia de segurança semanal (v24)

1. No editor do Apps Script, escolha a função **instalarCopiaSeguranca** na lista do topo e clique em **Executar**. Autorize o acesso ao Drive quando o Google pedir. Faça isso uma vez só.
2. Todo domingo, entre 22h e 23h, o script copia **cada arquivo inteiro**: a planilha mestra, todas as planilhas cadastradas nela (de todos os anos, sem repetir o mesmo arquivo) e esta planilha privada.
3. As cópias ficam na pasta **SAGA - Cópias de segurança**, no Drive de quem instalou, com a data no nome. Fica **uma cópia de cada planilha**: a anterior vai para a lixeira só depois que a nova ficou pronta.
4. As cópias não são compartilhadas com ninguém. Se alguma falhar, o DAPE (COPIA_PACOTES) e quem instalou recebem um e-mail, e a cópia anterior daquela planilha é mantida.
5. O script precisa do ID da mestra: use `PLANILHA_MESTRA_ID` no topo do código ou, se ele estiver vazio, crie em **Configurações do projeto → Propriedades do script** a propriedade `MESTRA_ID` com o ID (o trecho entre `/d/` e `/edit` no link).
6. Testar na hora: execute **copiaSeguranca**. Desligar: execute **desinstalarCopiaSeguranca**.

Lembrete: cada Planilha Google também guarda o próprio histórico (Arquivo → Histórico de versões), útil para voltar a um dia específico.

## Novidades da v25

- Depois de colar o `Codigo.gs` novo: **Implantar → Gerenciar implantações → editar → Nova versão**.
- Abas criadas sozinhas no primeiro uso:
  - **Turmas**: particularidades e matriz de cada turma por período (só o DAPE altera). Os bloqueios (sem nomes de pessoas) também são lidos pelo site, para não mostrar esses horários como vaga.
  - **Demandas** e **PeriodosDemanda**: formulário de demandas dos professores e as datas de abertura de cada período (ex.: 2027/2). O professor recebe recibo por e-mail.
  - **Pareceres**: registro de cada parecer da conferência de diários enviado por e-mail (data, quem enviou, professor, diários, destinatários).
- A conferência de diários lê o PDF no navegador do DAPE: nenhum dado de estudante chega ao Apps Script.
- Limite de e-mails: o Google limita os envios por dia; o SAGA mostra quantos ainda podem sair antes de confirmar o envio do parecer.

## v26 (16/12/2026)
Ações novas no Codigo.gs (cole o arquivo novo e faça **Implantar → Gerenciar implantações → editar → Nova versão**; o link continua o mesmo):
- `cadernoListar`, `cadernoSalvar`, `cadernoExcluir` — Caderno do DAPE (só o DAPE; o texto não vai para o log, PDF nem e-mail).
- `avisos` (pública, cache de 2 minutos), `avisosLogado`, `avisoListarTodos`, `avisoSalvar`, `avisoCiente` — Mural de avisos.
As abas Caderno, Avisos e AvisosCiente são criadas sozinhas no primeiro uso.


## v27 (17/12/2026) — Fase 1 da geração de horário
Ações novas (só DAPE): `demandaDapeSalvar` (o DAPE grava a demanda de um professor; sem e-mail; log "DEMANDA EDITADA PELO DAPE") e `demandaImportar` (importa respostas de outro formulário; casa o nome ou o e-mail com a aba Acesso; quem já tem demanda no período não é sobrescrito; log "DEMANDAS IMPORTADAS"). **Depois de colar o Codigo.gs novo: Implantar → Gerenciar implantações → editar → Nova versão.**

Fase 2 (item AQ): ação `matrizSalvar` (só DAPE) — grava a matriz aprovada nas abas MATRIZ e VERSOES da planilha cadastrada na mestra (chaves MATRIZ e VERSOES do ano). Usa `SpreadsheetApp.openById`; na primeira execução o Google pode pedir para autorizar de novo o script (Executar → Revisar permissões). Nunca apaga versão anterior; log "MATRIZ APROVADA".
