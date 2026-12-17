# Gera as fontes de números do visor (BMFont) a partir da Roboto Condensed Bold, sem folga em cima/embaixo.
# uso: python3 gerar_fontes.py roboto-condensed-latin-700-normal.woff
import sys, os
from PIL import Image, ImageDraw, ImageFont
FONTE=sys.argv[1]; OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'PaceAlvo/resources/fonts')
for nome,px in (('numdist',47),('numfc',56)):
    f=ImageFont.truetype(FONTE,px); cs='0123456789.:-'
    bb={c:f.getbbox(c,anchor='ls') for c in cs}
    topo=min(b[1] for b in bb.values()); base=-topo; alt=base+max(b[3] for b in bb.values())
    x=1; gl=[]; im=Image.new('L',(512,64),0); d=ImageDraw.Draw(im)
    for c in cs:
        l,t,r,b=bb[c]; w,h=r-l,b-t
        d.text((x-l,1-t),c,font=f,fill=255,anchor='ls')
        gl.append((ord(c),x,1,w,h,l,t-topo,round(f.getlength(c)))); x+=w+2
    assert x<512 and alt<62
    im.save(f'{OUT}/{nome}_0.png')
    with open(f'{OUT}/{nome}.fnt','w') as o:
        o.write(f'info face="Roboto Condensed Bold" size=-{px} bold=1 italic=0 charset="" unicode=1 stretchH=100 smooth=1 aa=1 padding=0,0,0,0 spacing=1,1 outline=0\n')
        o.write(f'common lineHeight={alt} base={base} scaleW=512 scaleH=64 pages=1 packed=0 alphaChnl=1 redChnl=0 greenChnl=0 blueChnl=0\npage id=0 file="{nome}_0.png"\nchars count={len(gl)}\n')
        for g in gl: o.write('char id=%d x=%d y=%d width=%d height=%d xoffset=%d yoffset=%d xadvance=%d page=0 chnl=15\n'%g)
    print(nome,'altura',alt,'largura 0:',gl[0][7])
