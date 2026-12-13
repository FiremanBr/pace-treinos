import json, subprocess, time, sys, pathlib
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent
STUB = (RAIZ / 'test' / 'stub-supabase.js').read_text()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8768', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
recebido = {}
def api(route):
    ct = route.request.headers.get('content-type', '')
    if 'multipart' in ct:
        recebido['multipart'] = ct; recebido['tamanho'] = len(route.request.post_data_buffer or b'')
        body = {'ok': True, 'criadas': 1, 'repetidas': 0, 'erros': [], 'novas': 1}
    else:
        body = {'ok': True, 'resultado': {}, 'novas': 0}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body), headers={'Access-Control-Allow-Origin': '*'})
erros = []
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB))
    ctx.route('**/functions/v1/**', api)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)))
    pg.add_init_script('window.__CONECTADO = true')
    pg.goto('http://localhost:8768/'); pg.wait_for_timeout(700)
    pg.click('[data-aba="feedbacks"]'); pg.wait_for_timeout(300)
    pg.screenshot(path='/tmp/shots2/8-feedbacks-envio.png')
    pg.set_input_files('input[data-upload-icu]', ['/tmp/corrida_teste.fit'])
    pg.wait_for_timeout(1200)
    print('toast:', pg.inner_text('#toast'), '| enviado:', recebido)
    b.close()
srv.terminate()
print('ERROS:', erros or 'nenhum')
