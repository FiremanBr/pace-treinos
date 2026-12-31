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
NM = pathlib.Path(os.environ.get('TESS', '/home/claude/npmt/node_modules')); import base64, re
def cdn(r):
    m = re.match(r'https://cdn\.jsdelivr\.net/npm/((?:@[^/]+/)?[^@/]+)@[^/]+/(.*)', r.request.url)
    if 'tesseract' not in r.request.url: return r.fulfill(status=200, content_type='application/javascript', body=STUB)
    a = NM / m[1] / m[2]; r.fulfill(status=200, body=a.read_bytes(), content_type='application/javascript' if a.suffix == '.js' else 'application/octet-stream', headers={'access-control-allow-origin': '*'})
ROT = """<body style="margin:0;font:14px Arial;background:#fff;width:380px"><div style="border:2px solid #000;margin:8px;padding:6px"><b>INFORMAÇÃO NUTRICIONAL</b><br>Porções por embalagem: 5<br>Porção: 30 g (3 unidades)<table style="width:100%;border-collapse:collapse" border=1><tr><td><td>100 g<td>30 g<td>%VD*<tr><td>Valor energético (kcal)<td>456<td>137<td>7<tr><td>Carboidratos (g)<td>60<td>18<td>6<tr><td>Açúcares totais (g)<td>30<td>9<td><tr><td>Proteínas (g)<td>7<td>2,1<td>4<tr><td>Gorduras totais (g)<td>21<td>6,3<td>10<tr><td>Gorduras saturadas (g)<td>10<td>3<td>15<tr><td>Sódio (mg)<td>200<td>60<td>3</table></div>"""
with sync_playwright() as p:
    b = p.chromium.launch(headless=False, args=['--window-size=1500,880'], ignore_default_args=['--disable-popup-blocking'])
    def abre(db, w=390, esq='dark', agora='2027-01-10T03:35:00Z'):
        ctx = b.new_context(no_viewport=True, color_scheme=esq)
        ctx.grant_permissions(['clipboard-read', 'clipboard-write']); ctx.route('https://cdn.jsdelivr.net/**', cdn); ctx.route('https://www.google.com/**', lambda r: r.fulfill(status=200, content_type='text/html', body='<title>g</title>google')); ctx.route('**openfoodfacts.org/**', off); ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'ativo': True, 'admin': True, 'alunos': []})))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.clock.set_fixed_time(agora); pg.add_init_script("localStorage.setItem('pace-prato-mais', '1')"); pg.add_init_script('window.__DB = ' + json.dumps(db)); pg.goto('http://localhost:8787/'); pg.wait_for_timeout(900); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300)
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
    # print colado na janelinha
    c = b.new_context(viewport={'width': 396, 'height': 260}); q = c.new_page(); q.set_content(ROT); im = q.screenshot(); c.close()
    j.evaluate("""s => { const d = new DataTransfer(), u = Uint8Array.from(atob(s), c => c.charCodeAt(0)); d.items.add(new File([u], 'p.png', { type: 'image/png' })); document.querySelector('[name=cola]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }""", base64.b64encode(im).decode())
    j.wait_for_function("/^(Li|Não) /.test(document.querySelector('[data-m]').textContent)", timeout=90000); assert [j.input_value(f'[name={k}]') for k in ('kcal', 'porcao', 'p', 'c', 'gord')] == ['137', '30', '2,1', '18', '6,3'], msg(); j.screenshot(path=f'{OUT}/j-2.png')
    j.close(); esp(); assert J() is None
    # sem nome, a janelinha abre pronta para digitar; Enter abre o Google
    pg.fill('#form-kcal [name=nome]', ''); pg.click('[data-acao="google-kcal"]'); esp(900); j = J(); assert 'aperte Enter' in msg(); j.fill('[name=nome]', 'pingo xis'); j.press('[name=nome]', 'Enter'); esp(900); assert 'pingo' in goo()[-1].url; j.close(); esp()
    # a partir de um alimento não reconhecido: usa na conferência e a janelinha fecha
    pg.fill('#prato-texto', '2 zzzufa'); pg.click('[data-acao="prato-ler"]'); esp(900); pg.locator('[data-acao="pr-google"]').first.click(); esp(1200); j = J(); assert j.input_value('[name=nome]') == 'zzzufa'; j.fill('[name=kcal]', '50'); j.fill('[name=p]', '3'); j.click('[data-l]'); esp(700)
    assert J() is None and pg.input_value('[data-pr-k="0,0"]') == '100' and 'Não reconheci' not in pg.inner_text('.painel'); pg.click('[data-acao="pr-salvar"]'); esp(); assert refe()[-1]['itens'][0]['p'] == 6
    b.close()
srv.terminate(); assert not erros, erros
print('OK: Google ao lado')
