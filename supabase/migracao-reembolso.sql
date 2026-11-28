-- Pedidos de reembolso: rode uma vez no SQL Editor do Supabase.
-- O e-mail que recebe os avisos NÃO fica neste arquivo (o repositório é público):
-- depois de rodar, cadastre-o com o comando do final, direto no SQL Editor.

create extension if not exists pg_net;

-- Configurações privadas: RLS ligado e nenhuma política = ninguém lê pela API.
create table if not exists public.config_privada (
  chave text primary key,
  valor text
);
alter table public.config_privada enable row level security;

create table if not exists public.pedidos_reembolso (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  motivo text not null check (char_length(motivo) between 3 and 1000),
  status text not null default 'aberto' check (status in ('aberto','devolvido','recusado')),
  criado_em timestamptz not null default now(),
  decidido_em timestamptz
);
alter table public.pedidos_reembolso enable row level security;

drop policy if exists reemb_ler on public.pedidos_reembolso;
create policy reemb_ler on public.pedidos_reembolso for select using (user_id = auth.uid() or public.eh_admin());
drop policy if exists reemb_criar on public.pedidos_reembolso;
create policy reemb_criar on public.pedidos_reembolso for insert
  with check (user_id = auth.uid() and status = 'aberto' and decidido_em is null);

-- Preenche o e-mail do usuário, limita a 3 pedidos por dia e avisa por e-mail.
create or replace function public.reembolso_novo() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  destino text;
  nome_u text;
  ass record;
begin
  if (select count(*) from pedidos_reembolso where user_id = new.user_id and criado_em > now() - interval '1 day') >= 3 then
    raise exception 'Muitos pedidos hoje. Aguarde nossa resposta.';
  end if;
  select email, nome into new.email, nome_u from perfis where id = new.user_id;
  select valor into destino from config_privada where chave = 'email_suporte';
  if destino is not null and destino <> '' then
    select status, metodo, expira_em into ass from assinaturas where user_id = new.user_id;
    perform net.http_post(
      url := 'https://formsubmit.co/ajax/' || destino,
      body := jsonb_build_object(
        '_subject', 'Atendimento (reembolso) - Palpites Mega',
        '_template', 'table',
        '_captcha', 'false',
        'Nome', coalesce(nome_u, ''),
        'E-mail', coalesce(new.email, ''),
        'Assinatura', coalesce(ass.status, 'sem assinatura') || ' / ' || coalesce(ass.metodo, '-') || ' / até ' || coalesce(to_char(ass.expira_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'), '-'),
        'Motivo', new.motivo,
        'Data', to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI')
      ),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Accept', 'application/json',
        'Origin', 'https://palpitesmega.com.br',
        'Referer', 'https://palpitesmega.com.br/app.html'
      )
    );
  end if;
  return new;
end $$;

drop trigger if exists reembolso_novo on public.pedidos_reembolso;
create trigger reembolso_novo before insert on public.pedidos_reembolso
  for each row execute function public.reembolso_novo();

-- Admin: marca o pedido e, se devolvido, encerra o acesso na hora.
create or replace function public.decidir_reembolso(pedido bigint, devolvido boolean) returns void
language plpgsql security definer set search_path = public as $$
declare alvo uuid;
begin
  if not eh_admin() then raise exception 'apenas admin'; end if;
  update pedidos_reembolso set status = case when devolvido then 'devolvido' else 'recusado' end, decidido_em = now()
    where id = pedido and status = 'aberto' returning user_id into alvo;
  if alvo is null then raise exception 'pedido não encontrado ou já decidido'; end if;
  if devolvido then
    update assinaturas set status = 'cancelada', expira_em = now(), atualizado_em = now() where user_id = alvo;
  end if;
end $$;

grant execute on function public.decidir_reembolso(bigint, boolean) to authenticated;
grant select, insert on public.pedidos_reembolso to authenticated;
grant all on public.pedidos_reembolso, public.config_privada to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Depois, rode só no SQL Editor (troque pelo seu e-mail; não salve no repositório):
-- insert into public.config_privada(chave, valor) values ('email_suporte', 'SEU_EMAIL_AQUI')
--   on conflict (chave) do update set valor = excluded.valor;
