# Porta da lógica contarTiros() de PaceAlvo.mc: confere a contagem nos formatos em que o relógio pode entregar o treino.
import re, subprocess
def ler(t):
    for m in re.finditer(r'(?<!\d)(\d{1,2})/(\d{1,2})(?!\d)',t or ''):
        k,n=int(m[1]),int(m[2])
        if n>=2 and 1<=k<=n: return k,n
def antes(t,sinais):  # lerNumeroAntes
    t=(t or '').lower()
    for s in sinais:
        i=t.find(s)
        if i<0: continue
        m=re.search(r'(\d+) *$',t[:i])
        if m and len(m[1])<=2 and int(m[1])>=2: return int(m[1])
total=lambda t:(ler(t) or (0,None))[1] or antes(t,['tiro'])
desc=lambda i:i in('REST','RECOVERY'); forte=lambda i:i in('ACTIVE','INTERVAL')
def rodar(passos,seg=3):
    tiro=0;N=None;no=False;porTexto=False;out=[]
    for i,(intens,txt,*rep) in enumerate(passos):
        prox=passos[i+1][0] if i+1<len(passos) else None
        for _ in range(seg):
            c=ler(txt); n=total(txt); s=''
            t=not desc(intens) and (n is not None or (not porTexto and forte(intens) and prox and (desc(prox) or (tiro>0 and prox=='COOLDOWN'))))
            if t:
                if not no: tiro+=1
                if n: porTexto=True; N=n
                elif N is None and tiro==1: N=antes(txt,['x','×']) or (rep[0] if rep and 2<=rep[0]<=50 else None)
                if c and c[0]>tiro: tiro=c[0]
                if N and tiro>N: tiro=N
                s=f'TIRO {tiro}'+(f'/{N}' if N else '')
            elif tiro>0 and intens!='COOLDOWN' and (tiro<N if N else (desc(intens) and prox and forte(prox))): s=f'PRÓX {tiro+1}'+(f'/{N}' if N else '')
            no=bool(t)
        out.append(s)
    return out
def treino(txt,rec='RECOVERY',n=4,fim=True,aq='WARMUP',forte='ACTIVE',rt='',*rep):
    ps=[p for k in range(1,n+1) for p in((forte,txt(k),*rep),(rec,rt))]
    return [(aq,'Aquecimento')]+(ps if fim else ps[:-1])+[('COOLDOWN','Desaquecimento')]
certo=['','TIRO 1/4','PRÓX 2/4','TIRO 2/4','PRÓX 3/4','TIRO 3/4','PRÓX 4/4','TIRO 4/4','','']
sem=[x.split('/')[0] for x in certo]
# treino do Pace: "4 tiros" / "Recuperação"
assert rodar(treino(lambda k:'4 tiros',rt='Recuperação'))==certo
assert rodar(treino(lambda k:'4 tiros',rec='ACTIVE',rt='Recuperação',aq='ACTIVE'))==certo   # mesmo se o relógio não souber o tipo do passo
assert rodar(treino(lambda k:f'Principal {k}/4'))==certo          # texto muda a cada tiro
assert rodar(treino(lambda k:'Principal 1/4'))==certo              # texto fixo: conta sozinho
assert rodar(treino(lambda k:f'Principal {k}/4',rec='ACTIVE'))==certo
# treinos de outros apps
assert rodar(treino(lambda k:'4x800m'))==certo
assert rodar(treino(lambda k:'4 × 1 km forte'))==certo
assert rodar(treino(lambda k:'','RECOVERY',4,True,'WARMUP','ACTIVE','',4))==certo   # repetições informadas pelo relógio
assert rodar(treino(lambda k:''))==sem                              # sem nenhuma informação: só o número do tiro
assert rodar(treino(lambda k:'4x800m',fim=False))==certo[:8]+['']   # sem recuperação depois do último tiro
assert rodar([('WARMUP',''),('ACTIVE','15m'),('COOLDOWN','')])==['']*3  # limiar contínuo
assert ler('800m 4:36-4:29/km Pace') is None
# o texto que o Pace envia traz o total que o visor lê
js="""import {textoIntervals as t} from './docs/estrutura.js';
const s=n=>[{reps:1,secao:'Aquecimento',passos:[{zona:'E',min:356,max:391,dist_m:2000}]},{reps:n,secao:'Principal',passos:[{zona:'T',min:294,max:302,dist_m:1200},{zona:'rec',min:391,max:481,tempo_s:90}]},{reps:1,secao:'Desaquecimento',passos:[{zona:'E',min:356,max:391,dist_m:1000}]}];
console.log(t(s(3)))"""
import os; raiz=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
out=subprocess.run(['node','--input-type=module','-e',js],cwd=raiz,capture_output=True,text=True,check=True).stdout
passos=[l for l in out.splitlines() if l.startswith('- ')]
assert [total(l) for l in passos]==[None,3,None,None],passos
assert [l.split('intensity=')[1] for l in passos]==['warmup','interval','recovery','cooldown']
print('OK: contador de tiros')
