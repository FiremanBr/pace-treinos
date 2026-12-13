# Pace — Treinos de Corrida

Plataforma pessoal: gera treinos (VDOT/Daniels), envia ao Garmin via Intervals.icu e devolve feedback após cada corrida.

- `docs/` — site estático (GitHub Pages: branch main, pasta /docs)
- `supabase/functions/corrida-api/` — função (Supabase Edge) que fala com o Intervals.icu
- Banco: projeto Supabase "meu-financeiro-extras", tabelas `corrida_*`
- Sincronização automática: pg_cron a cada 30 min
- `test/` — testes do motor de paces/feedback (`node test/teste.mjs`) e da interface (`python3 test/ui.py`)
