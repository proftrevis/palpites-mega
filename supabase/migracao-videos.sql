-- Vídeos das dicas (feed estilo rede social): rode uma vez no SQL Editor do Supabase.
-- Os arquivos ficam no Storage, num bucket privado "videos":
--   gratis/...     -> qualquer pessoa logada assiste (amostra para quem ainda não assinou)
--   assinantes/... -> só assinante ativo assiste
-- Só o admin envia, troca ou apaga arquivos.

alter table public.dicas add column if not exists video text;  -- caminho no bucket, ex.: assinantes/bolao.mp4
alter table public.dicas add column if not exists capa text;   -- imagem de capa no bucket

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', false, 52428800, array['video/mp4','image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists videos_ler on storage.objects;
create policy videos_ler on storage.objects for select to authenticated
  using (bucket_id = 'videos' and ((storage.foldername(name))[1] = 'gratis' or public.assinante_ativo()));
drop policy if exists videos_admin_inserir on storage.objects;
create policy videos_admin_inserir on storage.objects for insert to authenticated
  with check (bucket_id = 'videos' and public.eh_admin());
drop policy if exists videos_admin_editar on storage.objects;
create policy videos_admin_editar on storage.objects for update to authenticated
  using (bucket_id = 'videos' and public.eh_admin()) with check (bucket_id = 'videos' and public.eh_admin());
drop policy if exists videos_admin_apagar on storage.objects;
create policy videos_admin_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'videos' and public.eh_admin());

-- Primeiros vídeos (Mega da Virada e estratégias). Só entram uma vez.
insert into public.dicas (titulo, categoria, resumo, corpo, gratis, video, capa, publicado_em)
select * from (values
('Mega da Virada 2026 em 1 minuto', 'virada', 'O essencial em 1 minuto', '- **Concurso 3100:** É o concurso três mil e cem. O sorteio é no dia primeiro de janeiro, às onze da manhã, em São Paulo.
- **Mais de R$ 1 bilhão:** O prêmio estimado passa de um bilhão de reais. No ano passado, a estimativa era de oitocentos e cinquenta milhões e o prêmio fechou em um vírgula zero nove bilhão.
- **R$ 6,00:** A aposta simples custa seis reais, com seis dezenas.
- **Até 31/12 às 22h:** Você pode apostar até as dez da noite do dia trinta e um de dezembro.
- **Não acumula:** E atenção: a Virada não acumula. Se ninguém acertar as seis, o prêmio vai para quem fez a quina.
- **Toda semana tem dica nova:** Toda semana tem dica nova aqui no app. Jogue com moderação.', true, 'gratis/virada-1-minuto.mp4', 'gratis/virada-1-minuto.jpg', now() - interval '10 seconds'),
('Calendário da Virada: o que muda em dezembro', 'virada', 'O que muda em dezembro', '- **Até 17/12:** Até o dia dezessete, a Virada é vendida junto com os concursos normais, num volante próprio.
- **Cuidado com o volante:** Cuidado para não marcar o volante da Mega comum achando que é o da Virada.
- **De 18 a 31/12:** Do dia dezoito ao dia trinta e um, só a Virada é vendida. Não tem sorteio normal nesse período.
- **Não deixe para o dia 31:** Não deixe para o último dia. No dia trinta e um as filas e o aplicativo ficam lotados.
- **Contagem na aba Dicas:** Acompanhe a contagem regressiva na aba de dicas do app.', false, 'assinantes/virada-calendario.mp4', 'assinantes/virada-calendario.jpg', now() - interval '9 seconds'),
('Bolão da Virada passo a passo', 'virada', 'Passo a passo', '- **Divide custo e prêmio:** No bolão, o grupo divide o custo e o prêmio. A chance de cada jogo continua a mesma, mas o grupo consegue pagar mais jogos.
- **Mínimo R$ 18:** O bolão oficial custa no mínimo dezoito reais, com cotas a partir de sete reais, de duas a cem cotas.
- **Sem tarifa:** Cota pronta na lotérica pode ter tarifa de até trinta e cinco por cento. O bolão que você organiza não tem tarifa.
- **Exemplo: R$ 420:** Exemplo: dez pessoas com quarenta e dois reais cada fazem dez jogos de sete dezenas.
- **Recibo para cada um:** Cada pessoa recebe o próprio recibo de cota. Desconfie de bolão sem recibo oficial da Caixa.
- **Calculadora no app:** Use a calculadora de bolão do app para dividir os valores e mandar o texto pronto no grupo.', false, 'assinantes/bolao-passo-a-passo.mp4', 'assinantes/bolao-passo-a-passo.jpg', now() - interval '8 seconds'),
('Fuja dos números que todo mundo joga', 'estrategia', 'Não muda a chance, muda o prêmio', '- **1 em 50 milhões:** Toda combinação tem a mesma chance: uma em cinquenta milhões. Mas o prêmio é dividido entre quem acertou.
- **Evite datas:** Muita gente joga datas de aniversário, então jogos só com números até trinta e um são os mais comuns.
- **Evite padrões:** Evite também sequências, linhas e desenhos no volante, e os números do último sorteio.
- **Misture baixos e altos:** Misture números baixos e altos. Três de cada lado é um bom começo.
- **Use o gerador do app:** Ou use o gerador de palpites do app, que foge dos padrões que as pessoas repetem.', false, 'assinantes/numeros-populares.mp4', 'assinantes/numeros-populares.jpg', now() - interval '7 seconds'),
('Aposta múltipla, vários jogos ou fechamento?', 'estrategia', 'Múltipla, vários jogos ou fechamento', '- **Mesma chance:** Regra de ouro: com o mesmo dinheiro e sem jogos repetidos, a chance de sena é igual em qualquer formato.
- **7 dezenas = R$ 42:** Um jogo de sete dezenas custa quarenta e dois reais e vale sete jogos simples. Se acertar, leva a sena e seis quinas.
- **Fechamento de 12:** No fechamento de doze dezenas com dezenove jogos, se cinco das seis sorteadas estiverem nas suas doze, a quadra é garantida.
- **Escolha pelo seu jeito:** Quer simplicidade? Jogos simples. Tem suas dezenas de sempre? Fechamento. Quer dividir? Bolão.
- **Teste no app:** Teste todas as opções na aba Fechamento do app.', false, 'assinantes/multipla-ou-fechamento.mp4', 'assinantes/multipla-ou-fechamento.jpg', now() - interval '6 seconds'),
('Checklist antes de apostar na Virada', 'estrategia', 'Antes de apostar', '- **1. Defina um teto:** Um: defina um teto de gasto e não aumente quando o prêmio subir.
- **2. Salve seus jogos:** Dois: salve seus jogos no app para conferir em segundos e evitar repetidos.
- **3. Guarde o recibo:** Três: guarde o recibo e tire uma foto. O recibo da lotérica vale como bilhete ao portador.
- **4. Confira no dia 1º:** Quatro: no dia primeiro, depois das onze, confira o concurso três mil e cem no app.
- **5. Prazo de 90 dias:** Cinco: o prêmio pode ser retirado até noventa dias depois do sorteio.
- **Jogue por diversão:** E lembre: loteria não é investimento. Jogue por diversão.', false, 'assinantes/checklist-virada.mp4', 'assinantes/checklist-virada.jpg', now() - interval '5 seconds')
) as v(titulo, categoria, resumo, corpo, gratis, video, capa, publicado_em)
where not exists (select 1 from public.dicas where video is not null);
