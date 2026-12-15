# Voltar dos detalhes: botão "‹ Voltar", ✕, botão voltar do celular, Esc e arrastar para baixo
import json, subprocess, time, sys, pathlib
from playwright.sync_api import sync_playwright
WEB = pathlib.Path(__file__).resolve().parent.parent / 'docs'
STUB = (pathlib.Path(__file__).parent / 'stub-supabase.js').read_text()
OUT = pathlib.Path('/tmp/shots6'); OUT.mkdir(exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8772', '-d', str(WEB)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
erros = []
def api(route):
    route.fulfill(status=200, content_type='application/json', body='{"ok":true,"resultado":{}}', headers={'Access-Control-Allow-Origin': '*'})
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True, is_mobile=True)
    ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB))
    ctx.route('**/functions/v1/**', api)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)))
    pg.goto('http://localhost:8772/'); pg.wait_for_timeout(700)
    pg.click('[data-acao="novo-bloco"]'); pg.wait_for_timeout(300)
    pg.click('#form-bloco button.prim'); pg.wait_for_timeout(700)
    aberto = lambda: not pg.eval_on_selector('#sheet', 'e=>e.hidden')
    def abrir():
        pg.click('.item[data-treino] >> nth=1'); pg.wait_for_timeout(300); assert aberto(), 'abriu'
    abrir(); pg.screenshot(path=str(OUT / '1-detalhe.png'))
    assert pg.is_visible('.sheet-voltar') and pg.is_visible('.sheet-x')
    pg.click('.sheet-voltar'); pg.wait_for_timeout(300); assert not aberto(), 'Voltar fecha'; print('‹ Voltar: ok')
    abrir(); pg.click('.sheet-x'); pg.wait_for_timeout(300); assert not aberto(); print('✕: ok')
    url = pg.url
    abrir(); pg.go_back(); pg.wait_for_timeout(400); assert not aberto() and pg.url == url, 'voltar do celular'; print('botão voltar do celular: ok (continua no app)')
    abrir(); pg.keyboard.press('Escape'); pg.wait_for_timeout(300); assert not aberto(); print('Esc: ok')
    abrir()
    # arrastar para baixo pela barra do topo
    pg.evaluate("""()=>{const t=document.querySelector('.sheet-topo .alca');const r=t.getBoundingClientRect();const mk=(type,y)=>{const tc=new Touch({identifier:1,target:t,clientX:r.x+5,clientY:y});t.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:type==='touchend'?[]:[tc],changedTouches:[tc]}))};mk('touchstart',r.y);mk('touchmove',r.y+60);mk('touchmove',r.y+140);mk('touchend',r.y+140)}""")
    pg.wait_for_timeout(300); assert not aberto(), 'arrastar fecha'; print('arrastar para baixo: ok')
    # rolando o detalhe, a barra Voltar continua visível
    abrir(); pg.evaluate("document.querySelector('#sheet .painel').scrollTop=2000"); pg.wait_for_timeout(200)
    vis = pg.evaluate("(()=>{const r=document.querySelector('.sheet-voltar').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()")
    print('Voltar visível após rolar:', vis); pg.screenshot(path=str(OUT / '2-rolado.png'))
    pg.click('.sheet-voltar'); pg.wait_for_timeout(300)
    # histórico não acumula: voltar depois de fechar não sai do app sem querer
    print('entradas extras no histórico:', pg.evaluate('history.length'))
    b.close()
srv.terminate()
print('ERROS:', erros or 'nenhum')
