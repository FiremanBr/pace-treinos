# Simulação do visor Pace Visual (Forerunner 945): porta de onUpdate() de PaceVisual.mc, em 240x240, com as próprias fontes do visor.
# uso: python3 simulacao_visual.py <pasta com @fontsource/roboto-condensed> <saida.png>   (essa fonte só imita a letra pequena do relógio)
import math, os, re, sys, glob
from PIL import Image, ImageDraw, ImageFont
AQUI=os.path.dirname(os.path.abspath(__file__))
RC=glob.glob(sys.argv[1]+'/**/roboto-condensed-latin-700-normal.woff',recursive=True)[0]
XT=ImageFont.truetype(RC,14.4)
VERDE,AZUL,VERM,PRETO,BRANCO,CINZA,CZESC=(0,170,0),(0,0,255),(255,0,0),(0,0,0),(255,255,255),(170,170,170),(85,85,85)
VAZ,VVD,VVM=(0,170,255),(0,255,0),(255,0,0)   # cores vivas (painel e arcos)
VZ=[CINZA,VAZ,VVD,(255,170,0),VVM]
ZC=[CZESC,AZUL,VERDE,(255,85,0),VERM]
class Fonte:
    def __init__(s,proj,nome):
        b=f'{AQUI}/{proj}/resources/fonts/{nome}'; t=open(b+'.fnt').read(); s.im=Image.open(b+'_0.png').convert('L')
        s.alt=int(re.search(r'lineHeight=(\d+)',t)[1]); s.g={chr(int(m[1])):tuple(map(int,m.groups()[1:])) for m in re.finditer(r'char id=(\d+) x=(\d+) y=(\d+) width=(\d+) height=(\d+) xoffset=(-?\d+) yoffset=(-?\d+) xadvance=(\d+)',t)}
    def larg(s,t): return sum(s.g[c][6] for c in t)
F={n:Fonte(p,a) for n,p,a in(('TXT','PaceVisual','txtvis'),('ACAO','PaceVisual','txtacao'),('LIM','PaceVisual','numlim'),('LIMG','PaceVisual','numlimg'),('HERO','PaceVisual','numhero'),('FC','PaceVisual','numfcv'),('DIST','PaceAlvo','numdist'),('MED','PaceAlvo','nummed'))}
seg=lambda s:int(s.split(':')[0])*60+int(s.split(':')[1])
fmt=lambda n:f'{int(n+.5)//60}:{int(n+.5)%60:02d}'
def posicao(v,a,b,fc,sit):
    di,fora=(1,10) if fc else (-1,20); f=.5
    if (v-a)*di<0: f=(1+(v-a)*di/fora)/3
    elif (v-b)*di>0: f=(2+(v-b)*di/fora)/3
    elif a!=b: f=(1+(v-a)/(b-a))/3
    mi,ma=(.35,.65) if sit==0 else (0,1); return min(max(f,mi),ma)
def situacao(v,a,b,fc):
    if fc: return -1 if v<a else 1 if v>b else 0
    return 1 if v<b-3 else -1 if v>a+3 else 0
def tela(p):
    im=Image.new('RGB',(240,240),BRANCO); d=ImageDraw.Draw(im); X=4
    def t(x,y,s,f,c,just='c',v=True):
        f=F[f]; x-=f.larg(s)//2 if just=='c' else 0; y-=f.alt//2 if v else 0
        for ch in s:
            gx,gy,w,h,ox,oy,av=f.g[ch]
            if w and h: im.paste(c,(int(x+ox),int(y+oy)),f.im.crop((gx,gy,gx+w,gy+h)))
            x+=av
    def xt(x,y,s): d.text((x,y+5),s,font=XT,fill=PRETO,anchor='ms')
    def suave(fn):  # formas com 4x de resolução
        g=im.resize((960,960),Image.NEAREST); fn(ImageDraw.Draw(g)); im.paste(g.resize((240,240),Image.BOX))
    def arco(dd,r,e,a0,a1,c): q=(r+e/2)*X; dd.arc([480-q,480-q,480+q,480+q],360-a1,360-a0,fill=c,width=e*X)
    fc=p.get('modo')=='fc'; lim=p.get('lim'); v=p.get('v'); sit=situacao(v,*lim,fc) if lim and v else None
    fundo={0:VVD,1:VVM,-1:VAZ,None:CZESC}[sit]; le=PRETO if sit in(0,-1) else BRANCO
    def formas(dd):
        dd.rectangle([0,0,960,108*X-1],fill=PRETO); dd.pieslice([(120-107)*X,(120-107)*X,(120+107)*X,(120+107)*X],180,360,fill=fundo); dd.rectangle([0,107*X,960,120*X],fill=PRETO)
        for i,(a0,a1,c) in enumerate(((111,150,VAZ),(70,110,VVD),(30,69,VVM))):
            at=sit==i-1; arco(dd,114 if at else 116,11 if at else 6,a0,a1,c if lim else CINZA)
        if lim and sit is not None:
            a=math.radians(150-120*posicao(v,*lim,fc,sit)); ux,uy=math.cos(a),-math.sin(a)
            for r0,l,c in((95.5,7,PRETO),(98,4.5,BRANCO)):
                dd.polygon([((120+ux*r+uy*s)*X,(120+uy*r-ux*s)*X) for r,s in((r0,l),(122,l),(122,-l),(r0,-l))],fill=c)
        arco(dd,115,14,223,317,PRETO); z=p['z']-1; arco(dd,113,18,224+z*18,244+z*18,PRETO)
        for k in range(5):
            at=z==k; arco(dd,113 if at else 115,14 if at else 8,226+k*18,242+k*18,VZ[k])
    suave(formas)
    if sit is None: ac='FC' if fc else 'PACE'
    elif fc: ac=('NO ALVO','SEGURE','PODE SUBIR')[sit]
    elif sit==0: ac='NO RITMO'
    else:
        dif=int((lim[1]-v if sit>0 else v-lim[0])+.5); ac=('SEGURE' if sit>0 else 'ACELERE')+(f' {dif} s' if dif<=99 else '')
    val=(str(v) if v else '--') if fc else (fmt(v) if v else '--:--')
    xv=110 if fc else 120; lv=F['HERO'].larg(val); t(120,40,ac,'ACAO',le); t(xv,77,val,'HERO' if lv<=140 else 'DIST',le)
    if fc: t(xv+lv//2+2,61,'BPM','LIM',le,'l',False)
    if lim:
        for x0,x,q in((0,32,lim[0]),(182,208,lim[1])): q=str(q) if fc else fmt(q); d.rectangle((x0,81,x0+57,107),fill=PRETO); t(x,95,q,'LIMG' if F['LIMG'].larg(q)<=50 else 'LIM',BRANCO)
    d.rectangle((0,108,239,130),fill=PRETO); t(120,107,p['etapa'],'TXT',BRANCO,v=False)
    d.rectangle((119,131,120,187),fill=CINZA)
    xt(69,141,p.get('rot','FALTAM · ')+p['uni']); t(69,165,p['falta'],'DIST',PRETO)
    if fc: xt(171,141,'PACE'); t(171,165,p['pace'],'DIST',PRETO)
    else: xt(171,141,'FC · ZONA %d'%p['z']); t(169,167,p['fc'],'FC',ZC[p['z']-1])
    lr=F['TXT'].larg('PM'); x=120-(lr+5+F['MED'].larg(p['med']))//2
    t(x,192,'PM','TXT',PRETO,'l',False); t(x+lr+5,189,p['med'],'MED',PRETO,'l',False)
    m=Image.new('L',(960,960),0); ImageDraw.Draw(m).ellipse((0,0,959,959),fill=255)
    return im.resize((480,480),Image.BICUBIC),m.resize((480,480),Image.BOX)
P=lambda s:tuple(map(seg,s.split()))
T=dict(lim=P('4:36 4:29'),etapa='TIRO 1/4 · 800 m',uni='m',z=4,fc='163',med='5:48')
FC=dict(modo='fc',lim=(130,150),etapa='CORRIDA 11 km',falta='8.20',uni='km',z=3,pace='6:05',med='6:10')
C=[('No meio do alvo',{**T,'v':seg('4:33'),'falta':'520'}),('Quase saindo do alvo',{**T,'v':seg('4:35'),'falta':'430'}),
('Lento demais',{**T,'v':seg('4:44'),'falta':'310'}),('Rápido demais',{**T,'v':seg('4:22'),'falta':'690','z':3,'fc':'158'}),
('Recuperação',dict(lim=P('8:01 6:31'),v=seg('7:20'),etapa='PAUSA 3 min · PRÓX 2/4',falta='1:45',uni='min',z=3,fc='151',med='5:52')),
('Aquecimento',dict(lim=P('6:31 5:56'),v=seg('6:12'),etapa='AQUECIMENTO 2 km',falta='1.50',uni='km',z=2,fc='138',med='6:12')),
('Treino pela FC',{**FC,'v':146}),('FC acima do alvo',{**FC,'v':154}),('FC bem acima',{**FC,'v':168,'z':4}),('Limite de 5 letras',dict(lim=P('10:30 8:10'),v=seg('9:05'),etapa='PAUSA 3 min · PRÓX 2/4',falta='1:45',uni='min',z=2,fc='131',med='7:52')),('FC abaixo de 100',{**FC,'v':98,'z':1}),
('Corrida sem treino',dict(v=seg('5:58'),etapa='CORRIDA LIVRE',rot='DISTÂNCIA · ',falta='3.42',uni='km',z=2,fc='141',med='6:03'))]
if __name__=='__main__':
    ft=ImageFont.truetype(RC,36); o=Image.new('RGB',(2130,75+565*((len(C)+3)//4)+20),(25,25,25)); d=ImageDraw.Draw(o)
    for i,(n,p) in enumerate(C):
        x=30+(i%4)*525; y=75+(i//4)*565; d.text((x+240,y-32),n,font=ft,fill=(255,255,255),anchor='mm'); a,m=tela(p); o.paste(a,(x,y),m)
    o.save(sys.argv[2])
