-- =====================================================================
-- Palpites Mega-Sena: banco de dados (cole no Supabase > SQL Editor > Run)
-- =====================================================================

-- Perfis (1 por usuário do Auth)
create table if not exists public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  nome text,
  admin boolean not null default false,
  compartilhou_em timestamptz,
  criado_em timestamptz not null default now()
);

-- Assinaturas
create table if not exists public.assinaturas (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'inativa' check (status in ('inativa','pendente','ativa','cancelada','bloqueada')),
  metodo text check (metodo in ('mercadopago','pix','cortesia')),
  expira_em timestamptz,
  mp_preapproval_id text,
  atualizado_em timestamptz not null default now()
);

-- Pedidos de Pix (aprovação manual)
create table if not exists public.pedidos_pix (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  valor numeric(10,2) not null,
  observacao text,
  status text not null default 'aguardando' check (status in ('aguardando','aprovado','recusado')),
  criado_em timestamptz not null default now(),
  decidido_em timestamptz
);

-- Jogos salvos pelos assinantes
create table if not exists public.jogos (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  dezenas smallint[] not null check (array_length(dezenas,1) between 6 and 15),
  origem text,
  criado_em timestamptz not null default now()
);

-- Resultados (cache preenchido pela função 'resultados')
create table if not exists public.resultados (
  concurso int primary key,
  data text,
  dezenas smallint[] not null
);

-- Configurações do site (editáveis no painel admin)
create table if not exists public.config (
  chave text primary key,
  valor text
);
insert into public.config(chave, valor) values
  ('preco_mensal','19.90'),
  ('preco_compartilhado','12.90'),
  ('dias_pix','30'),
  ('chave_pix',''),
  ('nome_pix','')
on conflict do nothing;

-- ---------------------------------------------------------------------
-- Funções auxiliares
-- ---------------------------------------------------------------------
create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select admin from perfis where id = auth.uid()), false)
$$;

create or replace function public.assinante_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_admin() or exists (
    select 1 from assinaturas
    where user_id = auth.uid() and (
      (status = 'ativa' and (expira_em is null or expira_em > now()))
      -- quem cancelou continua com acesso até o fim do período já pago
      or (status = 'cancelada' and expira_em > now())))
$$;

-- Cria perfil e assinatura ao cadastrar
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfis(id, email, nome) values (new.id, new.email, new.raw_user_meta_data->>'nome');
  insert into assinaturas(user_id) values (new.id);
  return new;
end $$;
drop trigger if exists ao_cadastrar on auth.users;
create trigger ao_cadastrar after insert on auth.users
  for each row execute function public.novo_usuario();

-- Admin aprova um Pix: ativa ou estende a assinatura
create or replace function public.aprovar_pix(pedido bigint, aprovar boolean) returns void
language plpgsql security definer set search_path = public as $$
declare p pedidos_pix; dias int;
begin
  if not eh_admin() then raise exception 'apenas admin'; end if;
  select * into p from pedidos_pix where id = pedido for update;
  if p.status <> 'aguardando' then raise exception 'pedido já decidido'; end if;
  update pedidos_pix set status = case when aprovar then 'aprovado' else 'recusado' end, decidido_em = now() where id = pedido;
  if aprovar then
    select coalesce(valor::int, 30) into dias from config where chave = 'dias_pix';
    update assinaturas set status = 'ativa', metodo = 'pix',
      expira_em = greatest(coalesce(expira_em, now()), now()) + make_interval(days => dias),
      atualizado_em = now()
    where user_id = p.user_id;
  end if;
end $$;

-- Admin define a assinatura de alguém manualmente (cortesia, bloqueio, etc.)
create or replace function public.admin_definir(alvo uuid, novo_status text, dias int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'apenas admin'; end if;
  update assinaturas set status = novo_status,
    metodo = case when novo_status = 'ativa' and metodo is null then 'cortesia' else metodo end,
    expira_em = case when dias is null then expira_em else now() + make_interval(days => dias) end,
    atualizado_em = now()
  where user_id = alvo;
end $$;

-- ---------------------------------------------------------------------
-- Segurança (RLS): cada um vê só o que é seu; admin vê tudo
-- ---------------------------------------------------------------------
alter table perfis enable row level security;
alter table assinaturas enable row level security;
alter table pedidos_pix enable row level security;
alter table jogos enable row level security;
alter table resultados enable row level security;
alter table config enable row level security;

drop policy if exists perfis_ler on perfis;
create policy perfis_ler on perfis for select using (id = auth.uid() or eh_admin());
drop policy if exists perfis_editar on perfis;
create policy perfis_editar on perfis for update using (id = auth.uid()) with check (id = auth.uid() and admin = public.eh_admin());

drop policy if exists ass_ler on assinaturas;
create policy ass_ler on assinaturas for select using (user_id = auth.uid() or eh_admin());

drop policy if exists pix_ler on pedidos_pix;
create policy pix_ler on pedidos_pix for select using (user_id = auth.uid() or eh_admin());
drop policy if exists pix_criar on pedidos_pix;
create policy pix_criar on pedidos_pix for insert with check (user_id = auth.uid() and status = 'aguardando');

drop policy if exists jogos_dono on jogos;
create policy jogos_dono on jogos for all using (user_id = auth.uid() and assinante_ativo()) with check (user_id = auth.uid() and assinante_ativo());

-- Resultados só para assinantes ativos: é aqui que o conteúdo pago fica protegido
drop policy if exists res_ler on resultados;
create policy res_ler on resultados for select using (assinante_ativo());

drop policy if exists cfg_ler on config;
create policy cfg_ler on config for select using (true);
drop policy if exists cfg_admin on config;
create policy cfg_admin on config for update using (eh_admin()) with check (eh_admin());

-- Permissões da API (necessário quando o projeto não expõe tabelas novas automaticamente)
grant usage on schema public to anon, authenticated;
grant select on public.config to anon, authenticated;
grant select, update on public.perfis to authenticated;
grant select on public.assinaturas to authenticated;
grant select, insert on public.pedidos_pix to authenticated;
grant select, insert, delete on public.jogos to authenticated;
grant select on public.resultados to authenticated;
grant update on public.config to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.eh_admin(), public.assinante_ativo(), public.aprovar_pix(bigint, boolean), public.admin_definir(uuid, text, int) to authenticated;

-- Para se tornar admin, rode UMA vez, trocando o e-mail:
-- update perfis set admin = true where email = 'SEU_EMAIL_AQUI';

-- Desconto por compartilhamento (para bancos criados antes desta versão)
alter table public.perfis add column if not exists compartilhou_em timestamptz;
insert into public.config(chave, valor) values ('preco_compartilhado','12.90') on conflict do nothing;
alter table public.pedidos_pix add column if not exists mp_payment_id text unique;

-- Chamada só pelo servidor (webhook / função mp-pix) quando o Mercado Pago confirma o Pix
create or replace function public.pix_confirmado(pagamento text) returns boolean
language plpgsql security definer set search_path = public as $$
declare p pedidos_pix; dias int;
begin
  select * into p from pedidos_pix where mp_payment_id = pagamento for update;
  if not found or p.status <> 'aguardando' then return false; end if;
  update pedidos_pix set status = 'aprovado', decidido_em = now() where id = p.id;
  select coalesce(valor::int, 30) into dias from config where chave = 'dias_pix';
  update assinaturas set status = 'ativa', metodo = 'pix',
    expira_em = greatest(coalesce(expira_em, now()), now()) + make_interval(days => dias),
    atualizado_em = now()
  where user_id = p.user_id and status <> 'bloqueada';
  return true;
end $$;
revoke execute on function public.pix_confirmado(text) from public, anon, authenticated;
grant execute on function public.pix_confirmado(text) to service_role;
-- 1) Ninguém sem login executa funções do banco; a função do gatilho de cadastro não é chamável pela API.
revoke execute on all functions in schema public from public, anon;
revoke execute on function public.novo_usuario() from authenticated;
grant execute on function public.eh_admin(), public.assinante_ativo(), public.aprovar_pix(bigint, boolean), public.admin_definir(uuid, text, int) to authenticated;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public revoke execute on functions from public, anon;

-- 2) O usuário só altera o próprio nome e a marca de compartilhamento (e-mail e admin ficam travados).
revoke update on public.perfis from authenticated;
grant update (nome, compartilhou_em) on public.perfis to authenticated;

-- 3) Aviso manual de Pix não pode imitar um Pix automático do Mercado Pago.
drop policy if exists pix_criar on public.pedidos_pix;
create policy pix_criar on public.pedidos_pix for insert
  with check (user_id = auth.uid() and status = 'aguardando' and mp_payment_id is null and valor > 0 and valor < 1000);
