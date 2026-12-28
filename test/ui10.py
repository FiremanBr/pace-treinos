# Calor e força: cartão do treino com alvo ajustado, troca de hora, aceite dos termos, sessão de força, dor e apagar.
import json, subprocess, time, sys, pathlib
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent
STUB = (RAIZ / 'test/stub-supabase.js').read_text()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8776', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
est = [{'secao': 'Aquecimento', 'reps': 1, 'passos': [{'zona': 'E', 'min': 356, 'max': 391, 'dist_m': 2000}]}, {'secao': 'Principal', 'reps': 4, 'passos': [{'zona': 'I', 'min': 269, 'max': 276, 'dist_m': 800}, {'zona': 'rec', 'min': 391, 'max': 481, 'tempo_s': 180}]}]
T = lambda id, data, tipo, tit, sem=1, **k: {'id': id, 'data': data, 'tipo': tipo, 'titulo': tit, 'status': 'enviado', 'estrutura': est, 'bloco': 1, 'semana': sem, 'distancia_m': 8000, 'intervals_event_id': 'e' + id, **k}
base = {'corrida_perfil': [{'user_id': 'u1', 'nome': 'Teste', 'vdot': 41.6, 'fc_teto_longo': 150, 'fc_z2_max': 150, 'semana_tipo': {}, 'envio_auto': True, 'intervals_athlete_id': 'i1', 'limiar_auto': False, 'clima_lat': -30.03, 'clima_lon': -51.22, 'clima_cidade': 'Porto Alegre', 'clima_auto': True, 'forca': {'ativo': True, 'inicio': '2027-01-10', 'dias': [0, 4]}}],
        'corrida_treinos': [T('a', '2027-01-12', 'tiros', '4 × 800 m (I)', calor={'pct': 4, 'seg': 8, 'temp': 33, 'ur': 55, 'hora': 17, 'forte': False, 'melhor': {'hora': 20, 'temp': 26}}), T('b', '2027-01-14', 'limiar', 'Limiar'), T('c', '2027-01-23', 'prova', 'Teste de 5 km', 4)],
        'corrida_atividades': [{'id': 'r', 'user_id': 'u1', 'treino_id': None, 'data': '2027-01-05', 'nome': 'Tiros', 'distancia_m': 7000, 'tempo_mov_s': 2500, 'pace_s_km': 357, 'fc_media': 150, 'extras': {'rpe': 5}, 'intervalos': [], 'fb': {'id': 'fr', 'nota': 72, 'resumo': 'ok', 'pontos': [], 'detalhes': {'v': 10, 'tipo_inferido': 'tiros', 'esforco': {'v': 1, 'nota': 9.1, 'nivel': 'muito_acima', 'provisorio': False, 'sinais': [{'nome': 'Quebra', 'pts': 1.5, 'texto': 'ritmo caiu 15 s/km no fim'}]}}}}], 'corrida_carga': [], 'corrida_status': [], 'corrida_zonas': [], 'corrida_bemestar': [], 'corrida_checkin': [], 'corrida_forca': []}
erros, chamadas, estado = [], [], {'aceito': False}
def api(r):
    b = r.request.post_data_json or {}; chamadas.append(b)
    if b.get('action') == 'clima_aceitar': estado['aceito'] = True
    resp = {'ok': True, 'ativo': True, 'admin': estado.get('admin', True)} if b.get('action') == 'acesso' else {'ok': True, 'alunos': [], 'aceito': estado['aceito'], 'previsao': estado['aceito'], 'erro': None}
    if str(b.get('action')).startswith('copia'): resp = {'ok': True, 'em': '2027-01-10T06:00:00Z', 'info': {'linhas': {'corrida_atividades': 23, 'corrida_treinos': 16, 'corrida_feedbacks': 23}}}
    r.fulfill(status=200, content_type='application/json', body=json.dumps(resp))
with sync_playwright() as p:
    b = p.chromium.launch()
    def abre(db, esq='dark', w=390):
        ctx = b.new_context(viewport={'width': w, 'height': 844 if w < 900 else 900}, device_scale_factor=1.5, color_scheme=esq)
        ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB)); ctx.route('**/functions/v1/**', api)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: d.accept())
        pg.clock.set_fixed_time('2027-01-10T15:00:00Z'); pg.add_init_script('window.__DB = ' + json.dumps(db)); pg.goto('http://localhost:8776/'); pg.wait_for_timeout(1000); return pg
    pg = abre(base)
    hoje = pg.inner_text('.tela-hoje'); 
    assert '+5 s/km' in hoje and '4:18–4:26/km' in hoje and '33 °C às 17h' in hoje and 'mais fresco do dia é às 20h, com 26 °C' in hoje and 'Aprender os movimentos' in hoje, hoje
    assert '💪' in pg.locator('[data-dia="2027-01-10"]').text_content()
    pg.screenshot(path='/tmp/c-hoje.png', full_page=True)
    pg.click('.entenda summary'); assert 'Mais alta é pior no calor' in pg.inner_text('.entenda'); pg.locator('.calor').first.screenshot(path='/tmp/c-ent.png')
    pg.select_option('[data-hora="a"]', '20'); pg.wait_for_timeout(500); assert {'action': 'calor', 'id': 'a', 'hora': 20} in chamadas
    pg.click('[data-aba="plano"]'); pg.wait_for_timeout(300); pl = pg.inner_text('.tela-plano'); assert pl.count('💪') >= 3 and 'para a prova ou teste' in pl; pg.screenshot(path='/tmp/c-plano.png', full_page=True)
    pg.click('[data-aba="hoje"]'); pg.wait_for_timeout(200); pg.locator('button[data-forca]').click(); pg.wait_for_timeout(400)
    assert pg.evaluate("(() => { const e = document.querySelector('.sheet .painel'); return e.scrollWidth <= e.clientWidth + 1; })()")
    pg.locator('.ex details').first.evaluate('e => e.open = true'); pg.screenshot(path='/tmp/c-forca.png')
    pg.click('#form-sessao button.prim'); pg.wait_for_timeout(300); assert 'Marque como foi' in pg.inner_text('#toast')
    pg.fill('[name=kg_agachamento]', '22,5'); pg.select_option('[name=s_agachamento]', 'sobrou'); pg.select_option('[name=s_avanco]', 'dor'); pg.click('#form-sessao button.prim'); pg.wait_for_timeout(500)
    reg = pg.evaluate('window.__DB.corrida_forca')[0]; assert reg['data'] == '2027-01-10' and reg['itens']['agachamento'] == {'kg': 22.5, 'sens': 'sobrou', 'dose': '2 × 8'}, reg
    assert 'feita ✓' in pg.inner_text('.tela-hoje')
    pg.click('[data-aba="plano"]'); pg.wait_for_timeout(200); pg.click('[data-forca="2027-01-14"]'); pg.wait_for_timeout(300)
    tx = pg.inner_text('.painel'); assert 'Adaptação' in tx and pg.input_value('[name=kg_agachamento]') == '25' and 'Fora do treino desde' in tx; pg.screenshot(path='/tmp/c-dor.png')
    pg.click('[data-acao="forca-liberar"]'); pg.wait_for_timeout(500); assert 'Fora do treino desde' not in pg.inner_text('.painel')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200); pg.click('[data-aba="perfil"]'); pg.wait_for_timeout(500)
    assert 'Li e aceito' in pg.inner_text('.tela-perfil'); pg.locator('#calor-situacao').scroll_into_view_if_needed(); pg.screenshot(path='/tmp/c-perfil.png')
    pg.click('[data-acao="clima-aceitar"]'); pg.wait_for_timeout(600); assert 'Previsão funcionando' in pg.inner_text('#calor-situacao')
    assert '23 corridas' in pg.inner_text('#copia-situacao'); pg.click('[data-acao="copia-agora"]'); pg.wait_for_timeout(300); assert {'action': 'copia_agora'} in chamadas
    pg.click('[data-aba="feedbacks"]'); pg.wait_for_timeout(200); pg.click('.item[data-atividade="r"]'); pg.wait_for_timeout(300); tx = pg.inner_text('.painel'); assert '9,1 de 10, bem acima do seu normal' in tx and 'Em observação' in tx and 'percebido' not in tx.lower()
    pg.locator('.esf').scroll_into_view_if_needed(); pg.screenshot(path='/tmp/c-esf.png')
    # aluno: não vê força nem o aceite; sem local, sem erro
    al = json.loads(json.dumps(base)); al['corrida_perfil'][0].update(forca=None, clima_lat=None, clima_lon=None); al['corrida_treinos'][0]['calor'] = None; estado.update(admin=False, aceito=False)
    pg = abre(al, 'light', 360); assert 'Força' not in pg.inner_text('body') and '💪' not in pg.inner_text('body') and '4:13–4:21/km' in pg.inner_text('.passos')
    pg.click('[data-aba="perfil"]'); pg.wait_for_timeout(500); t = pg.inner_text('.tela-perfil'); assert 'Li e aceito' not in t and 'CÓPIA' not in t.upper() and 'MUSCULAÇÃO' not in t.upper() and 'Sem local' in t
    b.close()
srv.terminate(); assert not erros, erros
print('OK: calor e força na tela')
