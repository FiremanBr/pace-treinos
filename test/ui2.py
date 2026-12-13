import json, subprocess, time, sys, pathlib
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent
WEB = RAIZ / 'docs'
STUB = (RAIZ / 'test' / 'stub-supabase.js').read_text()
NM = pathlib.Path('/tmp/ocr/node_modules')
OUT = pathlib.Path('/tmp/shots2'); OUT.mkdir(exist_ok=True)
MAPA = {
  'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/': NM / 'tesseract.js/dist',
  'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/': NM / 'tesseract.js-core',
  'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int/': NM / '@tesseract.js-data/por/4.0.0_best_int',
}
def cdn(route):
    u = route.request.url
    if 'supabase-js' in u:
        return route.fulfill(status=200, content_type='application/javascript', body=STUB)
    for pre, pasta in MAPA.items():
        if u.startswith(pre):
            arq = pasta / u[len(pre):].split('?')[0]
            ct = 'application/javascript' if arq.suffix == '.js' else 'application/wasm' if arq.suffix == '.wasm' else 'application/octet-stream'
            return route.fulfill(status=200, body=arq.read_bytes(), content_type=ct, headers={'Access-Control-Allow-Origin': '*'})
    route.abort()
def api(route):
    b = json.loads(route.request.post_data or '{}')
    res = {'ok': True, 'resultado': {i: 'ok' for i in b.get('ids', [])}, 'novas': 0, 'enviados': 0}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(res), headers={'Access-Control-Allow-Origin': '*'})
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8767', '-d', str(WEB)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
erros = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    ctx.route('https://cdn.jsdelivr.net/**', cdn)
    ctx.route('**/functions/v1/**', api)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: erros.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and erros.append(m.text))
    pg.add_init_script('window.__CONECTADO = true')
    pg.goto('http://localhost:8767/'); pg.wait_for_timeout(700)
    pg.click('[data-acao="novo-bloco"]'); pg.wait_for_timeout(300)
    pg.click('#form-bloco button.prim'); pg.wait_for_timeout(800)
    pg.click('[data-aba="hoje"]'); pg.wait_for_timeout(300)
    # print do foco de carga
    pg.set_input_files('input[data-print="foco"]', '/mnt/user-data/uploads/5e05cc69-image.jpg')
    pg.wait_for_selector('#form-conferir', timeout=90000); pg.wait_for_timeout(200)
    pg.screenshot(path=str(OUT / '1-conferir-foco.png'))
    pg.click('#form-conferir button.prim'); pg.wait_for_timeout(1200)
    print('toast:', pg.inner_text('#toast'))
    # status
    pg.set_input_files('input[data-print="status"]', '/mnt/user-data/uploads/31b72c60-image.jpg')
    pg.wait_for_selector('#form-conferir', timeout=90000); pg.wait_for_timeout(200)
    pg.screenshot(path=str(OUT / '2-conferir-status.png'))
    pg.click('#form-conferir button.prim'); pg.wait_for_timeout(1000)
    # zonas
    pg.set_input_files('input[data-print="zonas"]', '/mnt/user-data/uploads/3dad0d5a-image.jpg')
    pg.wait_for_selector('#form-conferir', timeout=90000); pg.wait_for_timeout(200)
    pg.screenshot(path=str(OUT / '3-conferir-zonas.png'))
    pg.click('#form-conferir button.prim'); pg.wait_for_timeout(1000)
    pg.screenshot(path=str(OUT / '4-hoje.png'), full_page=True)
    pg.click('[data-aba="plano"]'); pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / '5-plano.png'), full_page=True)
    pg.click('.item[data-treino]:nth-of-type(5)'); pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / '6-sabado.png'))
    pg.click('#sheet', position={'x': 10, 'y': 10}); pg.wait_for_timeout(200)
    pg.click('[data-aba="perfil"]'); pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / '7-perfil.png'), full_page=True)
    db = json.loads(pg.evaluate('JSON.stringify(window.__DB)'))
    for t in db['corrida_treinos'][:4]: print(t['data'], t['titulo'], '|', t.get('ajuste'))
    print('carga:', {k: db['corrida_carga'][0].get(k) for k in ['anaerobico','aerobico_alto','aerobico_baixo','ab_min','ab_max','status_texto']})
    print('status:', db['corrida_status'][0]['status'], db['corrida_status'][0]['vo2max'], '| zonas:', len(db['corrida_zonas'][0]['zonas']), '| perfil zonas:', db['corrida_perfil'][0].get('zonas_fc', [])[1:2])
    b.close()
srv.terminate()
print('ERROS:', erros or 'nenhum')
