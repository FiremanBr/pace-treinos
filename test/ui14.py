# Planejar refeição: horário futuro, confirmação, jejum intacto, dia seguinte.
import json, subprocess, time, sys, pathlib, os
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent; OUT = os.environ.get('OUT', '/tmp'); STUB = (RAIZ / 'test/stub-supabase.js').read_text()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8781', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
A = lambda d, h, ml, i: {'id': f'w{d}{i}', 'user_id': 'u1', 'data': d, 'refeicao': 'agua', 'comido_em': f'{d}T{h}:00-03:00', 'itens': [{'id': 'e28', 'nome': 'Água', 'g': ml, 'kcal': 0}], 'kcal': 0}
M = lambda d, h, r, k: {'id': f'm{d}{r}', 'user_id': 'u1', 'data': d, 'refeicao': r, 'comido_em': f'{d}T{h}:00-03:00', 'itens': [{'id': '3', 'nome': 'Arroz branco', 'g': 700, 'kcal': k, 'p': 20, 'c': 100, 'gord': 10}], 'kcal': k}
R = []
for d, ml in (('2027-01-02', 2500), ('2027-01-06', 1800), ('2027-01-07', 2400), ('2027-01-08', 2900), ('2027-01-09', 1200)): R += [A(d, '09:00', ml // 2, 1), A(d, '15:00', ml - ml // 2, 2), M(d, '12:30', 'almoco', 900), M(d, '20:00', 'jantar', 900)]
base = {'corrida_perfil': [{'user_id': 'u1', 'nome': 'Teste', 'vdot': 41.6, 'semana_tipo': {}, 'intervals_athlete_id': 'i1', 'prato': {'nasc': '1976-10-27', 'peso': 87, 'sexo': 'm', 'altura': 177, 'rotina': 'sentado', 'objetivo': 'moderado', 'jejum': 16}}], 'corrida_treinos': [],
        'corrida_atividades': [] and [{'id': 'r', 'user_id': 'u1', 'treino_id': None, 'data': '2027-01-10', 'nome': 'Rodagem', 'distancia_m': 10000, 'tempo_mov_s': 3600, 'pace_s_km': 360, 'fc_media': 140, 'extras': {'calorias': 800, 'clima': {'temp': 30}}, 'intervalos': []}],
        **{f'corrida_{k}': [] for k in ('carga', 'status', 'zonas', 'bemestar', 'checkin', 'forca')}, 'corrida_refeicoes': R}
R.append({'id': 'mk', 'user_id': 'u1', 'data': '2027-01-09', 'refeicao': 'marca', 'comido_em': '2027-01-09T20:00:00-03:00', 'itens': [], 'kcal': 0, 'texto': 'Fim da refeição'})
erros = []
with sync_playwright() as p:
    b = p.chromium.launch()
    def abre(db, w=390, esq='dark', agora='2027-01-10T03:35:00Z'):
        ctx = b.new_context(viewport={'width': w, 'height': 844 if w < 900 else 900}, color_scheme=esq)
        ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB)); ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'ativo': True, 'admin': True, 'alunos': []})))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.clock.set_fixed_time(agora); pg.add_init_script('window.__DB = ' + json.dumps(db)); pg.goto('http://localhost:8781/'); pg.wait_for_timeout(900); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300)
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), 'tela vaza'; return pg
    # 00:35 do dia 10: planeja o café das 9h
    pg = abre(base); esp = lambda n=500: pg.wait_for_timeout(n); toast = lambda: pg.inner_text('#toast'); db = lambda: [r for r in pg.evaluate('window.__DB.corrida_refeicoes') if r['data'] >= '2027-01-10']
    jj = pg.inner_text('#jejum-h'); assert '4h35' in jj, jj
    def dita(t): pg.fill('#prato-texto', t); pg.click('[data-acao="prato-ler"]'); esp(300)
    V = lambda k: pg.input_value(f'[data-pr="0,{k}"]'); B = lambda: pg.inner_text('[data-acao="pr-salvar"]')
    dita('uma maçã'); assert V('hora') == '00:35' and B() == 'Salvar' and pg.is_hidden('[data-pr-plano="0"]'), 'sem dizer nada, vale o horário de agora'
    pg.fill('[data-pr="0,hora"]', '09:00'); assert B() == 'Salvar como planejado' and pg.is_visible('[data-pr-plano="0"]'); pg.screenshot(path=f'{OUT}/pl-conf.png')
    pg.select_option('[data-pr="0,refeicao"]', 'cafe'); pg.click('[data-acao="pr-salvar"]'); esp(); r = db(); assert len(r) == 1 and r[0]['planejada'] is True and r[0]['comido_em'] == '2027-01-10T12:00:00.000Z' and 'Planejado para hoje às 09:00' in toast(), (r, toast())
    t = pg.inner_text('.o1'); assert '0 kcal' in t and '+84 kcal' in t and 'ainda sobram' in t, t; assert pg.inner_text('#jejum-h') == jj; assert 'planejado' in pg.inner_text('.o4') and pg.locator('[data-acao="plano-comi"]').count() == 1
    assert 'Hoje' not in pg.inner_text('.o8'); pg.screenshot(path=f'{OUT}/pl-cel.png', full_page=True); pg.locator('.o4').screenshot(path=f'{OUT}/pl-dia.png')
    dita('amanhã no café vou comer 2 ovos'); assert V('data') == '2027-01-10' and V('hora') > '06:00' and B() == 'Salvar como planejado', (V('data'), V('hora')); pg.keyboard.press('Escape'); esp()
    d0 = pg.evaluate('window.__DB')
    # 09:20: o jejum segue até confirmar; comi agora
    pg = abre(d0, agora='2027-01-10T12:20:00Z'); assert '13h20' in pg.inner_text('#jejum-h') and pg.locator('[data-acao="plano-comi"]').count() == 2; pg.locator('.o4').screenshot(path=f'{OUT}/pl-dia2.png')
    pg.click('[data-agora="1"]'); esp(); r = db()[0]; assert r['planejada'] is False and r['comido_em'].startswith('2027-01-10T12:20'), r; assert pg.inner_text('#jejum-h') == '—' and '13h20' in pg.inner_text('#jejum-t') and '84 kcal' in pg.inner_text('.prato-comido') and pg.locator('.plano').count() == 0
    pg = abre(d0, agora='2027-01-10T12:20:00Z'); pg.locator('[data-acao="plano-comi"]').nth(1).click(); esp(); assert db()[0]['comido_em'] == '2027-01-10T12:00:00.000Z' and 'Último jejum: 13h00' in pg.inner_text('#jejum-t')
    # editar o planejado depois da hora vira comido; à noite, "amanhã" é o dia seguinte; abrir o dia seguinte
    pg = abre(d0, agora='2027-01-11T00:00:00Z'); pg.locator('.plano [data-acao="prato-editar"]').click(); esp(200); assert B() == 'Salvar'; pg.keyboard.press('Escape'); esp()
    pg.click('[aria-label="Dia seguinte"]'); esp(); assert 'Amanhã' in pg.inner_text('.topo') and 'vai comer' in pg.inner_text('.o2').lower() and pg.locator('.o9').count() == 0 and pg.locator('.o5').count() == 0
    dita('no almoço 150 gramas de arroz'); assert V('data') == '2027-01-11'; pg.click('[data-acao="pr-salvar"]'); esp(); t = pg.inner_text('.o1'); assert 'Planejado' in t and '192 kcal' in t, t; assert pg.locator('[data-acao="plano-comi"]').count() == 0; pg.screenshot(path=f'{OUT}/pl-amanha.png', full_page=True)
    pg.click('[aria-label="Dia anterior"]'); esp(); dita('amanhã no jantar uma maçã'); assert V('data') == '2027-01-11'; pg.fill('[data-pr="0,data"]', '2027-01-25'); pg.click('[data-acao="pr-salvar"]'); esp(); assert '7 dias' in toast(); pg.keyboard.press('Escape'); esp()
    d1 = pg.evaluate('window.__DB'); pg = abre(d1, 1366, agora='2027-01-11T00:00:00Z'); pg.screenshot(path=f'{OUT}/pl-pc.png', full_page=True)
    b.close()
srv.terminate(); assert not erros, erros
print('OK: refeição planejada na tela')
