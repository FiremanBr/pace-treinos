# Fora da tabela: nome regional, busca no Open Food Facts (simulada), cadastro pelo rótulo, meus produtos.
import json, subprocess, time, sys, pathlib, os
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent; OUT = os.environ.get('OUT', '/tmp'); STUB = (RAIZ / 'test/stub-supabase.js').read_text()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8783', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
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
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.clock.set_fixed_time(agora); pg.add_init_script('window.__DB = ' + json.dumps(db)); pg.goto('http://localhost:8783/'); pg.wait_for_timeout(900); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300)
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), 'tela vaza'; return pg
    pg = abre(base, agora='2027-01-10T16:00:00Z'); esp = lambda n=500: pg.wait_for_timeout(n); toast = lambda: pg.inner_text('#toast'); perfil = lambda: pg.evaluate('window.__DB.corrida_perfil[0].prato')
    def dita(t): pg.fill('#prato-texto', t); pg.click('[data-acao="prato-ler"]'); esp(300)
    pn = lambda: pg.inner_text('.painel')
    # nome daqui
    dita('uma maçã'); pg.fill('[data-pr-busca="0,n"]', 'caturra'); assert 'Banana caturra (nanica)' in pg.inner_text('.pr-add'); pg.fill('[data-pr-busca="0,n"]', 'mexerica'); assert 'Bergamota (mexerica)' in pg.inner_text('.pr-add').replace('\n', ' '), pg.inner_text('.pr-add'); assert not pedidos, 'só busca fora quando toca'
    # internet: busca, confere, salva e usa
    pg.fill('[data-pr-busca="0,n"]', 'barra nutry'); assert 'Não está na tabela' in pg.inner_text('.pr-add'); pg.screenshot(path=f'{OUT}/pd-busca.png'); pg.click('.pr-add [data-acao="pr-web"]'); esp(); assert 'aveia, banana e mel Nutry' in pg.inner_text('.pr-add') and '78 kcal em 22' in pg.inner_text('.pr-add') and 'search.openfoodfacts.org' in pedidos[0] and 'Open Food Facts' in pg.inner_text('.pr-add'); pg.screenshot(path=f'{OUT}/pd-web.png')
    pg.click('[data-acao="pr-web-usar"]'); assert pg.input_value('.painel [name=kcal]') == '78' and pg.input_value('.painel [name=p]') == '1,1' and 'Veio da internet' in pn(); esp(); pg.screenshot(path=f'{OUT}/pd-form.png')
    pg.fill('.painel [name=nome]', 'Barra de cereal Nutry'); pg.click('#form-produto .prim'); esp(); t = pn(); assert 'Maçã' in t and 'Barra de cereal Nutry' in t and '162 kcal' in t, t; assert perfil()['produtos'][0]['kcal'] == 78
    pg.select_option('[data-pr-un="0,1"]', 'g'); pg.fill('[data-pr-g="0,1"]', '44'); assert pg.input_value('[data-pr-k="0,1"]') == '156'; pg.click('[data-acao="pr-salvar"]'); esp(); assert '240 kcal' in toast(), toast()
    # termo desconhecido: cadastra pelo rótulo, com erro de kJ; da próxima vez reconhece
    dita('2 xablaus e uma barra de cereal nutry'); assert 'Não reconheci' in pn() and 'Barra de cereal Nutry' in pn(); pg.locator('.pr-desc [data-acao="pr-novo"]').click(); assert pg.input_value('.painel [name=nome]').startswith('Xablau')
    pg.fill('.painel [name=porcao]', '30'); pg.fill('.painel [name=kcal]', '500'); pg.click('#form-produto .prim'); esp(); assert 'kJ' in toast(); pg.fill('.painel [name=kcal]', '120'); pg.click('#form-produto .prim'); esp(); assert 'Não reconheci' not in pn() and '318 kcal' in pn(), pn()
    pg.click('[data-acao="pr-salvar"]'); esp(); dita('um xablau'); assert 'Não reconheci' not in pn() and '120 kcal' in pn(), pn()
    # falha, nada encontrado, cancelar e código de barras
    estado['falha'] = True; pg.fill('[data-pr-busca="0,n"]', 'granola tal'); pg.click('.pr-add [data-acao="pr-web"]'); esp(); assert 'não respondeu' in pg.inner_text('.pr-add'); estado['falha'] = False
    pg.fill('[data-pr-busca="0,n"]', 'zzz'); pg.click('.pr-add [data-acao="pr-web"]'); esp(); assert 'Não achei' in pg.inner_text('.pr-add')
    pg.fill('[data-pr-busca="0,n"]', 'iogurte grego vigor'); k = len(pedidos); pg.click('.pr-add [data-acao="pr-web"]'); esp(); assert len(pedidos) == k + 2 and pg.locator('[data-acao="pr-web-usar"]').count() == 1
    pg.fill('[data-pr-busca="0,n"]', '7891331010508'); pg.click('.pr-add [data-acao="pr-web"]'); esp(); assert '/product/7891331010508' in pedidos[-1]; pg.click('[data-acao="pr-web-usar"]'); pg.click('[data-acao="produto-voltar"]'); esp(200); assert '120 kcal' in pn(); pg.keyboard.press('Escape'); esp()
    # meus produtos: editar muda o que é reconhecido; apagar
    if pg.locator('.painel').count(): pg.click('.sheet-x'); esp()
    pg.click('[data-acao="produtos"]'); assert pg.locator('[data-acao="produto-editar"]').count() == 2; esp(); pg.screenshot(path=f'{OUT}/pd-lista.png'); pg.locator('[data-acao="produto-editar"]').first.click(); pg.fill('.painel [name=kcal]', '80'); pg.click('#form-produto .prim'); esp(); assert '80 kcal em 22' in pn(), pn()
    pg.locator('[data-acao="produto-editar"]').first.click(); pg.click('[data-acao="produto-apagar"]'); esp(); assert len(perfil()['produtos']) == 1
    assert pg.evaluate("document.querySelector('.painel').scrollWidth <= document.querySelector('.painel').clientWidth + 1")
    b.close()
srv.terminate(); assert not erros, erros
print('OK: produtos e busca na internet')
