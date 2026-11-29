# Implantação do piloto IFEED

## Estado da preparação

Os arquivos em `deploy/pilot` preparam uma instalação nova, com domínio definitivo,
separada da instância de desenvolvimento na porta 3000. A configuração usa o
Dockerfile do repositório. A aplicação inicia por `pnpm start`; migrations
são executadas explicitamente, depois de conferir o backup. PostgreSQL, Redis,
uploads e certificados usam volumes próprios.

O contexto da imagem exclui a configuração local, credenciais AWS, arquivos
`.env` e diretórios locais de ferramentas de programação. Os valores reais são
montados na execução pelo diretório privado de configuração.

Os exemplos contêm endereços reservados e marcadores de senha. Substitua todos
antes de iniciar a instalação. O diretório `.config/pilot` é privado e ignorado
pelo Git. Os convites reais dependem da confirmação do SMTP e do domínio.
A lista de professores e servidores precisa ter seus domínios confirmados.

## Preparar no servidor contratado

Use Linux com Docker Engine e Compose v2, espaço para a imagem e os backups.
Escolha um domínio estável antes da primeira conta. O DNS A deve apontar ao
servidor; crie AAAA somente se o IPv6 estiver configurado. Libere 80/443 e proteja
o acesso administrativo SSH. As portas 3000, 5432 e 6379 ficam dentro do Compose.

Os comandos desta seção pressupõem uma sessão administrativa root no servidor
de implantação. Na pasta do repositório, em uma versão revisada e identificada:

```bash
umask 077
mkdir -p .config/pilot/backups
cp deploy/pilot/environment.example .config/pilot/environment
cp deploy/pilot/default.example.yml .config/pilot/default.yml
openssl rand -hex 32
openssl rand -hex 32
```

Guarde uma senha aleatória em POSTGRES_PASSWORD e em db.pass. Use a outra como
setupPassword. Ajuste IFEED_DOMAIN, ACME_EMAIL e a URL HTTPS no YAML. Os dois
arquivos ficam privados. Depois de preenchê-los, permita leitura do YAML ao
GID 991 usado pelo processo no contêiner, mantendo o ambiente privado:

```bash
chown 0:991 .config/pilot/default.yml
chmod 640 .config/pilot/default.yml
chmod 600 .config/pilot/environment
```

Mantenha o diretório de credenciais protegido. Não use valores
da instalação local nem coloque senhas na linha de comando.

Defina IFEED_RELEASE com um identificador exclusivo, como uma versão de código.
Mantenha `id: aidx` no YAML; o formato é obrigatório para a inicialização e deve
permanecer estável após a criação das contas.
Preserve as imagens de versões anteriores para recuperação. Depois:

```bash
dc() {
  docker compose --env-file .config/pilot/environment -f deploy/pilot/compose.yml "$@"
}
dc config --quiet
dc build web
dc up -d db redis
dc ps
dc run --rm --no-deps --user 0 --entrypoint sh web -c 'chown 991:991 /misskey/files'
dc run --rm --no-deps web pnpm migrate
dc up -d web proxy
dc ps
```

Na instalação nova, o administrador inicial é criado pelo procedimento de setup
com a senha privada configurada. Configure a URL pública do código-fonte do fork.
Um reinício comum usa `dc up -d`; evite reconstruir a imagem a cada reinício.
O Caddy solicita e renova HTTPS quando DNS e portas estiverem disponíveis.

A implantação em Docker e a emissão pública do certificado precisam ser
confirmadas no servidor. A validação de Compose sozinha não comprova que a imagem
foi construída, os volumes estão acessíveis ou o certificado foi emitido.

## Configuração antes dos convites

No painel, configure nome, identidade, regras e contato público. Confira as
opções da instância que prevalecem sobre os temas e ícones do código. As escolhas
pessoais de tema continuam disponíveis. Confira a federação efetivamente
desativada para o piloto e as políticas de criação de convites.

Configure um remetente do domínio controlado e o SMTP autorizado. Publique os
registros DNS solicitados pelo provedor e valide a entrega em uma caixa do IFSC
controlada pela equipe. Confira também spam e o endereço do link recebido.
O aceite pelo SMTP não comprova entrega na caixa postal. Confirme cotas diárias,
portas de saída permitidas pela hospedagem e funcionamento de TLS.

Ative o cadastro institucional somente após confirmar convite, conclusão e
recuperação de senha. Envie primeiro a um grupo pequeno, depois o lote da turma.
Defina controlador, bases legais, retenção, salvaguardas de menores e contato
antes de abrir o piloto. Termos e privacidade publicados continuam como minutas
até essas definições.

## Backup de banco e uploads

Escolha uma janela curta de manutenção. O script exige a aplicação parada para
que banco e uploads pertençam ao mesmo ponto de recuperação.

```bash
dc stop proxy web
bash deploy/pilot/backup.sh backup .config/pilot/backups/antes-da-atualizacao
dc start web proxy
bash deploy/pilot/backup.sh verify .config/pilot/backups/antes-da-atualizacao
```

O diretório pai precisa existir e o destino final precisa ser novo. Uma falha
deixa o diretório incompleto para investigação. Verifique o resultado antes de
prosseguir e retome web/proxy se cancelar a atualização.

O backup contém banco, arquivos enviados, configuração, ambiente, identificação
do código e checksums. Ele inclui dados pessoais e credenciais. Restrinja o
acesso, criptografe a cópia externa e mantenha uma cópia fora do servidor.
Conferir checksum e decodificar o arquivo não substitui o ensaio de restauração.

Redis contém filas e sessões operacionais. Na recuperação completa descrita
abaixo, use um Redis novo e peça novo login. Uma recuperação interrompe trabalhos
em andamento, que precisam de conferência operacional.

## Recuperação em instalação vazia

Restaure primeiro em um destino separado, sem DNS público e com envio externo
bloqueado. Use a imagem correspondente à versão do backup e a mesma versão
principal do PostgreSQL. Não execute estes passos sobre um banco com contas.

1. Prepare a configuração e os volumes novos no destino de recuperação.
2. Inicie somente db/redis, confira que o banco está vazio e verifique o backup.
3. Restaure o banco e os arquivos antes de iniciar a aplicação.

```bash
dc exec -T db psql -U ifeed -d ifeed -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'"
# A consulta acima precisa retornar 0 neste destino vazio.
dc exec -T db pg_restore --exit-on-error -U ifeed -d ifeed < .config/pilot/backups/antes-da-atualizacao/database.dump
dc run --rm -T --no-deps --user 0 --entrypoint tar web -C /misskey/files -xzf - < .config/pilot/backups/antes-da-atualizacao/files.tar.gz
dc run --rm --no-deps --user 0 --entrypoint sh web -c 'chown -R 991:991 /misskey/files'
```

Confirme configurações, contagens e arquivos no destino, depois inicie a
aplicação. Em ensaio, use porta local e bloqueio de envio. Registre tempo de
restauração e verifique login e abertura dos arquivos.

Voltar a imagem não desfaz migrations. Quando uma atualização de esquema exigir
recuperação completa, restaure banco e uploads do mesmo backup com o código
compatível. Não utilize `down -v` como rotina de atualização ou recuperação.

## Ensaio antes da apresentação

Para ensaiar a imagem de produção nesta máquina, execute na raiz do projeto:

```bash
sudo bash deploy/pilot/rehearse.sh
```

O ensaio usa o Dockerfile real e dois projetos Compose com nomes exclusivos.
Somente a porta `127.0.0.1:61952` é publicada. Aplicação, banco e Redis ficam em
redes internas, sem saída à internet. O proxy também participa de uma rede de
entrada para que o Docker publique a porta no host; essa rede fica fora da
aplicação. A fase de build precisa baixar imagens e dependências.
O proxy serve HTTP local durante o ensaio. HTTPS público continua exigindo domínio.

O script testa migrations, saúde, páginas, fonte e escrita no volume de arquivos.
Em seguida chama o script de backup, restaura banco e arquivos em volumes novos,
confere marcadores fictícios e inicia novamente a aplicação restaurada.
Na saída, remove os dois projetos, seus volumes e a tag da imagem criada.
As imagens base e o cache de build podem permanecer para reutilização.
O relatório privado fica em `.config/rehearsals/`. O banco e a aplicação usados
no desenvolvimento ficam fora desses projetos.

O ensaio exige espaço em disco e pode consumir bastante RAM durante o build.
O Docker precisa aceitar Compose `!override` e `up --wait` (Compose 2.24.4 ou
mais recente). Se falhar, preserve o relatório e examine a etapa antes de repetir.
O procedimento é carregado em memória antes da primeira operação, para que uma
edição posterior no arquivo não altere o ensaio em andamento. O relatório pertence
à conta que chamou o sudo e mantém acesso privado.

Quando a aplicação não mudou e existe uma imagem local já compilada, é possível
repetir somente o ensaio usando `IFEED_REHEARSAL_IMAGE=ifeed:TAG` com `sudo env`.
Essa opção exige que a imagem exista e preserva a tag ao encerrar. Uma imagem
antiga não valida alterações novas no código da aplicação.

Use exclusivamente contas fictícias e SMTP de captura, sem encaminhamento.

- Administrador emite convites em lote, confere repetidos e destinatários inválidos.
- Convidado cria conta, confirma e-mail e entra; outro endereço é recusado.
- Convite usado, expirado ou revogado não libera outra conta.
- Falha de SMTP preserva recuperação e não expõe credenciais.
- Duas confirmações simultâneas criam uma só conta; falha transacional faz rollback.
- Faça backup, restaure em outro banco vazio e confira dados e arquivos.
- No navegador, confira desktop, celular, teclado, documentos, Feed e Chat.
- Ensaie com uma pequena turma na rede do IFSC após a publicação real.

George fica responsável pela revisão de denúncias e sinalizações. Publique os
horários de revisão, o contato e o procedimento para contestação. A persistência
da fila permite retomar os casos quando voltar; defina também como lidar com
situações urgentes fora desses horários.

## Até a apresentação

Quinta e sexta: preparação técnica e ensaios isolados.
Sábado e domingo: correções, restauração e teste em celulares disponíveis.
Segunda: revisão final de acesso, documentos e roteiro.
Terça: contratação, DNS, implantação, SMTP real e convites de conferência.
Quarta, 2/12/2026: acesso pelo endereço definitivo e demonstração.

DNS, certificados e validação do provedor podem levar tempo. Deixe as contas dos
serviços e a escolha do domínio encaminhadas antes da terça. Se o e-mail real
ainda não entregar, mantenha a distribuição dos convites suspensa e informe
aos participantes o estado do piloto.

## Conferência desta preparação — 26/11/2026

- Compose validado com `config --quiet`. Asserções no modelo resolvido confirmaram
  que web, banco e Redis não publicam portas e que o início normal usa `pnpm start`.
- `bash -n deploy/pilot/backup.sh` e `git diff --check` aprovados.
- A suíte `institutional-invitations.ts` passou em uma cópia temporária do backend,
  com PostgreSQL na porta 54312, banco exclusivo, Redis na porta 56312 com prefixo
  próprio e HTTP na porta 61942. O SMTP de captura recebeu as mensagens localmente.
  A suíte reúne permissões, destinatários, envio, confirmação, concorrência,
  revogação, expiração e rollback em um teste de integração.
- O banco fictício foi exportado com `pg_dump -Fc` e restaurado com `pg_restore
  --exit-on-error` em um segundo banco vazio. As contagens das 109 tabelas
  conferiram. Os registros de convites restaurados foram comparados integralmente
  em memória, sem expor seus valores. Um arquivo descartável foi compactado,
  restaurado e comparado byte a byte.
- Os dois bancos, as chaves Redis do prefixo e os arquivos temporários foram
  removidos. A instância local e os contêineres compartilhados foram preservados.

O ensaio de 26/11 confirma HTTP, SQL, SMTP de captura e restauração com PostgreSQL
reais. A conferência da imagem e dos volumes Docker foi concluída na etapa abaixo.

## Ensaio Docker concluído — 27/11/2026

O Dockerfile compilou a imagem de produção, incluindo frontend, embed e fontes.
A configuração mínima foi corrigida para incluir o campo obrigatório `id: aidx`.
O isolamento do ensaio também foi ajustado para publicar a porta do proxy por uma
rede de entrada, mantendo aplicação, PostgreSQL e Redis em redes internas.

Uma edição do roteiro durante uma execução anterior interrompeu a leitura do
Bash. O procedimento agora é carregado inteiro em memória antes de executar.
A repetição final reutilizou uma imagem já compilada, pois o código da aplicação
permaneceu igual durante as correções do roteiro e da configuração montada.

A execução `ifeed-rehearsal-1795814374-34249` terminou com código zero:

- migrations aplicadas em banco novo;
- backend saudável em `NODE_ENV=production`, com proxy respondendo por loopback;
- landing, termos, privacidade, símbolo e Stack Sans Text servidos por HTTP;
- backup real de banco e volume de arquivos com `backup.sh`, seguido de verificação;
- restauração em um segundo projeto, com banco e volume de uploads inicialmente vazios;
- marcador SQL e arquivo fictício recuperados corretamente;
- aplicação restaurada saudável e modo de produção confirmado;
- contêineres, redes e volumes dos dois projetos dessa execução removidos.

O relatório privado fica em
`.config/rehearsals/ifeed-rehearsal-1795814374-34249.log`.
A imagem fornecida para reutilização e o cache do Docker foram preservados.
Os ensaios interrompidos anteriores precisam de conferência própria caso tenham
deixado recursos; a limpeza automática atua somente nos projetos da execução.

Permanecem pendentes HTTPS público, entrega real ao IFSC e carga no servidor
contratado. Este ensaio não determina quantos acessos simultâneos o servidor final
suporta. Nenhuma configuração da instância real foi ativada neste ensaio.
