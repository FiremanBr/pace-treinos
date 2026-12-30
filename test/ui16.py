# Sugestões ao digitar, trocar alimento e internet automática quando a tabela não tem.
import json, subprocess, time, sys, pathlib, os
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent; OUT = os.environ.get('OUT', '/tmp'); STUB = (RAIZ / 'test/stub-supabase.js').read_text()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8785', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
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
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.clock.set_fixed_time(agora); pg.add_init_script('window.__DB = ' + json.dumps(db)); pg.goto('http://localhost:8785/'); pg.wait_for_timeout(900); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300)
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), 'tela vaza'; return pg
    pg = abre(base, agora='2027-01-10T16:00:00Z'); esp = lambda n=500: pg.wait_for_timeout(n); toast = lambda: pg.inner_text('#toast'); perfil = lambda: pg.evaluate('window.__DB.corrida_perfil[0].prato')
    def dita(t): pg.fill('#prato-texto', t); pg.click('[data-acao="prato-ler"]'); esp(300)
    pn = lambda: pg.inner_text('.painel')
    # digitando "banana" aparecem os tipos; tocar completa
    c = '#prato-texto'; pg.click(c); pg.keyboard.type('15 gramas de aveia e 2 banana'); t = pg.inner_text('#prato-sug'); assert all(x in t for x in ('Banana prata', 'Banana caturra', 'Banana ouro', 'Banana da terra')), t; pg.locator('.o2').screenshot(path=f'{OUT}/sg-1.png')
    pg.click('#prato-sug button:has-text("caturra")'); assert pg.input_value(c) == '15 gramas de aveia e 2 banana caturra nanica' and pg.inner_text('#prato-sug') == ''
    pg.keyboard.type(', mel'); assert 'Mel' in pg.inner_text('#prato-sug'); pg.click('[data-acao="prato-ler"]'); esp(); assert 'caturra (nanica)' in pn() and pg.input_value('[data-pr-g="0,1"]') == '2' and '= 172 g' in pn() and 'Não reconheci' not in pn(), pn()
    # trocar mantém o número de unidades; com peso dito, mantém o peso
    pg.locator('[data-acao="pr-trocar"]').nth(1).click(); assert 'Banana prata' in pg.inner_text('[data-troca="0,1"]'); pg.screenshot(path=f'{OUT}/sg-2.png'); pg.click('[data-troca="0,1"] button:has-text("prata")'); assert pg.input_value('[data-pr-g="0,1"]') == '2' and '= 150 g' in pn()
    pg.select_option('[data-pr-un="0,1"]', 'g'); pg.fill('[data-pr-g="0,1"]', '90'); pg.locator('[data-acao="pr-trocar"]').nth(1).click(); pg.click('[data-troca="0,1"] button:has-text("caturra")'); assert pg.input_value('[data-pr-g="0,1"]') == '90'
    pg.locator('[data-acao="pr-trocar"]').nth(1).click(); pg.fill('[data-pr-busca="0,t1"]', 'laran'); assert not pedidos; pg.click('[data-troca="0,1"] button:has-text("Laranja") >> nth=0'); assert 'Laranja' in pn() and 'caturra' not in pn()
    # campo de acrescentar: sem nada na tabela, procura sozinho depois da pausa, uma vez só
    pg.fill('[data-pr-busca="0,n"]', 'barra nutr'); pg.fill('[data-pr-busca="0,n"]', 'barra nutry'); esp(1500); assert len(pedidos) == 1 and '78 kcal' in pg.inner_text('.pr-add'), pedidos
    pg.fill('[data-pr-busca="0,n"]', 'mel'); esp(1200); pg.fill('[data-pr-busca="0,n"]', 'barra nutry'); esp(1300); assert len(pedidos) == 1 and '78 kcal' in pg.inner_text('.pr-add')
    pg.click('[data-acao="pr-salvar"]'); esp(); it = [x for r in pg.evaluate('window.__DB.corrida_refeicoes') for x in r['itens']]; assert not any('vezes' in x or 'padrao' in x for x in it)
    # termo ditado que não existe na tabela: já abre procurando
    dita('uma barrissima nutry'); esp(900); assert 'Não reconheci' in pn() and '78 kcal' in pn(), pn(); pg.screenshot(path=f'{OUT}/sg-3.png'); pg.click('[data-acao="pr-web-usar"]'); pg.fill('.painel [name=nome]', 'Barrissima'); pg.click('#form-produto .prim'); esp(); assert 'Não reconheci' not in pn() and '78 kcal' in pn(); pg.click('[data-acao="pr-trocar"]'); assert 'Barrissima' in pg.inner_text('[data-troca="0,0"]')
    b.close()
srv.terminate(); assert not erros, erros
print('OK: sugestões, trocar e internet automática')
