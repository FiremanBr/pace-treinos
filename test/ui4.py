import json, subprocess, time, sys, pathlib
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent
STUB = (RAIZ / 'test' / 'stub-supabase.js').read_text()
at = json.load(open('/tmp/at.json'))
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8769', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
db = {'corrida_perfil': [{'user_id': 'u1', 'nome': 'José Luiz', 'vdot': 41.6, 'fc_teto_longo': 152, 'fc_z2_max': 154, 'semana_tipo': {'1': 'leve'}, 'intervals_athlete_id': 'i1', 'envio_auto': True}],
      'corrida_treinos': [], 'corrida_atividades': [at], 'corrida_carga': [], 'corrida_status': [], 'corrida_zonas': []}
erros = []
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB))
    ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body='{"ok":true,"resultado":{}}'))
    pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)))
    pg.add_init_script('window.__DB = ' + json.dumps(db))
    pg.goto('http://localhost:8769/'); pg.wait_for_timeout(700)
    pg.click('[data-aba="feedbacks"]'); pg.wait_for_timeout(300)
    pg.click('.item[data-atividade]'); pg.wait_for_timeout(400)
    h = pg.evaluate("document.querySelector('#sheet .painel').scrollHeight")
    pg.set_viewport_size({'width': 390, 'height': h + 40}); pg.wait_for_timeout(300)
    pg.screenshot(path='/tmp/shots2/9-corrida.png', full_page=True)
    b.close()
srv.terminate()
print('ERROS:', erros or 'nenhum')
