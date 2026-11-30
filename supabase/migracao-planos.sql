-- Planos de pagamento único (sem renovação automática): rode uma vez no SQL Editor do Supabase.
-- Pode rodar de novo sem problema.
--   3 meses: R$ 19,90 por 90 dias (R$ 12,90 para quem compartilhou o site)
--   Anual:   R$ 59,90 por 365 dias
-- Quem já tem a assinatura mensal antiga do Mercado Pago continua com ela até cancelar.

-- 1) Preços e dias de cada plano (editáveis no painel admin > Configurações)
insert into public.config(chave, valor) values
  ('preco_trimestral', '19.90'),
  ('preco_anual', '59.90'),
  ('dias_trimestral', '90'),
  ('dias_anual', '365')
on conflict do nothing;

-- 2) Cada pedido guarda o plano escolhido e quantos dias ele libera
alter table public.pedidos_pix add column if not exists plano text not null default 'trimestral';
alter table public.pedidos_pix drop constraint if exists pedidos_pix_plano_check;
alter table public.pedidos_pix add constraint pedidos_pix_plano_check check (plano in ('trimestral', 'anual'));
alter table public.pedidos_pix add column if not exists dias int;

-- Os dias sempre vêm da configuração do plano, nunca do navegador.
create or replace function public.pedido_definir_dias() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select coalesce(nullif(valor, '')::int, case when new.plano = 'anual' then 365 else 90 end) into new.dias
    from config where chave = case when new.plano = 'anual' then 'dias_anual' else 'dias_trimestral' end;
  if new.dias is null then new.dias := case when new.plano = 'anual' then 365 else 90 end; end if;
  return new;
end $$;
drop trigger if exists pedido_definir_dias on public.pedidos_pix;
create trigger pedido_definir_dias before insert on public.pedidos_pix
  for each row execute function public.pedido_definir_dias();
revoke execute on function public.pedido_definir_dias() from public, anon, authenticated;

-- 3) Liberar o acesso: soma os dias do plano ao que a pessoa ainda tem
create or replace function public.pix_confirmado(pagamento text) returns boolean
language plpgsql security definer set search_path = public as $$
declare p pedidos_pix;
begin
  select * into p from pedidos_pix where mp_payment_id = pagamento for update;
  if not found or p.status <> 'aguardando' then return false; end if;
  update pedidos_pix set status = 'aprovado', decidido_em = now() where id = p.id;
  update assinaturas set status = 'ativa', metodo = 'pix',
    expira_em = greatest(coalesce(expira_em, now()), now()) + make_interval(days => coalesce(p.dias, 90)),
    atualizado_em = now()
  where user_id = p.user_id and status <> 'bloqueada';
  return true;
end $$;
revoke execute on function public.pix_confirmado(text) from public, anon, authenticated;
grant execute on function public.pix_confirmado(text) to service_role;

create or replace function public.aprovar_pix(pedido bigint, aprovar boolean) returns void
language plpgsql security definer set search_path = public as $$
declare p pedidos_pix;
begin
  if not eh_admin() then raise exception 'apenas admin'; end if;
  select * into p from pedidos_pix where id = pedido for update;
  if p.status <> 'aguardando' then raise exception 'pedido já decidido'; end if;
  update pedidos_pix set status = case when aprovar then 'aprovado' else 'recusado' end, decidido_em = now() where id = pedido;
  if aprovar then
    update assinaturas set status = 'ativa', metodo = 'pix',
      expira_em = greatest(coalesce(expira_em, now()), now()) + make_interval(days => coalesce(p.dias, 90)),
      atualizado_em = now()
    where user_id = p.user_id;
  end if;
end $$;
grant execute on function public.aprovar_pix(bigint, boolean) to authenticated;

-- 4) Aviso manual de Pix: só planos válidos, sem imitar um Pix automático
drop policy if exists pix_criar on public.pedidos_pix;
create policy pix_criar on public.pedidos_pix for insert
  with check (user_id = auth.uid() and status = 'aguardando' and mp_payment_id is null and valor > 0 and valor < 1000
              and plano in ('trimestral', 'anual'));
