import math
from PIL import Image, ImageDraw, ImageFont
FC='/tmp/fnt/fontsource-roboto-condensed-5.3.1/files/roboto-condensed-latin-700-normal.woff'
FB='/tmp/fnt/fontsource-roboto-5.3.1/files/roboto-latin-900-normal.woff'
F={'XTINY':(FC,13,19),'TINY':(FC,17,26),'SMALL':(FC,19,29),'MEDIUM':(FC,22,34),'LARGE':(FC,24,37),
   'MILD':(FC,28,45),'NMED':(FC,34,54),'HOT':(FB,46,82)}
S=4
RED=(220,30,30); BLUE=(20,70,200); GREEN=(0,140,40); GRAY=(130,130,130); ORANGE=(240,130,0); BLK=(15,15,15); LG=(170,170,170)
ZC=[GRAY,BLUE,GREEN,ORANGE,RED]
def tela(arq,p):
    W=H=240
    im=Image.new('RGB',(W*S,H*S),(245,245,240)); d=ImageDraw.Draw(im)
    def t(x,y,txt,f,c=BLK):
        path,px,lh=F[f]; fo=ImageFont.truetype(path,px*S)
        bb=d.textbbox((0,0),txt,font=fo,anchor='ls'); cap=-fo.getbbox('0',anchor='ls')[1]
        d.text((x*S-(bb[2]-bb[0])/2-bb[0], y*S+cap/2),txt,font=fo,fill=c,anchor='ls')
    lh=lambda f:F[f][2]
    def wid(txt,f):
        path,px,_=F[f]; fo=ImageFont.truetype(path,px*S); bb=d.textbbox((0,0),txt,font=fo); return (bb[2]-bb[0])/S
    def tl(x,y,txt,f,c=BLK):
        path,px,_=F[f]; fo=ImageFont.truetype(path,px*S); cap=-fo.getbbox('0',anchor='ls')[1]
        d.text((x*S,y*S+cap/2),txt,font=fo,fill=c,anchor='ls')
    def vu(x,y,txt):
        if ' ' not in txt: t(x,y,txt,'LARGE'); return
        n,u=txt.split(' '); wn=wid(n,'LARGE'); wu=wid(u,'XTINY'); x0=x-(wn+3+wu)/2
        tl(x0,y,n,'LARGE'); tl(x0+wn+3,y+4,u,'XTINY')
    cx=cy=120; r=113; box=((cx-r)*S,(cy-r)*S,(cx+r)*S,(cy+r)*S)
    P=lambda rr,aa:((cx+rr*math.cos(aa))*S,(cy-rr*math.sin(aa))*S)
    def tri(angdeg,c):
        a=math.radians(angdeg); d.polygon([P(r-6,a),P(r-21,a+0.1),P(r-21,a-0.1)],fill=c)
    # PIL arc: angles clockwise from 3 o'clock; garmin ccw. garmin a -> PIL 360-a
    def tri2(angdeg,c):
        a=math.radians(angdeg); d.polygon([P(r-6,a),P(r-19,a+0.1),P(r-19,a-0.1)],fill=c)
    def arc(a0,a1,c): d.arc(box,360-a1,360-a0,fill=c,width=9*S)
    arc(111,150,BLUE); arc(70,110,GREEN); arc(30,69,RED)
    tri(150-120*p['f'],p['cor'])
    rl=r-27
    for ang,txt,dx in((110,p['lim'][0],-4),(70,p['lim'][1],4)):
        aa=math.radians(ang); t(cx+rl*math.cos(aa)+dx,cy-rl*math.sin(aa)+3,txt,'TINY')
    yL=int(H*0.53); yMed=yL-3-lh('TINY')//2
    t(cx,yMed,p['med'],'TINY' if p['modo']!='fc' else 'XTINY')
    topo=int(H*0.21); base=yMed-lh('TINY')//2-1; esp=base-topo
    fonte='HOT' if lh('HOT')*0.55<=esp else 'NMED'
    t(cx,topo+esp/2+2,p['val'],fonte,p['cor'])
    d.line((0,yL*S,W*S,yL*S),fill=LG,width=2*S); d.line((cx*S,yL*S,cx*S,(H-30)*S),fill=LG,width=2*S)
    xe=cx-W*0.2; xd=cx+W*0.2
    yRot=yL+2+lh('XTINY')//2; yVal=yRot+lh('XTINY')//2+lh('LARGE')//2-1; yPe=yVal+lh('LARGE')//2+lh('XTINY')//2-6
    t(xe,yRot,'FALTAM','XTINY'); vu(xe,yVal,p['falt']); t(xe+10,yPe,p['de'],'XTINY')
    if p['modo']=='fc':
        t(xd,yRot,'PACE','XTINY'); t(xd,yVal,p['pace'],'LARGE'); t(xd-10,yPe,p['ped'],'XTINY')
    else:
        t(xd,yRot,'FC · ZONA %d'%p['z'],'XTINY'); t(xd,yVal+3,p['fc'],'NMED',ZC[p['z']-1])
    for k in range(5):
        a0=225+k*18; atual=(p.get('zfc')==k+1)
        rr=r+2 if atual else r+1; bx=((cx-rr)*S,(cy-rr)*S,(cx+rr)*S,(cy+rr)*S)
        d.arc(bx,360-(a0+17),360-(a0+1),fill=ZC[k],width=(15 if atual else 6)*S)
    m=Image.new('L',im.size,0); ImageDraw.Draw(m).ellipse((0,0,W*S,H*S),fill=255)
    out=Image.new('RGB',im.size,(25,25,25)); out.paste(im,(0,0),m); out.resize((W*2,H*2),Image.LANCZOS).save(arq)
