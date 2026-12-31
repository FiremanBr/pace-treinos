# Prato e jejum: dados, fala com várias refeições, conferência, saldo com treino, jejum; aluno não vê a aba.
import json, subprocess, time, sys, pathlib, os
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent; OUT = os.environ.get('OUT', '/tmp')
STUB = (RAIZ / 'test/stub-supabase.js').read_text()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8777', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
base = {'corrida_perfil': [{'user_id': 'u1', 'nome': 'Teste', 'vdot': 41.6, 'semana_tipo': {}, 'intervals_athlete_id': 'i1'}],
        'corrida_treinos': [{'id': 'a', 'data': '2027-01-11', 'tipo': 'tiros', 'titulo': '4 × 800 m', 'status': 'enviado', 'estrutura': [], 'bloco': 1, 'semana': 1, 'distancia_m': 8000}],
        'corrida_atividades': [{'id': 'r', 'user_id': 'u1', 'treino_id': None, 'data': '2027-01-10', 'nome': 'Rodagem', 'distancia_m': 10000, 'tempo_mov_s': 3600, 'pace_s_km': 360, 'fc_media': 140, 'extras': {'calorias': 800}, 'intervalos': []}],
        'corrida_carga': [], 'corrida_status': [], 'corrida_zonas': [], 'corrida_bemestar': [], 'corrida_checkin': [], 'corrida_forca': [], 'corrida_refeicoes': []}
for d in ('06', '07', '08', '09'):
    for i, (h, r, k, n) in enumerate([('12:30', 'almoco', 900, 'Arroz branco'), ('20:00', 'jantar', 950, 'Pizza')]):
        base['corrida_refeicoes'].append({'id': f'{d}{i}', 'user_id': 'u1', 'data': f'2027-01-{d}', 'refeicao': r, 'comido_em': f'2027-01-{d}T{h}:00-03:00', 'itens': [{'id': '3', 'nome': n, 'g': 700, 'kcal': k, 'p': 20, 'c': 100, 'gord': 10}], 'kcal': k})
for d in ('06', '07', '08', '09'): base['corrida_refeicoes'].append({'id': f'mk{d}', 'user_id': 'u1', 'data': f'2027-01-{d}', 'refeicao': 'marca', 'comido_em': f'2027-01-{d}T20:00:00-03:00', 'itens': [], 'kcal': 0, 'texto': 'Fim da refeição'})
VOZ = '''window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { const n = window.__n = (window.__n || 0) + 1; setTimeout(() => { if (n === 1) this.onresult({ results: [[{ transcript: 'no café comi dois ovos e um pão com manteiga no almoço 150 gramas de arroz uma concha de feijão um bife e um xablau' }]] }); this.onend(); }, 50); } stop() {} };'''
erros, estado = [], {'admin': True}
def api(r):
    b = r.request.post_data_json or {}
    r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'ativo': True, 'admin': estado['admin'], 'alunos': []}))
with sync_playwright() as p:
    b = p.chromium.launch()
    def abre(db, esq='dark', w=390, voz=True):
        ctx = b.new_context(viewport={'width': w, 'height': 844 if w < 900 else 900}, device_scale_factor=1, color_scheme=esq)
        ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB)); ctx.route('**/functions/v1/**', api)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: d.accept())
        pg.clock.set_fixed_time('2027-01-10T16:00:00Z'); pg.add_init_script('window.__DB = ' + json.dumps(db) + ';' + (VOZ if voz else 'delete window.webkitSpeechRecognition; delete window.SpeechRecognition;')); pg.goto('http://localhost:8777/'); pg.wait_for_timeout(900); return pg
    def cabe(pg): assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), 'tela vaza na largura'
    pg = abre(base); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(200); cabe(pg)
    pg.fill('[name=nasc]', '1987-01-01'); pg.select_option('[name=sexo]', 'm'); pg.fill('[name=peso]', '70'); pg.fill('[name=altura]', '1,75'); pg.select_option('[name=rotina]', 'sentado'); pg.click('#form-prato button.prim'); pg.wait_for_timeout(400)
    t = pg.inner_text('.tela-prato'); assert '1.919' in t and '800' in t and '2.719' in t, t
    # fala
    pg.click('[data-acao="prato-falar"]'); pg.wait_for_timeout(500); assert 'dois ovos' in pg.input_value('#prato-texto'), pg.input_value('#prato-texto')
    pg.click('[data-acao="prato-ler"]'); pg.wait_for_timeout(300); tx = pg.inner_text('.painel'); assert 'Não reconheci “xablau”' in tx and pg.locator('.pr-grupo').count() == 2, tx
    assert pg.evaluate("(() => { const e = document.querySelector('.sheet .painel'); return e.scrollWidth <= e.clientWidth + 1; })()"); pg.screenshot(path=f'{OUT}/p-conf.png')
    pg.click('[data-acao="pr-salvar"]'); pg.wait_for_timeout(200); assert 'Resolva ou ignore' in pg.inner_text('#toast')
    pg.fill('[data-pr-kcal="1,0"]', '100'); pg.click('[data-acao="pr-kcal"]'); pg.fill('[data-pr-g="1,0"]', '200'); assert pg.input_value('[data-pr-k="1,0"]') == '256'
    pg.fill('[data-pr-busca="1,n"]', 'laran'); pg.wait_for_timeout(100); pg.locator('.pr-res button').first.wait_for(); pg.screenshot(path=f'{OUT}/p-conf2.png')
    pg.click('[data-acao="pr-salvar"]'); pg.wait_for_timeout(500)
    novas = [r for r in pg.evaluate('window.__DB.corrida_refeicoes') if r['data'] == '2027-01-10']; assert [r['refeicao'] for r in novas] == ['cafe', 'almoco'] and all('base' not in x for r in novas for x in r['itens']), novas
    assert novas[1]['comido_em'] == '2027-01-10T15:30:00.000Z', novas[1]
    assert 'xablau' in pg.evaluate('window.__DB.corrida_perfil[0].prato.apelidos')
    com = sum(r['kcal'] for r in novas); t = pg.inner_text('.tela-prato'); assert f'{2719 - com:,}'.replace(',', '.') in t, (com, t)
    assert f'{com} kcal' in pg.inner_text('.prato-comido') and '2.719' in pg.inner_text('.prato-comido'), pg.inner_text('.prato-comido')
    # comer terminou o jejum que a pessoa tinha iniciado e NÃO abriu outro
    assert pg.inner_text('#jejum-h') == '—' and 'Último jejum' in pg.inner_text('#jejum-t') and pg.locator('.jejum-fim').count() == 0 and pg.locator('[data-acao="jejum-marcar"]').inner_text() == 'Iniciar jejum'; assert pg.input_value('#prato-texto') == ''
    pg.select_option('#jejum-meta', '16'); pg.wait_for_timeout(400); t = pg.inner_text('.tela-prato'); assert 'Vai fechar' not in t and 'Amanhã tem treino forte' in t and 'o dia fecha perto de' in t, t
    cabe(pg); pg.screenshot(path=f'{OUT}/p-tela.png', full_page=True)
    pg.click('.o1 .prato-como:last-child summary'); t = pg.inner_text('.o1 .prato-como:last-child .conta-meta'); assert 'Corpo parado' in t and 'Meta base' in t, t; pg.locator('.o1 .prato-como:last-child .conta-meta').screenshot(path=f'{OUT}/p-conta.png')
    c = pg.locator('.card:has(.jejum-dias)'); t = c.inner_text(); assert '3 de 7 dias com 16 horas ou mais' in t and 'das 20:00 às 12:30' in t and '15h22' in t and '16h30' in t, t
    # jejum: marcar mais cedo, editar, cancelar
    nm = lambda: sorted(((r['texto'], r['comido_em']) for r in pg.evaluate('window.__DB.corrida_refeicoes') if r['refeicao'] == 'marca' and r['data'] == '2027-01-10'), key=lambda x: x[1])
    ed = '#jejum-t ~ .lista [data-acao="jejum-editar"]'
    def hora(h): pg.click(ed); pg.fill('[name=hora]', h); pg.click('#form-jejum .prim'); pg.wait_for_timeout(500)
    pg.click('[data-acao="jejum-marcar"]'); pg.wait_for_timeout(400); assert pg.locator('#form-jejum').count() == 0 and [x[0] for x in nm()] == ['Fim da refeição'] and '0h00' in pg.inner_text('#jejum-h') and 'Fecha 16 horas amanhã às 05:00' in pg.inner_text('#toast') and 'amanhã às 05:00' in pg.inner_text('.jejum-fim'), nm()
    pg.screenshot(path=f'{OUT}/p-jejum.png'); cabe(pg)
    hora('13:30'); assert 'ainda não chegou' in pg.inner_text('#toast') and '13:00' in pg.inner_text(ed); pg.screenshot(path=f'{OUT}/p-marca.png')
    pg.fill('[name=hora]', ''); pg.click('#form-jejum .prim'); pg.wait_for_timeout(300); assert 'completos' in pg.inner_text('#toast')
    pg.fill('[name=hora]', '12:40'); pg.click('#form-jejum .prim'); pg.wait_for_timeout(500); assert '0h20' in pg.inner_text('#jejum-h') and len(nm()) == 1
    # até que horas: calcula na hora, usa, muda com o início e volta para a meta
    assert pg.is_disabled('#jejum-usar'); pg.fill('#jejum-ate', '09:00'); t = pg.inner_text('#jejum-sim'); assert 'Das 12:40 até amanhã às 09:00: 20h20' in t and 'mais de 20 horas' in t and pg.is_disabled('#jejum-usar'), t
    pg.fill('#jejum-ate', '00:40'); t = pg.inner_text('#jejum-sim'); assert 'Das 12:40 até amanhã às 00:40: 12 horas' in t and '4 horas a menos' in t and 'Coma antes de correr' in t, t
    pg.click('#jejum-usar'); pg.wait_for_timeout(500); t = pg.inner_text('.jejum-fim'); assert 'Vai fechar 12 horas' in t and 'amanhã às 00:40' in t, t; cabe(pg); pg.locator('.card:has(#jejum-h)').screenshot(path=f'{OUT}/p-ate.png')
    hora('12:35'); assert 'Vai fechar 12h05' in pg.inner_text('.jejum-fim'); hora('12:40')
    pg.click('[data-acao="jejum-meta-horas"]'); pg.wait_for_timeout(500); assert 'Vai fechar 16 horas' in pg.inner_text('.jejum-fim') and pg.input_value('#jejum-ate') == ''
    # cancelar e desfazer
    n = len(pg.evaluate('window.__DB.corrida_refeicoes')); pg.click('[data-acao="jejum-cancelar"]'); pg.wait_for_timeout(400); assert 'Nenhum jejum em andamento' in pg.inner_text('#jejum-t') and len(pg.evaluate('window.__DB.corrida_refeicoes')) == n
    pg.click('[data-acao="jejum-retomar"]'); pg.wait_for_timeout(400); assert '0h20' in pg.inner_text('#jejum-h')
    # terminar no toque: não abre outro, nem depois de anotar comida
    bt = pg.locator('[data-acao="jejum-marcar"]'); assert bt.inner_text() == 'Terminar jejum'; bt.click(); pg.wait_for_timeout(400); assert pg.inner_text('#jejum-h') == '—' and 'Último jejum: 0h20, terminou hoje, 13:00' in pg.inner_text('#jejum-t') and len(nm()) == 2 and bt.inner_text() == 'Iniciar jejum', pg.inner_text('#jejum-t')
    pg.fill('#prato-texto', 'uma maçã'); pg.click('[data-acao="prato-ler"]'); pg.wait_for_timeout(300); pg.click('[data-acao="pr-salvar"]'); pg.wait_for_timeout(500); assert pg.inner_text('#jejum-h') == '—' and bt.inner_text() == 'Iniciar jejum'; pg.locator('.card:has(#jejum-h)').screenshot(path=f'{OUT}/p-parado.png')
    pg.evaluate("window.__DB.corrida_refeicoes = window.__DB.corrida_refeicoes.filter(r => !(r.data === '2027-01-10' && (r.refeicao === 'marca' || r.texto === 'uma maçã')))"); d1 = pg.evaluate('window.__DB')
    pg = abre(d1); pg.wait_for_timeout(300)
    if pg.locator('[data-aba="prato"]').count(): pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300)
    # esqueceu de tocar: conta desde a última refeição
    pg.click('[data-acao="jejum-desde"]'); pg.wait_for_timeout(400); assert '0h30' in pg.inner_text('#jejum-h') and len(nm()) == 1, pg.inner_text('#jejum-t')
    pg.click(ed); pg.click('.painel [data-acao="jejum-apagar"]'); pg.wait_for_timeout(500); assert pg.inner_text('#jejum-h') == '—' and not nm()
    pg.locator('[data-acao="jejum-dia"]:not([disabled])').last.click(); assert 'Término' in pg.inner_text('.painel'); pg.wait_for_timeout(500); pg.screenshot(path=f'{OUT}/p-dia.png'); pg.locator('.painel [data-acao="prato-editar"]').first.click(); assert pg.locator('.pr-grupo').count() == 1; pg.evaluate("document.querySelector('.sheet').click()"); pg.wait_for_timeout(300)
    if pg.locator('.pr-grupo').count(): pg.reload(); pg.wait_for_timeout(900); pg.click('[data-aba="prato"]')
    pg.click('[data-acao="jejum-marcar"]'); pg.wait_for_timeout(300); assert '0h00' in pg.inner_text('#jejum-h')
    pg.add_style_tag(content='.nav, #toast { display: none !important }'); pg.locator('.card:has(.jejum-dias)').screenshot(path=f'{OUT}/p-ctrl.png'); pg.evaluate("document.head.lastElementChild.remove()")
    # histórico: 4 dias, do mais novo ao mais antigo, abre a refeição e o dia
    pg.click('.hist summary >> nth=0'); t = pg.inner_text('.o8'); assert pg.locator('.hist details').count() == 4 and t.index('Ontem') < t.index('qua, 6') and '1.850' in t and '69 abaixo do limite de 1.919' in t, t
    pg.locator('.hist-ref').first.click(); pg.wait_for_timeout(300); assert pg.input_value('[data-pr="0,data"]') == '2027-01-09'; pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
    # fechamento: 995 kcal num dia com 800 de treino é pouco demais; reabrir; dia anterior
    pg.click('[data-acao="dia-fechar"]'); pg.wait_for_timeout(3500); t = pg.inner_text('.painel'); assert 'Comeu pouco demais' in t and 'equivale' not in t and 'Proteína' in t, t; pg.screenshot(path=f'{OUT}/p-fecha.png')
    pg.click('.painel .btn[data-fechar]'); pg.wait_for_timeout(400); assert 'Dia fechado com' in pg.inner_text('.tela-prato'); cabe(pg); pg.click('[data-acao="dia-reabrir"]'); pg.wait_for_timeout(400); assert pg.locator('[data-acao="dia-fechar"]').count() == 1
    pg.click('[aria-label="Dia anterior"]'); pg.wait_for_timeout(200); pg.click('[data-acao="dia-fechar"]'); pg.wait_for_timeout(3500); assert 'Dia no alvo' in pg.inner_text('.painel'); pg.screenshot(path=f'{OUT}/p-fecha2.png'); pg.click('.painel .btn[data-fechar]'); pg.wait_for_timeout(400); pg.click('[aria-label="Dia seguinte"]'); pg.wait_for_timeout(200)
    # editar, atividade, dia anterior, apagar
    pg.locator('.o4 [data-acao="prato-editar"]').first.click(); pg.wait_for_timeout(200); pg.fill('[data-pr-g="0,0"]', '45'); pg.click('[data-acao="pr-salvar"]'); pg.wait_for_timeout(400); assert len(pg.evaluate('window.__DB.corrida_refeicoes')) == 15
    pg.click('[data-acao="prato-atividade"]'); pg.fill('[name=min]', '60'); pg.select_option('[name=tipo]', 'bike'); pg.click('#form-ativ button'); pg.wait_for_timeout(400); assert '1.220' in pg.inner_text('.prato-conta')
    pg.locator('.o4 [data-acao="prato-editar"]').first.click(); pg.wait_for_timeout(200); pg.click('.painel [data-acao="prato-apagar"]'); pg.wait_for_timeout(400); assert len(pg.evaluate('window.__DB.corrida_refeicoes')) == 15
    pg.click('[aria-label="Dia anterior"]'); pg.wait_for_timeout(200); assert '1.850' in pg.inner_text('.prato-leg') or '950' in pg.inner_text('.prato-leg'); x = pg.inner_text('.tela-prato').lower(); assert all(k in x for k in ('controle do jejum', 'controle da hidratação', 'projeção', 'você está vendo ontem')), 'dia anterior tem os mesmos quadros'
    pg.click('[data-acao="prato-repetir"]'); pg.wait_for_timeout(200); assert pg.input_value('[data-pr="0,data"]') == '2027-01-09'
    db2 = pg.evaluate('window.__DB')
    # sem reconhecimento de fala: manda para o teclado
    pg = abre(db2, 'light', 360, voz=False); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(200); cabe(pg); pg.click('[data-acao="prato-falar"]'); assert 'microfone do teclado' in pg.inner_text('#prato-voz'); pg.screenshot(path=f'{OUT}/p-claro.png', full_page=True)
    for w, n in ((1366, 4), (1920, 4), (1200, 3)):
        pg = abre(db2, 'dark', w); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300); cabe(pg); pg.screenshot(path=f'{OUT}/p-pc{w}.png', full_page=True)
        assert pg.evaluate("getComputedStyle(document.querySelector('.tela-prato')).gridTemplateColumns.split(' ').length") == n
    pg = abre(db2, 'dark', 1280); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300); cabe(pg); assert pg.evaluate("(() => { const [a, b] = document.querySelectorAll('.nav button'); return b.getBoundingClientRect().top > a.getBoundingClientRect().top; })()"), 'menu lateral'; pg.screenshot(path=f'{OUT}/p-pc.png', full_page=True)
    estado['admin'] = False; pg = abre(db2); assert pg.locator('[data-aba="prato"]').count() == 0 and pg.locator('.nav button').count() == 4
    b.close()
srv.terminate(); assert not erros, erros
print('OK: prato e jejum na tela')
