# Prints sintéticos do Limiar de lactato (escuro/claro, números grandes coloridos, unidade embaixo, resolução baixa).
# Uso: python3 test/limiar-gerar.py && python3 test/limiar-ler.py  (precisa de /tmp/ocr/node_modules com tesseract.js 5.1.1)
# Gera prints sintéticos da tela "Limiar de lactato" do Garmin Connect em vários estilos
from playwright.sync_api import sync_playwright
import pathlib
OUT = pathlib.Path('/tmp/limiar-prints'); OUT.mkdir(exist_ok=True)
def tela(tema, rodape, eixo=True):
    bg, fg, mu = ('#000', '#fff', '#9a9a9a') if tema == 'escuro' else ('#fff', '#111', '#666')
    eixos = ''.join(f'<div style="position:absolute;left:8px;top:{20+i*40}px;color:{mu};font-size:12px">{v}</div>' for i, v in enumerate(['175','170','165','160','155'])) if eixo else ''
    eixos2 = ''.join(f'<div style="position:absolute;right:8px;top:{20+i*40}px;color:{mu};font-size:12px">{v}</div>' for i, v in enumerate(['4:40','4:55','5:10','5:25','5:40'])) if eixo else ''
    return f'''<html><body style="margin:0;background:{bg};color:{fg};font-family:Roboto,sans-serif;width:390px;height:844px;position:relative">
<div style="display:flex;justify-content:space-between;padding:6px 18px;font-size:13px"><b>9:14</b><span>78% ▮</span></div>
<div style="padding:14px 18px;font-size:20px;font-weight:600">‹ &nbsp; Limiar de lactato</div>
<div style="display:flex;gap:28px;padding:4px 18px;color:{mu};font-size:14px"><span style="color:{fg};border-bottom:2px solid #1e88e5">4 semanas</span><span>6 meses</span><span>1 ano</span></div>
<div style="position:relative;height:230px;margin:16px 10px;border-bottom:1px solid #444">{eixos}{eixos2}
<svg width="370" height="220" style="position:absolute;left:0;top:0"><polyline fill="none" stroke="#e53935" stroke-width="3" points="40,150 120,120 200,110 280,90 330,80"/><polyline fill="none" stroke="#1e88e5" stroke-width="3" points="40,170 120,140 200,150 280,120 330,115"/></svg></div>
<div style="display:flex;justify-content:space-between;padding:0 22px;color:{mu};font-size:12px"><span>23 nov</span><span>30 nov</span><span>7 dez</span><span>14 dez</span></div>
<div style="position:absolute;bottom:70px;left:0;right:0">{rodape(fg, mu)}</div>
<div style="position:absolute;bottom:0;left:0;right:0;height:56px;border-top:1px solid #333;display:flex;justify-content:space-around;align-items:center;color:{mu};font-size:11px"><span>Início</span><span>Desafios</span><span>Calendário</span><span>Notícias</span><span>Mais</span></div>
</body></html>'''
R = {
 'e': lambda fg, mu: f'<div style="display:flex;justify-content:space-around"><div><div style="color:{mu};font-size:12px">Frequência cardíaca</div><div style="font-size:28px;font-weight:700;color:#ef5350">172<span style="font-size:13px"> bpm</span></div></div><div><div style="color:{mu};font-size:12px">Ritmo</div><div style="font-size:28px;font-weight:700;color:#42a5f5">4:58<span style="font-size:13px">/km</span></div></div></div>',
 'f': lambda fg, mu: f'<div style="padding:0 20px"><div style="color:{mu};font-size:13px">Ritmo de limiar de lactato</div><div style="font-size:36px;font-weight:300">5:03</div><div style="color:{mu};font-size:13px;margin-top:8px">FC de limiar de lactato</div><div style="font-size:36px;font-weight:300">165</div></div>',

 'a': lambda fg, mu: f'<div style="display:flex;justify-content:space-around;text-align:center"><div><div style="color:{mu};font-size:13px">● Frequência cardíaca</div><div style="font-size:30px;font-weight:700">168 <span style="font-size:15px;font-weight:400">bpm</span></div></div><div><div style="color:{mu};font-size:13px">● Ritmo</div><div style="font-size:30px;font-weight:700">5:10 <span style="font-size:15px;font-weight:400">/km</span></div></div></div>',
 'b': lambda fg, mu: f'<div style="padding:0 18px"><div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #333"><span style="color:{mu}">Frequência cardíaca</span><span style="color:#e53935;font-weight:700;font-size:18px">168 bpm</span></div><div style="display:flex;justify-content:space-between;padding:10px 0"><span style="color:{mu}">Ritmo</span><span style="color:#1e88e5;font-weight:700;font-size:18px">5:10 min/km</span></div></div>',
 'c': lambda fg, mu: f'<div style="display:flex;justify-content:space-around;text-align:center"><div><div style="font-size:34px;font-weight:300;color:#ef5350">168</div><div style="color:{mu};font-size:11px">bpm</div></div><div><div style="font-size:34px;font-weight:300;color:#42a5f5">5:10</div><div style="color:{mu};font-size:11px">/km</div></div></div>',
 'd': lambda fg, mu: f'<div style="padding:0 18px;font-size:13px;color:{mu}">Último limiar: 16 de dez.<br><span style="font-size:24px;color:{fg};font-weight:600">168 bpm · 5:10 /km</span></div>',
}
with sync_playwright() as p:
    b = p.chromium.launch()
    for tema in ['escuro', 'claro']:
        for k, f in R.items():
          for dsf in ([2.77, 1.85] if k in 'ce' else [2.77]):
            pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=dsf)
            pg.set_content(tela(tema, f)); pg.screenshot(path=str(OUT / f'{tema}-{k}{"-baixa" if dsf < 2 else ""}.jpg'), type='jpeg', quality=80); pg.close()
    b.close()
print(sorted(x.name for x in OUT.iterdir()))
