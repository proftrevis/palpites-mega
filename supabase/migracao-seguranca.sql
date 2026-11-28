-- Reforço de segurança: rode uma vez no SQL Editor do Supabase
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
