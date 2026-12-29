// Vorschlagstexte aus den berechneten Werten. Nur Aussagen, die sich aus den Zahlen ergeben.
import {TEILE, median, entfernung} from './bewertung.js';
const z = (x, n = 0) => (Math.round(x*10**n)/10**n || 0).toLocaleString('de-DE', {maximumFractionDigits:n});
const VORTEIL = {neuschnee:'der Neuschnee', kaelte:'dass der Schnee kalt geblieben ist', windVor:'der schwächere Wind seit dem Neuschnee', windTag:'der schwache Wind am Tourentag', wetter:'Sonne und Sicht am Tourentag'};

// Bis zu drei Regionen, die nicht direkt nebeneinander liegen
export function waehle(alle) {
  const s = alle.filter(r => r.law.stufe < 4).sort((a,b) => b.punkte-a.punkte), aus = [];
  for (const r of s) { if (aus.length === 3 || (aus.length && r.punkte < aus[0].punkte-15)) break; if (aus.every(a => entfernung(a.ort, r.ort) > 40)) aus.push(r); }
  return aus;
}
export function begruende(r, alle, fenster, wochentag, schneetag) {
  const s = [], hoehe = `${z(r.ort.hoehe)} m`, zeit = fenster === 1 ? 'In den letzten 24 Stunden vor der Tour' : `In den ${fenster} Tagen vor der Tour`;
  const rang = alle.filter(x => x.schnee > r.schnee).length;
  if (r.schnee >= 3) s.push(`${zeit} kommen ${z(r.schnee)} cm Neuschnee zusammen${rang === 0 ? ', mehr als in jeder anderen Region der Liste' : rang < 5 ? ', einer der höchsten Werte in der Liste' : ''}${fenster > 1 && schneetag ? `. Am meisten fällt bis ${schneetag} früh` : ''}.`);
  else s.push(`Neuschnee gibt es kaum (${z(r.schnee)} cm), du fährst also überwiegend auf altem Schnee.`);
  const seit = r.seitSchnee ? 'Seitdem' : 'In dieser Zeit';
  if (r.regen >= 1) s.push(`${seit} regnet es auf ${hoehe} auch (${z(r.regen)} mm), das verschlechtert den Schnee deutlich.`);
  else if (r.tmax <= 0) s.push(`${seit} bleibt es auf ${hoehe} durchgehend bei höchstens ${z(r.tmax)} °C, ${r.seitSchnee ? 'schattige Hänge dürften pulvrig geblieben sein' : 'der Altschnee dürfte trocken geblieben sein'}.`);
  else if (r.tmax <= 3) s.push(`${seit} wird es auf ${hoehe} mit bis zu ${z(r.tmax)} °C zeitweise mild. Schattige, höhere Hänge sind die bessere Wahl.`);
  else s.push(`${seit} wird es auf ${hoehe} bis zu ${z(r.tmax)} °C warm, rechne mit feuchtem Schnee oder Harsch.`);
  if (r.boeVor < 40) s.push(`Der Wind bleibt mit Böen um ${z(r.boeVor)} km/h schwach, der Schnee dürfte wenig verblasen sein.`);
  else if (r.boeVor < 60) s.push(`Böen um ${z(r.boeVor)} km/h können den Schnee an Kämmen verfrachtet haben.`);
  else s.push(`Dagegen spricht der Wind: Böen um ${z(r.boeVor)} km/h dürften den Schnee oben verblasen haben, geschützte Lagen sind besser.`);
  const sicht = r.sichtKm == null ? '' : `, Sicht ${r.sichtKm >= 20 ? 'über 20' : 'um ' + z(r.sichtKm, r.sichtKm < 5 ? 1 : 0)} km`;
  s.push(`Am ${wochentag} sind ${z(r.sonne)} Stunden Sonne vorhergesagt${sicht}, dazu ${z(r.windTag)} km/h Wind mit Böen bis ${z(r.boeTag)}${r.nassTag >= .5 ? ` und ${z(r.nassTag,1)} mm Niederschlag` : ''}.`);
  if (r.wenigSchnee) s.push(`Insgesamt liegen nur etwa ${z(r.hs)} cm.`);
  const l = r.law;
  s.push(!l.stufe ? 'Eine Lawinenstufe ist nicht verfügbar.' : `Lawinenstufe ${l.stufe}${l.genau ? '' : ' laut letztem Bericht, für den Tourentag gibt es noch keinen'}${l.stufe >= 3 ? ': Steile Hänge brauchen besondere Zurückhaltung' : ''}.`);
  return s.join(' ');
}
export function warum(r, alle) {
  const v = Object.keys(TEILE).map(k => [k, r.teile[k]-median(alle.map(x => x.teile[k]))]).filter(([,d]) => d >= 8).sort((a,b) => b[1]-a[1]).slice(0,2).map(([k]) => VORTEIL[k]);
  return v.length ? `Für ${r.ort.name} spricht im Vergleich vor allem ${v.join(' und ')}.` : 'Die Regionen liegen dicht beieinander, kein Punkt sticht heraus.';
}
