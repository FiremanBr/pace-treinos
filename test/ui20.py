# Quantidade em unidades, medidas caseiras, gramas, ml ou litros.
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
    pg = abre(base, agora='2027-01-10T16:00:00Z'); esp = lambda n=500: pg.wait_for_timeout(n); toast = lambda: pg.inner_text('#toast'); perfil = lambda: pg.evaluate('window.__DB.corrida_perfil[0].prato')
    def dita(t):
        if pg.locator('.painel').count() and pg.locator('.painel').is_visible(): pg.keyboard.press('Escape'); esp(400)
        pg.fill('#prato-texto', t); pg.click('[data-acao="prato-ler"]'); esp(300)
    pn = lambda: pg.inner_text('.painel')
    it = lambda: pg.evaluate("window.__DB.corrida_refeicoes.filter(r => r.data === '2027-01-10').flatMap(r => r.itens)")
    q, k, un = lambda i=0: pg.input_value(f'[data-pr-g="0,{i}"]'), lambda i=0: pg.input_value(f'[data-pr-k="0,{i}"]'), lambda i=0: pg.input_value(f'[data-pr-un="0,{i}"]')
    dita('2 ovos'); assert (q(), un(), k()) == ('2', 'unidade', '131') and '= 90 g' in pn(), pn(); pg.screenshot(path=f'{OUT}/un-1.png')
    pg.fill('[data-pr-g="0,0"]', '3'); assert k() == '197' and '= 135 g' in pn() and '197 kcal' in pn(), pn()
    # trocar a unidade converte o número, sem mudar as calorias
    pg.select_option('[data-pr-un="0,0"]', 'g'); assert (q(), k()) == ('135', '197'); pg.fill('[data-pr-g="0,0"]', '100'); assert k() == '146'
    pg.select_option('[data-pr-un="0,0"]', 'unidade'); pg.fill('[data-pr-g="0,0"]', '1,5'); assert k() == '99', k(); pg.fill('[data-pr-g="0,0"]', '4')
    pg.click('[data-acao="pr-salvar"]'); esp(); x = it()[-1]; assert (x['g'], x['kcal'], x['un'], x['q']) == (180, 263, 'unidade', 4) and 'base' not in x, x
    # reabrir mostra do jeito que foi salvo
    pg.locator('[data-acao="prato-editar"]').first.click(); esp(300); assert (q(), un(), k()) == ('4', 'unidade', '263'); pg.fill('[data-pr-g="0,0"]', '2'); assert k() == '131'; pg.keyboard.press('Escape'); esp(300)
    # escolher na busca também entra em unidades
    dita('200 ml de leite'); assert (q(), un()) == ('200', 'ml'); pg.select_option('[data-pr-un="0,0"]', 'l'); assert q() == '0,2'; pg.fill('[data-pr-g="0,0"]', '0,5'); assert k() == '305' and '= 500 ml' in pn(), (k(), pn())
    pg.fill('[data-pr-busca="0,n"]', 'ovo cozido'); pg.locator('[data-acao="pr-usar"]').first.click(); assert (q(1), un(1)) == ('1', 'unidade') and k(1) == '66', pn()
    dita('150 g de arroz e uma concha de feijão'); assert (q(), un()) == ('150', 'g') and (q(1), un(1)) == ('1', 'concha'), pn(); pg.screenshot(path=f'{OUT}/un-2.png')
    # registros antigos, sem unidade, continuam em gramas
    for w, n in ((693, 3), (1440, 4), (340, 5)):
        pg = abre(base, w=w, esq='light', agora='2027-01-10T18:43:00Z'); dita('2 ovos e 1 litro de suco de laranja'); assert pg.evaluate("(() => { const p = document.querySelector('.painel'); return p.scrollWidth <= p.clientWidth; })()"), w; pg.screenshot(path=f'{OUT}/un-{n}.png')
    assert not erros, erros; b.close()
srv.terminate(); print('OK: unidades na tela')
