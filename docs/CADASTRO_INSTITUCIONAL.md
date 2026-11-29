# Cadastro institucional por convite — IFEED

## Estado atual para integração — 28/11/2026

A implementação de cadastro institucional está concluída para revisão e integração do código, com ativação administrativa separada. As seções datadas abaixo preservam o histórico de pausas e validações; suas pendências devem ser lidas conforme a data, não como o estado atual.

O conjunto inclui convite individual vinculado ao e-mail, confirmação obrigatória antes de criar a conta, gestão administrativa, idioma inicial pt-BR, landing e documentos do piloto. A preparação de implantação e recuperação está em `IMPLANTACAO_PILOTO.md`; as melhorias e o ensaio real de comunidades estão em `COMUNIDADES_MVP.md`.

As últimas evidências incluem a suíte completa de frontend com cobertura de 25/11, integrações HTTP/SQL/SMTP isoladas, ensaio Docker de produção com backup/restauração e validações posteriores dos componentes de publicações e comunidades. A revisão para commit registra separadamente a nova execução completa da versão final, sem apagar a intermitência histórica do autocomplete do Chat.

A integração do código não ativa o cadastro institucional nem entrega convites. A abertura pública ainda depende de domínio HTTPS estável, SMTP autorizado e conferência de entrega e recuperação de acesso. Termos e privacidade continuam identificados como minutas: controlador, bases legais, retenção e salvaguardas para menores precisam ser definidos antes do piloto.

A alteração indispensável de `pt-BR.yml` foi autorizada expressamente para cadastro e comunidades. O verificador permanece intacto e sinaliza essa exceção; não se declara aprovação integral de `check-shipping`. Nenhum backup, configuração privada, token, link de convite real ou dado de teste da instância é incluído no código.


## Escopo

Esta entrega acrescenta ao cadastro existente do Misskey um modo de admissão por
convite individual vinculado ao e-mail, com emissão em lote por administradores.
O modo nasce **desligado**. A migration não ativa cadastro nem envia mensagens.

Não é login único do IFSC: a pessoa cria uma senha própria da IFEED e comprova
acesso à caixa institucional. Não deve informar a senha do IFSC à IFEED.
O domínio `aluno.ifsc.edu.br` não identifica o câmpus. A equipe precisa confirmar
o vínculo com Chapecó antes de incluir alguém no lote. Os domínios de professores
e servidores devem ser confirmados antes de serem adicionados.

As contas existentes, senhas, recuperação de acesso e permissões não são
migradas ou restringidas por esta opção. Regularização das contas atuais, perda
de vínculo, revalidação periódica, menores de idade e política de retenção exigem
decisões operacionais separadas. Não há consulta automática de matrícula.

## Administração

O acesso fica em `/admin/institutional-invites`, a partir de Convites ou
Moderação. Somente administradores podem consultar os destinatários, emitir,
enviar, reenviar e revogar estes convites. A checagem é feita no backend e mantém
os escopos administrativos de convites existentes.

1. Preparar um endereço público estável com HTTPS e um serviço de e-mail válido.
   `localhost` nos links não funciona nos aparelhos dos convidados.
2. Confirmar os domínios autorizados e testar SMTP com destinatários controlados.
3. No novo painel, salvar os domínios e habilitar o modo institucional.
4. Colar os endereços confirmados, um por linha, conferir e confirmar o envio.
5. Acompanhar os estados e reenviar ou revogar individualmente quando necessário.

O backend aceita até 20 domínios de 253 caracteres, sem `@`, URLs ou curingas,
com comparação exata. Subdomínios não são autorizados implicitamente. A lista
inicial é `aluno.ifsc.edu.br`. Ativar com lista vazia ou e-mail desabilitado é
recusado. Alterar essa configuração não modifica `reviewWords`, palavras
proibidas, palavras sensíveis ou configurações de moderação.

## Emissão, envio e reenvio

- Até 100 endereços por lote. Espaços nas extremidades e diferenças de caixa são
  normalizados; pontos e sufixos `+` não são removidos ou considerados equivalentes.
- Formato inválido, domínio não permitido ou endereço já presente em uma conta
  fazem o lote inteiro falhar, preservando o texto digitado na interface.
- Endereços repetidos são agrupados. Um convite ativo do mesmo destinatário é
  reutilizado. Novos convites têm prazo fixo de sete dias a partir da emissão.
- A emissão usa transação, trava por destinatário e índice único parcial no banco.
  Repetir um lote não gera vários convites ativos para a mesma caixa.
- Emissão e entrega são operações separadas. O painel solicita os envios um por
  vez após criar o lote; se for fechado, os convites não enviados ficam pendentes.
  Não há worker de retentativa nem entrega externa em segundo plano nesta versão.
- Cada envio é reservado em transação antes da conexão SMTP. Há um intervalo
  mínimo de 60 segundos; uma reserva interrompida pode ser retomada após cinco
  minutos. Isso evita disparos concorrentes na operação normal.
- SMTP não garante entrega exatamente uma vez. Se o processo parar após o servidor
  aceitar a mensagem e antes de gravar o resultado, uma nova tentativa pode repetir
  o e-mail, mas reutiliza o mesmo convite. O estado “Enviado” significa aceitação
  pelo servidor SMTP, não recebimento ou leitura pela pessoa.
- Falhas ficam visíveis no convite; não são apresentadas como sucesso. Detalhes
  de erros SMTP desse fluxo não são copiados para respostas ou logs da aplicação.
- Revogar durante um envio já iniciado não recolhe a mensagem, mas impede que o
  convite ou sua confirmação pendente liberem uma conta.
- O administrador pode copiar o link individual. O endereço do destinatário não
  aparece na URL. Encaminhar o link não permite cadastrar outro endereço.
- Reenviar não estende a validade nem reenvia o link de confirmação de um cadastro
  já iniciado. O link de confirmação vale 30 minutos, como no fluxo existente;
  após expirar, a pessoa pode repetir o cadastro enquanto o convite ainda for válido.

## Cadastro e consumo

No primeiro acesso, a aplicação e o conteúdo incorporado abrem em português do
Brasil, inclusive em navegadores configurados em outro idioma. Uma escolha de
idioma válida já salva é preservada. Em um navegador que já abriu a aplicação,
o idioma pode ser alterado em Configurações → Preferências. O e-mail de
confirmação do convite institucional informa em português como concluir o
cadastro e a validade de 30 minutos do link.

Com o modo ativo, o backend exige domínio permitido, convite vinculado ao mesmo
endereço e confirmação por e-mail. Convites antigos sem destinatário não liberam
novos cadastros neste modo. Sua criação pelas APIs comuns fica desabilitada;
o histórico e o código desses convites são preservados.

O meta público informa somente o estado do modo e os requisitos efetivos de
convite/e-mail. A lista administrativa de domínios não é publicada no meta.
As listagens comuns de convites não expõem convites institucionais.

A conta só é criada ao confirmar o e-mail. Para estes convites, a mesma transação:

1. trava o convite e o cadastro pendente;
2. revalida destinatário, domínio atual, prazos, revogação e ausência de uso;
3. cria usuário, perfil com e-mail verificado, chave e reserva do nome;
4. consome o convite e remove o cadastro pendente.

Falhar em qualquer gravação desfaz todas essas etapas. Uma segunda confirmação
não cria outra conta. Revogação e confirmação disputam a mesma trava: a operação
confirmada primeiro determina se o cadastro foi concluído ou o convite revogado.
Uma revogação não desfaz um cadastro já concluído. Não há reabertura de convite
usado. O modo também recusa confirmações antigas de cadastros não institucionais
enquanto estiver ativo, evitando uma entrada pendente que contorne a política.

## Dados, logs e sessão

A nova migration é `1794935258425-InstitutionalInvitations.js`, com `up` e `down`.
Nenhuma migration anterior é modificada. O rollback de esquema elimina os novos
campos: não preserva o histórico institucional e não deve ser usado como substituto
de backup ou estratégia de recuperação de dados.

O convite guarda destinatário, identificador/código, criador, prazo, estado de
entrega e marcos de envio/revogação/uso. O cadastro pendente continua guardando a
senha somente como hash. A nova marca `institutional` impede completar uma conta
se o vínculo com o convite deixar de existir. Estes dados não são expostos no
perfil público. Retenção e exclusão dos destinatários deverão ser formalizadas
antes do piloto; esta entrega não executa limpeza de dados históricos.

Os novos logs `institutionalInvitation` guardam apenas ID e ação (criação ou
revogação), junto ao autor/data do registro existente. Não contêm endereço, link
ou código. O log de configuração registra somente que `signupEmailDomains` mudou,
sem copiar a lista, e o valor booleano de `institutionalSignupEnabled`.
As proteções dos logs de configurações e webhooks anteriores são preservadas.

O painel captura ID/token da sessão como valores imutáveis e é desmontado ao
mudar de conta ou perder permissão. Respostas tardias não restauram os destinatários
da sessão anterior nem continuam um lote com credenciais de outra conta.

## Validação e ativação

Os testes usam dados fictícios. A integração usa backend HTTP, PostgreSQL em
porta de teste e um receptor SMTP local que não encaminha mensagens externas.
O relatório final da tarefa registra os comandos, resultados e limitações.
O estado vazio só é mostrado após consulta sem erro; erros preservam entrada e
convites já conhecidos. Campos novos possuem rótulos associados e foco visível.

A edição das novas chaves em `locales/pt-BR.yml` foi expressamente autorizada
pelo usuário nesta tarefa, além das chaves fonte em `ja-JP.yml`. A exceção deve ser
reportada separadamente: o verificador de locales permanece intacto e
`check-shipping` não deve ser descrito como integralmente aprovado por esse motivo.

Esta implementação não configura SMTP, não ativa o modo nem envia convites na
instância real. Migrations e ativação exigem uma etapa operacional posterior,
com backup, domínios confirmados, responsáveis e regras de privacidade definidos.

## Ponto de pausa solicitado

Implementação pausada a pedido do usuário em 17/11/2026, sem commit, push ou
ativação. As alterações permanecem na branch `feat/cadastro-institucional-convites`.
A instância local deve continuar usando a main estável, não esta versão com
esquema ainda não aplicado. A migration nova foi aplicada apenas ao banco
descartável e não aparece no histórico de migrations da instância local.

Validação já concluída antes da pausa:

- 128 testes unitários de backend, incluindo cadastro/convites e regressões das
  proteções de logs de configuração e webhooks.
- Duas suítes de integração HTTP/SQL: convites com SMTP local real, concorrência,
  revogação, expiração, rollback e regressão das sinalizações por regra.
- Migration `up → down → up` em banco descartável, com zero diferenças de esquema.
- 59 testes frontend em execução conjunta: convites, Chat, temas, URL e integrações
  do MVP. As revisões API/Vue identificaram ajustes de validação de e-mail,
  rótulos associados, sessão imutável e vazio após erro; foram corrigidos.

Pendências para retomar sem confundir com aprovação final:

- A suíte completa do frontend em UTC e com concorrência padrão não passou
  integralmente. Foram observadas falhas de espera do autocomplete de menções
  do Chat; outra execução teve falha na coleta de URL; a execução com relatório
  detalhado terminou com 570/572 testes, incluindo falha de Chat e um teste de
  temas com duração superior a cinco segundos. Essas suítes passaram juntas
  depois, mas isso não descarta interferência/carga na suíte completa. Os arquivos
  desses recursos não foram alterados, e não há causa única comprovada. Nenhum
  timeout, teste ou concorrência de CI foi modificado.
- A primeira integração não iniciou por um artefato do SDK momentaneamente ausente
  durante compilação de dependências; passou após preparação dos artefatos.
- Typechecks dos dois pacotes passaram antes dos últimos ajustes pequenos no
  formulário convidado e nos metadados NodeInfo. Revalidar a versão final.
- O lint apontou formatação no componente administrativo, corrigida pelo ESLint.
  Reexecutar o verificador final, mantendo explícita a exceção de pt-BR.
- Conferência visual do fluxo novo e testes adicionais do formulário convidado
  ainda pendentes. Build completo não executado.

O backend/Redis e o banco temporários da validação foram encerrados/removidos.
Nenhuma mensagem foi enviada externamente. As contas e configurações reais
não foram usadas nos testes.

## Retomada limitada ao formulário — 24/11/2026

A retomada preserva as alterações anteriores e mantém a ativação como etapa
separada. O formulário aberto pelo link individual exige e-mail e convite mesmo
quando os requisitos genéricos da instância estão desligados. Antes dele, a
pessoa passa pelas regras existentes; após a solicitação, a página orienta a
confirmar o e-mail, sem entrar automaticamente em uma conta ainda pendente.

Foram corrigidos o alerta duplicado em falha de rede, a confirmação de senha
desatualizada após editar a senha e respostas tardias das consultas de
disponibilidade. Ao editar o e-mail, sua aprovação anterior é invalidada antes
mesmo de terminar o debounce do input. O aviso de envio usa o endereço enviado
na solicitação, mesmo que o campo seja editado enquanto ela está em andamento.
Erros de convite ou envio da confirmação têm mensagens traduzidas e preservam
os campos para nova tentativa. Respostas de cadastro não são impressas no
console de desenvolvimento.

Validação desta etapa:

- 74 testes em seis suítes executadas juntas em UTC: formulário convidado,
  administração dos convites, Chat, temas, URL e integrações do MVP.
  Após o ajuste final de tipagem do payload, os 26 testes de formulário/convites
  foram repetidos e aprovados.
- Os novos testes exercitam a lógica real do formulário e da página, com API,
  inputs e regras simulados. Cobrem envio único, estado pendente, recuperação,
  validações tardias, edição durante envio e regressão do cadastro comum.
- Tipos de tradução regenerados. As novas chaves de ja-JP/pt-BR foram conferidas
  quanto a YAML, estrutura, tipos e parâmetros, além do verificador de i18n.
- Typechecks finais do frontend e do backend aprovados, incluindo os ajustes
  posteriores à pausa. Para a validação foi usado o Node 26.4 instalado; o
  executor pnpm independente da máquina usava Node 26.0, incompatível com os
  requisitos atuais do repositório.
- Lint dos arquivos alterados e SPDX aprovados. O `check-shipping --base HEAD`
  continua retornando falha somente pela edição autorizada de `pt-BR.yml`;
  o verificador permanece intacto.
- Revisão Vue realizada. A conferência visual com inputs reais e o build
  completo continuam pendentes. Não houve nova execução da integração backend
  nesta etapa, pois seu código não foi modificado na retomada.

A suíte completa ainda tem a pendência de concorrência descrita acima; passar
as seis suítes juntas não a encerra. Não foram alterados timeouts, testes do
Chat ou configuração de concorrência. Esta retomada não executa migrations,
não ativa o modo institucional, não configura SMTP nem envia convites reais.

## Conferência operacional e versão final — 24/11/2026

A página de convite passou a usar o bootstrap mínimo, como a confirmação de
e-mail. No layout de visitante, a coluna lateral podia encobrir o formulário
ao reduzir a janela já aberta. A mudança fica restrita a `/signup/invitation`
e seus segmentos; Feed, administração, OAuth, MiAuth e demais fluxos preservam
o encaminhamento anterior. Doze testes exercitam o bootstrap real com as funções
de montagem substituídas, incluindo rotas próximas que devem manter o layout
principal. As três suítes focadas de bootstrap/formulário/convites passaram com
38 testes.

A conferência operacional usou Chromium, backend compilado, PostgreSQL e Redis
nas portas de teste, banco exclusivo e receptor SMTP TCP em loopback. O navegador
bloqueou destinos externos. Não foram usados arquivos enviados, usuários ou
configurações da instância real. O modo `test` recria o esquema ao iniciar;
por isso, o roteiro final usou o esquema migrado em runtime de produção isolado,
com clustering, daemons e workers de entrega desativados. Os limites de login
foram preservados, usando digitação de senha em ritmo humano entre suas etapas.

Confirmado nesse roteiro pela interface e por asserções HTTP/SQL:

- Administrador salva a política; domínios não aparecem no meta público.
- O painel agrupa destinatários repetidos e envia dois convites ao receptor local.
- O link abre as regras e o formulário com código preenchido; o e-mail diferente
  do convidado é recusado, preservando os campos digitados.
- Inputs reais invalidam a confirmação após mudar a senha e a aprovação do e-mail
  durante seu debounce; o botão de cadastro pode ser acionado por teclado.
- A solicitação retorna estado pendente e nenhuma conta existe antes da confirmação.
- Abrir o link capturado pelo SMTP cria uma conta com e-mail verificado e entra
  na aplicação. O estado de convite usado sobrevive ao recarregamento.
- O segundo convite pode ser revogado pelo painel. A conta comum não consulta
  os destinatários nem acessa o painel administrativo.
- Foram capturadas quatro mensagens locais: dois convites, uma confirmação e o
  aviso de novo login já existente no Misskey. Nenhuma foi encaminhada externamente.

A automação inicial tentou preencher o lote enquanto o aviso de sucesso ainda
prendia o foco. Aguardar seu fechamento resolveu essa ocorrência sem modificar
o formulário. As capturas finais de administração e cadastro foram conferidas
em 1440, 390 e 320 px, sem overflow horizontal; o formulário também foi validado
durante o redimensionamento. Mobile permanece validado por emulação. Esta etapa
não substitui auditoria completa com leitor de tela ou aparelho físico.

Verificações finais:

- `TZ=UTC pnpm --filter frontend test-and-coverage`: 599 testes aprovados em
  50 suítes, com concorrência padrão do CI. Uma execução anterior desta retomada
  terminou com 586/587, falhando na espera de sugestões de menção `@ali` do Chat.
  O resultado final não apaga essa intermitência: nenhuma causa única foi
  comprovada e nenhum timeout, teste do Chat ou parâmetro de concorrência mudou.
- `pnpm build`, pelo procedimento do CI, aprovado, incluindo frontend e embed.
  O frontend foi recompilado após a correção do bootstrap. Um typecheck após
  build com `NODE_ENV=production` encontrou declarações do SDK omitidas por
  esse modo; o build padrão do CI restaurou os artefatos e o typecheck final
  do frontend passou, sem alterar código para contornar o problema.
- Lint direcionado, SPDX e `git diff --check` aprovados. O verificador continua
  sinalizando exclusivamente a edição autorizada de `pt-BR.yml`; não há aprovação
  integral do `check-shipping`. Nenhum verificador foi alterado.

Os recursos descartáveis desta conferência são removidos ao encerrar. Nesta
etapa, não foi aplicada migration nem ativado o modo na instância real.
A próxima etapa operacional exige backup, confirmação dos domínios de professores
e servidores, SMTP validado com destinatários controlados e decisões de privacidade.
Não houve commit, push ou envio de convites reais.

## Revisão final da confirmação — 24/11/2026

A revisão de API identificou a necessidade de validar o código de confirmação
antes de consultar cadastros pendentes: a configuração existente do ORM ignora
valores nulos ou indefinidos em filtros. Esse comportamento global não foi
alterado. O endpoint passou a rejeitar corpos sem código, valores não textuais,
texto vazio ou somente espaços e valores acima do limite de 128 caracteres da
coluna. A criação institucional também valida código e identificador antes de
qualquer consulta ou geração de chave, protegendo chamadas diretas ao serviço.
O código continua opaco, sem conversão de caixa ou remoção de espaços, e só é
aceito quando corresponde exatamente ao cadastro pendente.

A proteção vale tanto para a confirmação institucional quanto para o cadastro
comum por e-mail, preservando a conclusão com códigos válidos. Não há alteração
de contrato da API, schema, migration, permissões ou configuração administrativa
nesta revisão. Os tipos do SDK permanecem os já gerados para a tarefa.

Validação adicional:

- Os testes novos reproduziram a ausência de proteção antes do ajuste: 25 casos
  falharam e 13 passaram. Após a correção, 153 testes passaram em quatro suítes
  de backend, incluindo regressões de logs de configuração e webhooks.
- A suíte HTTP/SQL/SMTP de convites passou em uma cópia isolada de fontes e
  testes, com banco exclusivo no PostgreSQL de teste e prefixo próprio no Redis.
  Dezoito pedidos inválidos foram exercitados nos dois modos. As asserções
  verificam ausência de token/conta, preservação do cadastro pendente e, no modo
  institucional, preservação do estado do convite e ausência de novo envio.
  Os pedidos posteriores com código correto concluíram as contas normalmente.
- A suíte repetiu permissões, expiração, revogação, confirmação concorrente,
  rollback e emissão/envio de convites com receptor SMTP local sem encaminhamento.
- Typecheck do backend e revisão final de API aprovados. Lint, SPDX e diff
  aprovados; a exceção autorizada de `pt-BR.yml` continua sendo a única falha
  sinalizada pelo `check-shipping`, que permanece intacto.
- Frontend e suas traduções não mudaram nesta revisão; os 599 testes e o build
  completo aprovados na etapa anterior não foram repetidos. O backend utilizado
  na integração foi recompilado após a correção.

Não foram consultados cadastros ou credenciais reais, nem investigado acesso
a dados de terceiros. A constatação descreve o comportamento do código; não
afirma vazamento ou comprometimento. Banco, chaves Redis e processos temporários
são removidos ao encerrar a validação. A ativação continua separada, sem commit,
push, migrations ou mudanças de configuração na instância real.

## Fechamento da implementação — 25/11/2026

O build completo passou. Os manifests da aplicação principal e do embed apontam
para entradas com variantes pt-BR existentes nos artefatos. Os 26 casos de
inicialização dos dois clientes cobrem o primeiro acesso, a escolha de idioma
salva e a recuperação de uma preferência inválida. Os 88 testes focados de
backend passaram, incluindo o HTML inicial e o link de confirmação nas versões
HTML e texto simples da mensagem institucional.

A execução completa do frontend com cobertura, em UTC e com a concorrência do
CI, passou com 625 testes em 51 suítes. Uma execução sem cobertura teve 624/625
por timeout na seleção de sugestão de menção do Chat. A causa da intermitência
continua em aberto. A integração HTTP/SQL/SMTP da etapa anterior permanece a
evidência do fluxo de ponta a ponta; a mudança de idioma foi validada separadamente.

Para abrir o piloto ainda faltam o endereço HTTPS estável e um serviço SMTP
autorizado. Depois de disponíveis, conferir o endereço do link e a confirmação
com uma caixa institucional controlada pela equipe antes de enviar o primeiro lote.

Candidato a changelog: cadastro por convite individual com confirmação obrigatória
do e-mail institucional e gestão administrativa dos convites.

## Conferência para commit — 28/11/2026

- Versão final do frontend: **645 testes aprovados em 53 suítes**, em UTC, com cobertura e concorrência padrão, pelo comando `pnpm --filter frontend test-and-coverage`.
- O timeout do autocomplete do Chat não se reproduziu nesta execução. A intermitência histórica permanece registrada; nenhum teste, timeout ou configuração de concorrência foi alterado para esta conferência.
- As validações específicas posteriores de publicações e comunidades, typechecks e o ensaio real HTTP/SQL/WebSocket estão descritos em seus registros. Não se apresenta a execução completa anterior como validação dos ajustes novos.
- O build completo e o ensaio Docker com backup/restauração já passaram nas etapas datadas anteriores. Um novo build de produção da composição final fica para o CI; isso não equivale a validar domínio, certificado ou SMTP público.
- Fonte Stack Sans Text acompanhada de licença OFL. A imagem ilustrativa da landing foi confirmada pelo responsável como gerada para a IFEED; sua origem está registrada junto ao asset.
- Revisão dos arquivos inclui ausência de configuração privada, credenciais reais, backups e artefatos temporários. O contato público de privacidade foi publicado por autorização expressa do responsável.
- A exceção autorizada de traduções pt-BR é preservada, sem alterar ou enfraquecer o verificador de locales.

## Ajustes dos testes do PR #18 — 28/11/2026

O CI do HEAD `2de924e969` aprovou o build de produção, unitários, E2E de backend nas duas versões do Node, migrations, lint e typechecks. Foram identificadas duas expectativas incorretas nos testes:

- O E2E de suspensão procurava uma mensagem fixa em inglês. O artefato mostrava a mensagem correta em pt-BR. O teste passou a consultar a tradução de `yourAccountSuspendedDescription` pelo idioma padrão exportado, preservando a validação do texto completo.
- A consistência de respostas na suíte de federação consultava o contador imediatamente após criar a resposta. `NoteCreateService.create` agenda `postNoteCreated` com `setImmediate` e retorna antes do incremento. O teste agora aguarda `repliesCount === 1` com a mesma espera por condição já usada para a cópia remota. Nenhum timeout, concorrência, teste ou verificador foi aumentado, removido ou desativado; o backend não mudou.

Validação local: o teste de suspensão passou com Chromium e backend reais em banco exclusivo. Uma reprodução HTTP/SQL, com atraso controlado somente na escrita do banco descartável, confirmou leitura imediata de zero e convergência para um. Isso valida o caráter assíncrono; não substitui a suíte de federação entre dois servidores.

A tentativa local da suíte completa de E2E do frontend foi interrompida por uma violação de unicidade de `system.actor` durante outro teste de setup, seguida de falhas de conexão. A falha foi registrada, sem ampliar a correção para esse fluxo. A federação completa local não foi executada por falta de acesso ao Docker sem sudo. O CI do novo commit deve confirmar os E2E completos e ambas as versões da federação; as falhas anteriores não foram reexecutadas remotamente antes de enviar a correção.
