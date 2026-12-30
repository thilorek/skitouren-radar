import {REGIONEN} from './regionen.js';
import {kreisfarbe, legende, rasterwerte, maleFlaeche} from './farben.js';
import {waehle, begruende, warum} from './vorschlag.js';
import {setzeWind, bewerte, schneeStunde, naheStationen, imPolygon, entfernung, urteil, GEWICHTE, TEILE} from './bewertung.js';

const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const z = (x, n = 0) => x == null || !isFinite(x) ? '–' : (Math.round(x*10**n)/10**n || 0).toLocaleString('de-DE', {minimumFractionDigits:n, maximumFractionDigits:n});
const MUENCHEN = {name:'München', lat:48.137, lon:11.575};
const LAWINE = 'https://static.avalanche.report';

let ein = {umkreis:250, stufe:0, sortierung:'punkte', fenster:4, ansicht:'punkte', hoehe:2000, start:MUENCHEN, gewichte:{...GEWICHTE}, eigene:[]};
try { const alt = JSON.parse(localStorage.getItem('ein') || '{}'); ein = {...ein, ...alt, gewichte:{...GEWICHTE, ...alt.gewichte}}; } catch {}
const merken = () => { try { localStorage.setItem('ein', JSON.stringify(ein)); } catch {} };

// Datum immer in mitteleuropäischer Zeit, auch auf Reisen
const berlin = (d, o) => new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Berlin', ...o}).format(d);
const heute = () => berlin(new Date(), {dateStyle:'short'});
const jetztStunde = () => heute() + 'T' + berlin(new Date(), {hour:'2-digit'}).slice(0,2).padStart(2,'0') + ':00';
const plus = (tag, n) => { const d = new Date(tag + 'T12:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); };
const tagText = (tag, o) => new Date(tag + 'T12:00Z').toLocaleDateString('de-DE', {timeZone:'UTC', ...o});

let tag = +jetztStunde().slice(11,13) >= 13 ? plus(heute(),1) : heute();
let wetter = new Map(), stationen = [], stufen = {}, grenzen = null, raster = null, hervor = null, geladen = null, fehler = [], ergebnis = [];

const orte = () => [...REGIONEN, ...ein.eigene];
async function json(u, ms = 25000) {
  const r = await fetch(u, {signal: AbortSignal.timeout(ms)});
  if (!r.ok) throw new Error(r.status);
  return r.json();
}

async function ladeWetter(liste) {
  const v = 'temperature_2m,snowfall,precipitation,snow_depth,freezing_level_height,visibility,cloud_cover,wind_speed_900hPa,wind_speed_800hPa,wind_speed_700hPa,wind_gusts_10m,sunshine_duration,temperature_900hPa,temperature_800hPa,temperature_700hPa';
  for (let i = 0; i < liste.length; i += 30) {
    const t = liste.slice(i, i+30), f = k => t.map(o => o[k]).join(',');
    const d = await json(`https://api.open-meteo.com/v1/forecast?latitude=${f('lat')}&longitude=${f('lon')}&elevation=${f('hoehe')}&hourly=${v}&past_days=6&forecast_days=7&timezone=Europe%2FBerlin`);
    [].concat(d).forEach((x, n) => { setzeWind(x.hourly, t[n].hoehe); wetter.set(t[n].id, x.hourly); });
  }
}
async function ladeStationen() {
  const frisch = s => Date.now() - Date.parse(s.z) < 8*36e5;
  const [tirol, ch] = await Promise.allSettled([json(LAWINE + '/weather_stations/stations.geojson'), json('daten/schweiz.json?' + Math.floor(Date.now()/9e5))]);
  const a = [];
  if (tirol.status === 'fulfilled') for (const f of tirol.value.features) {
    const p = f.properties, [lon, lat, h] = f.geometry.coordinates;
    if (p.HS == null || p.HS < 0 || !p.date) continue;
    a.push({n:p.name, lat, lon, h, z:p.date, hs:p.HS, d24:p.HSD24, d72:p.HSD72, t:p.LT, b:p.WG_BOE, q:p.operator});
  } else fehler.push('Stationen Tirol');
  if (ch.status === 'fulfilled') a.push(...ch.value.stationen); else fehler.push('Stationen Schweiz');
  stationen = a.filter(frisch);
}
async function ladeLawinen() {
  const tage = [heute(), plus(heute(),1)], neu = {};
  const r = await Promise.allSettled(tage.map(t => json(`${LAWINE}/eaws_bulletins/${t}/${t}.ratings.json`)));
  r.forEach((x, i) => { if (x.status === 'fulfilled') neu[tage[i]] = x.value.maxDangerRatings; });
  stufen = neu;
  if (!neu[tage[0]] && !neu[tage[1]]) fehler.push('Lawinenstufen');
}
async function ladeGrenzen() { if (!grenzen) try { grenzen = await json('daten/lawinenregionen.json'); } catch { fehler.push('Lawinenregionen'); } }

async function ladeRaster() { try { raster = await json('daten/raster.json?' + Math.floor(Date.now()/9e5)); } catch { if (!raster) fehler.push('Farbflächen'); } }

function lawine(ort) {
  if (ort.eaws === undefined || ort.von !== grenzen) { ort.von = grenzen; ort.eaws = [...new Set((grenzen?.features ?? []).filter(f => imPolygon(ort.lon, ort.lat, f.geometry)).map(f => f.properties.id))].sort((a,b) => a.includes('Meteo')-b.includes('Meteo')); }
  const ids = ort.eaws; if (!ids.length) return {stufe:0};
  // Genau passender Tag, sonst der jüngste vorhandene Bericht, klar gekennzeichnet
  const tage = Object.keys(stufen).filter(t => t <= tag && ids.some(i => stufen[t][i] > 0)).sort(), t = tage.pop();
  if (!t) return {stufe:0, id:ids[0]};
  // Die Grenzdatei enthält auch alte Zuschnitte: nur bewertete zählen, regionaler Dienst vor MeteoMont, bei mehreren die höhere Stufe
  const m = stufen[t], da = ids.filter(i => m[i] > 0), id = da.filter(i => i.includes('Meteo') === da[0].includes('Meteo')).sort((a,b) => m[b]-m[a])[0]; return {stufe:m[id], oben:m[id+':high'], unten:m[id+':low'], am:t, genau:t === tag, id};
}
function bericht(ort) {
  const i = lawine(ort).id ?? '';
  if (i.startsWith('DE-BY')) return 'https://lawinenwarndienst.bayern.de/';
  if (/^(AT-07|IT-32-BZ|IT-32-TN)/.test(i)) return 'https://lawinen.report/';
  if (i.startsWith('CH') || i.startsWith('LI')) return 'https://www.slf.ch/de/lawinenbulletin-und-schneesituation/';
  if (i.startsWith('NO')) return 'https://www.varsom.no/en/';
  return 'https://www.avalanches.org/';
}

function rechne() {
  const j = jetztStunde();
  ergebnis = orte().map(o => {
    const h = wetter.get(o.id); if (!h) return null;
    const st = naheStationen(o, stationen), b = bewerte(h, tag, ein.fenster, ein.gewichte, st, j);
    return b && {...b, ort:o, st, law:lawine(o), km:entfernung(ein.start, o)};
  }).filter(Boolean);
}
const farbe = r => r.law.stufe >= 4 ? 'aus' : 's' + (r.punkte >= 75 ? 3 : r.punkte >= 55 ? 2 : r.punkte >= 40 ? 1 : 0);
const raute = l => `<span class="law l${l.stufe}" role="img" aria-label="${l.stufe ? 'Lawinenwarnstufe ' + l.stufe : 'Lawinenwarnstufe unbekannt'}"><i>${l.stufe || '?'}</i></span>`;
const himmel = r => r.nassTag > 1 ? 'Niederschlag' : r.sonne >= 5 ? 'sonnig' : r.sonne >= 2 ? 'teils sonnig' : 'kaum Sonne';
const inTagen = n => n === 1 ? 'an 1 Tag' : `in ${n} Tagen`;
const kurz = r => `${z(r.schnee)} cm neu, Wind ${z(r.windTag)}, Böen ${z(r.boeTag)} km/h, ${himmel(r)}`;

function sichtbar() {
  const s = {punkte:(a,b) => b.punkte-a.punkte, schnee:(a,b) => b.schnee-a.schnee, km:(a,b) => a.km-b.km}[ein.sortierung];
  return ergebnis.filter(r => (r.ort.eigen || !+ein.umkreis || r.km <= +ein.umkreis) && (!+ein.stufe || (r.law.stufe && r.law.stufe <= +ein.stufe))).sort(s);
}

function zeigeTage() {
  $('tage').innerHTML = Array.from({length:7}, (_, i) => plus(heute(), i)).map((t, i) =>
    `<button type="button" data-t="${t}" aria-pressed="${t === tag}">${i === 0 ? 'Heute' : i === 1 ? 'Morgen' : tagText(t,{weekday:'short'})}<small>${tagText(t,{day:'numeric',month:'numeric'})}</small></button>`).join('');
}
function zeigeListe() {
  const a = sichtbar(), gut = a.filter(r => r.law.stufe < 4), schlecht = a.filter(r => r.law.stufe >= 4);
  const z1 = r => `<li><button class="region" type="button" data-id="${esc(r.ort.id)}"><span class="punkt ${farbe(r)}">${r.punkte}</span><span><b>${esc(r.ort.name)}</b><span class="text">${kurz(r)}</span></span>${raute(r.law)}</button></li>`;
  $('liste').innerHTML = gut.map(z1).join('') + (schlecht.length ? `<li class="trenner">Lawinenstufe 4 oder 5</li>` + schlecht.map(z1).join('') : '');
  const wann = tagText(tag, {weekday:'long', day:'numeric', month:'long'}), beste = [...gut].sort((x,y) => y.punkte-x.punkte)[0];
  $('lage').textContent = !wetter.size ? (geladen ? 'Die Wetterdaten sind gerade nicht erreichbar. Versuch es in ein paar Minuten noch einmal.' : 'Lade Wetterdaten …')
    : !a.length ? 'Mit diesen Filtern bleibt keine Region übrig.'
    : !beste ? `${wann}: überall mindestens Lawinenstufe 4.`
    : beste.punkte >= 55 ? `${wann}: am besten sieht es in der Region ${beste.ort.name} aus.` : `${wann}: nirgends richtig gut, am ehesten noch ${beste.ort.name}.`;
  zeigeVorschlaege(a);
  const stand = geladen ? `Stand ${geladen.toLocaleString('de-DE', {day:'numeric', month:'numeric', hour:'2-digit', minute:'2-digit'})} Uhr.` : '';
  $('stand').textContent = stand + (fehler.length ? ` Nicht erreichbar: ${[...new Set(fehler)].join(', ')}.` : '');
  zeigeMarken(a);
}

function zeigeVorschlaege(a) {
  const v = waehle(a); if (!v.length) { $('vorschlaege').innerHTML = ''; return; }
  const wt = tagText(tag, {weekday:'long'}), weit = (Date.parse(tag)-Date.parse(heute()))/864e5;
  const text = v.map(r => {
    const h = wetter.get(r.ort.id), bl = Array.from({length:ein.fenster}, (_, i) => { const e = r.bis-i*24; let s = 0; for (let k = Math.max(0,e-24); k < e; k++) s += schneeStunde(h,k); return [s, h.time[e].slice(0,10)]; }).sort((x,y) => y[0]-x[0])[0];
    return `<button type="button" class="region-v" data-id="${esc(r.ort.id)}">${esc(r.ort.name)} <span>${r.punkte} Punkte, ${z(r.km)} km</span></button><p>${esc(begruende(r, a, ein.fenster, wt, tagText(bl[1], {weekday:'long'})))}</p>`;
  }).join('');
  $('vorschlaege').innerHTML = `<p>${esc(warum(v[0], a))}${weit >= 3 ? ' So weit im Voraus ist die Prognose noch unsicher.' : ''}</p>${text}`;
}

// ---------- Karte ----------
const karte = L.map('karte', {zoomControl:false, attributionControl:true}).setView([47.1, 11.6], innerWidth < 900 ? 7 : 8);
karte.attributionControl.setPrefix(false);
L.control.zoom({position:'bottomright', zoomInTitle:'Vergrößern', zoomOutTitle:'Verkleinern'}).addTo(karte);
L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {maxZoom:16, attribution:'© OpenStreetMap, SRTM | © OpenTopoMap'}).addTo(karte);
// Was die Karte zeigt: [Name, Farbskala, Legende, Wert, kleine Zahl darunter]
const PEGEL = {1000:'temperature_900hPa', 2000:'temperature_800hPa', 3000:'temperature_700hPa'};
const grad = x => x == null ? '–' : z(x) + '°';
function tHoehe(r, m, davor) {
  const h = wetter.get(r.ort.id)?.[PEGEL[m]]; if (!h) return null;
  const w = h.slice(davor ? r.ab : r.start+8, davor ? r.bis : r.start+16).filter(x => x != null);
  return !w.length ? null : davor ? Math.max(...w) : w.reduce((a,b) => a+b)/w.length;
}
const inM = () => `in ${z(+ein.hoehe)} m`;
const ANSICHTEN = {
  punkte:['Gesamtpunkte', null, () => '<p>Punkte von 0 bis 100. Je dunkler, desto besser.</p>', r => r.punkte],
  schnee:['Neuschnee', 'schnee', () => `cm ${inTagen(ein.fenster)} vor der Tour`, r => r.schnee],
  windTag:['Wind am Tag', 'wind', () => 'km/h, 8 bis 16 Uhr. Kreis: Mittel und stärkste Böe auf Höhe der Region. Fläche: Mittel auf 2.000 m', r => r.windTag, r => r.boeTag],
  windVor:['Wind davor', 'wind', () => 'km/h, seit der Neuschnee fiel. Kreis: Mittel und Böen auf Höhe der Region. Fläche: Mittel auf 2.000 m', r => r.windVor, r => r.boeVor],
  waerme:['Wärmster Wert davor', 'temp', () => `°C ${inM()}, seit der Neuschnee fiel`, r => tHoehe(r, ein.hoehe, true)],
  temp:['Temperatur am Tag', 'temp', () => `°C ${inM()}, Mittel 8 bis 16 Uhr`, r => tHoehe(r, ein.hoehe)],
  sonne:['Sonne', 'sonne', () => 'Stunden, 8 bis 16 Uhr', r => r.sonne],
  sicht:['Sicht', 'sicht', () => 'km, mittlerer Wert am Tourentag', r => r.sichtKm],
  hs:['Schneehöhe', 'hs', () => 'cm gesamt. Kreise: gemessen oder Modell', r => r.hs],
};
const breit = () => innerWidth >= 900;
const marken = L.layerGroup().addTo(karte), flaechen = L.layerGroup();
L.control.layers(null, {'Lawinenstufen':flaechen}, {collapsed:false, position:'topright'}).addTo(karte);
karte.createPane('farbe').style.zIndex = 250;
karte.getPane('farbe').style.pointerEvents = 'none';
let farbbild = null; const nadeln = new Map();
function zeigeFarbe() {
  farbbild?.remove(); farbbild = null;
  const [, skala, text] = ANSICHTEN[ein.ansicht];
  $('hoehe-feld').hidden = !['waerme','temp'].includes(ein.ansicht);
  const w = skala && raster ? rasterwerte(raster, ein.ansicht, tag, ein.fenster, ein.hoehe) : null;
  $('legende').innerHTML = skala ? legende(skala, text() + (raster && !w ? '. Für diesen Tag fehlt die Farbfläche noch.' : '')) : text();
  if (w && !karte.hasLayer(flaechen)) farbbild = L.imageOverlay(maleFlaeche(raster, w, skala), [[raster.lat[0], raster.lon[0]], [raster.lat[1], raster.lon[1]]], {pane:'farbe', opacity:.68, interactive:false}).addTo(karte);
}
function zeigeMarken(a) {
  marken.clearLayers(); nadeln.clear();
  const [name, skala, , wert, klein] = ANSICHTEN[ein.ansicht], g = klein ? 44 : 38;
  for (const r of a) {
    const x = wert(r), f = skala && kreisfarbe(skala, x), t = x == null ? '–' : skala === 'temp' ? grad(x) : z(x);
    const m = L.marker([r.ort.lat, r.ort.lon], {alt:`${r.ort.name}: ${name} ${t}`, zIndexOffset:r.punkte*10,
      icon:L.divIcon({className:`punkt marke ${f ? '' : farbe(r)}`, html:t + (klein ? `<small>${z(klein(r))}</small>` : ''), iconSize:[g,g]})})
      .bindTooltip(esc(r.ort.name), {direction:'top', offset:[0,-g/2-4]})
      .on('click', () => zeigeDetail(r.ort.id)).on('mouseover', () => zeile(r.ort.id)).on('mouseout', () => zeile(null)).addTo(marken);
    if (f) { const e = m.getElement(); e.style.background = f.bg; e.style.color = f.fg; }
    nadeln.set(r.ort.id, m);
  }
  if (hervor) hebeHervor(hervor, false);
}
function zeile(id) { for (const b of $('liste').querySelectorAll('.region')) b.classList.toggle('gewaehlt', b.dataset.id === id); }
// Region auf der Karte markieren, bei Bedarf hinschwenken
function hebeHervor(id, schwenk = true) {
  const alt = nadeln.get(hervor);
  if (alt) { alt.getElement()?.classList.remove('gewaehlt'); alt.setZIndexOffset(0); alt.closeTooltip(); }
  hervor = id; const m = nadeln.get(id); if (!m) return;
  m.getElement()?.classList.add('gewaehlt'); m.setZIndexOffset(100000); m.openTooltip();
  if (schwenk && !karte.getBounds().pad(-.05).contains(m.getLatLng())) karte.panTo(m.getLatLng());
}
if (matchMedia('(hover:hover)').matches) {
  for (const l of [$('liste'), $('vorschlaege')]) l.addEventListener('mouseover', e => { const b = e.target.closest('[data-id]'); if (b && b.dataset.id !== hervor) hebeHervor(b.dataset.id); });
  for (const l of [$('liste'), $('vorschlaege')]) l.addEventListener('mouseleave', () => { if (!$('detail').open) hebeHervor(null); });
  $('liste').addEventListener('focusin', e => { const b = e.target.closest('[data-id]'); if (b) hebeHervor(b.dataset.id); });
}
function zeigeFlaechen() {
  flaechen.clearLayers();
  if (!grenzen || !karte.hasLayer(flaechen)) return;
  const F = ['#fff','#ccff66','#ffff00','#ff9900','#ff0000','#000'];
  const t = Object.keys(stufen).filter(t => t <= tag).sort().pop(), m = stufen[t] ?? {};
  const da = new Set();
  L.geoJSON(grenzen, {interactive:false, filter:f => { const i = f.properties.id; if (!(m[i] > 0) || da.has(i) || i.includes('Meteo')) return false; da.add(i); return true; }, style:f => ({color:'#13242e', weight:.7, fillColor:F[m[f.properties.id]], fillOpacity:.5})}).addTo(flaechen);
}
// Lawinenstufen und Wetterfarben übereinander wären nicht lesbar: immer nur eine Fläche
karte.on('overlayadd overlayremove', () => { zeigeFlaechen(); zeigeFarbe(); });
karte.on('contextmenu', async e => {
  const {lat, lng} = e.latlng.wrap();
  try { const d = await json(`https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}`); neuerOrt(`Punkt ${z(lat,2)} / ${z(lng,2)}`, lat, lng, d.elevation[0]); }
  catch { $('lage').textContent = 'Der Punkt konnte nicht geladen werden.'; }
});

// ---------- Detail ----------
function zeigeDetail(id) {
  const r = ergebnis.find(x => x.ort.id === id); if (!r) return;
  const h = wetter.get(id), l = r.law, w = {
    neuschnee:`${z(r.schnee)} cm ${inTagen(ein.fenster)}`,
    kaelte:`höchstens ${z(r.tmax)} °C${r.regen >= .5 ? `, ${z(r.regen)} mm Regen` : ''}`,
    windVor:`Ø ${z(r.windVor)}, Böen um ${z(r.boeVor)} km/h`, windTag:`Ø ${z(r.windTag)}, Böen bis ${z(r.boeTag)} km/h`,
    wetter:`${z(r.sonne,1)} h Sonne, Sicht ${r.sichtKm == null ? 'unbekannt' : r.sichtKm >= 20 ? 'über 20 km' : z(r.sichtKm, r.sichtKm < 5 ? 1 : 0) + ' km'}`};
  const tage = Array.from({length:5}, (_, i) => { const a = r.bis-(5-i)*24; let s = 0; for (let k = Math.max(0,a); k < a+24; k++) s += schneeStunde(h,k); return {s, drin:i >= 5-ein.fenster, t:h.time[a+16]?.slice(0,10)}; });
  const abZeit = h.time[r.ab], seit = `${tagText(abZeit.slice(0,10),{weekday:'long'})}, ${+abZeit.slice(11,13)} Uhr`;
  const max = Math.max(10, ...tage.map(t => t.s));
  const std = [8,10,12,14,16].map(s => r.start+s);
  const lt = !l.stufe ? '<b>Keine Lawinenstufe verfügbar.</b> ' : `<b>Lawinenstufe ${l.stufe}</b>${l.oben && l.unten && l.oben !== l.unten ? ` (oben ${l.oben}, unten ${l.unten})` : ''}${l.genau ? '' : `, Stand ${tagText(l.am,{day:'numeric',month:'numeric'})}. Für den Tourentag gibt es noch keinen Bericht`}. `;
  $('detail').innerHTML = `<div class="d">
  <div class="d-kopf"><span class="punkt ${farbe(r)}">${r.punkte}</span><div><h2 id="d-name">${esc(r.ort.name)}</h2><p>${urteil(r.punkte)}, bewertet auf ${z(r.ort.hoehe)} m, ${z(r.km)} km Luftlinie ab ${esc(ein.start.name)}</p></div><button type="button" data-zu aria-label="Schließen">✕</button></div>
  <div class="warnung">${raute(l)}<p>${lt}<a href="${bericht(r.ort)}" target="_blank" rel="noopener">Lagebericht öffnen</a>${l.stufe >= 3 && r.schnee >= 15 ? '<br><span class="hinweis">Viel Neuschnee bei erhöhter Lawinengefahr.</span>' : ''}</p></div>
  <button type="button" class="zur-karte" data-karte>Auf der Karte zeigen</button>
  <h3>Warum ${r.punkte} Punkte?</h3>
  <div class="balken">${Object.keys(TEILE).map(k => `<div><span>${TEILE[k]}<em>${w[k]}</em></span><i style="--w:${Math.round(r.teile[k])}%"></i></div>`).join('')}</div>
  <p class="klein">Kälte und Wind davor zählen ab ${seit}. ${r.seitSchnee ? 'Seitdem fiel der Neuschnee, der jetzt oben liegt.' : 'Es gab kaum Neuschnee, deshalb zählt der ganze gewählte Zeitraum.'}</p>
  ${r.wenigSchnee ? `<p class="hinweis">Nur etwa ${z(r.hs)} cm Schnee insgesamt (${r.hsGemessen ? 'gemessen' : 'Modell'}). Das senkt die Punktzahl.</p>` : ''}
  <h3>Neuschnee vor der Tour</h3>
  <div class="tage-s">${tage.map(t => `<div${t.drin ? '' : ' class="weg"'}>${z(t.s)} cm<i style="height:${Math.round(t.s/max*70)}px"></i>${t.t ? tagText(t.t,{weekday:'short'}) : ''}</div>`).join('')}</div>
  <p class="klein">Jeweils 24 Stunden bis 8 Uhr früh. Blau zählt mit.</p>
  <div class="scroll"><table><thead><tr><th>Summe</th>${r.summen.map((_, i) => `<th>${i+1} ${i ? 'Tage' : 'Tag'}</th>`).join('')}</tr></thead><tbody><tr><td>cm</td>${r.summen.map((s, i) => `<td>${i+1 === ein.fenster ? `<b>${z(s)}</b>` : z(s)}</td>`).join('')}</tr></tbody></table></div>
  <h3>${tagText(tag,{weekday:'long',day:'numeric',month:'long'})}</h3>
  <div class="scroll"><table><thead><tr><th>Uhr</th><th>°C</th><th>Wind km/h</th><th>Böen km/h</th><th>Wolken %</th><th>Sicht km</th><th>0-Grad-Grenze</th></tr></thead><tbody>${std.map(i => `<tr><td>${+h.time[i].slice(11,13)}</td><td>${z(h.temperature_2m[i])}</td><td>${z(h.wind[i])}</td><td>${z(h.boe[i])}</td><td>${z(h.cloud_cover[i])}</td><td>${h.visibility[i] == null ? '–' : z(h.visibility[i]/1000, h.visibility[i] < 5000 ? 1 : 0)}</td><td>${z(h.freezing_level_height[i])} m</td></tr>`).join('')}</tbody></table></div>
  <h3>Temperatur nach Höhe</h3>
  <div class="scroll"><table><thead><tr><th>Höhe</th>${[1000,2000,3000].map(m => `<th>${z(m)} m</th>`).join('')}</tr></thead><tbody><tr><td>Wärmster Wert, seit der Neuschnee fiel</td>${[1000,2000,3000].map(m => `<td>${grad(tHoehe(r,m,true))}</td>`).join('')}</tr><tr><td>Mittel am Tourentag</td>${[1000,2000,3000].map(m => `<td>${grad(tHoehe(r,m))}</td>`).join('')}</tr></tbody></table></div>
  <h3>Gemessen an Stationen</h3>
  ${r.st.length ? `<div class="scroll"><table><thead><tr><th>Station</th><th>Schnee cm</th><th>24 h</th><th>72 h</th><th>°C</th><th>Böen km/h</th></tr></thead><tbody>${r.st.map(s => `<tr><td>${esc(s.n)}<br>${z(s.h)} m</td><td>${z(s.hs)}</td><td>${s.d24 == null ? '–' : (s.d24 > .5 ? '+' : '') + z(s.d24)}</td><td>${s.d72 == null ? '–' : (s.d72 > .5 ? '+' : '') + z(s.d72)}</td><td>${z(s.t)}</td><td>${z(s.b)}</td></tr>`).join('')}</tbody></table></div>
  <p class="klein">Änderung der Schneehöhe. Schnee setzt sich, deshalb fällt sie kleiner aus als der gefallene Neuschnee.${r.modell72 != null ? ` Das Modell rechnet für die letzten 72 Stunden mit ${z(r.modell72)} cm.` : ''}</p>${r.daempfung < 1 ? '<p class="hinweis">Die Stationen melden deutlich weniger als das Modell. Der Neuschnee zählt deshalb weniger.</p>' : ''}`
  : '<p>In der Nähe gibt es keine frei verfügbare Station auf passender Höhe. Die Werte stammen nur aus dem Wettermodell.</p>'}
  </div>`;
  if (!$('detail').open) breit() ? $('detail').show() : $('detail').showModal();
  hebeHervor(id, false); if (breit()) karte.setView([r.ort.lat, r.ort.lon], Math.max(8, karte.getZoom()), {animate:false});
  $('detail').scrollTop = 0;
}
$('detail').addEventListener('close', () => { if (breit()) hebeHervor(null); });
addEventListener('keydown', e => { if (e.key === 'Escape' && $('detail').open) $('detail').close(); });
$('detail').addEventListener('click', e => {
  if (e.target.closest('[data-karte]')) { const o = orte().find(o => o.id === hervor); const id = hervor; $('detail').close(); hebeHervor(id, false); $('kartenteil').scrollIntoView(); if (o) karte.setView([o.lat, o.lon], 9); return; }
  if (e.target === $('detail') || e.target.closest('[data-zu]')) $('detail').close(); });

// ---------- Eigene Orte ----------
async function neuerOrt(name, lat, lon, hoehe) {
  const o = {id:'eigen-' + Date.now(), name, land:'', lat:+(+lat).toFixed(4), lon:+(+lon).toFixed(4), hoehe:Math.round(hoehe), eigen:true};
  try { await ladeWetter([o]); } catch { $('lage').textContent = 'Der Ort konnte nicht geladen werden.'; return; }
  ein.eigene.push(o); merken(); alles(); karte.setView([o.lat, o.lon], Math.max(9, karte.getZoom())); zeigeDetail(o.id);
}
function zeigeEigene() {
  $('eigene').innerHTML = ein.eigene.map(o => `<button type="button" data-weg="${esc(o.id)}">${esc(o.name)} entfernen</button>`).join('');
}
$('eigene').addEventListener('click', e => { const i = e.target.dataset.weg; if (i) { ein.eigene = ein.eigene.filter(o => o.id !== i); merken(); alles(); } });
// ---------- Suche mit Pin ----------
const ART = {peak:'Gipfel', volcano:'Gipfel', saddle:'Sattel', mountain_pass:'Pass', alpine_hut:'Hütte', wilderness_hut:'Hütte', glacier:'Gletscher', valley:'Tal', city:'Stadt', town:'Stadt', village:'Ort', hamlet:'Ort', suburb:'Ortsteil', locality:'Flurname', ridge:'Grat', water:'See', mountain_range:'Gebirge'};
const SIEDLUNG = ['city','town','village','hamlet','suburb'];
let pin = null, suchNr = 0, suchUhr = 0, funde = [];
async function suche(q) {
  const nr = ++suchNr;
  let t = [];
  const photon = async (extra, n) => (await json(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=de&limit=${n}${extra}`, 10000)).features
    .filter(f => f.properties.name && f.properties.osm_key !== 'highway')
    .map(f => { const p = f.properties; return {name:p.name, art:p.osm_value, wo:[p.city ?? p.county, p.state, p.countrycode], lat:f.geometry.coordinates[1], lon:f.geometry.coordinates[0]}; });
  try {
    // Erst Gipfel und Orte im Alpenraum, weltweit nur, wenn es dort nichts gibt
    const alpen = '&bbox=5,43.5,17,48.4';
    t = (await Promise.all([photon(alpen + '&osm_tag=natural:peak', 15), photon(alpen, 10)])).flat();
    // Photon liefert auch nur ähnlich klingende Namen: dann weltweit nachsehen
    const n = x => x.toLocaleLowerCase('de').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('ø', 'o');
    if (!t.some(o => n(o.name).includes(n(q)))) t = [...await photon('', 8), ...t];
    // Genauer Name zuerst, dann Gipfel und Hütten, dann Orte, dann das Nächstgelegene
    const rang = o => (n(o.name) === n(q) ? 0 : n(o.name).startsWith(n(q)) ? 10 : 20) + (['peak','alpine_hut','mountain_pass','saddle'].includes(o.art) ? 0 : SIEDLUNG.includes(o.art) ? 3 : 5);
    t.sort((x, y) => rang(x)-rang(y) || entfernung(ein.start, x)-entfernung(ein.start, y));
  } catch {
    try { const d = await json(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=de`, 10000);
      t = (d.results ?? []).map(o => ({name:o.name, art:/^PPL/.test(o.feature_code) ? 'village' : o.feature_code === 'MT' || o.feature_code === 'PK' ? 'peak' : '', wo:[o.admin2, o.admin1, o.country_code], lat:o.latitude, lon:o.longitude}));
    } catch { if (nr === suchNr) $('treffer').innerHTML = '<p>Die Suche ist gerade nicht erreichbar.</p>'; return; }
  }
  if (nr !== suchNr) return;
  // gleiche Namen am selben Ort nur einmal zeigen
  funde = t.filter((o, i) => !t.slice(0, i).some(x => x.name === o.name && entfernung(x, o) < 2)).slice(0, 8);
  $('treffer').innerHTML = funde.length ? funde.map((o, i) => `<button type="button" data-i="${i}">${esc(o.name)}<small>${esc([ART[o.art], ...o.wo].filter((x, k, a) => x && x !== o.name && a.indexOf(x) === k).join(', '))}</small></button>`).join('') : '<p>Nichts gefunden.</p>';
}
function sucheZu() { suchNr++; clearTimeout(suchUhr); $('treffer').innerHTML = ''; }
async function setzePin(o) {
  sucheZu(); $('ort').value = o.name; $('ort').blur(); karte.closePopup(); pin?.remove();
  if ($('detail').open) $('detail').close();
  const info = document.createElement('div'); info.className = 'pin-info';
  const m = pin = L.marker([o.lat, o.lon], {alt:o.name, zIndexOffset:200000, icon:L.divIcon({className:'pin', iconSize:[34,46], iconAnchor:[17,45], popupAnchor:[0,-42],
    html:'<svg viewBox="0 0 34 46" width="34" height="46"><path d="M17 45C13 34 2 28 2 17a15 15 0 0 1 30 0c0 11-11 17-15 28Z" fill="#d6127e" stroke="#fff" stroke-width="2"/><circle cx="17" cy="17" r="5.5" fill="#fff"/></svg>'})}).addTo(karte).bindPopup(info, {autoPan:false, maxWidth:240});
  info.innerHTML = `<b>${esc(o.name)}</b><button type="button" data-pin-weg>Pin entfernen</button>`;
  info.onclick = e => {
    if (e.target.closest('[data-pin-weg]')) { m.remove(); if (pin === m) pin = null; $('ort').value = ''; }
    const b = e.target.closest('[data-bewerten]'); if (b) { b.disabled = true; m.closePopup(); neuerOrt(o.name, o.lat, o.lon, +b.dataset.bewerten); }
  };
  karte.setView([o.lat, o.lon], 12, {animate:false}); if (!breit()) karte.panBy([0, -Math.max(0, karte.getSize().y/2-55)], {animate:false}); m.openPopup();
  if (!breit()) $('ansichten').scrollIntoView();
  try {
    const h = (await json(`https://api.open-meteo.com/v1/elevation?latitude=${o.lat.toFixed(4)}&longitude=${o.lon.toFixed(4)}`)).elevation[0], ort = SIEDLUNG.includes(o.art), ziel = Math.round((ort ? h+800 : h)/50)*50;
    info.innerHTML = `<b>${esc(o.name)}</b><p>${ART[o.art] ? ART[o.art] + ', r' : 'R'}und ${z(Math.round(h/10)*10)} m${o.art === 'peak' ? ' (Modell, Gipfel oft höher)' : ''}</p><button type="button" data-bewerten="${ziel}">Auf ${z(ziel)} m bewerten</button><button type="button" data-pin-weg>Pin entfernen</button>`;
    m.getPopup()?.update();
  } catch {}
}
$('ort').addEventListener('input', () => { clearTimeout(suchUhr); const q = $('ort').value.trim(); if (q.length < 3) { sucheZu(); return; } suchUhr = setTimeout(() => suche(q), 400); });
$('suche').addEventListener('submit', async e => { e.preventDefault(); clearTimeout(suchUhr); const q = $('ort').value.trim(); if (!q) return; if (!$('treffer').querySelector('button')) await suche(q); else if (funde[0]) setzePin(funde[0]); });
$('treffer').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) setzePin(funde[b.dataset.i]); });
document.addEventListener('click', e => { if (!e.target.closest('#suche')) sucheZu(); });
$('suche').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); sucheZu(); } });

// ---------- Bedienung ----------
function alles() { zeigeTage(); rechne(); zeigeListe(); zeigeFarbe(); zeigeFlaechen(); zeigeEigene(); $('start').textContent = ein.start.name; }
$('tage').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { tag = b.dataset.t; alles(); } });
for (const l of [$('liste'), $('vorschlaege')]) l.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) zeigeDetail(b.dataset.id); });
$('ansicht').innerHTML = Object.entries(ANSICHTEN).map(([k, a]) => `<option value="${k}">${a[0]}</option>`).join('');
if (!ANSICHTEN[ein.ansicht]) ein.ansicht = 'punkte';
for (const k of ['ansicht','hoehe','umkreis','stufe','sortierung','fenster']) { $(k).value = ein[k]; $(k).addEventListener('change', () => { ein[k] = k === 'sortierung' || k === 'ansicht' ? $(k).value : +$(k).value; merken(); alles(); }); }
function zeigeRegler() { $('regler').innerHTML = Object.keys(TEILE).map(k => `<label>${TEILE[k]}<input id="g-${k}" type="range" min="0" max="50" step="5" value="${ein.gewichte[k]}"></label>`).join(''); }
$('regler').addEventListener('input', e => { ein.gewichte[e.target.id.slice(2)] = +e.target.value; merken(); alles(); });
$('zurueck').addEventListener('click', () => { ein.gewichte = {...GEWICHTE}; merken(); zeigeRegler(); alles(); });
$('standort').addEventListener('click', () => navigator.geolocation?.getCurrentPosition(
  p => { ein.start = {name:'deinem Standort', lat:p.coords.latitude, lon:p.coords.longitude}; merken(); alles(); },
  () => { $('start').textContent = ein.start.name + ' (Standort nicht freigegeben)'; }));

let laeuft = false;
async function laden() {
  if (laeuft) return; laeuft = true; $('neu').disabled = true; $('neu').textContent = 'Lädt …'; fehler = [];
  await Promise.all([ladeWetter(orte()).catch(() => fehler.push('Wetterprognose')), ladeStationen(), ladeLawinen(), ladeGrenzen(), ladeRaster()]);
  geladen = new Date(); if (tag < heute()) tag = heute();
  laeuft = false; $('neu').disabled = false; $('neu').textContent = 'Aktualisieren'; alles();
}
$('neu').addEventListener('click', laden);
document.addEventListener('visibilitychange', () => { if (!document.hidden && geladen && Date.now()-geladen > 30*6e4) laden(); });
zeigeRegler(); alles(); laden();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
