# SAGA – Roteiro de instalação (v23)

Ordem sugerida para instalar e testar. Cada passo aponta para o guia com os detalhes.

## 1. Site (GitHub Pages)
1. Substitua todo o conteúdo do repositório pelo desta pasta. Apague do repositório os arquivos antigos que não existem mais aqui, em especial `.github/workflows/pacote-mensal.yml` e `robo/pacote-mensal.mjs`.
2. Confira em `js/config.js`:
   - `CONFIG_URL`: o link da planilha mestra (já preenchido).
   - `API_AREA_RESTRITA`: deixe vazio até o passo 3; depois cole o endereço do App da Web.
   - `PLANILHAS_PRIVADAS = false` por enquanto (só passe para `true` depois que tudo funcionar; ver `apps-script/LEIA-ME-AREA-RESTRITA.md`, passo 8).
3. Abra o site e confira Horários, Turmas, Laboratórios, Estatísticas, Dashboard e Informações sem login.

## 2. Planilha mestra
Cadastre as planilhas (Chave | Ano | Link | Ativo). Obrigatórias: INTEGRADO, SUPERIOR, PROFESSORES. Recomendadas: DESIGNACAO, MATRIZ_INTEGRADO, MATRIZ_SUPERIOR, INSTITUICAO, DATAS, FERIADOS, SABADOS, EVENTOS. Formatos em `GUIA-PLANILHAS.md`.

## 3. Área restrita (Apps Script)
Siga `apps-script/LEIA-ME-AREA-RESTRITA.md`:
1. Planilha privada → Extensões → Apps Script → colar `Codigo.gs`.
2. Preencher no topo: `SITE_URL`, `PLANILHA_MESTRA_ID`, `COPIA_PACOTES` e a lista `NOTIFICAR_PADRAO`.
3. Executar `configurarPlanilha` (cria Acesso, Solicitacoes, Notificar, Log, Coordenadores, Cobrancas e Trocas).
4. Preencher a aba **Acesso** (Nome, SIAPE, E-mail, Perfil, Senha inicial) e a aba **Coordenadores**.
5. Implantar como App da Web e colar o endereço em `API_AREA_RESTRITA` (passo 1).

## 4. Robô do envio semanal (GitHub Actions)
Siga `robo/LEIA-ME-ROBO.md`: propriedade `ROBO_SEGREDO` no Apps Script, segredo `SAGA_ROBO_SEGREDO` e variável `SAGA_URL` no GitHub. Para testar já, use **Run workflow** marcando "Enviar mesmo que hoje não seja o dia do envio".

## 5. Roteiro de testes sugerido
- Entrar como DAPE e como professor; trocar a senha inicial.
- Pedido de aula vaga → aprovar no painel do DAPE.
- Troca de aula entre dois professores → aceitar com o outro login → conferir o e-mail do DAPE → marcar como lançada.
- Relatórios: Disciplina, Turma, Professor, RAD, Carga horária, Ranking, Etapas, Painel de débitos, PRD/PGD.
- Pacotes de relatórios → "Gerar e baixar para conferir" para um professor.
- Uma linha de teste na planilha EVENTOS (uma turma, um turno) e conferir o Horários.
