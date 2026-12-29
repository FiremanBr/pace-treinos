# Análise da corrida: manchete, gráfico, próximo treino e nota, no celular e no PC. DADOS=arquivo.json usa corridas exportadas.
import json, subprocess, time, sys, pathlib, os
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent; OUT = os.environ.get('OUT', '/tmp')
STUB = (RAIZ / 'test/stub-supabase.js').read_text()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8778', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
def leve(i, d, ps, fc): return {'id': i, 'user_id': 'u1', 'treino_id': None, 'data': d, 'nome': 'Leve', 'distancia_m': len(ps) * 1000, 'tempo_mov_s': sum(ps), 'pace_s_km': sum(ps) / len(ps), 'fc_media': 140, 'fc_max': 150, 'extras': {'zonas': [{'zona': 2, 'pct': 99}, {'zona': 3, 'pct': 1}]}, 'intervalos': [{'dist_m': 1000, 'pace_s_km': p, 'fc_media': f} for p, f in zip(ps, fc)],
    'fb': {'nota': 100, 'resumo': 'Bem.', 'pontos': [], 'visto_em': 'x', 'detalhes': {'tipo_inferido': 'leve', 'nota_partes': [{'nome': 'Volume', 'pts': 50, 'max': 50}, {'nome': 'FC', 'pts': 50, 'max': 50}]}}}
base = {'corrida_perfil': [{'user_id': 'u1', 'nome': 'Teste', 'vdot': 41.6, 'fc_repouso': 45, 'semana_tipo': {}, 'intervals_athlete_id': 'i1'}],
        'corrida_treinos': [{'id': 'a', 'data': '2027-01-12', 'tipo': 'tiros', 'titulo': '4 × 800 m', 'status': 'enviado', 'bloco': 1, 'semana': 1, 'distancia_m': 8000, 'estrutura': [{'secao': 'Principal', 'reps': 4, 'passos': [{'zona': 'I', 'min': 269, 'max': 276, 'dist_m': 800}]}]}],
        'corrida_atividades': [leve('b', '2027-01-11', [365, 348, 374, 353, 376], [118, 140, 140, 145, 144]), leve('c', '2027-01-04', [387, 366, 379, 375, 389], [116, 139, 144, 145, 145])]}
agora, real = '2027-01-11T22:00:00Z', os.environ.get('DADOS')
if real:
    d = json.loads(open(real).read()); agora = os.environ.get('AGORA', '2026-12-29T01:00:00Z'); dia = agora[:10] if agora[11:13] >= '03' else None
    lim = os.environ.get('ATE', '9999'); ats = [a for a in d['ats'] if a['data'] <= lim]
    base = {'corrida_perfil': base['corrida_perfil'], 'corrida_treinos': [{**t, 'status': 'enviado' if t['data'] > lim[:10] else t['status']} for t in d['treinos']], 'corrida_atividades': ats, 'corrida_bemestar': d['bem']}
for t in ('carga', 'status', 'zonas', 'bemestar', 'checkin', 'forca', 'refeicoes'): base.setdefault('corrida_' + t, [])
erros = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for w, esq, n in ((390, 'dark', 'cel'), (1440, 'light', 'pc')):
        ctx = b.new_context(viewport={'width': w, 'height': 844 if w < 900 else 900}, color_scheme=esq)
        ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB)); ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body='{"ok":true,"ativo":true,"admin":false,"alunos":[]}'))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.clock.set_fixed_time(agora); pg.add_init_script('window.__DB = ' + json.dumps(base)); pg.goto('http://localhost:8778/'); pg.wait_for_timeout(900)
        assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth'); c = pg.locator('.card-analise'); t = c.inner_text()
        for x in ('Recuperação', 'Hidrate', 'Esforço medido', 'Tendência'): assert x not in t, x
        if not real: assert '14 s/km mais rápido, com a mesma FC' in t and 'Amanhã: ' in t and 'Alvo 4:' in t and 'Nota 100:' in t and c.locator('circle').count() == 20 and 'Ritmo em cada km' in t and 'Batimentos em cada km' in t, t
        if not real: # km 3: mais rápido e com menos batimentos: acima nos dois
            y = lambda svg, cls: float(c.locator('.an-g svg').nth(svg).locator(f'circle.{cls}').nth(2).get_attribute('cy'))
            assert y(0, 'agora') < y(0, 'antes') and y(1, 'agora') < y(1, 'antes')
        pg.add_style_tag(content='.nav { display: none !important } .topo { position: static !important }'); c.screenshot(path=f'{OUT}/an-{n}.png')
        c.locator('[data-atividade]').click(); pg.wait_for_timeout(500); assert pg.locator('#sheet .an-m').count() == 1 and pg.evaluate("(() => { const e = document.querySelector('#sheet .painel'); return e.scrollWidth <= e.clientWidth + 1; })()"); pg.screenshot(path=f'{OUT}/an-det-{n}.png')
    # tela Hoje: 3 colunas no monitor largo, com os envios de print recolhidos; 2 no menor; 1 no celular
    for w, n in ((1920, 3), (1440, 2), (390, 0)):
        ctx = b.new_context(viewport={'width': w, 'height': 950}); ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB)); ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body='{"ok":true,"ativo":true,"admin":false,"alunos":[]}'))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.clock.set_fixed_time(agora); pg.add_init_script('window.__DB = ' + json.dumps(base)); pg.goto('http://localhost:8778/'); pg.wait_for_timeout(900)
        assert pg.locator('.tela-hoje .col').count() == n and pg.evaluate('document.documentElement.scrollWidth <= innerWidth'); assert pg.locator('[data-print="foco"]').locator('xpath=..').is_visible() == (n != 3)
        if n == 3: pg.click('.garmin-mais summary'); assert pg.locator('[data-acao="carga"]').is_visible()
    b.close()
srv.terminate(); assert not erros, erros
print('OK: análise da corrida na tela')
