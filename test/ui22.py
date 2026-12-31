# Lançar no dia anterior depois da meia-noite: soma no dia, aparece no histórico e o aviso diz onde ficou.
import json, subprocess, time, sys, pathlib, os
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent; OUT = os.environ.get('OUT', '/tmp'); STUB = (RAIZ / 'test/stub-supabase.js').read_text()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8787', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
M = lambda d, h, r, k: {'id': f'm{d}{r}', 'user_id': 'u1', 'data': d, 'refeicao': r, 'comido_em': f'{d}T{h}:00-03:00', 'itens': [{'id': '3', 'nome': 'Arroz branco', 'g': 700, 'kcal': k, 'p': 20, 'c': 100, 'gord': 10}], 'kcal': k}
db = {'corrida_perfil': [{'user_id': 'u1', 'nome': 'Teste', 'vdot': 41.6, 'semana_tipo': {}, 'intervals_athlete_id': 'i1', 'prato': {'nasc': '1976-10-27', 'peso': 87, 'sexo': 'm', 'altura': 177, 'rotina': 'sentado', 'objetivo': 'moderado', 'jejum': 16}}],
      **{f'corrida_{k}': [] for k in ('treinos', 'atividades', 'carga', 'status', 'zonas', 'bemestar', 'checkin', 'forca')}, 'corrida_refeicoes': [M('2027-01-08', '12:30', 'almoco', 900), M('2027-01-09', '13:05', 'almoco', 600)]}
erros = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 390, 'height': 844}, color_scheme='dark')
        ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB)); ctx.route('**openfoodfacts.org/**', lambda r: r.abort()); ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'ativo': True, 'admin': True, 'alunos': []})))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.clock.set_fixed_time('2027-01-10T03:57:00Z'); pg.add_init_script('window.__DB = ' + json.dumps(db)); pg.goto('http://localhost:8787/'); pg.wait_for_timeout(900)
        pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300); pg.locator('[aria-label="Dia anterior"]').click(); pg.wait_for_timeout(300)
        pg.fill('#prato-texto', 'bombom charge'); pg.click('[data-acao="prato-ler"]'); pg.wait_for_timeout(300); pg.click('[data-acao="pr-salvar"]'); pg.wait_for_timeout(500)
        aviso = pg.inner_text('#toast'); assert 'Salvo em ' in aviso and 'ontem' in aviso and '99 kcal' in aviso, aviso
        assert '699 kcal' in pg.inner_text('.prato-comido'), pg.inner_text('.prato-comido')
        pg.click('.hist summary >> nth=0'); h = pg.inner_text('.hist'); assert 'Ontem' in h and 'Bombom Charge' in h and '699' in h, h
        pg.locator('.hist').scroll_into_view_if_needed(); pg.screenshot(path=f'{OUT}/hist-ontem.png')
        pg.click('.outro-dia button'); pg.wait_for_timeout(300); h = pg.inner_text('.hist'); assert 'Bombom Charge' in h and 'Hoje' not in h, h
        assert not erros, erros; print('OK', aviso)
finally: srv.kill()
