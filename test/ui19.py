# Google ao lado no PC: a janelinha do Pace fica por cima e o Google abre encostado, com o bloqueio de pop-up ligado. Rodar com: xvfb-run -a -s "-screen 0 1600x900x24" python3 test/ui19.py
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
    b = p.chromium.launch(headless=False, args=['--window-size=1500,880'], ignore_default_args=['--disable-popup-blocking'])
    def abre(db, w=390, esq='dark', agora='2027-01-10T03:35:00Z'):
        ctx = b.new_context(no_viewport=True, color_scheme=esq)
        ctx.grant_permissions(['clipboard-read', 'clipboard-write']); ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB)); ctx.route('https://www.google.com/**', lambda r: r.fulfill(status=200, content_type='text/html', body='<title>g</title>google')); ctx.route('**openfoodfacts.org/**', off); ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'ativo': True, 'admin': True, 'alunos': []})))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.clock.set_fixed_time(agora); pg.add_init_script('window.__DB = ' + json.dumps(db)); pg.goto('http://localhost:8787/'); pg.wait_for_timeout(900); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300)
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), 'tela vaza'; return pg
    pg = abre({**base, 'corrida_refeicoes': []}, 1500, agora='2027-01-10T16:00:00Z'); esp = lambda n=500: pg.wait_for_timeout(n); assert pg.evaluate('innerWidth') >= 1100
    J = lambda: next((x for x in pg.context.pages if x is not pg and 'google' not in x.url), None); goo = lambda: [x for x in pg.context.pages if 'google.com' in x.url]; refe = lambda: pg.evaluate('window.__DB.corrida_refeicoes'); prods = lambda: pg.evaluate('window.__DB.corrida_perfil[0].prato.produtos || []'); msg = lambda: j.inner_text('[data-m]')
    pg.fill('#form-kcal [name=nome]', 'whey xablau'); pg.click('[data-acao="google-kcal"]'); esp(1200); j = J(); assert j, [x.url for x in pg.context.pages]; j.on('pageerror', lambda e: erros.append(str(e))); print('1o clique:', len(goo()), msg())
    j.click('[data-g]'); esp(1200); assert len(goo()) == 1 and 'whey' in goo()[0].url, msg(); print('janelinha', j.evaluate('[screenX, screenY, outerWidth, outerHeight]'), 'google', goo()[0].evaluate('[screenX, screenY, outerWidth, outerHeight]'))
    # digita na janelinha: as duas continuam abertas; com porção vira produto e entra no dia
    j.fill('[name=kcal]', '120'); j.fill('[name=porcao]', '30'); j.fill('[name=p]', '10'); assert len(goo()) == 1; j.screenshot(path=f'{OUT}/j-1.png'); j.click('[data-l]'); esp(700); print(msg())
    assert prods()[0]['p'] == 10 and refe()[0]['kcal'] == 120 and refe()[0]['itens'][0]['p'] == 10 and j.input_value('[name=nome]') == '' and len(goo()) == 1
    # o próximo produto sai da própria janelinha, reaproveitando a do Google
    j.fill('[name=nome]', 'bala xunfa'); j.press('[name=nome]', 'Enter'); esp(900); assert len(goo()) == 1 and 'xunfa' in goo()[0].url, [x.url for x in goo()]
    j.click('[data-l]'); esp(200); assert 'Digite as calorias' in msg(); j.fill('[name=kcal]', '20'); j.click('[data-l]'); esp(700); assert refe()[-1]['kcal'] == 20 and len(prods()) == 1; j.fill('[name=nome]', 'erro'); j.fill('[name=kcal]', '900'); j.fill('[name=porcao]', '10'); j.click('[data-l]'); esp(200); assert 'não é possível' in msg() and j.is_enabled('[data-l]')
    # texto copiado, com quebras de linha
    j.evaluate("""() => { const d = new DataTransfer(); d.setData('text/plain', 'Porção 30 g\\nCalorias\\n137\\nProteínas\\n2,1 g'); document.querySelector('[name=cola]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }"""); assert [j.input_value(f'[name={k}]') for k in ('kcal', 'porcao', 'p')] == ['137', '30', '2,1']
    j.close(); esp(); assert J() is None
    # a partir de um alimento não reconhecido: usa na conferência e a janelinha fecha
    pg.fill('#prato-texto', '2 zzzufa'); pg.click('[data-acao="prato-ler"]'); esp(900); pg.locator('[data-acao="pr-google"]').first.click(); esp(1200); j = J(); assert j.input_value('[name=nome]') == 'zzzufa'; j.fill('[name=kcal]', '50'); j.fill('[name=p]', '3'); j.click('[data-l]'); esp(700)
    assert J() is None and pg.input_value('[data-pr-k="0,0"]') == '100' and 'Não reconheci' not in pg.inner_text('.painel'); pg.click('[data-acao="pr-salvar"]'); esp(); assert refe()[-1]['itens'][0]['p'] == 6
    b.close()
srv.terminate(); assert not erros, erros
print('OK: Google ao lado')
