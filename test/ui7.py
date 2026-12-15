# Check-in de domingo, dados do relógio e limiar de lactato na interface
import json, subprocess, time, sys, pathlib, datetime
from playwright.sync_api import sync_playwright
WEB = pathlib.Path(__file__).resolve().parent.parent / 'docs'
STUB = (pathlib.Path(__file__).parent / 'stub-supabase.js').read_text()
OUT = pathlib.Path('/tmp/shots7'); OUT.mkdir(exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8773', '-d', str(WEB)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
hoje = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=-3))).date()
bem = [{'user_id': 'u1', 'data': str(hoje - datetime.timedelta(days=i)), 'fc_repouso': 57 if i <= 1 else 50, 'sono_s': int(7.1 * 3600), 'sono_nota': 78} for i in range(30, -1, -1)]
db = {'corrida_perfil': [{'user_id': 'u1', 'nome': 'José Luiz', 'vdot': 41.6, 'fc_teto_longo': 152, 'fc_z2_max': 150, 'semana_tipo': {'1': 'leve', '2': 'tiros', '4': 'limiar', '6': 'longo'}, 'intervals_athlete_id': 'i1', 'envio_auto': True}],
      'corrida_treinos': [], 'corrida_atividades': [], 'corrida_carga': [], 'corrida_status': [], 'corrida_zonas': [], 'corrida_bemestar': bem, 'corrida_checkin': []}
erros = []
def api(route):
    route.fulfill(status=200, content_type='application/json', body='{"ok":true,"resultado":{}}', headers={'Access-Control-Allow-Origin': '*'})
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB))
    ctx.route('**/functions/v1/**', api)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)))
    pg.add_init_script('window.__DB = ' + json.dumps(db))
    pg.goto('http://localhost:8773/'); pg.wait_for_timeout(800)
    pg.click('[data-acao="novo-bloco"]'); pg.wait_for_timeout(300)
    pg.click('#form-bloco button.prim'); pg.wait_for_timeout(800)
    pg.click('[data-aba="hoje"]'); pg.wait_for_timeout(400)
    card = pg.locator('.card', has_text='Check-in da semana')
    print('card check-in:', card.inner_text().replace('\n', ' | ')[:300])
    card.screenshot(path=str(OUT / '1-card.png'))
    pg.click('[data-acao="checkin"]'); pg.wait_for_timeout(300)
    pg.fill('#form-checkin input[name="cansaco"]', '7'); pg.dispatch_event('#form-checkin input[name="cansaco"]', 'input')
    pg.check('#form-checkin input[name="temdor"]'); pg.select_option('#form-checkin select[name="local"]', 'Joelho')
    pg.fill('#form-checkin input[name="dor"]', '5'); pg.dispatch_event('#form-checkin input[name="dor"]', 'input')
    pg.screenshot(path=str(OUT / '2-form.png'))
    pg.click('#form-checkin button.prim'); pg.wait_for_timeout(1200)
    print('toast:', pg.inner_text('#toast'))
    print('card depois:', pg.locator('.card', has_text='Check-in da semana').inner_text().replace('\n', ' | ')[:200])
    trs = pg.evaluate("window.__DB.corrida_treinos.filter(t=>t.ajuste&&/check-in/.test(t.ajuste)).map(t=>t.data+' '+t.titulo)")
    print('treinos ajustados pelo check-in:', trs[:5])
    assert any('no lugar dos tiros' in t for t in trs)
    # limiar à mão
    pg.click('[data-acao="limiar"]'); pg.wait_for_timeout(300)
    pg.fill('#form-conferir input[name="fc"]', '170'); pg.dispatch_event('#form-conferir input[name="fc"]', 'input')
    pg.fill('#form-conferir input[name="pace"]', '5:00')
    print('alvo:', pg.inner_text('#lt-alvo'))
    pg.screenshot(path=str(OUT / '3-limiar.png'))
    pg.click('#form-conferir button.prim'); pg.wait_for_timeout(1000)
    pf = pg.evaluate('window.__DB.corrida_perfil[0]')
    print('perfil:', {k: pf.get(k) for k in ['limiar_fc', 'limiar_pace_s', 'fc_z2_max', 'fc_teto_longo']})
    assert pf['fc_z2_max'] == 151 and pf['limiar_pace_s'] == 300
    pg.locator('.card', has_text='Dados do Garmin').screenshot(path=str(OUT / '4-garmin.png'))
    b.close()
srv.terminate()
print('ERROS:', erros or 'nenhum')
