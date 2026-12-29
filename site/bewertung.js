// Reine Rechenlogik, ohne Browser testbar. Alle Schwellen stehen in KURVEN.
export const KURVEN = {
  neuschnee: [[0,0],[10,35],[20,60],[35,85],[50,100]],      // cm im Zeitfenster
  waerme:    [[5,100],[20,70],[60,30],[120,0]],             // Summe der Plusgrade je Stunde
  regen:     [[0,0],[1,20],[5,70],[10,100]],                // mm Regen, Abzug
  windVor:   [[30,100],[50,60],[70,20],[90,0]],             // km/h, 90-%-Wert der Böen
  windTag:   [[25,100],[45,60],[60,30],[80,0]],             // km/h, stärkste Böe 8–16 Uhr
  mittelVor: [[20,100],[35,65],[55,20],[75,0]],             // km/h, mittlerer Wind seit dem Neuschnee
  mittelTag: [[15,100],[30,70],[50,25],[70,0]],             // km/h, mittlerer Wind 8–16 Uhr
  sicht:     [[1,0],[5,40],[10,75],[20,100]],               // km
};
export const GEWICHTE = {neuschnee:30, kaelte:20, windVor:15, windTag:10, wetter:25};
export const TEILE = {neuschnee:'Neuschnee', kaelte:'Kalt geblieben', windVor:'Wenig Wind davor', windTag:'Wenig Wind am Tag', wetter:'Sonne und Sicht'};

// Böen und Mittelwind: der schlechtere Wert zählt doppelt
const streng = (a, b) => (2*Math.min(a,b) + Math.max(a,b))/3;
export function kurve(p, x) {
  if (x <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) if (x <= p[i][0]) {
    const [a,b] = p[i-1], [c,d] = p[i];
    return b + (d-b)*(x-a)/(c-a);
  }
  return p[p.length-1][1];
}
const summe = a => a.reduce((s,x) => s+x, 0);
const mittel = a => a.length ? summe(a)/a.length : 0;
export const median = a => { const s=[...a].sort((x,y)=>x-y), n=s.length; return n ? (n%2 ? s[(n-1)/2] : (s[n/2-1]+s[n/2])/2) : null; };
const quantil = (a,q) => { const s=[...a].sort((x,y)=>x-y); return s[Math.min(s.length-1, Math.floor(q*s.length))] ?? 0; };

// Schnee und Regen je Stunde, passend zur Bewertungshöhe statt zur Modellhöhe
export function schneeStunde(h, i) {
  const t = h.temperature_2m[i], p = h.precipitation[i] ?? 0, s = h.snowfall[i] ?? 0;
  if (t == null) return s;
  return t <= 1 ? Math.max(s, p*0.7) : (t > 2 ? 0 : s);
}
function regenStunde(h, i) {
  const t = h.temperature_2m[i], p = h.precipitation[i] ?? 0;
  return t > 1 ? Math.max(0, p - schneeStunde(h,i)/0.7) : 0;
}

// Wind und Böen auf Höhe der Region: freie Strömung zwischen den Druckflächen (rund 1000, 2000, 3000 m).
// Der Bodenwind des Modells gilt oft für den Talboden und ist im Gebirge viel zu schwach.
export function setzeWind(h, hoehe) {
  const [a, b] = hoehe < 2000 ? ['900','800'] : ['800','700'], t = Math.max(0, Math.min(1, (hoehe - (hoehe < 2000 ? 1000 : 2000))/1000));
  const u = h[`wind_speed_${a}hPa`], o = h[`wind_speed_${b}hPa`];
  h.wind = h.time.map((_, i) => u[i] == null || o[i] == null ? h.wind_gusts_10m[i] == null ? null : h.wind_gusts_10m[i]*.6 : u[i] + (o[i]-u[i])*t);
  h.boe = h.wind.map((w, i) => h.wind_gusts_10m[i] == null ? null : Math.max(w ?? 0, h.wind_gusts_10m[i]));
}
export function bewerte(h, tag, fenster, gewichte = GEWICHTE, stationen = [], jetzt = null) {
  const start = h.time.indexOf(tag + 'T00:00');
  if (start < 0) return null;
  const bis = start + 8;
  const stunden = n => { const a = []; for (let i = Math.max(0, bis - n*24); i < bis; i++) a.push(i); return a; };

  const am = []; for (let i = start+8; i < start+16; i++) am.push(i);
  if (am.some(i => h.temperature_2m[i] == null || h.wind_gusts_10m[i] == null)) return null;

  const summen = [1,2,3,4,5].map(n => summe(stunden(n).map(i => schneeStunde(h,i)))), schnee = summen[fenster-1];
  // Wind und Wärme zählen erst, seit der Schnee liegt, der oben ist: rückwärts bis 20 cm
  // oder 90 % des Neuschnees im Fenster erreicht sind. Ohne nennenswerten Neuschnee das ganze Fenster.
  let vor = stunden(fenster);
  const seitSchnee = schnee >= 3;
  if (seitSchnee) { const ziel = Math.min(20, schnee*.9); let s = 0, i = bis; while (s < ziel && i > vor[0]) s += schneeStunde(h, --i); vor = vor.filter(k => k >= i); }
  const regen = summe(vor.map(i => regenStunde(h,i)));
  const plus = summe(vor.map(i => Math.max(0, h.temperature_2m[i] ?? 0)));
  const tmax = Math.max(...vor.map(i => h.temperature_2m[i] ?? -99));
  const boeVor = quantil(vor.map(i => h.boe[i] ?? 0), .9);
  const boeTag = Math.max(...am.map(i => h.boe[i]));
  const windVor = mittel(vor.map(i => h.wind[i] ?? 0)), windTag = mittel(am.map(i => h.wind[i] ?? 0));
  const sonne = summe(am.map(i => h.sunshine_duration[i] ?? 0)) / 3600;
  const hatSicht = am.some(i => h.visibility[i] != null);
  const sichtKm = median(am.map(i => h.visibility[i]).filter(x => x != null).map(x => x/1000));
  const nassTag = summe(am.map(i => h.precipitation[i] ?? 0));
  const tTag = mittel(am.map(i => h.temperature_2m[i]));
  const nullgrad = Math.max(...am.map(i => h.freezing_level_height[i] ?? 0));

  // Schneehöhe: Messung vor Modell, aber nur von Stationen, die nicht deutlich tiefer liegen
  const hsMess = median(stationen.filter(s => !s.unten).map(s => s.hs).filter(x => x != null));
  // Manche Modellzellen (z. B. Gletscher, Talboden) melden trotz Schneefall 0 cm: dann gilt der Wert als unbekannt
  const hsRoh = h.snow_depth[bis] != null ? h.snow_depth[bis]*100 : null;
  const hsModell = hsRoh != null && hsRoh < summen[4]*.3 ? null : hsRoh;
  const hs = hsMess ?? hsModell;

  // Modell gegen Messung: letzte 72 Stunden bis jetzt
  let modell72 = null, mess72 = null, daempfung = 1;
  const werte = stationen.map(s => s.d72).filter(x => x != null);
  const j = jetzt ? h.time.indexOf(jetzt) : -1;
  if (werte.length && j >= 72) {
    modell72 = 0; for (let i = j-72; i < j; i++) modell72 += schneeStunde(h,i);
    mess72 = Math.max(0, median(werte));
    if (werte.length >= 2 && modell72 >= 15 && mess72 < modell72*0.3) daempfung = 0.7;
  }

  const t = {
    neuschnee: kurve(KURVEN.neuschnee, schnee*daempfung),
    kaelte: Math.max(0, kurve(KURVEN.waerme, plus) - kurve(KURVEN.regen, regen)),
    windVor: streng(kurve(KURVEN.windVor, boeVor), kurve(KURVEN.mittelVor, windVor)),
    windTag: streng(kurve(KURVEN.windTag, boeTag), kurve(KURVEN.mittelTag, windTag)),
  };
  const sonnenteil = 100*Math.min(1, sonne/6);
  const sichtteil = hatSicht ? mittel(am.filter(i => h.visibility[i] != null).map(i => kurve(KURVEN.sicht, h.visibility[i]/1000))) : sonnenteil;
  t.wetter = (0.5*sonnenteil + 0.5*sichtteil) * (1 - Math.min(.6, nassTag*.15));

  // Geometrisches Mittel: ein sehr schlechter Faktor zieht die ganze Region nach unten
  const gs = summe(Object.keys(t).map(k => gewichte[k])) || 1;
  let punkte = 100*Math.exp(summe(Object.keys(t).map(k => gewichte[k]/gs*Math.log(Math.max(5,t[k])/100))));
  const wenigSchnee = hs != null && hs < 50;
  if (wenigSchnee) punkte *= Math.max(hsMess != null ? .4 : .7, hs/50);
  return {punkte: Math.round(punkte), teile: t, schnee, regen, plus, tmax, boeVor, boeTag, windVor, windTag, sonne, sichtKm, nassTag, tTag, nullgrad,
          hs, hsGemessen: hsMess != null, wenigSchnee, modell72, mess72, daempfung, summen, seitSchnee, ab: vor[0], bis, start};
}

export function entfernung(a, b) {
  const r = Math.PI/180, x = Math.sin((b.lat-a.lat)*r/2)**2 + Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lon-a.lon)*r/2)**2;
  return 12742*Math.asin(Math.sqrt(x));
}
export function naheStationen(ort, alle) {
  return alle.filter(s => Math.abs(s.h - ort.hoehe) <= 500)
    .map(s => ({...s, km: entfernung(ort, s), unten: s.h < ort.hoehe-250})).filter(s => s.km <= 15).sort((a,b) => a.km-b.km).slice(0,4);
}
export function imPolygon(lon, lat, geometrie) {
  const polys = geometrie.type === 'Polygon' ? [geometrie.coordinates] : geometrie.coordinates;
  const ring = r => { let d = false; for (let i=0,j=r.length-1; i<r.length; j=i++) { const [x,y]=r[i],[u,v]=r[j]; if ((y>lat)!==(v>lat) && lon < (u-x)*(lat-y)/(v-y)+x) d=!d; } return d; };
  return polys.some(p => ring(p[0]) && !p.slice(1).some(ring));
}
export function urteil(p) { return p >= 75 ? 'sehr gut' : p >= 55 ? 'gut' : p >= 40 ? 'mäßig' : 'lohnt kaum'; }
