# Código de barras (câmera simulada com vídeo de verdade e o leitor ZXing), quadro de registro enxuto e "Dias anteriores".
# Precisa de `npm i barcode-detector@3.2.6`; aponte NPM para o node_modules.
import json, subprocess, time, sys, pathlib, os, re
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
RAIZ = pathlib.Path(__file__).resolve().parent.parent; OUT = os.environ.get('OUT', '/tmp'); NPM = pathlib.Path(os.environ.get('NPM', '/tmp/npm/node_modules')); STUB = (RAIZ / 'test/stub-supabase.js').read_text()
COD = '7891999003072'
def ean(c, m=5):
    L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']; G = [''.join('10'[int(b)] for b in x)[::-1] for x in L]; P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'][int(c[0])]
    bits = '101' + ''.join((L if p == 'L' else G)[int(d)] for p, d in zip(P, c[1:7])) + '01010' + ''.join(''.join('10'[int(b)] for b in L[int(d)]) for d in c[7:]) + '101'
    im = Image.new('RGB', (1280, 720), '#8a7f70'); d = ImageDraw.Draw(im); w = len(bits) * m; x0 = (1280 - w) // 2; d.rectangle((x0 - 60, 220, x0 + w + 60, 500), fill='white')
    for i, b in enumerate(bits):
        if b == '1': d.rectangle((x0 + i * m, 240, x0 + i * m + m - 1, 480), fill='black')
    return im
ean(COD).save('/tmp/cod.png'); Image.new('RGB', (640, 480), '#333').save('/tmp/nada.png')
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-loop', '1', '-i', '/tmp/cod.png', '-t', '1', '-r', '10', '-pix_fmt', 'yuv420p', '/tmp/cod.y4m'], check=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8793', '-d', str(RAIZ / 'docs')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
M = lambda d, h, r, l: {'id': f'm{d}{r}', 'user_id': 'u1', 'data': d, 'refeicao': r, 'comido_em': f'{d}T{h}:00-03:00', 'itens': [{'id': 'meu', 'nome': n, 'g': g, 'kcal': k, 'p': 5, 'c': 10, 'gord': 3} for n, g, k in l], 'kcal': sum(x[2] for x in l)}
R = [x for i in range(1, 10) for d in [f'2027-01-0{i}'] for x in (M(d, '08:10', 'cafe', [('Pão francês', 50, 150), ('Ovo cozido', 100, 146)]), M(d, '12:30', 'almoco', [('Arroz branco', 200, 256), ('Feijão preto', 140, 108), ('Frango grelhado', 150, 300 + i * 70)]), M(d, '20:00', 'jantar', [('Whey', 30, 120), ('Banana prata', 160, 157), ('Aveia', 30, 118)]))]
base = {'corrida_perfil': [{'user_id': 'u1', 'nome': 'Teste', 'vdot': 41.6, 'semana_tipo': {}, 'intervals_athlete_id': 'i1', 'prato': {'nasc': '1976-10-27', 'peso': 87, 'sexo': 'm', 'altura': 177, 'rotina': 'sentado', 'objetivo': 'moderado', 'jejum': 16}}], 'corrida_treinos': [], 'corrida_atividades': [], **{f'corrida_{k}': [] for k in ('carga', 'status', 'zonas', 'bemestar', 'checkin', 'forca')}, 'corrida_refeicoes': R}
P = {'code': COD, 'product_name_pt': 'Iogurte grego tradicional', 'brands': 'VIGOR', 'product_quantity': 170, 'product_quantity_unit': 'g', 'nutriments': {'energy-kcal_100g': 120, 'proteins_100g': 5, 'carbohydrates_100g': 14, 'fat_100g': 5, 'sugars_100g': 13, 'saturated-fat_100g': 3, 'sodium_100g': 0.055}}
erros, pedidos, e = [], [], {'modo': 'ok'}
def off(r):
    pedidos.append(r.request.url); h = {'access-control-allow-origin': '*'}
    if e['modo'] == 'falha': return r.fulfill(status=503, headers=h, body='x')
    if e['modo'] == 'nada': return r.fulfill(status=404, headers=h, content_type='application/json', body='{"status":0}')
    r.fulfill(status=200, headers=h, content_type='application/json', body=json.dumps({'code': COD, 'product': P if e['modo'] == 'ok' else {**P, 'nutriments': {}}}))
def cdn(r):
    u = r.request.url; m = re.search(r'npm/(barcode-detector|zxing-wasm)@[\d.]+/(.*)', u)
    if m: return r.fulfill(status=200, headers={'access-control-allow-origin': '*'}, content_type='application/wasm' if u.endswith('.wasm') else 'application/javascript', body=(NPM / m[1] / m[2]).read_bytes())
    r.fulfill(status=200, content_type='application/javascript', body=STUB)
with sync_playwright() as p:
    def abre(camera=True, w=390, esq='dark', db=base):
        b = p.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/cod.y4m'] if camera else [])
        ctx = b.new_context(viewport={'width': w, 'height': 844}, color_scheme=esq)
        ctx.route('https://*.jsdelivr.net/**', cdn); ctx.route('**openfoodfacts.org/**', off); ctx.route('**/functions/v1/**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'ativo': True, 'admin': True, 'alunos': []})))
        pg = ctx.new_page(); pg.on('pageerror', lambda x: erros.append(str(x))); pg.on('dialog', lambda d: d.accept()); pg.clock.set_fixed_time('2027-01-10T19:00:00Z'); pg.add_init_script("if (!window.__DB) window.__DB = " + json.dumps(db)); pg.goto('http://localhost:8793/'); pg.wait_for_timeout(900); pg.click('[data-aba="prato"]'); pg.wait_for_timeout(300)
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), 'tela vaza'; return pg
    pg = abre(); esp = lambda n=500: pg.wait_for_timeout(n); pn = lambda: pg.inner_text('.painel'); prods = lambda: pg.evaluate('window.__DB.corrida_perfil[0].prato.produtos || []'); v = lambda k: pg.input_value(f'#form-produto [name={k}]')
    foto = lambda n: pg.screenshot(path=f'{OUT}/{n}.png')
    esconde = lambda q: pg.add_style_tag(content='.nav, #toast, .topo { display: none !important }')
    # lê pela câmera, traz tudo, a porção refaz as contas, salva e entra na refeição
    pg.click('.o2 [data-acao="cod-ler"]'); esp(150); foto('b-camera'); pg.wait_for_selector('#form-produto', timeout=20000); esp(400)
    assert f'/product/{COD}.json' in pedidos[-1] and [v(k) for k in ('nome', 'porcao', 'kcal', 'p', 'c', 'gord')] == ['Iogurte grego tradicional VIGOR', '100', '120', '5', '14', '5'], pn()
    assert 'açúcares 13 g' in pn() and 'sódio 55 mg' in pn(); foto('b-produto')
    pg.fill('#form-produto [name=porcao]', '170'); assert [v(k) for k in ('kcal', 'p', 'c', 'gord')] == ['204', '8,5', '23,8', '8,5'] and 'sódio 94 mg' in pn(), pn()
    pg.fill('#form-produto [name=kcal]', '200'); pg.fill('#form-produto [name=porcao]', '100'); assert v('kcal') == '200' and v('p') == '5'; pg.fill('#form-produto [name=kcal]', '120')
    pg.click('#form-produto button.prim'); esp(); assert 'Iogurte grego' in pn() and '120 kcal' in pn(); x = prods()[0]; assert x['cod'] == COD and x['emb'] == 170 and x['mais']['acucar'] == 13
    pg.select_option('[data-pr-un="0,0"]', 'embalagem'); pg.fill('[data-pr-g="0,0"]', '1'); assert pg.input_value('[data-pr-k="0,0"]') == '204'; foto('b-confere'); pg.click('[data-acao="pr-salvar"]'); esp(); assert '204 kcal' in pg.inner_text('#toast')
    assert pg.evaluate("document.querySelector('video') === null")
    # segunda vez: direto, sem internet
    k = len(pedidos); pg.click('.o2 [data-acao="cod-ler"]'); pg.wait_for_selector('.pr-grupo', timeout=20000); assert len(pedidos) == k and 'Iogurte grego' in pn()
    # na conferência, soma mais um; cancelar volta para ela; voltar do celular desliga a câmera
    pg.evaluate('''document.querySelector('.pr-add > [data-acao="cod-ler"]').click(); document.querySelector('[data-acao="cod-voltar"]').click()'''); esp(200); assert pg.locator('.pr-item').count() == 1; pg.click('.pr-add > [data-acao="cod-ler"]'); esp(200); pg.wait_for_selector('.pr-grupo', timeout=20000); assert pg.locator('.pr-item').count() == 2
    pg.keyboard.press('Escape'); esp(); pg.evaluate("window.__T = []; const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async (c) => { const s = await g(c); window.__T.push(...s.getTracks()); return s; }; 0"); pg.click('.o2 [data-acao="cod-ler"]'); esp(120); pg.keyboard.press('Escape'); esp(700); assert pg.evaluate("window.__T.every(t => t.readyState === 'ended')"), 'câmera ficou ligada'
    # Meus produtos: o mesmo código abre a edição
    pg.click('[data-acao="produtos"]'); pg.click('.painel [data-acao="cod-ler"]'); pg.wait_for_selector('#form-produto', timeout=20000); assert 'Editar produto' in pn(); pg.click('[data-acao="produto-apagar"]'); esp(); assert not prods()
    pg.keyboard.press('Escape'); esp()
    # câmera indisponível: digita; número errado; internet fora; não está na base; sem tabela
    b1 = pg; pg = abre(False); pg.click('.o2 [data-acao="cod-ler"]'); esp(700); assert 'Digite o número' in pn() or 'digite o número' in pn(), pn(); foto('b-sem')
    pg.fill('#form-cod [name=cod]', '7891999003073'); pg.click('#form-cod button'); assert 'não confere' in pn()
    e['modo'] = 'falha'; pg.fill('#form-cod [name=cod]', '7891999 003072'); pg.click('#form-cod button'); esp(); assert 'não respondeu' in pn() and pg.input_value('#form-cod [name=cod]') == COD; foto('b-falha')
    e['modo'] = 'nada'; pg.click('#form-cod button'); esp(); assert 'ainda não está na base' in pn() and v('nome') == '' and pg.is_visible('.painel .colar'), pn(); foto('b-nada'); pg.fill('#form-produto [name=nome]', 'Iogurte da feira'); pg.fill('#form-produto [name=porcao]', '100'); pg.fill('#form-produto [name=kcal]', '90'); pg.click('#form-produto button.prim'); esp(); assert prods()[0]['cod'] == COD and '90 kcal' in pn(); pg.keyboard.press('Escape'); esp()
    # foto das barras reconhece o que acabou de ser cadastrado; foto sem barras avisa
    pg.click('.o2 [data-acao="cod-ler"]'); esp(400); pg.set_input_files('[data-cod-foto]', '/tmp/nada.png'); esp(1500); assert 'Não achei as barras' in pn(), pn(); pg.set_input_files('[data-cod-foto]', '/tmp/cod.png'); pg.wait_for_selector('.pr-grupo', timeout=20000); assert 'Iogurte da feira' in pn(); pg.keyboard.press('Escape'); esp()
    e['modo'] = 'sem'; pg.click('[data-acao="produtos"]'); pg.click('[data-acao="produto-editar"]'); pg.click('[data-acao="produto-apagar"]'); esp(); pg.keyboard.press('Escape'); esp(); pg.fill('#prato-texto', COD); pg.click('[data-acao="prato-ler"]'); esp(); assert 'sem a tabela' in pn() and v('nome') == 'Iogurte grego tradicional VIGOR'; pg.click('[data-acao="produto-voltar"]'); esp(); assert not pg.locator('.painel').count()
    # quadro de registro: o resto fica recolhido e lembra se ficou aberto
    assert not pg.is_visible('#form-kcal'); esconde(0); pg.locator('.o2').screenshot(path=f'{OUT}/b-reg.png'); pg.click('.prato-mais summary'); assert pg.is_visible('#form-kcal'); esp(200); pg.locator('.o2').screenshot(path=f'{OUT}/b-reg2.png'); pg.reload(); esp(900); pg.click('[data-aba="prato"]'); esp(300); assert pg.is_visible('#form-kcal'); pg.click('.prato-mais summary'); esp(200)
    # dias anteriores: uma linha por dia, abre as refeições, repete e corrige
    assert pg.locator('.hist details').count() == 7 and 'dentro do limite' in pg.inner_text('.hist-res') and not pg.locator('.hist-ref').first.is_visible(); assert not pg.locator('.prato-bar').count()
    pg.click('.hist summary >> nth=0'); esp(200); assert 'do limite de' in pg.inner_text('.hist') and 'Frango grelhado' in pg.inner_text('.hist'); esconde(0); pg.locator('.o8').screenshot(path=f'{OUT}/b-hist.png'); pg.locator('.o6').screenshot(path=f'{OUT}/b-proj.png')
    pg.click('.hist [data-acao="prato-repetir"] >> nth=0'); esp(300); assert pg.input_value('[data-pr="0,data"]') == '2027-01-10' and 'Pão francês' in pn(); pg.click('[data-acao="pr-salvar"]'); esp(); assert pg.locator('.hist-ref').first.is_visible(), 'o dia continua aberto'
    pg.click('.hist-ref >> nth=0'); esp(300); assert pg.input_value('[data-pr="0,data"]') == '2027-01-09'; pg.keyboard.press('Escape'); esp(); pg.click('[data-acao="hist-mais"]'); esp(200); assert pg.locator('.hist details').count() == 9
    pg.click('.hist [data-acao="prato-dia"]'); esp(300); assert 'Você está vendo' in pg.inner_text('.tela-prato')
    pg = abre(False, 360, 'light'); esconde(0); pg.locator('.o2').screenshot(path=f'{OUT}/b-360.png'); assert pg.evaluate("[...document.querySelectorAll('.prato-botoes.tres .btn')].every(b => b.scrollWidth <= b.clientWidth)")
    pg = abre(False, 1440); pg.screenshot(path=f'{OUT}/b-pc.png', full_page=True)
srv.terminate(); assert not erros, erros
print('OK: código de barras, registro e dias anteriores')
