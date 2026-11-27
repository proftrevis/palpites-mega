# Palpites Mega-Sena

Site de assinatura com palpites pela frequência recente, fechamentos de 12 dezenas com garantia,
conferidor, simulador histórico, estatísticas, bolão e painel admin.

> O serviço organiza e analisa jogos; **não aumenta a chance de ganhar**. Cada sorteio é independente.

## Como funciona

| Parte | Onde fica |
|---|---|
| Páginas (`index.html`, `app.html`, `admin.html`) | GitHub Pages |
| Login, banco de dados, regras de acesso | Supabase (Auth + Postgres com RLS) |
| Busca dos resultados da Caixa | Função `resultados` no Supabase + GitHub Actions todo dia |
| Assinatura no cartão | Mercado Pago (funções `mp-assinar` e `mp-webhook`) |
| Pix | O assinante avisa no app e o admin aprova no painel |

Os resultados ficam numa tabela que só assinantes ativos conseguem ler: é isso que protege o conteúdo pago.

## Passo a passo da configuração

### 1. Supabase
1. Crie um projeto em supabase.com.
2. Em **SQL Editor**, cole o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. Em **Authentication > URL Configuration**, coloque o endereço do site (ex.: `https://proftrevis.github.io/palpites-mega/`) em *Site URL* e em *Redirect URLs*.
4. Copie a *Project URL* e a chave *anon public* (Settings > API) para `js/config.js`.

### 2. Funções (precisa do Supabase CLI: `npm i -g supabase`)
```bash
supabase login
supabase link --project-ref SEU_PROJECT_REF
supabase functions deploy resultados
supabase functions deploy mp-assinar
supabase functions deploy mp-webhook --no-verify-jwt
supabase secrets set SITE_URL=https://proftrevis.github.io/palpites-mega
supabase secrets set MP_ACCESS_TOKEN=SEU_ACCESS_TOKEN_DO_MERCADO_PAGO
supabase secrets set MP_WEBHOOK_SECRET=SUA_ASSINATURA_SECRETA_DO_WEBHOOK
```

### 3. Mercado Pago
1. Em mercadopago.com.br/developers, crie uma aplicação (produto: *Assinaturas*).
2. Copie o **Access Token de produção** e use no `supabase secrets set` acima.
3. Em **Webhooks**, cadastre a URL `https://SEU_PROJECT_REF.supabase.co/functions/v1/mp-webhook`,
   marque os eventos *Planos e assinaturas* e copie a *assinatura secreta* para `MP_WEBHOOK_SECRET`.

### 4. Primeiro acesso
1. Crie sua conta no site.
2. No SQL Editor: `update perfis set admin = true where email = 'seu@email.com';`
3. No painel admin, clique em **Atualizar resultados agora** (carrega o histórico) e preencha preço e chave Pix em **Configurações**.

### 5. Atualização automática dos resultados
No GitHub: **Settings > Secrets and variables > Actions**, crie `SUPABASE_URL` e `SUPABASE_ANON_KEY`.
O workflow `Atualizar resultados` roda todo dia às 21:30 e 23:30 (Brasília).
