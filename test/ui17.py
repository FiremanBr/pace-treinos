# Lançar calorias direto, corrigir calorias sem o peso mexer nelas, Google em outra aba, aprendidos.
import json, subprocess, time, sys, pathlib, os
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent; OUT = os.environ.get('OUT', '/tmp'); STUB = (RAIZ / 'test/stub-supabase.js').read_text()
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8787', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
A = lambda d, h, ml, i: {'id': f'w{d}{i}', 'user_id': 'u1', 'data': d, 'refeicao': 'agua', 'comido_em': f'{d}T{h}:00-03:00', 'itens': [{'id': 'e28', 'nome': 'Água', 'g': ml, 'kcal': 0}], 'kcal': 0}
M = lambda d, h, r, k: {'id': f'm{d}{r}', 'user_id': 'u1', 'data': d, 'refeicao': r, 'comido_em': f'{d}T{h}:00-03:00', 'itens': [{'id': '3', 'nome': 'Arroz branco', 'g': 700, 'kcal': k, 'p': 20, 'c': 100, 'gord': 10}], 'kcal': k}
R = []
for d, ml in (('2027-01-02', 2500), ('2027-01-06', 1800), ('2027-01-07', 2400), ('2027-01-08', 2900), ('2027-01-09', 1200)): R += [A(d, '09:00', ml // 2, 1), A(d, '15:00', ml - ml // 2, 2), M(d, '12:30', 'almoco', 900), M(d, '20:00', 'jantar', 900)]
base = {'corrida_perfil': [{'user_id': 'u1', 'nome': 'Teste', 'vdot': 41.6, 'semana_tipo': {}, 'intervals_athlete_id': 'i1', 'prato': {'nasc': '1976-10-27', 'peso': 87, 'sexo': 'm', 'altura': 177, 'rotina': 'sentado', 'objetivo': 'moderado', 'jejum': 16}}], 'corrida_treinos': [],
        'corrida_atividades': [] and [{'id': 'r', 'user_id': 'u1', 'treino_id': None, 'data': '2027-01-10', 'nome': 'Rodagem', 'distancia_m': 10000, 'tempo_mov_s': 3600, 'pace_s_km': 360, 'fc_media': 140, 'extras': {'calorias': 800, 'clima': {'temp': 30}}, 'intervalos': []}],
        **{f'corrida_{k}': [] for k in ('carga', 'status', 'zonas', 'bemestar', 'checkin', 'forca')}, 'corrida_refeicoes': R}
erros, pedidos, estado = [], [], {'falha': False}
P = {'code': '7891331010508', 'product_name_pt': 'Barra de cereal sabor aveia, banana e mel', 'brands': 'Nutry', 'serving_quantity': 22, 'nutriments': {'energy-kcal_100g': 354.545, 'proteins_100g': 5, 'carbohydrates_100g': 77.27, 'fat_100g': 3.636}}
def off(r):
    pedidos.append(r.request.url)
    if estado['falha']: return r.fulfill(status=503, body='x')
    j = {'code': P['code'], 'product': P} if '/product/' in r.request.url else {'hits': [] if 'zzz' in r.request.url or 'vigor' in r.request.url else [{**P, 'brands': ['xx:nutry']}]}
    r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(j))
with sync_playwright() as p:
    b = p.chromium.launch()
    def abre(db, w=390, esq='dark', agora='2027-01-10T03:35:00Z'):
        ctx = b.new_context(viewport={'width': w, 'height': 844 if w < 900 else 900}, color_scheme=esq)
        ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB)); ctx.route('**openfoodfacts.org/**', off); ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'ativo': True, 'admin': True, 'alunos': []})))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.clock.set_fixed_time(agora); pg.add_init_script("localStorage.setItem('pace-prato-mais', '1')"); pg.add_init_script('window.__DB = ' + json.dumps(db)); pg.goto('http://localhost:8787/'); pg.wait_for_timeout(900); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300)
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), 'tela vaza'; return pg
    pg = abre(base, agora='2027-01-10T16:00:00Z'); esp = lambda n=500: pg.wait_for_timeout(n); toast = lambda: pg.inner_text('#toast'); perfil = lambda: pg.evaluate('window.__DB.corrida_perfil[0].prato')
    def dita(t):
        if pg.locator('.painel').count() and pg.locator('.painel').is_visible(): pg.keyboard.press('Escape'); esp(400)
        pg.fill('#prato-texto', t); pg.click('[data-acao="prato-ler"]'); esp(300)
    pn = lambda: pg.inner_text('.painel')
    it = lambda: pg.evaluate("window.__DB.corrida_refeicoes.filter(r => r.data === '2027-01-10').flatMap(r => r.itens)")
    pg.on('popup', lambda p: pops.append(p.url)); pops = []
    # lançar direto: nome + calorias, um toque
    pg.fill('#form-kcal [name=nome]', 'Bombom xablau'); pg.fill('#form-kcal [name=kcal]', '90'); pg.click('#form-kcal button:has-text("Lançar")'); esp(); assert [(x['nome'], x['kcal']) for x in it()] == [('Bombom xablau', 90)] and 'fixo' not in it()[0] and 'termo' not in it()[0] and '90 kcal' in toast() and '90 kcal' in pg.inner_text('.prato-comido'), (it(), toast())
    assert pg.input_value('#form-kcal [name=nome]') == ''
    dita('2 bombom xablau'); assert 'Não reconheci' not in pn() and pg.input_value('[data-pr-k="0,0"]') == '180', pn()
    # o caso do Negresco: digita 90, depois põe 20 g, e continua 90
    dita('trufalhona'); assert 'Não reconheci' in pn(); pg.fill('[data-pr-kcal="0,0"]', '90'); pg.click('[data-acao="pr-kcal"]'); esp(300); assert pg.input_value('[data-pr-g="0,0"]') == ''
    pg.locator('[data-pr-g="0,0"]').press_sequentially('20'); assert pg.input_value('[data-pr-k="0,0"]') == '90'; pg.screenshot(path=f'{OUT}/k-1.png'); pg.click('[data-acao="pr-salvar"]'); esp(); x = it()[-1]; assert (x['nome'], x['g'], x['kcal']) == ('Trufalhona', 20, 90), x
    dita('uma trufalhona'); assert pg.input_value('[data-pr-k="0,0"]') == '90' and pg.input_value('[data-pr-g="0,0"]') == '1' and '= 20 g' in pn()
    # calorias de alimento da tabela também dá para digitar; não muda a tabela
    dita('uma maçã'); pg.fill('[data-pr-k="0,0"]', '70'); pg.select_option('[data-pr-un="0,0"]', 'g'); pg.fill('[data-pr-g="0,0"]', '130'); assert pg.input_value('[data-pr-k="0,0"]') == '70' and '70 kcal' in pn(); pg.click('[data-acao="pr-salvar"]'); esp(); assert it()[-1]['kcal'] == 70
    dita('uma maçã'); assert pg.input_value('[data-pr-k="0,0"]') == '84'; pg.select_option('[data-pr-un="0,0"]', 'g'); pg.fill('[data-pr-g="0,0"]', '75'); assert pg.input_value('[data-pr-k="0,0"]') == '42'
    # nome conhecido no lançar direto não estraga a tabela
    pg.reload(); esp(900); pg.evaluate('0')
    pg = abre({**base, 'corrida_refeicoes': []}, agora='2027-01-10T16:00:00Z'); pg.on('popup', lambda p: pops.append(p.url))
    pg.fill('#form-kcal [name=nome]', 'arroz'); pg.fill('#form-kcal [name=kcal]', '300'); pg.press('#form-kcal [name=kcal]', 'Enter'); esp(); assert it()[0]['kcal'] == 300 and not perfil().get('apelidos')
    pg.fill('#form-kcal [name=nome]', 'x'); pg.click('#form-kcal button:has-text("Lançar")'); esp(200); assert 'Escreva' in toast()
    # Google em outra aba, com o nome
    pg.context.route('https://www.google.com/**', lambda r: r.fulfill(status=200, body='ok')); pg.fill('#form-kcal [name=nome]', 'bombom sensação'); pg.click('[data-acao="google-kcal"]'); esp(600); assert pg.context.pages[-1] is not pg and 'google.com/search?q=bombom' in pg.context.pages[-1].url; pg.bring_to_front()
    assert pg.evaluate("document.activeElement.name") == 'kcal'; k = len(pg.context.pages); pg.press('#form-kcal [name=nome]', 'Enter'); esp(500); assert len(pg.context.pages) == k + 1 and len(it()) == 1, 'Enter no nome pesquisa, não lança'; pg.bring_to_front()
    pg.locator('.o2').screenshot(path=f'{OUT}/k-2.png'); dita('trufalhona'); esp(600); pg.screenshot(path=f'{OUT}/k-3.png'); pg.locator('[data-acao="pr-google"]').first.click(); esp(500); assert 'trufalhona' in pg.context.pages[-1].url; pg.bring_to_front()
    pg.fill('[data-pr-kcal="0,0"]', '55'); pg.click('[data-acao="pr-kcal"]'); esp(200); pg.click('[data-acao="pr-salvar"]'); esp(); pg.click('[data-acao="produtos"]'); assert 'Trufalhona' in pn(); pg.click('[data-acao="aprendido-apagar"]'); esp(); assert 'Trufalhona' not in pn()
    # outro dia: abre a conferência
    pg.keyboard.press('Escape'); esp(); pg.click('[aria-label="Dia anterior"]'); esp(); pg.fill('#form-kcal [name=nome]', 'pamonhuda'); pg.fill('#form-kcal [name=kcal]', '200'); pg.click('#form-kcal button:has-text("Lançar")'); esp(300); assert 'Confira e salve' in pn() and pg.input_value('[data-pr-k="0,0"]') == '200' and pg.input_value('[data-pr="0,data"]') == '2027-01-09'
    assert pg.evaluate("document.querySelector('.painel').scrollWidth <= document.querySelector('.painel').clientWidth + 1")
    # no PC sem a janelinha flutuante (Firefox, Safari): uma janela só, reaproveitada, e o Pace continua aberto
    pg = abre(base, 1500, agora='2027-01-10T16:00:00Z'); pg.evaluate('Object.defineProperty(window, "documentPictureInPicture", { value: undefined, configurable: true })'); pg.context.route('https://www.google.com/**', lambda r: r.fulfill(status=200, body='ok')); pg.fill('#form-kcal [name=nome]', 'pamonha'); pg.click('[data-acao="google-kcal"]'); esp(600); assert len(pg.context.pages) == 2 and 'pamonha' in pg.context.pages[-1].url and pg.input_value('#form-kcal [name=nome]') == 'pamonha'; pg.locator('.o2').screenshot(path=f'{OUT}/k-pc.png')
    b.close()
srv.terminate(); assert not erros, erros
print('OK: calorias digitadas valem como estão')
