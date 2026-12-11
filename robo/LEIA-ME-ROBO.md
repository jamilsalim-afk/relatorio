# Envio automático dos relatórios (primeiro dia útil da semana, às 7 da manhã)

No **primeiro dia útil de cada semana, às 07:07 (horário de Cacoal)**, um robô do GitHub abre o SAGA num navegador sem tela, entra como "robô do DAPE", gera os PDFs **com o mesmo código do site** e envia pelo Apps Script.

- **Dia do envio:** o robô acorda de segunda a sexta às 07:07, mas o SAGA só envia no **primeiro dia útil da semana**, conferindo os feriados e o calendário letivo cadastrados (planilhas FERIADOS e DATAS). Se a segunda for feriado, o envio sai na terça; se terça também for, na quarta. Em semana sem dia letivo para relatar (férias, recesso), nada é enviado; a última semana letiva ainda é enviada. Nos outros dias, o robô confere e encerra, e o motivo aparece no Actions (ex.: "21/04/2027 é feriado (Tiradentes); o envio fica para o próximo dia útil").
- **Relatórios cumulativos:** cada envio traz as aulas do início do período letivo até o **domingo anterior**. A cada semana o relatório aumenta e serve de "registro esperado" para o professor conferir o diário.
- **Cada professor** recebe: Relatório de Disciplina (uma por disciplina/turma/período) + Carga horária oficial.
- **Cada coordenação** recebe: Relatório de Turma das turmas vigentes do curso + Débitos do curso.
- **O DAPE** recebe cópia de cada e-mail (`COPIA_PACOTES` no `Codigo.gs`) e um **resumo** no fim: quem recebeu, quem está sem e-mail, erros, **etapas atingidas na semana**, disciplinas atrasadas na etapa, balanço do calendário e aulas em conflito com eventos.

O mesmo envio pode ser feito à mão: **Relatórios → "Pacotes de relatórios por e-mail (DAPE)"**. Por essa tela também dá para gerar o pacote de uma pessoa só e conferir os PDFs antes de enviar.

## O que precisa estar pronto

1. A área restrita instalada (`apps-script/LEIA-ME-AREA-RESTRITA.md`), com:
   - o **e-mail de cada professor** na aba **Acesso**;
   - os **coordenadores** na aba **Coordenadores** (Curso, Nome, E-mail).
2. O site publicado no GitHub Pages.

## Instalação (uma vez só)

### 1. Criar o segredo do robô no Apps Script
1. Invente uma frase longa (mínimo 24 caracteres), por exemplo `robo-saga-cacoal-2027-relatorios-semanais`.
2. No editor do Apps Script: **⚙ Configurações do projeto → Propriedades do script → Adicionar propriedade**.
   - Propriedade: `ROBO_SEGREDO`
   - Valor: a frase
3. Crie uma nova versão da implantação (**Implantar → Gerenciar implantações → editar → Nova versão**).

### 2. Cadastrar no GitHub (repositório do site)
Em **Settings → Secrets and variables → Actions**:
- aba **Secrets → New repository secret**: nome `SAGA_ROBO_SEGREDO`, valor = a **mesma** frase;
- aba **Variables → New repository variable**: nome `SAGA_URL`, valor = o endereço do SAGA (ex.: `https://jamilsalim-afk.github.io/relatorio/`).

### 3. Conferir que o robô está no repositório
Os arquivos `.github/workflows/pacote-semanal.yml` e a pasta `robo/` precisam estar no repositório. O GitHub os reconhece sozinho.

### 4. Testar agora (sem esperar o dia do envio)
**Actions → "Pacote semanal de relatórios" → Run workflow**. Marque **"Enviar mesmo que hoje não seja o dia do envio"** para forçar o envio num teste ou numa situação excepcional; sem marcar, o robô segue a regra do dia útil.

> Se a versão anterior (v21) já estava no repositório, apague o arquivo antigo `.github/workflows/pacote-mensal.yml` e `robo/pacote-mensal.mjs`, senão o envio do dia 1º continua acontecendo.
Em alguns minutos chegam os e-mails e o resumo para o DAPE. O andamento aparece no próprio Actions.

## Bom saber
- **Custo:** zero, porque o GitHub Actions é gratuito para repositórios públicos.
- **Horário:** o GitHub pode atrasar alguns minutos em horários de muito uso.
- **Repositório parado:** se o repositório ficar **60 dias sem nenhuma alteração**, o GitHub pausa os agendamentos. Ele avisa por e-mail; basta reativar em Actions.
- **Cota de e-mail:** no Google Workspace, 1.500 destinatários por dia. Um envio semanal com 80 professores e 8 coordenações, com cópia ao DAPE, usa cerca de 180 (uma vez por semana, bem abaixo do limite).
- **Anexos:** o Google aceita até 25 MB por e-mail. Um pacote costuma ter poucos MB.
- **Segurança:** se o segredo vazar, troque a frase no Apps Script e no GitHub. O robô só consegue entrar com a frase certa, e erros seguidos o bloqueiam por 15 minutos.
