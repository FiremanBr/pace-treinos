# Simulação do visor Pace Visual (Forerunner 945, 240x240). uso: python3 simulacao_visual.py <pasta das fontes> <saida.png>
import math, sys, glob
from PIL import Image, ImageDraw, ImageFont
D=sys.argv[1]
RC=glob.glob(D+'/**/roboto-condensed-latin-700-normal.woff',recursive=True)[0]
RB=glob.glob(D+'/**/roboto-latin-900-normal.woff',recursive=True)[0]
F={'XT':(RC,14.4),'TXT':(RC,22),'HERO':(RB,66),'PACE':(RB,58),'DIST':(RC,45),'FC':(RC,56),'MED':(RC,34)}
S=4; W=240
# cores da paleta do 945
VERDE,AZUL,VERM,PRETO,BRANCO,CINZA=(0,170,0),(0,0,255),(255,0,0),(0,0,0),(255,255,255),(170,170,170)
ZC=[(85,85,85),AZUL,VERDE,(255,85,0),VERM]
fo=lambda f:ImageFont.truetype(F[f][0],F[f][1]*S)
wid=lambda t,f:fo(f).getlength(t)/S
cap=lambda f:-fo(f).getbbox('0',anchor='ls')[1]/S
def tela(p):
    im=Image.new('RGB',(W*S,W*S),BRANCO); d=ImageDraw.Draw(im)
    def t(x,y,txt,f,c,anc='m',dr=d): dr.text((x*S,(y+cap(f)/2)*S),txt,font=fo(f),fill=c,anchor=anc+'s')
    R=lambda x0,y0,x1,y1,c:d.rectangle((x0*S,y0*S,x1*S-1,y1*S-1),fill=c)
    # painel do ritmo: a cor e a palavra dizem o que fazer
    pc={'ok':VERDE,'lento':AZUL,'rapido':VERM,None:PRETO}[p['sit']]; tc=PRETO if p['sit']=='ok' else BRANCO
    R(0,0,240,109,pc)
    t(120,24,p['acao'],'TXT',tc)
    t(120,60,p['val'],'HERO' if wid(p['val'],'HERO')<=166 else 'PACE',tc)
    if p.get('alvo'): t(120,97,p['alvo'],'TXT',tc)
    # faixa da etapa: enche de preto conforme a etapa anda
    y0,y1=110,132; x=round(240*p['prog'])
    for a,b,fundo,letra in((0,x,PRETO,BRANCO),(x,240,CINZA,PRETO)):
        if b<=a: continue
        l=Image.new('RGB',((b-a)*S,(y1-y0)*S),fundo); dl=ImageDraw.Draw(l)
        dl.text(((120-a)*S,((y1-y0)/2+cap('TXT')/2)*S),p['etapa'],font=fo('TXT'),fill=letra,anchor='ms'); im.paste(l,(a*S,y0*S))
    # falta | FC
    R(119,132,121,188,CINZA)
    t(69,141,'FALTAM · '+p['uni'],'XT',PRETO); t(69,166,p['falta'],'DIST',PRETO)
    if p.get('pace'): t(171,141,'PACE','XT',PRETO); t(171,166,p['pace'],'DIST',PRETO)
    else: t(171,141,'FC · ZONA %d'%p['z'],'XT',PRETO); t(169,168,p['fc'],'FC',ZC[p['z']-1])
    # zonas de FC
    for k in range(5):
        a0=225+k*18; at=p['z']==k+1; rc,e=(115,15) if at else (114,6); q=rc+e/2
        d.arc([(120-q)*S,(120-q)*S,(120+q)*S,(120+q)*S],360-a0-17,360-a0-1,fill=ZC[k],width=e*S)
    # pace médio
    n=p['med']; wn=wid(n,'MED'); wl=wid('MÉDIO','XT'); x=120-(wn+5+wl)/2
    t(x+wl,198,'PACE','XT',PRETO,'r'); t(x+wl,212,'MÉDIO','XT',PRETO,'r'); t(x+wl+5,205,n,'MED',PRETO,'l')
    m=Image.new('L',im.size,0); ImageDraw.Draw(m).ellipse((0,0,W*S,W*S),fill=255)
    return im.resize((480,480),Image.LANCZOS),m.resize((480,480),Image.LANCZOS)
b=dict(alvo='ALVO 4:36–4:29',etapa='TIRO 1/4 · 800 m',falta='520',uni='m',prog=.35,fc='163',z=4,med='5:48')
C=[('No ritmo',{**b,'sit':'ok','acao':'NO RITMO','val':'4:33'}),
('Lento demais',{**b,'sit':'lento','acao':'ACELERE 8 s','val':'4:44','falta':'310','prog':.61,'med':'5:44'}),
('Rápido demais',{**b,'sit':'rapido','acao':'SEGURE 7 s','val':'4:22','falta':'690','prog':.14,'fc':'158','z':3}),
('Recuperação',dict(alvo='ALVO 8:01–6:31',etapa='PAUSA 3 min · PRÓX 2/4',falta='1:45',uni='min',prog=.42,fc='151',z=3,med='5:52',sit='ok',acao='NO RITMO',val='7:20')),
('Aquecimento',dict(alvo='ALVO 6:31–5:56',etapa='AQUECIMENTO 2 km',falta='1.50',uni='km',prog=.25,fc='138',z=2,med='6:12',sit='ok',acao='NO RITMO',val='6:12')),
('Longo pela FC',dict(alvo='ALVO 130–150',etapa='CORRIDA 11 km',falta='8.20',uni='km',prog=.25,z=2,med='6:10',sit='rapido',acao='SEGURE',val='154',pace='6:05'))]
if __name__=='__main__':
    ft=lambda n:ImageFont.truetype(RC,n)
    o=Image.new('RGB',(1620,1180),(25,25,25)); d=ImageDraw.Draw(o)
    for i,(nome,p) in enumerate(C):
        x=45+(i%3)*525; y=75+(i//3)*565
        d.text((x+240,y-32),nome,font=ft(36),fill=(255,255,255),anchor='mm'); im,m=tela(p); o.paste(im,(x,y),m)
    o.save(sys.argv[2])
