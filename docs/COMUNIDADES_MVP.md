# Comunidades no piloto IFEED

A interface utiliza os canais existentes do Misskey, sem novas tabelas, endpoints ou alterações de permissões. Nenhuma comunidade ou configuração real foi criada automaticamente.

## Participação e descoberta

- Pessoas autenticadas entram em **Minhas comunidades**, que lista os canais acompanhados. **Descobrir** mantém os destaques existentes, sem novo algoritmo. Busca, favoritos e **Administradas por mim** continuam disponíveis.
- Visitantes acessam descoberta, busca e leitura pública. Participar exige login; consultas pessoais são montadas somente nas abas autenticadas.
- **Participar** e **Sair da comunidade** usam `channels/follow` e `channels/unfollow`. Não representam aprovação de entrada, grupo privado ou restrição de leitura/publicação.
- A lista de participação é revalidada após uma alteração local, inclusive ao retornar pelo histórico. O número existente de usuários ativos representa autores ativos, não um cadastro de membros; ele não é incrementado artificialmente ao participar.

## Apresentação, regras e responsabilidade

A visão geral destaca **Sobre e regras**, o texto da descrição existente e o perfil público do responsável (`userId`). Não foi criado um campo separado de regras. No editor, a orientação pede proposta, regras de convivência e contato do responsável.

O responsável e a moderação mantêm a edição conforme as permissões existentes do backend. Criar uma comunidade continua condicionado à política `canCreateChannel`. Comunidades arquivadas não apresentam compositor nem botão para publicar; o histórico permanece acessível.

A publicação, respostas, reações, denúncias e ferramentas de moderação usam os componentes existentes. A adaptação não implementa banimentos por comunidade, aprovação de membros ou uma equipe de moderadores específica para cada comunidade.

## Preparação manual para o piloto

1. Um responsável autorizado cria poucas comunidades por curso, projeto ou interesse.
2. Preenche nome, apresentação e regras, incluindo como contatá-lo; banner é opcional.
3. Confere a visão geral antes de convidar participantes.
4. Publica uma orientação inicial e, se útil, fixa essa publicação.
5. Modera pelas ferramentas já existentes. Acompanhar uma comunidade não garante atendimento contínuo.

## Validação e limites

Os testes de componentes usam respostas simuladas para participação, falha/recuperação, cliques repetidos, troca de comunidade, retorno com KeepAlive, visitantes, políticas de criação, responsáveis, arquivamento e erro de carregamento. As regressões de navegação e restrições do MVP são executadas em conjunto.

A validação visual usa dados fictícios interceptados no navegador; não cria usuários, publicações ou comunidades na instância. Isso não substitui um ensaio operacional de criação, participação, publicação e denúncia com backend real em ambiente descartável antes do piloto.

As novas traduções indispensáveis em `pt-BR.yml` foram autorizadas expressamente. O verificador de locales permanece intacto e continua sinalizando a exceção; não se declara aprovação integral de `check-shipping`.

## Sugestão de espaços iniciais (ainda não criados)

Começar com três espaços evita fragmentar as primeiras conversas:

| Nome sugerido | Proposta | Orientação inicial |
| --- | --- | --- |
| Vida no câmpus | Conversas e atividades da convivência estudantil em Chapecó. | Respeitar as pessoas e não publicar dados pessoais de terceiros. |
| Projetos e estudos | Trocar dúvidas, referências e propostas de colaboração. | Informar o contexto da dúvida e respeitar autoria e regras das atividades. |
| Oportunidades | Compartilhar eventos, bolsas, estágios e atividades relevantes. | Incluir fonte e prazo; identificar claramente oportunidades que já encerraram. |

Cursos e turmas podem ganhar espaços próprios conforme houver interesse e responsável definido. Estes nomes e textos são sugestões para aprovação, não configurações já aplicadas.

O responsável pela moderação do piloto revisa denúncias pelas ferramentas existentes. Antes de divulgar cada comunidade, deve definir uma rotina possível de revisão e um contato de referência. Não há promessa de acompanhamento 24 horas; urgências não devem depender da fila da rede social.

### Roteiro de conferência pelo responsável

1. Criar a comunidade em **Comunidades → Administradas por mim → Criar** com a conta autorizada.
2. Preencher **Sobre e regras** e conferir a visão geral e o perfil responsável.
3. Com outra conta de teste, participar, publicar, responder e sair. Sair não apaga publicações nem impede leitura pública.
4. No ambiente de ensaio, denunciar uma publicação pelo menu Mais e conferir a fila de denúncias humanas na conta de moderação.
5. Tomar a ação necessária separadamente; resolver a denúncia não remove conteúdo automaticamente. Arquivar a comunidade impede novas publicações, preservando o histórico.

Changelog sugerido: melhora descoberta, participação e apresentação das comunidades no piloto.

## Ensaio de integração — 28/11/2026

Executada a suíte `packages/backend/test/e2e/channel.ts` pelo Vitest E2E do repositório, com backend e WebSocket reais, PostgreSQL na porta de teste e Redis de teste. A execução usou uma cópia temporária das fontes, banco exclusivo e um banco Redis que estava vazio antes do ensaio. O esquema foi criado pelo procedimento E2E; nenhuma migration foi aplicada à instância real. O backend da porta 3000 e sua configuração compilada foram preservados.

Resultado: **2 testes E2E aprovados**, incluindo a regressão preexistente de participação duplicada e o novo fluxo integrado, com várias asserções HTTP/SQL/WebSocket:

- Visitantes podem ler a comunidade pública, mas não acompanhar nem consultar sua lista pessoal sem autenticação.
- Estudante participa, aparece na lista de comunidades acompanhadas, publica e responde; o post continua público e chega pelo WebSocket da comunidade.
- Uma conta comum não edita a comunidade de outra pessoa, não consulta denúncias e não exclui a publicação alheia.
- Denúncia humana chega à fila da moderação sem remover automaticamente a publicação. A remoção é uma ação separada, seguida da resolução da denúncia.
- A exclusão foi confirmada pela operação autorizada e por SQL. O endpoint `notes/show` devolve `400 / NO_SUCH_NOTE` neste contrato; esse código isolado não é tratado como prova universal de exclusão.
- Sair remove a participação sem tornar o histórico privado. Arquivar bloqueia novas publicações pelo backend.
- Antes do fluxo, asserções confirmaram ausência de webhooks e destinatários de denúncias no banco descartável, com e-mail desabilitado. Os workers de entrega não foram iniciados pelo servidor E2E.

A primeira execução encontrou uma expectativa incorreta do teste: esperava HTTP 404 após exclusão, mas o contrato existente retorna HTTP 400 com `NO_SUCH_NOTE`. A expectativa passou a conferir ambos, sem alteração do endpoint. A reexecução integral da suíte passou. Também passaram o typecheck dos testes de backend e o lint direcionado.

O ensaio integrado foi realizado pelas APIs e WebSocket, não por cliques autenticados no navegador. A conferência visual anterior, em 1440, 390 e 320 px, usou respostas fictícias interceptadas e foco por teclado. Os 86 testes de frontend já aprovados não foram repetidos nesta etapa, que alterou somente teste de backend e documentação.

Os recursos exclusivos do ensaio foram removidos ao final. PostgreSQL e Redis preexistentes foram mantidos. Não foram criadas comunidades, contas, publicações ou denúncias na instância real.
