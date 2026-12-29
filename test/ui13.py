# Hidratação: lançar, outra quantidade, corrigir, apagar, meta, fechamento, dia anterior, controle; PC e celular.
import json, subprocess, time, sys, pathlib, os
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent; OUT = os.environ.get('OUT', '/tmp'); STUB = (RAIZ / 'test/stub-supabase.js').read_text()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8779', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
A = lambda d, h, ml, i: {'id': f'w{d}{i}', 'user_id': 'u1', 'data': d, 'refeicao': 'agua', 'comido_em': f'{d}T{h}:00-03:00', 'itens': [{'id': 'e28', 'nome': 'Água', 'g': ml, 'kcal': 0}], 'kcal': 0}
M = lambda d, h, r, k: {'id': f'm{d}{r}', 'user_id': 'u1', 'data': d, 'refeicao': r, 'comido_em': f'{d}T{h}:00-03:00', 'itens': [{'id': '3', 'nome': 'Arroz branco', 'g': 700, 'kcal': k, 'p': 20, 'c': 100, 'gord': 10}], 'kcal': k}
R = []
for d, ml in (('2027-01-02', 2500), ('2027-01-06', 1800), ('2027-01-07', 2400), ('2027-01-08', 2900), ('2027-01-09', 1200)): R += [A(d, '09:00', ml // 2, 1), A(d, '15:00', ml - ml // 2, 2), M(d, '12:30', 'almoco', 900), M(d, '20:00', 'jantar', 900)]
R.append(M('2027-01-10', '12:30', 'almoco', 900))
base = {'corrida_perfil': [{'user_id': 'u1', 'nome': 'Teste', 'vdot': 41.6, 'semana_tipo': {}, 'intervals_athlete_id': 'i1', 'prato': {'nasc': '1976-10-27', 'peso': 87, 'sexo': 'm', 'altura': 177, 'rotina': 'sentado', 'objetivo': 'moderado', 'jejum': 16}}], 'corrida_treinos': [],
        'corrida_atividades': [{'id': 'r', 'user_id': 'u1', 'treino_id': None, 'data': '2027-01-10', 'nome': 'Rodagem', 'distancia_m': 10000, 'tempo_mov_s': 3600, 'pace_s_km': 360, 'fc_media': 140, 'extras': {'calorias': 800, 'clima': {'temp': 30}}, 'intervalos': []}],
        **{f'corrida_{k}': [] for k in ('carga', 'status', 'zonas', 'bemestar', 'checkin', 'forca')}, 'corrida_refeicoes': R}
erros = []
with sync_playwright() as p:
    b = p.chromium.launch()
    def abre(db, w=390, esq='dark'):
        ctx = b.new_context(viewport={'width': w, 'height': 844 if w < 900 else 900}, color_scheme=esq)
        ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB)); ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'ativo': True, 'admin': True, 'alunos': []})))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.clock.set_fixed_time('2027-01-10T16:00:00Z'); pg.add_init_script('window.__DB = ' + json.dumps(db)); pg.goto('http://localhost:8779/'); pg.wait_for_timeout(900); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300)
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), 'tela vaza'; return pg
    pg = abre(base); t = lambda: pg.inner_text('.o9'); toast = lambda: pg.inner_text('#toast'); esp = lambda n=450: pg.wait_for_timeout(n)
    n = lambda: [r['itens'][0]['g'] for r in pg.evaluate('window.__DB.corrida_refeicoes') if r['refeicao'] == 'agua' and r['data'] == '2027-01-10']
    tela = lambda c: pg.locator(c).bounding_box()['y']; assert tela('.o2') < tela('.o4') < tela('.o9') < tela('.o3') < tela('.o5'), 'ordem no celular'
    kcal = pg.inner_text('.o1'); jj = pg.inner_text('#jejum-h'); assert 'de 3,2 L' in t() and '0 ml' in t(), t()
    pg.click('[data-ml="400"]'); esp(); assert n() == [400] and 'Faltam 2,8 L' in toast() and '7 copos' in t(), (n(), toast(), t())
    pg.click('[data-ml="500"]'); esp(); pg.fill('#form-agua [name=ml]', '300'); pg.press('#form-agua [name=ml]', 'Enter'); esp(); assert n() == [400, 500, 300] and '1,2 L' in t(), t()
    pg.fill('#form-agua [name=ml]', '5000'); pg.click('#form-agua button'); esp(); assert '30 a 3000' in toast() and len(n()) == 3
    assert pg.inner_text('.o1') == kcal and pg.inner_text('#jejum-h') == jj and 'Água' not in pg.inner_text('.o4'), 'água não mexe em calorias, jejum nem lista'
    pg.screenshot(path=f'{OUT}/a-cel.png', full_page=True); pg.locator('.o9').screenshot(path=f'{OUT}/a-card.png')
    pg.fill('#form-agua [name=ml]', '1,5'); pg.click('#form-agua button'); esp(); assert n()[-1] == 1500 and 'uma hora é muito' in toast(), toast()
    pg.locator('[data-acao="agua-editar"]').last.click(); pg.fill('.painel [name=ml]', '600'); pg.fill('.painel [name=hora]', '14:00'); pg.click('.painel .prim'); esp(); assert 'não chegou' in toast()
    pg.fill('.painel [name=hora]', '07:10'); pg.click('.painel .prim'); esp(); assert sorted(n()) == [300, 400, 500, 600] and '07:10' in pg.locator('[data-acao="agua-editar"]').first.inner_text()
    pg.locator('[data-acao="agua-editar"]').first.click(); pg.click('.painel .perigo'); esp(); assert sorted(n()) == [300, 400, 500]
    pg.click('.o9 summary'); assert '+800 ml' in t() and '2,4 L' in t(); pg.locator('.o9').screenshot(path=f'{OUT}/a-meta.png')
    pg.click('[data-acao="agua-meta"]'); pg.fill('.painel [name=ml]', '3'); pg.click('.painel .prim'); esp(); assert 'de 3,8 L' in t(), t()
    pg.click('.o9 summary'); pg.click('[data-acao="agua-meta"]'); pg.fill('.painel [name=ml]', ''); pg.click('.painel .prim'); esp(); assert 'de 3,2 L' in t()
    c = pg.inner_text('.o10'); assert '2 de 7 dias' in c and '2,08 L' in c and '1 de 7' in c, c; pg.locator('.o10').screenshot(path=f'{OUT}/a-ctrl.png')
    pg.click('[data-acao="dia-fechar"]'); esp(3500); x = pg.inner_text('.painel'); assert 'Bebeu pouca água' in x and '1,2 L de 3,2 L' in x, x; pg.screenshot(path=f'{OUT}/a-fecha.png'); pg.click('.painel .btn[data-fechar]'); esp()
    pg.click('[aria-label="Dia anterior"]'); esp(); assert '1,2 L' in t() and 'de 2,4 L' in t(); pg.click('[data-ml="500"]'); esp(); assert '1,7 L' in t() and '12:00' in t()
    db = pg.evaluate('window.__DB')
    for w in (360, 1200, 1366, 1920):
        pg = abre(db, w, 'light' if w == 360 else 'dark')
        if w > 1340:
            X = lambda c: round(pg.locator(c).bounding_box()['x'])
            assert X('.o1') == X('.o6') == X('.o5') < X('.o2') == X('.o4') == X('.o8') < X('.o9') == X('.o10') < X('.o3') == X('.o7'), 'no PC, comida, água e jejum em colunas próprias'
        pg.screenshot(path=f'{OUT}/a-{w}.png', full_page=True)
    d2 = {**db, 'corrida_perfil': [{**db['corrida_perfil'][0], 'prato': {**db['corrida_perfil'][0]['prato'], 'fechados': {}}}]}
    pg = abre(d2, 1835, 'light'); pg.screenshot(path=f'{OUT}/a-aberto.png', full_page=True)
    b.close()
srv.terminate(); assert not erros, erros
print('OK: hidratação na tela')
