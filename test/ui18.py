# Colar texto ou print do produto (Google, FatSecret, rótulo) e o cadastro sair preenchido. Leitura real: TESS = pasta node_modules com tesseract.js, tesseract.js-core e @tesseract.js-data/por.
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
NM = pathlib.Path(os.environ.get('TESS', '/home/claude/npmt/node_modules')); import base64, re
def cdn(r):
    m = re.match(r'https://cdn\.jsdelivr\.net/npm/((?:@[^/]+/)?[^@/]+)@[^/]+/(.*)', r.request.url)
    if 'tesseract' not in r.request.url: return r.fulfill(status=200, content_type='application/javascript', body=STUB)
    a = NM / m[1] / m[2]; r.fulfill(status=200, body=a.read_bytes(), content_type='application/javascript' if a.suffix == '.js' else 'application/octet-stream', headers={'access-control-allow-origin': '*'})
ROT = """<body style="margin:0;font:14px Arial;background:#fff;width:380px"><div style="border:2px solid #000;margin:8px;padding:6px"><b>INFORMAÇÃO NUTRICIONAL</b><br>Porções por embalagem: 5<br>Porção: 30 g (3 unidades)<table style="width:100%;border-collapse:collapse" border=1><tr><td><td>100 g<td>30 g<td>%VD*<tr><td>Valor energético (kcal)<td>456<td>137<td>7<tr><td>Carboidratos (g)<td>60<td>18<td>6<tr><td>Açúcares totais (g)<td>30<td>9<td><tr><td>Proteínas (g)<td>7<td>2,1<td>4<tr><td>Gorduras totais (g)<td>21<td>6,3<td>10<tr><td>Gorduras saturadas (g)<td>10<td>3<td>15<tr><td>Sódio (mg)<td>200<td>60<td>3</table></div>"""
GOO = """<body style="margin:0;font:16px Roboto,Arial;background:#1f1f1f;color:#e8e8e8;width:390px;height:800px"><div style="padding:18px;line-height:1.6">Visão geral criada por IA<p>Um bombom Negresco (porção de 19,5 g) tem cerca de <b>104 kcal</b>.</p><ul><li><b>Calorias:</b> 104 kcal<li><b>Carboidratos:</b> 12 g<li><b>Proteínas:</b> 1,2 g<li><b>Gorduras totais:</b> 5,8 g<li><b>Gorduras saturadas:</b> 3,1 g</ul></div>"""
with sync_playwright() as p:
    b = p.chromium.launch()
    def abre(db, w=390, esq='dark', agora='2027-01-10T03:35:00Z'):
        ctx = b.new_context(viewport={'width': w, 'height': 844 if w < 900 else 900}, color_scheme=esq)
        ctx.grant_permissions(['clipboard-read', 'clipboard-write']); ctx.route('https://cdn.jsdelivr.net/**', cdn); ctx.route('**openfoodfacts.org/**', off); ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'ativo': True, 'admin': True, 'alunos': []})))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.clock.set_fixed_time(agora); pg.add_init_script("localStorage.setItem('pace-prato-mais', '1')"); pg.add_init_script('window.__DB = ' + json.dumps(db)); pg.goto('http://localhost:8787/'); pg.wait_for_timeout(900); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300)
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), 'tela vaza'; return pg
    def foto(html, w, h, esc):
        c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=esc); q = c.new_page(); q.set_content(html); x = q.screenshot(full_page=True); c.close(); return x
    pg = abre({**base, 'corrida_refeicoes': []}, agora='2027-01-10T16:00:00Z'); esp = lambda n=500: pg.wait_for_timeout(n); pn = lambda: pg.inner_text('.painel')
    cad = lambda: [pg.input_value(f'#form-produto [name={k}]') for k in ('nome', 'porcao', 'kcal', 'p', 'c', 'gord')]; prods = lambda: pg.evaluate('window.__DB.corrida_perfil[0].prato.produtos || []'); refe = lambda: pg.evaluate('window.__DB.corrida_refeicoes')
    pronto = lambda: pg.wait_for_function("/Li |Não /.test(document.querySelector('#form-produto [data-colar-m]')?.textContent)", timeout=90000)
    pg.locator('#form-kcal').screenshot(path=f'{OUT}/c-0.png')
    # texto copiado, colado no campo: abre preenchido, salva o produto e entra na refeição
    pg.fill('#form-kcal [name=nome]', 'bombom xablau'); pg.fill('#form-kcal [data-colar]', 'Tamanho da Porção 1 unidade (19,5g)\nEnergia 435 kj\n104 kcal\nProteínas 1,20g\nCarboidratos 12,00g\nGorduras 5,80g'); esp(900)
    assert cad() == ['Bombom xablau', '19,5', '104', '1,2', '12', '5,8'], cad(); pg.screenshot(path=f'{OUT}/c-1.png'); pg.click('#form-produto button.prim'); esp()
    assert prods()[0]['nome'] == 'Bombom xablau' and pg.input_value('[data-pr-k="0,0"]') == '104', pn(); pg.click('[data-acao="pr-salvar"]'); esp(); assert refe()[0]['itens'][0]['p'] == 1.2 and refe()[0]['kcal'] == 104
    # texto sem calorias: avisa e não abre nada; cancelar volta para a tela
    pg.fill('#form-kcal [data-colar]', 'receita de bolo da vovó'); esp(900); assert 'Não achei as calorias' in pg.inner_text('#form-kcal') and not pg.locator('.painel').count()
    pg.fill('#form-kcal [data-colar]', 'tem 90 calorias'); esp(900); assert 'Faltou porção' in pn() and cad()[2] == '90'; pg.click('[data-acao="produto-voltar"]'); esp(); assert not pg.locator('.painel').count() and len(prods()) == 1
    # botão Colar com texto na memória
    pg.evaluate("navigator.clipboard.writeText('Porção 30 g: 137 kcal, 18 g de carboidratos, 2,1 g de proteínas e 6,3 g de gorduras')"); assert not pg.is_visible('#form-kcal .colar-b'), 'no PC sem os botões'; pg.eval_on_selector('#form-kcal [data-acao="colar"]', 'e => e.click()'); esp(600); assert cad() == ['', '30', '137', '2,1', '18', '6,3'], cad(); pg.keyboard.press('Escape'); esp()
    # print pequeno do PC, colado com Ctrl+V na tela
    def cola(img): pg.evaluate("""s => { const d = new DataTransfer(), u = Uint8Array.from(atob(s), c => c.charCodeAt(0)); d.items.add(new File([u], 'p.png', { type: 'image/png' })); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }""", base64.b64encode(img).decode())
    im = foto(ROT, 396, 260, 1); open(f'{OUT}/rot.png', 'wb').write(im); cola(im); pronto(); print(cad(), pg.inner_text('#form-produto [data-colar-m]')); assert cad()[1:] == ['30', '137', '2,1', '18', '6,3']; pg.keyboard.press('Escape'); esp()
    # print do celular, tema escuro, pela galeria e a partir de um alimento não reconhecido
    pg.fill('#prato-texto', 'zzzufa'); pg.click('[data-acao="prato-ler"]'); esp(900); pg.locator('[data-acao="pr-novo"]').first.click(); esp(300)
    im = foto(GOO, 390, 800, 2.75); pg.set_input_files('#form-produto [data-colar-img]', {'name': 'p.png', 'mimeType': 'image/png', 'buffer': im}); pronto(); print(cad(), pg.inner_text('#form-produto [data-colar-m]')); assert cad() == ['Zzzufa', '19,5', '104', '1,2', '12', '5,8']; pg.screenshot(path=f'{OUT}/c-2.png')
    pg.click('#form-produto button.prim'); esp(); assert 'Não reconheci' not in pn() and pg.input_value('[data-pr-k="0,0"]') == '104'
    pg = abre(base, 1500, esq='light', agora='2027-01-10T16:00:00Z'); pg.locator('#form-kcal').screenshot(path=f'{OUT}/c-3.png')
    b.close()
srv.terminate(); assert not erros, erros
print('OK: colar texto ou print')
