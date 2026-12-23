# Simulação do visor Pace Alvo (Forerunner 945, 240x240). uso: python3 simulacao_tela.py <pasta das fontes> <saida.png>
# Tamanhos: fontes de texto = altura da linha / 1,32; fontes numéricas do 945: dígito ocupa 60% (MEDIUM) e 55% (HOT) da linha.
import math, sys, glob
from PIL import Image, ImageDraw, ImageFont
D=sys.argv[1]
FC=glob.glob(D+'/**/roboto-condensed-latin-700-normal.woff',recursive=True)[0]
FB=glob.glob(D+'/**/roboto-latin-900-normal.woff',recursive=True)[0]
F={'XTINY':(FC,14.4,19),'TINY':(FC,19.7,26),'LARGE':(FC,28,37),'NMED':(FC,45,54),'MILD':(FC,38,45),'HOT':(FB,63,82),'DIST':(FC,47,34),'FC':(FC,56,42)}
S=4; W=H=240
RED=(220,30,30); BLUE=(20,70,200); GREEN=(0,140,40); GRAY=(110,110,110); ORANGE=(240,130,0); BLK=(15,15,15); LG=(170,170,170)
ZC=[GRAY,BLUE,GREEN,ORANGE,RED]
fo=lambda f:ImageFont.truetype(F[f][0],F[f][1]*S)
wid=lambda txt,f:fo(f).getlength(txt)/S
lh=lambda f:F[f][2]
def tela(p,novo):
    im=Image.new('RGB',(W*S,H*S),(245,245,240)); d=ImageDraw.Draw(im); caixas=[]
    def t(x,y,txt,f,c=BLK,anc='m'):
        ft=fo(f); cap=-ft.getbbox('0',anchor='ls')[1]
        pos=(x*S,y*S+cap/2); d.text(pos,txt,font=ft,fill=c,anchor=anc+'s')
        b=d.textbbox(pos,txt,font=ft,anchor=anc+'s'); caixas.append((txt,[round(v/S,1) for v in b]))
    cx=cy=120; r=113
    P=lambda rr,aa:((cx+rr*math.cos(aa))*S,(cy-rr*math.sin(aa))*S)
    def arc(rc,e,a0,a1,c):
        q=rc+e/2; d.arc([(cx-q)*S,(cy-q)*S,(cx+q)*S,(cy+q)*S],360-a1,360-a0,fill=c,width=int(e*S))
    arc(r,9,111,150,BLUE); arc(r,9,70,110,GREEN); arc(r,9,30,69,RED)
    a=math.radians(150-120*p['f']); d.polygon([P(r-6,a),P(r-21,a+.1),P(r-21,a-.1)],fill=p['cor'])
    for ang,txt,dx in((110,p['lim'][0],-4),(70,p['lim'][1],4)):
        aa=math.radians(ang); t(cx+(r-27)*math.cos(aa)+dx,cy-(r-27)*math.sin(aa)+3,txt,'TINY')
    yL=127; yMed=yL-3-13; fc=p['modo']=='fc'
    t(cx,yMed,p['med'],'XTINY' if fc else 'TINY'); topo=50; base=yMed-14
    t(cx,topo+(base-topo)/2+2,p['val'],'HOT',p['cor'])
    d.line((0,yL*S,W*S,yL*S),fill=LG,width=2*S); d.line((cx*S,yL*S,cx*S,(197 if p.get('tiro') else 210)*S),fill=LG,width=2*S)
    yRot=yL+2+9; n,_,u=p['falt'].partition(' ')
    if novo:
        xe,xd=120-51,120+51; yVal=yRot+28; yPe=yRot+55
        def g(x,y,txt,f,c=BLK):
            f=next((k for k in (f,'DIST','MILD','LARGE') if wid(txt,k)<=93),'LARGE'); t(x,y,txt,f,c)
        t(xe,yRot,'FALTAM'+(' · '+u if u else ''),'XTINY'); g(xe,yVal,n[:4] if u else n,'DIST'); t(xe+12,yPe,p['de'].replace('.00',''),'XTINY')
        if fc: t(xd,yRot,'PACE','XTINY'); g(xd,yVal,p['pace'],'DIST'); t(xd-12,yPe,p['ped'],'XTINY')
        else: t(xd,yRot,'FC · ZONA %d'%p['z'],'XTINY'); g(xd-2,yVal+4,p['fc'],'FC',ZC[p['z']-1])
    else:
        xe,xd=72,168; yVal=yRot+9+18-1; yPe=yVal+18+9-6
        t(xe,yRot,'FALTAM','XTINY'); wn=wid(n,'LARGE'); x0=xe-(wn+3+wid(u,'XTINY'))/2
        t(x0,yVal,n,'LARGE',anc='l'); t(x0+wn+3,yVal+4,u,'XTINY',anc='l'); t(xe+10,yPe,p['de'],'XTINY')
        if fc: t(xd,yRot,'PACE','XTINY'); t(xd,yVal,p['pace'],'LARGE'); t(xd-10,yPe,p['ped'],'XTINY')
        else: t(xd,yRot,'FC · ZONA %d'%p['z'],'XTINY'); t(xd,yVal+3,p['fc'],'NMED',ZC[p['z']-1])
    for k in range(5):
        a0=225+k*18; at=p['z']==k+1; arc(r+2 if at else r+1,15 if at else 6,a0+1,a0+17,ZC[k])
    if p.get('tiro'):
        lw=wid(p['tiro'],'TINY')/2+6
        d.rounded_rectangle([(cx-lw)*S,201*S,(cx+lw)*S,219*S],radius=9*S,fill=BLK if p['tiro'][0]=='T' else (85,85,85))
        t(cx,210,p['tiro'],'TINY',(255,255,255))
    m=Image.new('L',im.size,0); ImageDraw.Draw(m).ellipse((0,0,W*S,H*S),fill=255)
    return im.resize((480,480),Image.LANCZOS),m.resize((480,480),Image.LANCZOS),caixas
G=GREEN
C=[('Tiro de 400 m',dict(lim=('4:21','4:13'),f=.55,cor=G,med='PACE MÉDIO 5:42',modo='pace',val='4:16',falt='280 m',de='de 400 m',z=4,fc='168',tiro='TIRO 2/8')),
('Aquecimento',dict(lim=('6:31','5:56'),f=.5,cor=G,med='PACE MÉDIO 6:12',modo='pace',val='6:12',falt='1.35 km',de='de 2.00 km',z=1,fc='128')),
('Longo de sábado (pela FC)',dict(lim=('130','150'),f=.62,cor=G,med='FC',modo='fc',val='148',falt='3.20 km',de='de 5.00 km',pace='6:05',ped='média 6:10',z=2))]
if __name__=='__main__':
    ft=lambda n:ImageFont.truetype(FC,n)
    o=Image.new('RGB',(1680,1180),(25,25,25)); d=ImageDraw.Draw(o)
    for j,(l,c) in enumerate((('HOJE',(170,170,170)),('NOVO',(255,170,60)))):
        y=80+j*550; d.text((62,y+240),l,font=ft(38),fill=c,anchor='mm')
        for i,(nome,p) in enumerate(C):
            x=140+i*510
            if j==0: d.text((x+240,40),nome,font=ft(34),fill=(255,255,255),anchor='mm')
            im,m,cx=tela(p,j==1); o.paste(im,(x,y),m)
            if j: print(nome,cx[4:])
    o.save(sys.argv[2])
