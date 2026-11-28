-- Pix automático pelo Mercado Pago: rode uma vez no SQL Editor do Supabase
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
