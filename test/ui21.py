# Lançamentos da mesma refeição numa faixa só, e o quadro do dia no topo da coluna (PC).
import json, subprocess, time, sys, pathlib, os
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent; OUT = os.environ.get('OUT', '/tmp'); STUB = (RAIZ / 'test/stub-supabase.js').read_text()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8787', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
A = lambda d, h, ml, i: {'id': f'w{d}{i}', 'user_id': 'u1', 'data': d, 'refeicao': 'agua', 'comido_em': f'{d}T{h}:00-03:00', 'itens': [{'id': 'e28', 'nome': 'Água', 'g': ml, 'kcal': 0}], 'kcal': 0}
M = lambda d, h, r, k: {'id': f'm{d}{r}', 'user_id': 'u1', 'data': d, 'refeicao': r, 'comido_em': f'{d}T{h}:00-03:00', 'itens': [{'id': '3', 'nome': 'Arroz branco', 'g': 700, 'kcal': k, 'p': 20, 'c': 100, 'gord': 10}], 'kcal': k}
R = []
for d, ml in (('2027-01-02', 2500), ('2027-01-06', 1800), ('2027-01-07', 2400), ('2027-01-08', 2900), ('2027-01-09', 1200)): R += [A(d, '09:00', ml // 2, 1), A(d, '15:00', ml - ml // 2, 2), M(d, '12:30', 'almoco', 900), M(d, '20:00', 'jantar', 900)]
base = {'corrida_perfil': [{'user_id': 'u1', 'nome': 'Teste', 'vdot': 41.6, 'semana_tipo': {}, 'intervals_athlete_id': 'i1', 'prato': {'nasc': '1976-10-27', 'peso': 87, 'sexo': 'm', 'altura': 177, 'rotina': 'sentado', 'objetivo': 'moderado', 'jejum': 16}}], 'corrida_treinos': [],
        'corrida_atividades': [] and [{'id': 'r', 'user_id': 'u1', 'treino_id': None, 'data': '2027-01-10', 'nome': 'Rodagem', 'distancia_m': 10000, 'tempo_mov_s': 3600, 'pace_s_km': 360, 'fc_media': 140, 'extras': {'calorias': 800, 'clima': {'temp': 30}}, 'intervalos': []}],
        **{f'corrida_{k}': [] for k in ('carga', 'status', 'zonas', 'bemestar', 'checkin', 'forca')}, 'corrida_refeicoes': R}
erros, pedidos, estado = [], [], {'falha': False}
P = {'code': '7891331010508', 'product_name_pt': 'Barra de cereal sabor aveia, banana e mel', 'brands': 'Nutry', 'serving_quantity': 22, 'nutriments': {'energy-kcal_100g': 354.545, 'proteins_100g': 5, 'carbohydrates_100g': 77.27, 'fat_100g': 3.636}}
def off(r):
    pedidos.append(r.request.url)
    if estado['falha']: return r.fulfill(status=503, body='x')
    j = {'code': P['code'], 'product': P} if '/product/' in r.request.url else {'hits': [] if 'zzz' in r.request.url or 'vigor' in r.request.url else [{**P, 'brands': ['xx:nutry']}]}
    r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(j))
with sync_playwright() as p:
    b = p.chromium.launch()
    def abre(db, w=390, esq='dark', agora='2027-01-10T03:35:00Z'):
        ctx = b.new_context(viewport={'width': w, 'height': 844 if w < 900 else 900}, color_scheme=esq)
        ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB)); ctx.route('**openfoodfacts.org/**', off); ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'ativo': True, 'admin': True, 'alunos': []})))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.clock.set_fixed_time(agora); pg.add_init_script('window.__DB = ' + json.dumps(db)); pg.goto('http://localhost:8787/'); pg.wait_for_timeout(900); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300)
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), 'tela vaza'; return pg
    D = '2027-01-10'
    def L(i, h, r, n, k): return {'id': i, 'user_id': 'u1', 'data': D, 'refeicao': r, 'comido_em': f'{D}T{h}:00-03:00', 'itens': [{'id': '3', 'nome': n, 'g': 90, 'kcal': k, 'p': 5, 'c': 5, 'gord': 5}], 'kcal': k}
    db = {**base, 'corrida_refeicoes': R + [L('a', '13:05', 'almoco', 'Arroz branco, Feijão, Peito de frango grelhado, Beterraba', 602), L('b', '16:10', 'lanche', 'Ovo cozido', 131), L('c', '17:27', 'lanche', 'Pastel de carne', 272)]}
    for w, esq in ((390, 'dark'), (1200, 'light'), (1500, 'light')):
        pg = abre(db, w, esq, '2027-01-10T20:30:00Z'); o = pg.locator('.o4'); t = o.inner_text()
        assert o.locator('.prato-item').count() == 2 and t.count('Lanche') == 1 and all(x in t for x in ('403', '16:10', '131', '17:27', '272', '602')), t
        y = lambda c: pg.locator(c).bounding_box()['y']; assert (y('.o4') < y('.o2')) == (w > 900), 'ordem'
        o.screenshot(path=f'{OUT}/fx-{w}.png'); pg.screenshot(path=f'{OUT}/fx-tela-{w}.png')
        o.locator('.faixa-l').nth(1).click(); pg.wait_for_timeout(300); assert pg.input_value('[data-pr-k="0,0"]') == '272', 'abre o lançamento certo'
        pg.click('.painel [data-acao="prato-apagar"]'); pg.wait_for_timeout(500); assert o.locator('.faixa-l').count() == 0 and '131' in o.inner_text() and '272' not in o.inner_text()
        pg.fill('#prato-texto', 'no lanche comi 2 ovos'); pg.click('[data-acao="prato-ler"]'); pg.wait_for_timeout(300); pg.click('[data-acao="pr-salvar"]'); pg.wait_for_timeout(500); assert o.locator('.faixa-l').count() == 2 and o.locator('.prato-item').count() == 2, o.inner_text()
    I = lambda i, n, g, k, p, c, f: {'id': i, 'nome': n, 'g': g, 'kcal': k, 'p': p, 'c': c, 'gord': f}
    real = [{**L('a', '13:05', 'almoco', '', 0), 'itens': [I('488', 'Ovo cozido', 90, 131, 12, .5, 8.6), I('3', 'Arroz branco', 90, 115, 2.3, 25.3, .2), I('561', 'Feijão', 120, 91, 5.8, 16.3, .6), I('410', 'Peito de frango grelhado', 150, 239, 48, 0, 3.8), I('97', 'Beterraba', 80, 26, 1, 5.8, .1)]}, {**L('b', '17:27', 'lanche', '', 0), 'itens': [I('56', 'Pastel de carne', 70, 272, 7.1, 30.7, 14.1), I('488', 'Ovo cozido', 90, 131, 12, .5, 8.6), I('meu', 'Bala', 5, 20, 0, 0, 0)]}]
    for w, esq in ((390, 'dark'), (1500, 'light')):
        pg = abre({**base, 'corrida_refeicoes': real}, w, esq, '2027-01-10T20:30:00Z'); t = pg.inner_text('.o1 .prato-macros').replace('\n', ' '); print(t)
        assert '88 g de 139 g' in t and 'Fibra' in t and 'de 1.000 mg' in t and 'de 8 mg' in t and 'sem contar: Bala' in pg.inner_text('.o1'), t
        pg.locator('.o1').screenshot(path=f'{OUT}/nu-{w}.png'); pg.click('text=De onde vêm as recomendações'); pg.locator('.o1').screenshot(path=f'{OUT}/nub-{w}.png')
    assert not erros, erros; b.close()
srv.terminate(); print('OK: refeições em faixas')
