# Relatório do mês: cartão nos Feedbacks, tela, troca de mês e link da notificação. Uso: python3 test/ui9.py [dados.json]
import json, subprocess, time, sys, pathlib
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent
STUB = (RAIZ / 'test/stub-supabase.js').read_text()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8775', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
if len(sys.argv) > 1 and sys.argv[1] != "-v": j = json.load(open(sys.argv[1]))
else:
    at = [{'id': f'{m}{d}', 'data': f'2026-{m}-{d:02d}', 'nome': 'Leve', 'distancia_m': 6000, 'tempo_mov_s': 2400, 'pace_s_km': p, 'fc_media': 145,
           'intervalos': [{'dist_m': 1000, 'pace_s_km': p, 'fc_media': 145}] * 6, 'fb': {'nota': 90, 'pontos': [], 'detalhes': {'v': 10, 'tipo_inferido': 'leve'}}} for m, p in ((12, 380), (11, 400)) for d in (24, 14, 3)]
    j = {'at': at, 'tr': [], 'pf': {'vdot': 41.6, 'fc_z2_max': 150, 'meta_dist_m': 5000, 'meta_tempo_s': 1319}}
db = {'corrida_perfil': [{'user_id': 'u1', 'nome': 'Teste', 'semana_tipo': {}, 'envio_auto': True, 'intervals_athlete_id': 'i1', 'limiar_auto': False, **j['pf']}], 'corrida_treinos': j['tr'], 'corrida_atividades': j['at'],
      'corrida_carga': [], 'corrida_status': [], 'corrida_zonas': [], 'corrida_bemestar': [], 'corrida_checkin': []}
erros = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, vp, esq in (('cel', {'width': 390, 'height': 844}, 'dark'), ('cel-claro', {'width': 360, 'height': 740}, 'light'), ('pc', {'width': 1280, 'height': 900}, 'dark')):
        ctx = b.new_context(viewport=vp, device_scale_factor=1.5, color_scheme=esq)
        ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB))
        ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body='{"ok":true}'))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.clock.set_fixed_time('2026-12-27T18:00:00Z'); pg.add_init_script('window.__DB = ' + json.dumps(db))
        pg.goto('http://localhost:8775/'); pg.wait_for_timeout(900)
        pg.click('[data-aba="feedbacks"]'); pg.wait_for_timeout(200); pg.screenshot(path=f'/tmp/mes-{nome}-lista.png')
        pg.click('[data-mes="2026-12"]'); pg.wait_for_timeout(400)
        if '-v' in sys.argv: print(pg.inner_text('.rel-mes'))
        assert 'Dezembro de 2026' in pg.inner_text('.rel-mes') and 'Previsto hoje' in pg.inner_text('.rel-mes')
        assert pg.evaluate("(() => { const e = document.querySelector('.sheet .painel'); return e.scrollWidth <= e.clientWidth + 1; })()")
        if pg.locator('.rel-mes [data-mes="2026-11"]').count():
            pg.click('.rel-mes [data-mes="2026-11"]'); pg.wait_for_timeout(200); assert 'Novembro de 2026' in pg.inner_text('.rel-mes') and 'Previsto hoje' not in pg.inner_text('.rel-mes')
        pg.goto('about:blank'); pg.goto('http://localhost:8775/#mes=2026-12'); pg.wait_for_timeout(1000)
        assert 'Dezembro de 2026' in pg.inner_text('.rel-mes')
        pg.wait_for_timeout(200); pg.screenshot(path=f'/tmp/mes-{nome}-topo.png')
        pg.add_style_tag(content='.sheet .painel{max-height:none!important}.sheet{position:absolute!important;height:auto!important}'); pg.locator('.sheet .painel').screenshot(path=f'/tmp/mes-{nome}.png'); ctx.close()
    b.close()
srv.terminate(); assert not erros, erros
print('OK: tela do relatório do mês')
