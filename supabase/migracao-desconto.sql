-- Desconto de compartilhamento: rode uma vez no SQL Editor do Supabase
alter table public.perfis add column if not exists compartilhou_em timestamptz;
insert into public.config(chave, valor) values ('preco_compartilhado','12.90') on conflict do nothing;
