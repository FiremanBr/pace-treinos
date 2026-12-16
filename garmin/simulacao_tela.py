# Simulação da tela do Pace Alvo no FR945 com as fontes reais (Roboto Condensed/Black) e a mesma geometria do código
import math, sys
from PIL import Image, ImageDraw, ImageFont
FC='/tmp/fnt/fontsource-roboto-condensed-5.3.1/files/roboto-condensed-latin-700-normal.woff'
FB='/tmp/fnt/fontsource-roboto-5.3.1/files/roboto-latin-900-normal.woff'
# (tamanho do glifo px, altura de linha) conforme a referência do FR945
F={'XTINY':(FC,13,19),'TINY':(FC,17,26),'SMALL':(FC,19,29),'MEDIUM':(FC,22,34),'LARGE':(FC,24,37),
   'MILD':(FC,28,45),'NMED':(FC,34,54),'HOT':(FB,46,82),'THAI':(FB,53,94)}
S=4
RED=(220,30,30); BLUE=(20,70,200); GREEN=(0,140,40); GRAY=(130,130,130); ORANGE=(240,130,0); BLK=(15,15,15); LG=(170,170,170)
def tela(arq, p):
    W=H=240
    im=Image.new('RGB',(W*S,H*S),(245,245,240)); d=ImageDraw.Draw(im)
    def t(x,y,txt,f,c=BLK):
        path,px,lh=F[f]; fo=ImageFont.truetype(path,px*S)
        bb=d.textbbox((0,0),txt,font=fo,anchor='ls')
        # centraliza visualmente pela altura das maiúsculas/dígitos
        cap=fo.getbbox('0',anchor='ls'); ch=-cap[1]
        d.text((x*S-(bb[2]-bb[0])/2-bb[0], y*S+ch/2),txt,font=fo,fill=c,anchor='ls')
    lh=lambda f:F[f][2]
    cx=120; cy=120; r=113
    box=(0+(cx-r)*S,(cy-r)*S,(cx+r)*S,(cy+r)*S)
    if p.get('lim'):
        d.arc(box,210,249,fill=BLUE,width=9*S); d.arc(box,250,290,fill=GREEN,width=9*S); d.arc(box,291,330,fill=RED,width=9*S)
        f=p['f']; a=math.radians(150-120*f); P=lambda rr,aa:((cx+rr*math.cos(aa))*S,(cy-rr*math.sin(aa))*S)
        d.polygon([P(r-6,a),P(r-21,a+0.1),P(r-21,a-0.1)],fill=p['cor'])
        rl=r-25
        for ang,txt,dx in((110,p['lim'][0],-4),(70,p['lim'][1],4)):
            aa=math.radians(ang); t(cx+rl*math.cos(aa)+dx,cy-rl*math.sin(aa)+3,txt,'XTINY')
    yL=int(H*p.get('ylinha',0.56))
    yMed=yL-3-lh('TINY')//2
    t(cx,yMed,p['med'],'TINY' if p['modo']!='fc' else 'XTINY')
    topo=int(H*0.21); base=yMed-lh('TINY')//2-1; esp=base-topo
    fonte=p.get('fonte')
    if not fonte:
        fonte='MILD'
        if lh('HOT')*0.55<=esp: fonte='HOT'
        elif lh('NMED')*0.65<=esp: fonte='NMED'
    t(cx,topo+esp/2+2,p['val'],fonte,p['cor'])
    d.line((0,yL*S,W*S,yL*S),fill=LG,width=2*S); d.line((cx*S,yL*S,cx*S,H*S),fill=LG,width=2*S)
    xe=cx-W*0.2; xd=cx+W*0.2
    yRot=yL+2+lh('XTINY')//2; yVal=yRot+lh('XTINY')//2+lh('MEDIUM')//2-1; yPe=yVal+lh('MEDIUM')//2+lh('XTINY')//2-1
    t(xe,yRot,'FALTAM','XTINY'); t(xe,yVal,p['falt'],'MEDIUM'); t(xe+6,yPe,p['de'],'XTINY')
    t(xd,yRot,p['rotd'],'XTINY'); t(xd,yVal,p['vald'],'MEDIUM',p.get('cord',BLK))
    if p.get('ped'): t(xd-6,yPe,p['ped'],'XTINY')
    if p.get('zpos') is not None:
        bw=11; bx=xd-6-(5*(bw+1))/2
        for k,c in enumerate([GRAY,BLUE,GREEN,ORANGE,RED]):
            d.rectangle(((bx+k*(bw+1))*S,yPe*S,(bx+k*(bw+1)+bw)*S,(yPe+6)*S),fill=c)
        mx=bx+p['zpos']*(bw+1)
        d.polygon([(mx*S,(yPe-1)*S),((mx-4)*S,(yPe-6)*S),((mx+4)*S,(yPe-6)*S)],fill=BLK)
    m=Image.new('L',im.size,0); ImageDraw.Draw(m).ellipse((0,0,W*S,H*S),fill=255)
    out=Image.new('RGB',im.size,(25,25,25)); out.paste(im,(0,0),m)
    out.resize((W*2,H*2),Image.LANCZOS).save(arq)
    return fonte
if __name__=='__main__':
    pass
