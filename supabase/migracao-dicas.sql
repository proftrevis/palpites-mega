-- Aba "Dicas da semana": rode uma vez no SQL Editor do Supabase (pode rodar de novo sem duplicar nada).
-- Cria os posts do mini-blog, as contagens regressivas, guarda prêmios/ganhadores nos resultados
-- e já publica os primeiros posts sobre a Mega da Virada 2026.

-- 1) Posts do mini-blog
create table if not exists public.dicas (
  id bigint generated always as identity primary key,
  titulo text not null check (char_length(titulo) between 3 and 140),
  categoria text not null default 'estrategia' check (categoria in ('estrategia','virada','fechamento','resumo','aviso')),
  resumo text not null default '',
  corpo text not null default '',
  gratis boolean not null default false,     -- true = aparece também para quem ainda não assinou
  fixado boolean not null default false,     -- true = fica no topo do feed
  publicado boolean not null default true,   -- false = rascunho (só o admin vê)
  publicado_em timestamptz not null default now(),
  criado_em timestamptz not null default now()
);
alter table public.dicas enable row level security;

-- Assinante lê tudo que está publicado; quem não assinou lê só os posts grátis; admin vê e edita tudo.
drop policy if exists dicas_ler on public.dicas;
create policy dicas_ler on public.dicas for select
  using ((publicado and publicado_em <= now() and (gratis or public.assinante_ativo())) or public.eh_admin());
drop policy if exists dicas_admin on public.dicas;
create policy dicas_admin on public.dicas for all using (public.eh_admin()) with check (public.eh_admin());

-- Vitrine: só os títulos dos posts para assinantes, para mostrar a quem ainda não assinou o que está perdendo.
create or replace function public.dicas_vitrine() returns table (titulo text, categoria text, publicado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select titulo, categoria, publicado_em from dicas
  where publicado and not gratis and publicado_em <= now()
  order by publicado_em desc limit 8
$$;

-- 2) Contagens regressivas (grandes sorteios e prazos)
create table if not exists public.contagens (
  id bigint generated always as identity primary key,
  titulo text not null check (char_length(titulo) between 3 and 80),
  descricao text not null default '',
  quando timestamptz not null,
  ativo boolean not null default true
);
alter table public.contagens enable row level security;
drop policy if exists contagens_ler on public.contagens;
create policy contagens_ler on public.contagens for select using (ativo or public.eh_admin());
drop policy if exists contagens_admin on public.contagens;
create policy contagens_admin on public.contagens for all using (public.eh_admin()) with check (public.eh_admin());

-- 3) Prêmios e ganhadores de cada concurso (para o resumo da semana)
alter table public.resultados add column if not exists ganhadores jsonb;          -- [{faixa, acertos, ganhadores, premio}]
alter table public.resultados add column if not exists acumulou boolean;
alter table public.resultados add column if not exists proximo_estimado numeric(16,2);
alter table public.resultados add column if not exists proximo_data text;
alter table public.resultados add column if not exists acumulado_virada numeric(16,2);

-- 4) Permissões da API
grant select on public.dicas, public.contagens to authenticated;
grant insert, update, delete on public.dicas, public.contagens to authenticated;  -- as políticas acima deixam só o admin
grant usage, select on all sequences in schema public to authenticated, service_role;
grant all on public.dicas, public.contagens to service_role;
revoke execute on function public.dicas_vitrine() from public, anon;
grant execute on function public.dicas_vitrine() to authenticated;

-- 5) Contagens iniciais (datas oficiais da Caixa, horário de Brasília)
insert into public.contagens (titulo, descricao, quando)
select * from (values
  ('Vendas exclusivas da Virada', 'A partir de 18/12 só a Mega da Virada é vendida; não há sorteios regulares até a Virada.', timestamptz '2026-12-18 00:00-03'),
  ('Último dia para apostar', 'As apostas da Mega da Virada 2026 encerram às 22h de 31/12.', timestamptz '2026-12-31 22:00-03'),
  ('Mega da Virada 2026', 'Concurso 3100. Prêmio estimado acima de R$ 1 bilhão. Sorteio às 11h de 1º de janeiro.', timestamptz '2027-01-01 11:00-03')
) as v(titulo, descricao, quando)
where not exists (select 1 from public.contagens);

-- 6) Primeiros posts (só entram se a tabela estiver vazia)
insert into public.dicas (titulo, categoria, resumo, corpo, gratis, fixado, publicado_em)
select * from (values
(
'Mega da Virada 2026: datas, prêmio e regras em 1 minuto', 'virada',
'Concurso 3100, sorteio em 1º de janeiro às 11h e prêmio estimado acima de R$ 1 bilhão. Veja os prazos e o que muda em relação à Mega comum.',
$t$## O essencial
- **Concurso:** 3100, a 18ª Mega da Virada.
- **Sorteio:** 1º de janeiro de 2027, às 11h (horário de Brasília), no Espaço da Sorte, em São Paulo.
- **Prêmio estimado:** mais de R$ 1 bilhão, segundo a Caixa. O valor final depende das vendas: em 2025 a estimativa era de R$ 850 milhões e o prêmio fechou em R$ 1,09 bilhão.
- **Aposta simples:** R$ 6,00, com 6 dezenas.
- **Prazo:** até as 22h de 31 de dezembro.

## O calendário de dezembro
- **Até 17/12:** a Virada é vendida junto com os concursos normais, em volante próprio. Cuidado para não marcar o volante da Mega comum.
- **De 18/12 a 31/12:** só a Virada é vendida. Não há sorteios regulares da Mega-Sena nesse período.

## O que muda em relação à Mega comum
- **Não acumula.** Se ninguém acertar as 6 dezenas, o prêmio da sena passa para quem acertou 5. Se ninguém fizer 5, passa para a quadra.
- **Rateio diferente:** 90% do dinheiro de prêmios vai para a sena, 5% para a quina e 5% para a quadra.
- **Onde apostar:** lotéricas, portal e app Loterias CAIXA e Internet Banking CAIXA (para correntistas).

## Dica rápida
Defina antes quanto vai gastar na Virada e monte os jogos com calma. No dia 31 as filas e o app ficam lotados.

**Assinantes recebem dicas novas toda semana:** bolão passo a passo, como fugir dos números que todo mundo joga, fechamento da semana pronto e o resumo dos sorteios.$t$,
true, true, now()
),
(
'Bolão da Virada passo a passo: regras, custos e como dividir', 'virada',
'Como montar um bolão oficial, quanto custa cada cota e os cuidados para ninguém sair no prejuízo.',
$t$## Por que bolão
No bolão o grupo divide o custo e o prêmio. Cada pessoa paga uma parte e participa de mais jogos do que faria sozinha. A chance de cada jogo continua a mesma; o que muda é quantos jogos o grupo consegue pagar. Em compensação, o prêmio é dividido entre as cotas.

## Regras do bolão oficial (Mega-Sena)
- De 2 a 100 cotas por bolão e até 10 apostas por recibo, todas com a mesma quantidade de números.
- Valor mínimo do bolão: R$ 18,00.
- Cota mínima: R$ 7,00 em jogos de 6 dezenas (no máximo 8 cotas) e R$ 8,00 em jogos de 7 a 9 dezenas.
- Cada participante recebe o próprio recibo de cota e resgata a sua parte sozinho.
- Cotas compradas prontas na lotérica ou no app podem ter tarifa de serviço de até 35%. O bolão que você mesmo organiza não tem tarifa.

## Passo a passo
1. Combine o valor por pessoa e quantas pessoas vão entrar.
2. Use a calculadora de [Bolão](#ferramentas) do app para ver o total e o valor por pessoa, e copie o texto pronto para o grupo do WhatsApp.
3. Escolha o formato: jogos de 6 dezenas, jogos de 7 ou 8 dezenas, ou um [fechamento](#fechamento) com as 12 dezenas do grupo.
4. Registre na lotérica, no campo de bolão do volante da Virada, e entregue um recibo de cota para cada pessoa.
5. Mande no grupo a foto dos jogos e dos recibos antes do sorteio.

## Exemplo com R$ 420
10 pessoas com R$ 42 cada. Dá para fazer 10 jogos de 7 dezenas (cada um vale 7 apostas simples, R$ 42), que é exatamente o limite de 10 apostas por recibo. Com 70 jogos simples de 6 dezenas você teria o mesmo número de combinações, mas precisaria de 7 bolões separados, porque o bolão de 6 dezenas aceita no máximo 8 cotas.

## Cuidados
- Desconfie de bolão vendido por WhatsApp ou rede social sem recibo oficial da Caixa. Sem recibo, não há prêmio.
- Anote quem pagou o quê antes de registrar.
- O prêmio pode ser resgatado até 90 dias depois do sorteio.$t$,
false, false, now() - interval '1 minutes'
),
(
'Estratégia: fuja dos números que todo mundo joga', 'estrategia',
'Não muda a chance de ganhar, mas pode mudar quanto você leva se ganhar. Veja o que evitar ao escolher as dezenas.',
$t$## A ideia
Toda combinação tem a mesma chance: 1 em 50.063.860 por jogo simples. Só que o prêmio é dividido entre quem acertou. Se a sua combinação é muito popular, você divide com mais gente. Escolher números menos comuns **não aumenta a sua chance**; só evita dividir o prêmio sem necessidade.

## O que muita gente joga
- **Datas:** aniversários e casamentos ficam entre 1 e 31. Jogos só com números até 31 são os mais comuns.
- **Sequências:** 01 02 03 04 05 06, ou 10 20 30 40 50 60.
- **Desenhos no volante:** linhas, colunas, diagonais, cruz.
- **Os números do último sorteio** ou de prêmios famosos.
- **Números "da sorte"**, como 7, 13 e múltiplos de 10.

## Como montar um jogo menos comum
1. Misture números baixos (1 a 30) e altos (31 a 60). Três de cada lado é um bom ponto de partida.
2. Evite desenhos no volante.
3. Use a Surpresinha ou o [gerador de palpites](#palpites) do app: números escolhidos pelo computador fogem dos padrões que as pessoas costumam repetir.
4. Nos filtros opcionais dos [Palpites](#palpites), marque "Evitar 3 números seguidos".

## Na prática
Num prêmio de R$ 1 bilhão, dividir com 2 ou com 10 ganhadores faz uma diferença de centenas de milhões. É a única vantagem real que a escolha dos números pode dar.$t$,
false, false, now() - interval '2 minutes'
),
(
'Aposta múltipla, vários jogos ou fechamento: o que cada real compra', 'estrategia',
'Comparação honesta das formas de gastar o mesmo dinheiro, com exemplos de R$ 42 e R$ 114.',
$t$## A regra de ouro
Cada combinação de 6 números custa R$ 6 e tem a mesma chance. Com o mesmo dinheiro e sem jogos repetidos, a chance de acertar a sena é igual em qualquer formato. O que muda é como os prêmios menores aparecem.

## Com R$ 42
- **1 jogo de 7 dezenas:** equivale a 7 jogos de 6 com as mesmas 7 dezenas. Se as 6 sorteadas estiverem entre as suas 7, você leva a sena e mais 6 quinas.
- **7 jogos simples diferentes:** cobrem até 42 dezenas. A chance de sena é a mesma (7 em 50.063.860), e a chance de pegar ao menos uma quadra é um pouco maior, porque os jogos não dependem das mesmas dezenas.

## Com R$ 114
- **Fechamento de 12 dezenas com 19 jogos** (opção "Quadra com 5" no [Fechamento](#fechamento)): se 5 dos 6 sorteados estiverem entre as suas 12, a quadra é garantida. Se as suas 12 forem ruins, nenhum jogo premia.
- **19 jogos espalhados:** chance um pouco maior de ao menos uma quadra. O app mostra essa comparação em cada opção do Fechamento.
- **Uma aposta de 8 dezenas** custa R$ 168 (28 jogos) e passaria do orçamento.

## Qual escolher
- Quer **simplicidade**: jogos simples do gerador do app ou Surpresinha.
- Quer jogar **com as suas dezenas de sempre**: fechamento.
- Quer **dividir com amigos**: bolão com jogos de 7 ou 8 dezenas.

Nenhum formato muda a matemática. Escolha o que cabe no bolso e é mais divertido para você.$t$,
false, false, now() - interval '3 minutes'
),
(
'Antes de apostar na Virada: orçamento, conferência e resgate', 'estrategia',
'Checklist para gastar sem susto e não perder prêmio por descuido.',
$t$## 1. Defina um teto
Escolha um valor que não faça falta e não aumente quando o prêmio subir. Entrar em bolões ajuda a participar de mais combinações sem gastar mais.

## 2. Organize os jogos
Salve tudo em [Meus jogos](#meus-jogos). Assim você evita jogos repetidos e confere tudo em segundos depois do sorteio.

## 3. Guarde o comprovante
Recibo da lotérica, comprovante do app ou recibo de cota do bolão. Tire uma foto. O recibo da lotérica vale como bilhete ao portador: quem está com ele recebe o prêmio.

## 4. Confira no dia 1º
O sorteio é às 11h. Depois do resultado, abra [Meus jogos](#meus-jogos), escolha o concurso 3100 e veja os acertos.

## 5. Fique de olho no prazo
O prêmio pode ser retirado até 90 dias depois do sorteio. Prêmios menores saem em qualquer lotérica; os maiores, só em agência da Caixa. Quem apostou pelo app ou portal segue as instruções de resgate de lá.

## 6. Jogue por diversão
Loteria não é investimento. Se perceber que está gastando mais do que planejou, pare.$t$,
false, false, now() - interval '4 minutes'
)
) as v(titulo, categoria, resumo, corpo, gratis, fixado, publicado_em)
where not exists (select 1 from public.dicas);
