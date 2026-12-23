# Porta da lógica contarTiros() de PaceAlvo.mc: confere a contagem nos formatos em que o relógio pode entregar o treino.
import re
def ler(t):
    for m in re.finditer(r'(?<!\d)(\d{1,2})/(\d{1,2})(?!\d)',t or ''):
        k,n=int(m[1]),int(m[2])
        if n>=2 and 1<=k<=n: return k,n
desc=lambda i:i in('REST','RECOVERY'); forte=lambda i:i in('ACTIVE','INTERVAL')
def rodar(passos,seg=3):
    tiro=0;N=None;no=False;out=[]
    for i,(intens,txt) in enumerate(passos):
        prox=passos[i+1][0] if i+1<len(passos) else None
        for _ in range(seg):
            c=ler(txt); t=not desc(intens) and (c is not None or (N is None and forte(intens) and prox and desc(prox))); s=''
            if t:
                if not no: tiro+=1
                if c: N=c[1]; tiro=min(max(tiro,c[0]),N)
                s=f'TIRO {tiro}'+(f'/{N}' if N else '')
            elif tiro>0 and intens!='COOLDOWN' and (tiro<N if N else (desc(intens) and prox and forte(prox))): s=f'PRÓX {tiro+1}'+(f'/{N}' if N else '')
            no=bool(t)
        out.append(s)
    return out
def treino(txt,rec='RECOVERY',n=4): return [('WARMUP','Aquecimento')]+[p for k in range(1,n+1) for p in(('ACTIVE',txt(k)),(rec,''))]+[('COOLDOWN','Desaquecimento')]
certo=['','TIRO 1/4','PRÓX 2/4','TIRO 2/4','PRÓX 3/4','TIRO 3/4','PRÓX 4/4','TIRO 4/4','','']
assert rodar(treino(lambda k:f'Principal {k}/4'))==certo          # texto muda a cada tiro
assert rodar(treino(lambda k:'Principal 1/4'))==certo              # texto fixo: conta sozinho
assert rodar(treino(lambda k:f'Principal {k}/4',rec='ACTIVE'))==certo  # recuperação marcada como ativa
assert rodar(treino(lambda k:''))==[x.split('/')[0] for x in certo]    # sem texto: sem o total
assert rodar([('WARMUP',''),('ACTIVE','15m'),('COOLDOWN','')])==['']*3  # limiar contínuo
assert ler('800m 4:36-4:29/km Pace') is None
print('OK: contador de tiros')
