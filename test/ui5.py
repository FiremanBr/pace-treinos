# Análise completa + notificações: celular e PC, com dados reais exportados em /tmp/sim/db_ui.json
import json, subprocess, time, sys, pathlib
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent
STUB = (RAIZ / 'test' / 'stub-supabase.js').read_text()
db = json.load(open('/tmp/sim/db_ui.json'))
OUT = pathlib.Path('/tmp/shots5'); OUT.mkdir(exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8771', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
erros = []
ult = db['corrida_atividades'][0]['id']
with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, vp in [('cel', {'width': 390, 'height': 844}), ('pc', {'width': 1280, 'height': 900})]:
        ctx = b.new_context(viewport=vp, device_scale_factor=1)
        ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB))
        ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body='{"ok":true,"enviados":1}'))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(f'{nome}: {e}'))
        pg.add_init_script('window.__DB = ' + json.dumps(db))
        pg.goto('http://localhost:8771/'); pg.wait_for_timeout(900)
        pg.screenshot(path=str(OUT / f'{nome}-hoje.png'), full_page=True)
        assert pg.locator('.card-analise .analise section').count() >= 5, 'análise na tela inicial'
        assert pg.locator('.card-analise .nova').count() == 1
        pg.click('.card-analise [data-atividade]'); pg.wait_for_timeout(400)
        assert pg.locator('#sheet .analise section').count() >= 5, 'análise no detalhe'
        pg.screenshot(path=str(OUT / f'{nome}-detalhe.png'))
        pg.click('#sheet', position={'x': 5, 'y': 5}); pg.wait_for_timeout(200)
        pg.click('[data-aba="perfil"]'); pg.wait_for_timeout(800)
        txt = pg.locator('#push-estado').inner_text()
        print(nome, 'notificações:', txt.replace('\n', ' | ')[:160])
        pg.screenshot(path=str(OUT / f'{nome}-perfil.png'), full_page=True)
        # link da notificação abre a corrida
        pg.goto(f'http://localhost:8771/#atividade={ult}'); pg.wait_for_timeout(900)
        assert not pg.locator('#sheet').is_hidden(), 'deep link abre a corrida'
        print(nome, 'link da notificação ok; visto marcado:', pg.evaluate("window.__DB.corrida_atividades[0].fb.visto_em != null"))
        ctx.close()
    b.close()
srv.terminate()
print('ERROS:', erros or 'nenhum')
