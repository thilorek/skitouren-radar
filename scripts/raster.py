"""Farbflächen der Karte: Wettermodell auf einem Raster über den Alpen, verdichtet auf Tageswerte.
Höchstens alle 5 Stunden neu (Open-Meteo erlaubt 10.000 Abrufe pro Tag, ein Lauf braucht gut 1.200)."""
import datetime as dt, json, os, sys, time, urllib.request
V = 2
SEITE = 'https://thilorek.github.io/skitouren-radar/daten/raster.json'
ZIEL = 'site/daten/raster.json'
LAT0, LAT1, NY = 44.5, 48.1, 25
LON0, LON1, NX = 5.8, 15.4, 49
os.makedirs('site/daten', exist_ok=True)
def hole(u, versuche=1):
    for v in range(versuche):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'skitouren-radar (privat)'}), timeout=90))
        except Exception as e: print(v+1, repr(e)[:150], file=sys.stderr); time.sleep(20*(v+1) if versuche > 1 else 0)
def schreibe(d):
    json.dump(d, open(ZIEL, 'w'), separators=(',', ':')); print('raster.json', os.path.getsize(ZIEL), d['stand'])
alt = hole(SEITE); jetzt = dt.datetime.now(dt.timezone.utc)
if alt and alt.get('v') == V and jetzt-dt.datetime.fromisoformat(alt['stand']) < dt.timedelta(hours=5):
    schreibe(alt); sys.exit()

VAR = 'snowfall,wind_speed_10m,wind_gusts_10m,sunshine_duration,snow_depth,visibility,temperature_900hPa,temperature_800hPa,temperature_700hPa'
punkte = [(LAT0+(LAT1-LAT0)*y/(NY-1), LON0+(LON1-LON0)*x/(NX-1)) for y in range(NY) for x in range(NX)]
roh = []
for i in range(0, len(punkte), 50):
    t = punkte[i:i+50]
    d = hole('https://api.open-meteo.com/v1/forecast?latitude='+','.join(f'{a:.3f}' for a, _ in t)+'&longitude='+','.join(f'{b:.3f}' for _, b in t)
             + f'&hourly={VAR}&past_days=6&forecast_days=7&timezone=Europe%2FBerlin', 4)
    if not d:
        print('Raster unvollständig, alter Stand bleibt'); schreibe(alt) if alt and alt.get('v') == V else None; sys.exit()
    roh += [x['hourly'] for x in d]; time.sleep(6)
zeit = roh[0]['time']; tage = sorted({z[:10] for z in zeit}); idx = {z: i for i, z in enumerate(zeit)}
def werte(h, k, a, b): return [x for x in h[k][a:b] if x is not None]
def mit(a, n=0): return round(sum(a)/len(a), n) if a else None
def q9(a): return round(sorted(a)[min(len(a)-1, int(.9*len(a)))]) if a else None
f = {k: [] for k in ('schnee', 'wind', 'boe', 'max1000', 'max2000', 'max3000', 'tWind', 'tBoe', 't1000', 't2000', 't3000', 'sonne', 'sicht', 'hs')}
HPA = {'1000': '900', '2000': '800', '3000': '700'}
enden = tage[1:]                                   # Blöcke: 24 Stunden bis 8 Uhr dieses Tages
for e in enden:
    b = idx[e+'T08:00']; a = b-24
    f['schnee'].append([round(sum(werte(h, 'snowfall', a, b)), 1) for h in roh])
    f['wind'].append([mit(werte(h, 'wind_speed_10m', a, b)) for h in roh])
    f['boe'].append([q9(werte(h, 'wind_gusts_10m', a, b)) for h in roh])
    for m, p in HPA.items(): f['max'+m].append([round(max(w)) if (w := werte(h, f'temperature_{p}hPa', a, b)) else None for h in roh])
    f['tWind'].append([mit(werte(h, 'wind_speed_10m', b, b+8)) for h in roh])
    f['tBoe'].append([round(max(w)) if (w := werte(h, 'wind_gusts_10m', b, b+8)) else None for h in roh])
    for m, p in HPA.items(): f['t'+m].append([mit(werte(h, f'temperature_{p}hPa', b, b+8)) for h in roh])
    f['sonne'].append([round(sum(werte(h, 'sunshine_duration', b, b+8))/3600, 1) for h in roh])
    f['sicht'].append([round(sorted(w)[len(w)//2]/1000) if (w := werte(h, 'visibility', b, b+8)) else None for h in roh])
    f['hs'].append([round(h['snow_depth'][b]*100) if h['snow_depth'][b] is not None else None for h in roh])
for k, v in f.items(): print(k, 'Lücken je Tag', [sum(x is None for x in t) for t in v], 'max', max((x for t in v for x in t if x is not None), default=None))
schreibe({'v': V, 'stand': jetzt.isoformat(), 'lat': [LAT0, LAT1, NY], 'lon': [LON0, LON1, NX], 'tage': enden, 'f': f})
