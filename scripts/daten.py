"""Holt, was der Browser nicht direkt laden kann: Schweizer Messstationen (SLF)
und verkleinerte Grenzen der Lawinenregionen. Schreibt nach site/daten/."""
import json, math, os, re, sys, time, urllib.request, datetime as dt
ZIEL = 'site/daten'; os.makedirs(ZIEL, exist_ok=True)
SLF = 'https://measurement-api.slf.ch/public/api/imis'
def hole(u):
    for v in range(3):
        try:
            r = urllib.request.Request(u, headers={'User-Agent': 'skitouren-radar (privat; github.com/thilorek/Skitouren-Radar)'})
            return json.load(urllib.request.urlopen(r, timeout=60))
        except Exception as e:
            print('Versuch', v+1, u, e, file=sys.stderr); time.sleep(4)
    return None
def zeit(s): return dt.datetime.fromisoformat(s.replace('Z', '+00:00'))
def km(a, b, c, d):
    r = math.pi/180
    return 12742*math.asin(math.sqrt(math.sin((c-a)*r/2)**2+math.cos(a*r)*math.cos(c*r)*math.sin((d-b)*r/2)**2))

regionen = [(float(a), float(b), int(h)) for l, a, b, h in re.findall(r"^\s*\['[^']+','[^']+','(\w+)',([\d.]+),([\d.]+),(\d+)\]", open('site/regionen.js').read(), re.M) if l in ('CH', 'IT', 'AT', 'FR')]
def schweiz():
    stationen, mess = hole(SLF+'/stations'), hole(SLF+'/measurements')
    if not stationen or not mess: return []
    nach = {}
    for m in mess: nach.setdefault(m['station_code'], []).append(m)
    aus = []
    for s in stationen:
        reihe = sorted(nach.get(s['code'], []), key=lambda m: m['measure_date'])
        hs = [(zeit(m['measure_date']), m['HS']) for m in reihe if m.get('HS') is not None]
        if s['type'] != 'SNOW_FLAT' or not hs: continue
        letzte = reihe[-1]; t, h = hs[-1]
        d = {'n': s['label'], 'lat': round(s['lat'], 4), 'lon': round(s['lon'], 4), 'h': round(s['elevation']), 'z': t.isoformat(),
             'hs': round(h), 'd24': round(h-hs[0][1]) if t-hs[0][0] > dt.timedelta(hours=20) else None, 'd72': None,
             't': letzte.get('TA_30MIN_MEAN'), 'b': None, 'q': 'SLF'}
        b = [m['VW_30MIN_MAX'] for m in reihe if m.get('VW_30MIN_MAX') is not None]
        if b: d['b'] = round(max(b)*3.6)
        if any(abs(s['elevation']-r[2]) <= 500 and km(r[0], r[1], s['lat'], s['lon']) <= 15 for r in regionen):
            lang = hole(f"{SLF}/station/{s['code']}/measurements?period_in_days=3") or []
            alt = sorted((zeit(m['measure_date']), m['HS']) for m in lang if m.get('HS') is not None)
            if alt and t-alt[0][0] > dt.timedelta(hours=66): d['d72'] = round(h-alt[0][1])
            time.sleep(.3)
        aus.append(d)
    return aus
def schreibe(name, d):
    json.dump(d, open(f'{ZIEL}/{name}', 'w'), ensure_ascii=False, separators=(',', ':')); print(name, os.path.getsize(f'{ZIEL}/{name}'))

s = schweiz(); print('Schweizer Stationen:', len(s), 'mit 72 h:', sum(x['d72'] is not None for x in s))
schreibe('schweiz.json', {'stand': dt.datetime.now(dt.timezone.utc).isoformat(), 'stationen': s})

g = hole('https://regions.avalanches.org/micro-regions.geojson')
if not g: sys.exit('Lawinenregionen nicht erreichbar')
aus = []
for f in g['features']:
    i = f['properties']['id']
    if not re.match(r'(DE|AT|CH|LI|IT|FR|SI|NO)-', i): continue
    ge = f['geometry']; polys = [ge['coordinates']] if ge['type'] == 'Polygon' else ge['coordinates']; neu = []
    for p in polys:
        ringe = []
        for r in p:
            q = []
            for x, y, *_ in r:
                c = [round(x, 3), round(y, 3)]
                if not q or abs(c[0]-q[-1][0])+abs(c[1]-q[-1][1]) >= .006: q.append(c)
            if len(q) > 3: q.append(q[0]) if q[0] != q[-1] else None; ringe.append(q)
        if ringe: neu.append(ringe)
    if neu: aus.append({'type': 'Feature', 'properties': {'id': i}, 'geometry': {'type': 'MultiPolygon', 'coordinates': neu}})
schreibe('lawinenregionen.json', {'type': 'FeatureCollection', 'features': aus})
