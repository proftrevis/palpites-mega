# Palpites Mega-Sena

Site com acesso pago (planos de 3 meses e anual, sem mensalidade) com palpites pela frequência recente, fechamentos de 12 dezenas com garantia,
conferidor, simulador histórico, estatísticas, bolão e painel admin.

> O serviço organiza e analisa jogos; **não aumenta a chance de ganhar**. Cada sorteio é independente.

## Como funciona

| Parte | Onde fica |
|---|---|
| Páginas (`index.html`, `app.html`, `admin.html`) | GitHub Pages |
| Login, banco de dados, regras de acesso | Supabase (Auth + Postgres com RLS) |
| Busca dos resultados da Caixa | Função `resultados` no Supabase + GitHub Actions todo dia |
| Pagamento único (Pix ou cartão) | Mercado Pago (funções `mp-pix`, `mp-checkout` e `mp-webhook`) |
| Pix direto na chave | O usuário avisa no app e o admin aprova no painel |

Os resultados ficam numa tabela que só quem tem acesso ativo conseguem ler: é isso que protege o conteúdo pago.

## Passo a passo da configuração

### 1. Supabase
1. Crie um projeto em supabase.com.
2. Em **SQL Editor**, cole o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. Em **Authentication > URL Configuration**, coloque o endereço do site (ex.: `https://palpitesmega.com.br/`) em *Site URL* e em *Redirect URLs*.
4. Copie a *Project URL* e a chave *anon public* (Settings > API) para `js/config.js`.

### 2. Funções (precisa do Supabase CLI: `npm i -g supabase`)
```bash
supabase login
supabase link --project-ref SEU_PROJECT_REF
supabase functions deploy resultados
supabase functions deploy mp-pix
supabase functions deploy mp-checkout
supabase functions deploy mp-webhook --no-verify-jwt
supabase secrets set SITE_URL=https://palpitesmega.com.br
supabase secrets set MP_ACCESS_TOKEN=SEU_ACCESS_TOKEN_DO_MERCADO_PAGO
supabase secrets set MP_WEBHOOK_SECRET=SUA_ASSINATURA_SECRETA_DO_WEBHOOK
```

### 3. Mercado Pago
1. Em mercadopago.com.br/developers, crie uma aplicação (produto: *Checkout Pro* / pagamentos online).
2. Copie o **Access Token de produção** e use no `supabase secrets set` acima.
3. Em **Webhooks**, cadastre a URL `https://SEU_PROJECT_REF.supabase.co/functions/v1/mp-webhook`,
   marque o evento *Pagamentos* (e *Planos e assinaturas*, se ainda houver assinantes do plano mensal antigo) e copie a *assinatura secreta* para `MP_WEBHOOK_SECRET`.

### 4. Primeiro acesso
1. Crie sua conta no site.
2. No SQL Editor: `update perfis set admin = true where email = 'seu@email.com';`
3. No painel admin, clique em **Atualizar resultados agora** (carrega o histórico) e preencha preço e chave Pix em **Configurações**.

### 5. Aba "Dicas da semana" (bônus do assinante)
1. No SQL Editor, cole o conteúdo de `supabase/migracao-dicas.sql` e clique em **Run**. Isso cria as tabelas de dicas e contagens e já publica os primeiros posts sobre a Mega da Virada 2026.
2. Publique de novo a função de resultados para guardar ganhadores e prêmios de cada concurso: `supabase functions deploy resultados`.
3. Para postar uma dica nova: **Painel admin > Dicas da semana**. Marque "Grátis" só nos posts de amostra para quem ainda não assinou.

O resumo da semana, o fechamento da semana e a contagem para o próximo sorteio são automáticos.

### 6. Planos de 3 meses e anual (pagamento único)
1. No SQL Editor, cole o conteúdo de `supabase/migracao-planos.sql` e clique em **Run**. **Faça isso antes de publicar as funções.**
2. Publique de novo as funções de pagamento:
   ```bash
   supabase functions deploy mp-pix
   supabase functions deploy mp-checkout
   supabase functions deploy mp-webhook --no-verify-jwt
   supabase functions deploy mp-assinar
   ```
3. Preços e dias de cada plano ficam em **Painel admin > Configurações** (padrão: R$ 19,90 por 90 dias e R$ 59,90 por 365 dias).

Não existe mais assinatura com renovação automática. Quem já tinha a assinatura mensal do Mercado Pago continua com ela até cancelar.
O app mostra um aviso de renovação nos 7 dias antes de o acesso vencer; uma compra nova soma os dias ao que a pessoa ainda tem.

### 7. Atualização automática dos resultados
O workflow `Atualizar resultados` roda todo dia às 21:30 e 23:30 (Brasília), usando a URL e a chave pública de `js/config.js`.
