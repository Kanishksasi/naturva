"""Minimal QR encoder: byte mode, EC level M, versions 1-6. Used because no QR library is installed."""
import sys
from PIL import Image
EXP=[0]*512; LOG=[0]*256
x=1
for i in range(255):
    EXP[i]=x; LOG[x]=i; x<<=1
    if x&0x100: x^=0x11D
for i in range(255,512): EXP[i]=EXP[i-255]
def gmul(a,b): return 0 if a==0 or b==0 else EXP[LOG[a]+LOG[b]]
def rs_gen(n):
    g=[1]
    for i in range(n):
        ng=[0]*(len(g)+1)
        for j,c in enumerate(g):
            ng[j]^=c; ng[j+1]^=gmul(c,EXP[i])
        g=ng
    return g
def rs(data,n):
    g=rs_gen(n); res=[0]*n
    for b in data:
        f=b^res[0]; res=res[1:]+[0]
        if f:
            for i in range(n): res[i]^=gmul(g[i+1],f)
    return res
# version: (total codewords, ec per block, blocks)
V={1:(26,10,1),2:(44,16,1),3:(70,26,1),4:(100,18,2),5:(134,24,2),6:(172,16,4)}
ALIGN={1:[],2:[6,18],3:[6,22],4:[6,26],5:[6,30],6:[6,34]}
def build(text):
    data=text.encode()
    for ver,(tot,ec,bl) in V.items():
        dc=tot-ec*bl
        if 4+8+8*len(data)<=dc*8: break
    else: raise ValueError("too long")
    bits="0100"+format(len(data),"08b")+"".join(format(b,"08b") for b in data)
    bits+="0"*min(4,dc*8-len(bits))
    bits+="0"*((8-len(bits)%8)%8)
    cw=[int(bits[i:i+8],2) for i in range(0,len(bits),8)]
    pad=[0xEC,0x11]
    while len(cw)<dc: cw.append(pad[(len(cw)-len(bits)//8)%2])
    per=dc//bl; blocks=[cw[i*per:(i+1)*per] for i in range(bl)]
    ecs=[rs(b,ec) for b in blocks]
    out=[]
    for i in range(per):
        for b in blocks: out.append(b[i])
    for i in range(ec):
        for e in ecs: out.append(e[i])
    return ver,out
def matrix(ver,codewords):
    n=17+4*ver; M=[[None]*n for _ in range(n)]
    def finder(r,c):
        for dr in range(-1,8):
            for dc in range(-1,8):
                rr,cc=r+dr,c+dc
                if 0<=rr<n and 0<=cc<n:
                    v=(0<=dr<=6 and 0<=dc<=6 and (dr in(0,6) or dc in(0,6) or (2<=dr<=4 and 2<=dc<=4)))
                    M[rr][cc]=1 if v else 0
    finder(0,0);finder(0,n-7);finder(n-7,0)
    pos=ALIGN[ver]
    for r in pos:
        for c in pos:
            if M[r][c] is not None: continue
            for dr in range(-2,3):
                for dc in range(-2,3):
                    M[r+dr][c+dc]=1 if max(abs(dr),abs(dc))!=1 else 0
    for i in range(8,n-8):
        M[6][i]=M[i][6]=1 if i%2==0 else 0
    M[n-8][8]=1
    reserved=[[M[r][c] is not None for c in range(n)] for r in range(n)]
    for i in range(9):
        for (r,c) in((8,i),(i,8)): reserved[r][c]=True
    for i in range(8):
        reserved[8][n-1-i]=True; reserved[n-1-i][8]=True
    reserved[n-8][8]=True
    bits=[]
    for b in codewords: bits+=[(b>>k)&1 for k in range(7,-1,-1)]
    return M,reserved,bits,n
def place(M,res,bits,n,mask):
    G=[row[:] for row in M]; i=0; up=True; c=n-1
    while c>0:
        if c==6: c-=1
        rows=range(n-1,-1,-1) if up else range(n)
        for r in rows:
            for cc in (c,c-1):
                if not res[r][cc]:
                    bit=bits[i] if i<len(bits) else 0; i+=1
                    m=[(r+cc)%2==0,r%2==0,cc%3==0,(r+cc)%3==0,(r//2+cc//3)%2==0,(r*cc)%2+(r*cc)%3==0,((r*cc)%2+(r*cc)%3)%2==0,((r+cc)%2+(r*cc)%3)%2==0][mask]
                    G[r][cc]=bit^(1 if m else 0)
        up=not up; c-=2
    # format info, EC level M = 00
    d=(0<<3)|mask; f=d<<10
    for k in range(14,9,-1):
        if f&(1<<k): f^=0x537<<(k-10)
    fmt=((d<<10)|f)^0x5412
    fb=[(fmt>>k)&1 for k in range(15)]
    for k in range(6): G[k][8]=fb[k]
    G[7][8]=fb[6];G[8][8]=fb[7];G[8][7]=fb[8]
    for k in range(9,15): G[8][14-k]=fb[k]
    for k in range(8): G[8][n-1-k]=fb[k]
    for k in range(8,15): G[n-15+k][8]=fb[k]
    G[n-8][8]=1
    return G
def penalty(G):
    n=len(G); s=0
    for g in (G,[list(r) for r in zip(*G)]):
        for row in g:
            run=1
            for i in range(1,n):
                if row[i]==row[i-1]: run+=1
                else:
                    if run>=5: s+=run-2
                    run=1
            if run>=5: s+=run-2
    for r in range(n-1):
        for c in range(n-1):
            if G[r][c]==G[r+1][c]==G[r][c+1]==G[r+1][c+1]: s+=3
    pat=[1,0,1,1,1,0,1,0,0,0,0]
    for g in (G,[list(r) for r in zip(*G)]):
        for row in g:
            for i in range(n-10):
                w=row[i:i+11]
                if w==pat or w==pat[::-1]: s+=40
    dark=sum(map(sum,G)); s+=(abs(dark*20-n*n*10)//(n*n))*10
    return s
def make(text,path,scale=14,border=4):
    ver,cw=build(text); M,res,bits,n=matrix(ver,cw)
    best=min((place(M,res,bits,n,m) for m in range(8)),key=penalty)
    size=(n+2*border)*scale; im=Image.new("L",(size,size),255)
    px=im.load()
    for r in range(n):
        for c in range(n):
            if best[r][c]:
                for dy in range(scale):
                    for dx in range(scale): px[(c+border)*scale+dx,(r+border)*scale+dy]=0
    im.save(path); return ver
if __name__=="__main__":
    print("version",make(sys.argv[1],sys.argv[2]))
