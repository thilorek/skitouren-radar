import urllib.request,datetime,json,re,os,sys
d=datetime.date.today();y=d-datetime.timedelta(1);t=d+datetime.timedelta(1)
U=open('scripts/probe_urls.txt').read().split()
os.makedirs('out',exist_ok=True)
for i,u in enumerate(U):
    u=u.replace('{d}',str(d)).replace('{y}',str(y)).replace('{t}',str(t))
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'skitouren-radar (private, github.com/thilorek/Skitouren-Radar)','Origin':'https://thilorek.github.io'}),timeout=40)
        b=r.read();s=f"{r.status} len={len(b)} cors={r.headers.get('Access-Control-Allow-Origin')} ct={r.headers.get('Content-Type')} lm={r.headers.get('Last-Modified')}"
    except Exception as e: b=b'';s='FEHLER '+repr(e)[:200]
    n=f"{i:02d}"
    open('out/index.txt','a').write(f"{n} {s} {u}\n")
    if b: open(f'out/{n}.txt','wb').write(b[:1500000])
