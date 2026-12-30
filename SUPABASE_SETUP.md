# WORKNEO · Login e sincronização na nuvem

A implementação usa Supabase Auth + PostgreSQL. O navegador e o APK Android usam a mesma conta e os mesmos dados.

## 1. Criar o projeto Supabase
Crie um projeto no Supabase e, no SQL Editor, execute:
`supabase/workneo_data.sql`

A tabela usa Row Level Security para que cada conta só consiga ler e alterar a própria linha. O aplicativo usa somente a chave pública/publishable key; nenhuma service-role key deve ser colocada no frontend.

## 2. Configurar o projeto
Crie as variáveis de build:

`VITE_SUPABASE_URL` = URL do projeto Supabase  
`VITE_SUPABASE_PUBLISHABLE_KEY` = chave publishable/anon do projeto  
`VITE_AUTH_REDIRECT_URL` = `https://andermuchael-glitch.github.io/WORKNEO/`

Para desenvolvimento local, coloque-as em `.env.local`.

Para GitHub Actions, cadastre-as como Secrets/Variables do repositório e passe-as para o passo `npm run build`.

## 3. Primeiro acesso
Com a integração configurada, o WORKNEO mostra a tela de login.

- **Criar conta** cria uma conta por e-mail e senha.
- **Entrar** usa a mesma conta no PC e Android.
- **Esqueci a senha** envia o fluxo de recuperação por e-mail.
- A sessão fica persistida.

Na primeira entrada, se a conta ainda não possuir dados na nuvem, o WORKNEO envia os dados locais existentes para a nuvem. Se a conta já tiver dados, a nuvem é carregada como fonte principal e o cache local é atualizado. Se a conta tiver uma linha vazia na nuvem e houver dados locais, os dados locais são preservados e enviados para a nuvem, evitando perda na primeira migração.

## 4. Backup JSON
Os botões `⬇ BACKUP` e `⬆ RESTAURAR` continuam funcionando. O backup JSON é independente da nuvem e permanece compatível com a estrutura atual do WORKNEO.

## 5. Sincronização
Cada alteração salva no WORKNEO é enviada automaticamente para a nuvem. Para sincronização instantânea entre todos os membros da equipe, execute também `supabase/workneo_realtime.sql` no SQL Editor. O script cria somente uma tabela auxiliar de eventos, protegida por RLS, e um gatilho que publica a versão alterada; não modifica nem apaga os dados operacionais. O aplicativo recebe o evento por WebSocket e busca o snapshot autorizado pela função `get_workneo_workspace_data`. Se a conexão cair, há verificação de segurança a cada 15 segundos e atualização ao reconectar.

A chave publishable/anon pode ficar no frontend quando as tabelas estão protegidas por RLS; nunca coloque a service-role/secret key no aplicativo.

## 6. URL de autenticação
No Supabase, em Authentication → URL Configuration, use como Site URL e Redirect URL de produção:
`https://andermuchael-glitch.github.io/WORKNEO/`

O WORKNEO usa essa URL para confirmação de e-mail e recuperação de senha, inclusive quando o fluxo é iniciado no APK Android.


## ACOMPANHAMENTO DE PRODUÇÃO POR LINK

Depois de configurar a tabela principal, execute no SQL Editor do Supabase o arquivo `supabase/workneo_shares.sql`.

O WORKNEO então permite criar links somente para leitura com escopo:
- produção geral;
- lista específica;
- costureira específica;
- período inicial/final.

O visitante pode filtrar por período, costureira, produto e lista dentro do escopo autorizado. O link não expõe materiais, custos, e-mails ou a tabela privada `workneo_data`.

A página compartilhada atualiza os dados automaticamente a cada 5 segundos. O proprietário pode desativar qualquer link criado.


## 7. Fundação do módulo Pedidos e Corte

Depois de fazer um backup, execute `supabase/workneo_orders_cut.sql` no SQL Editor.
Este script cria as tabelas normalizadas de pedidos, itens, lotes de corte e aprovações de excedente. Ele não modifica as listas ou relatórios antigos.

**Importante:** esta etapa prepara o banco. A importação de PDF, a migração assistida dos pedidos em andamento e as telas operacionais dependem da próxima etapa do aplicativo. Não lance pedidos nesta estrutura diretamente pelo SQL.
