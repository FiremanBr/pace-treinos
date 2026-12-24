# Pace — Treinos de Corrida

Plataforma de treinos por assinatura: gera treinos (VDOT/Daniels), envia ao Garmin via Intervals.icu e devolve feedback após cada corrida.

- `docs/` — site estático (GitHub Pages: branch main, pasta /docs)
- `supabase/functions/corrida-api/` — função (Supabase Edge) que fala com o Intervals.icu. `vdot.js`, `estrutura.js`, `feedback.js`, `analise.js`, `plano.js`, `adaptar.js`, `limiar.js`, `prova.js`, `blocos.js` e `vdot-auto.js` são cópias dos arquivos de `docs/`: ao mudar o motor, copie e reimplante a função.
- Banco: projeto Supabase "meu-financeiro-extras", tabelas `corrida_*`
- Sincronização automática: pg_cron a cada 30 min
- `test/` — testes do motor de paces/feedback (`node test/teste.mjs`) e da interface (`python3 test/ui.py`)
- Ao mexer na leitura dos tiros (`feedback.js`), rode `node test/teste-voltas.mjs` e `node test/teste-voltas-simulacao.mjs` (simula todos os formatos de treino com volta automática de 1 km)
- A função publicada importa este repositório fixado em um commit: depois do push, reimplante trocando o commit no `index.ts` da função
- Ao mexer no leitor do Limiar de lactato (`leitor.js`), rode `python3 test/limiar-gerar.py && python3 test/limiar-ler.py` (16 prints sintéticos; todos devem trazer FC e ritmo)
- Prova-alvo (`prova.js`, também copiado para a função): a distância (5, 10 ou 21 km) muda tiros, limiar e longo; a data traz polimento (8–14 dias antes), semana da prova e o treino "Prova-alvo" no dia. Teste: `node test/teste-prova.mjs`
- Blocos automáticos (`blocos.js`, também na função): na sincronização, quando falta 1 semana para o fim do bloco, o servidor cria o próximo (bloco +1, VDOT e semana do Perfil, distância da prova-alvo) e avisa por push. Não cria com data de prova marcada nem depois da meta atingida (prova/teste na distância da meta, no tempo da meta). Teste: `node test/teste-blocos.mjs`
- VDOT automático (`vdot-auto.js`, também na função): na sincronização, sobe com prova/teste de VDOT maior (até +3) ou com dois treinos de qualidade seguidos acima do alvo (até +1, uma vez a cada 4 semanas); nunca baixa sozinho; avisa por push. Colunas `vdot_auto`, `vdot_data`, `vdot_fonte`, `vdot_motivo` em `corrida_perfil`. Teste: `node test/teste-vdot-auto.mjs`
- Automático por padrão: FC de repouso (mediana do relógio, 30 dias), zona 2 e teto do longo (89% e 90% da FC de limiar), Foco de carga estimado pelas zonas de FC dos últimos 28 dias quando não há print recente (`cargaEstimada` em `adaptar.js`), teste no sábado da semana de descarga de cada bloco (`testeDoBloco` em `blocos.js`) e lembrete de check-in no domingo às 9h (coluna `lembrete_data`)
- Limiar automático (`limiar.js`, também copiado para a função): reestimado a cada sincronização e ao abrir o app, enquanto `limiar_auto` estiver ligado; um limiar do Garmin (print ou digitado) desliga o automático. Teste: `node test/teste-limiar.mjs`
- Regra das notas (`adaptar.js`): 85+ avança no bloco; 65–84 repete o último treino feito; abaixo de 65 faz uma versão menor dele. Vale para o próximo treino de tiros e de limiar; a descarga, o polimento e a semana da prova seguem o plano. Teste: `node test/teste-repetir.mjs`
- Sem nota nunca avança: repete o último treino. No limiar, nota 85+ sobe um degrau da `ESCADA_LIMIAR` (3 × 1000 → 3 × 1200 → 3 × 1400 → 3 × 1600 m, até ~20% por degrau) sobre o último feito, no lugar do formato do bloco; com freio (sono, check-in, status, base em déficit com aeróbico alto em excesso) mantém o último, e a descarga nunca passa dele. Se o relógio rodou um treino diferente do planejado, `feedback.js` lê as repetições feitas (`detalhes.feito`), dá nota e elas viram a referência do próximo. Teste: `node test/teste-outro-treino.mjs`
- Alunos (`corrida_alunos`): só cria conta quem tem e-mail liberado. Hotmart libera/pausa pelo webhook (header `X-HOTMART-HOTTOK`, Hottok em `corrida_sistema.hotmart_hottok`); o treinador libera direto no card "Alunos" do Perfil (e-mails em `corrida_sistema.admin_emails`). Acesso pausado bloqueia a função e a sincronização automática.
- Política de privacidade: `docs/privacidade.html`
- Visor `garmin/PaceAlvo`: contador de tiros ("TIRO 2/4", "PRÓX 3/4") lido do texto da etapa que o Intervals.icu gera nas repetições, com contagem própria de reserva. Teste da lógica: `python3 test/contador-tiros.py`
