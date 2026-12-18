import json, subprocess, sys, time, pathlib, shutil
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent; DOCS = RAIZ / 'docs'; IMGS = sorted(pathlib.Path('/tmp/limiar-prints').glob('*.jpg'))
NM = pathlib.Path('/tmp/ocr/node_modules')
shutil.copy(RAIZ / 'test' / 'leitor-test.html', DOCS / '_leitor-test.html')
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8766', '-d', str(DOCS)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
MAPA = {'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/': NM / 'tesseract.js/dist',
  'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/': NM / 'tesseract.js-core',
  'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int/': NM / '@tesseract.js-data/por/4.0.0_best_int'}
def rota(route):
    u = route.request.url
    for pre, pasta in MAPA.items():
        if u.startswith(pre):
            arq = pasta / u[len(pre):].split('?')[0]
            if arq.exists():
                ct = 'application/javascript' if arq.suffix == '.js' else 'application/wasm' if arq.suffix == '.wasm' else 'application/octet-stream'
                return route.fulfill(status=200, body=arq.read_bytes(), content_type=ct, headers={'Access-Control-Allow-Origin': '*'})
    print('SEM ROTA', u); route.abort()
try:
  with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(); ctx.route('https://cdn.jsdelivr.net/**', rota)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: print('PAGEERROR', e))
    pg.on('console', lambda m: print('LOG', m.text) if m.text.startswith('OCR') else None)
    for img in IMGS:
        pg.goto('http://localhost:8766/_leitor-test.html?tipo=limiar')
        t0 = time.time(); pg.set_input_files('#f', str(img))
        pg.wait_for_function('window.__res', timeout=180000)
        print(img.name, round(time.time() - t0, 1), 's', json.dumps(pg.evaluate('window.__res'), ensure_ascii=False))
    b.close()
finally:
  srv.terminate(); (DOCS / '_leitor-test.html').unlink()
