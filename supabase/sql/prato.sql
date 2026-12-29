-- Prato e jejum: refeições, atividades anotadas ('treino') e marcações de horário ('marca') e água ('agua', ml em itens[0].g)
alter table public.corrida_perfil add column if not exists prato jsonb;
create table if not exists public.corrida_refeicoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  data date not null,
  refeicao text not null check (refeicao in ('cafe','almoco','lanche','jantar','ceia','treino','marca','agua')),
  comido_em timestamptz not null,
  itens jsonb not null default '[]'::jsonb,
  kcal integer not null default 0 check (kcal between 0 and 50000),
  texto text,
  planejada boolean not null default false, -- refeição que a pessoa pretende comer; só conta depois de confirmada
  created_at timestamptz not null default now()
);
create index if not exists corrida_refeicoes_user_data on public.corrida_refeicoes (user_id, data);
alter table public.corrida_refeicoes enable row level security;
create policy corrida_refeicoes_own on public.corrida_refeicoes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.corrida_refeicoes from anon, authenticated;
grant select, insert, update, delete on public.corrida_refeicoes to authenticated;
grant all on public.corrida_refeicoes to service_role;
