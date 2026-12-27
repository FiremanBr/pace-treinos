# Confirmação ao desligar o envio automático, e quadro da semana: treino de sábado feito no domingo marca o domingo, e o sábado fica sem a marca
import json, subprocess, time, sys, pathlib
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent
STUB = (RAIZ / 'test/stub-supabase.js').read_text()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8774', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
est = [{'secao': 'Corrida', 'reps': 1, 'passos': [{'zona': 'E', 'min': 356, 'max': 391, 'dist_m': 11000}]}]
db = {'corrida_perfil': [{'user_id': 'u1', 'nome': 'Teste', 'vdot': 41.6, 'fc_teto_longo': 150, 'fc_z2_max': 150, 'semana_tipo': {'1': 'leve', '6': 'longo'}, 'envio_auto': True, 'intervals_athlete_id': 'i1'}],
      'corrida_treinos': [{'id': 'q', 'data': '2026-12-24', 'tipo': 'limiar', 'titulo': 'Limiar', 'status': 'realizado', 'estrutura': est, 'bloco': 1, 'semana': 2},
                          {'id': 'l', 'data': '2026-12-26', 'tipo': 'longo', 'titulo': 'Longo 11 km', 'status': 'realizado', 'estrutura': est, 'distancia_m': 11000, 'bloco': 1, 'semana': 2}],
      'corrida_atividades': [{'id': 'a1', 'user_id': 'u1', 'treino_id': 'l', 'data': '2026-12-27', 'nome': 'Longo 11 km', 'distancia_m': 11000, 'tempo_mov_s': 4389, 'pace_s_km': 399, 'fc_media': 142, 'intervalos': [{'dist_m': 1000, 'tempo_s': x, 'pace_s_km': x, 'fc_media': 145} for x in (361, 363, 363, 383, 378, 397, 400, 417, 439, 458, 441)], 'fb': {'id': 'f1', 'nota': 84, 'resumo': 'ok', 'pontos': [], 'detalhes': {'v': 9}}}],
      'corrida_carga': [], 'corrida_status': [], 'corrida_zonas': [], 'corrida_bemestar': [], 'corrida_checkin': []}
erros = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB))
    ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body='{"ok":true}'))
    pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)))
    pg.clock.set_fixed_time('2026-12-27T18:00:00Z')
    pg.add_init_script('window.__DB = ' + json.dumps(db))
    pg.goto('http://localhost:8774/'); pg.wait_for_timeout(1000)
    dia = lambda d: pg.locator(f'.semana [data-dia="{d}"]').get_attribute('class').split()
    print('qui', dia('2026-12-24'), '| sáb', dia('2026-12-26'), '| dom', dia('2026-12-27'))
    assert 'feito' in dia('2026-12-24') and 'feito' not in dia('2026-12-26')
    assert 'feito' in dia('2026-12-27') and 't-longo' in dia('2026-12-27')
    pg.locator('.semana').screenshot(path='/tmp/semana.png')
    # conferência volta a volta na tela da corrida
    pg.click('[data-aba="feedbacks"]'); pg.wait_for_timeout(300); pg.click('[data-atividade="a1"]'); pg.wait_for_timeout(400)
    pg.click('details.conferencia summary'); assert pg.locator('details.conferencia tbody tr').count() == 11
    print(pg.locator('details.conferencia tbody tr').nth(5).inner_text().replace('\t', ' | '))
    pg.locator('details.conferencia').scroll_into_view_if_needed(); pg.screenshot(path='/tmp/conf.png')
    pg.keyboard.press('Escape'); pg.reload(); pg.wait_for_timeout(1000)
    pg.click('[data-aba="plano"]'); pg.wait_for_timeout(300)
    txt = pg.locator('[data-treino="l"]').inner_text(); print(txt.replace('\n', ' | ')); assert 'dom 27' in txt.lower()
    # desligar o envio automático pede confirmação; ligar, não
    pg.click('[data-aba="perfil"]'); pg.wait_for_timeout(300)
    auto = lambda: pg.evaluate('window.__DB.corrida_perfil[0].envio_auto')
    avisos = []; resposta = {'ok': False}
    pg.on('dialog', lambda d: (avisos.append(d.message), d.accept() if resposta['ok'] else d.dismiss()))
    chave = lambda: pg.evaluate("document.getElementById('envio_auto').click()") or pg.wait_for_timeout(400)
    chave(); assert auto() is True and pg.is_checked('#envio_auto') and len(avisos) == 1
    resposta['ok'] = True
    chave(); assert auto() is False and len(avisos) == 2
    chave(); assert auto() is True and len(avisos) == 2
    print('aviso:', avisos[0])
    b.close()
srv.terminate()
assert not erros, erros
print('OK: quadro da semana')
