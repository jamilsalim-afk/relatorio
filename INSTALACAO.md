# SAGA – Roteiro de instalação (v25)

Ordem sugerida para instalar e testar. Cada passo aponta para o guia com os detalhes.

## 1. Site (GitHub Pages)
1. Substitua todo o conteúdo do repositório pelo desta pasta. Apague do repositório os arquivos antigos que não existem mais aqui, em especial `.github/workflows/pacote-mensal.yml` e `robo/pacote-mensal.mjs`.
2. Confira em `js/config.js`:
   - `CONFIG_URL`: o link da planilha mestra (já preenchido).
   - `API_AREA_RESTRITA`: deixe vazio até o passo 3; depois cole o endereço do App da Web.
   - `PLANILHAS_PRIVADAS = false` por enquanto (só passe para `true` depois que tudo funcionar; ver `apps-script/LEIA-ME-AREA-RESTRITA.md`, passo 8).
3. Abra o site e confira Horários, Turmas, Laboratórios, Estatísticas, Dashboard e Informações sem login.

## 2. Planilha mestra
Cadastre as planilhas (Chave | Ano | Link | Ativo). Obrigatórias: INTEGRADO, SUPERIOR, PROFESSORES. Recomendadas: DESIGNACAO, MATRIZ_INTEGRADO, MATRIZ_SUPERIOR, INSTITUICAO, DATAS, FERIADOS, SABADOS_INTEGRADO, SABADOS_SUPERIOR, EVENTOS e **REGRAS** (v24; a aba já vem preenchida no arquivo de planilhas complementares de 2027). Formatos em `GUIA-PLANILHAS.md`.

Depois de cadastrar, entre como DAPE e abra **Relatórios → Diagnóstico das planilhas**: ele aponta planilha fechada, arquivo .xlsx não convertido, coluna faltando, data de outro ano e nome que não bate, e diz como corrigir.

## 3. Área restrita (Apps Script)
Siga `apps-script/LEIA-ME-AREA-RESTRITA.md`:
1. Planilha privada → Extensões → Apps Script → colar `Codigo.gs`.
2. Preencher no topo: `SITE_URL`, `PLANILHA_MESTRA_ID`, `COPIA_PACOTES` e a lista `NOTIFICAR_PADRAO`.
3. Executar `configurarPlanilha` (cria Acesso, Solicitacoes, Notificar, Log, Coordenadores, Cobrancas e Trocas).
4. Preencher a aba **Acesso** (Nome, SIAPE, E-mail, Perfil, Senha inicial) e a aba **Coordenadores**.
5. Implantar como App da Web e colar o endereço em `API_AREA_RESTRITA` (passo 1).
6. **Cópia de segurança (v24):** no editor, escolha a função `instalarCopiaSeguranca` e clique em Executar (uma vez; o Google pede autorização para o Drive). Todo domingo à noite o script copia a mestra, cada planilha da mestra e a planilha privada para a pasta "SAGA - Cópias de segurança". Se `PLANILHA_MESTRA_ID` estiver vazio, crie a propriedade do script `MESTRA_ID` com o ID da mestra. Para testar na hora, execute `copiaSeguranca`.

## 4. Robô do envio semanal (GitHub Actions)
Siga `robo/LEIA-ME-ROBO.md`: propriedade `ROBO_SEGREDO` no Apps Script, segredo `SAGA_ROBO_SEGREDO` e variável `SAGA_URL` no GitHub. Para testar já, use **Run workflow** marcando "Enviar mesmo que hoje não seja o dia do envio".

## 5. Roteiro de testes sugerido
- Entrar como DAPE e como professor; trocar a senha inicial.
- Pedido de aula vaga → aprovar no painel do DAPE.
- Troca de aula entre dois professores → aceitar com o outro login → conferir o e-mail do DAPE → marcar como lançada.
- Relatórios: Disciplina, Turma, Professor (colunas Normais, REC, EX e Total geral), RAD, Carga horária, Ranking, Etapas, Painel de débitos, PRD/PGD, Diagnóstico das planilhas, Virada de ano e Indicadores mensais.
- Horários no celular: botões Integrado/Superior, setas da semana, Buscar, Sábados, Vagas e o VLibras no canto, sem cobrir os controles. Botão Ajuda no topo de cada tela.
- Pacotes de relatórios → "Gerar e baixar para conferir" para um professor.
- Uma linha de teste na planilha EVENTOS (uma turma, um turno) e conferir o Horários.

## Atualizar da v24 para a v25

1. **Site:** suba todos os arquivos do pacote para o GitHub (há arquivos novos em `js/`: carregamento, turmas-dape, demandas e diarios).
2. **Apps Script:** cole o `Codigo.gs` novo e faça **Implantar → Gerenciar implantações → editar → Nova versão** (o endereço continua o mesmo). As abas novas (Turmas, Demandas, PeriodosDemanda, Pareceres) são criadas sozinhas no primeiro uso.
3. **Planilha REGRAS de 2027:** use a aba REGRAS do arquivo de planilhas complementares (já com 13:00 especial nas duas modalidades, 17:30 especial no Integrado e só por pedido no Superior, turnos 12:00 / 18:20, almoço e jantar).
4. Entre como DAPE e abra **Relatórios → Diagnóstico das planilhas**: ele mostra também o tempo de abertura do sistema neste aparelho.

O que muda para quem usa:
- O sistema abre bem mais rápido: as planilhas são pedidas todas juntas, o horário da semana aparece primeiro e, a partir da segunda visita, a última cópia aparece na hora enquanto os dados novos chegam por trás.
- Novas telas do DAPE em Relatórios: Turmas (particularidades e matriz), Demandas dos professores e Conferência de diários do SUAP.
- Professores: formulário de demandas para o horário em Solicitações, quando o DAPE abrir o período (a partir de 2027/2).

