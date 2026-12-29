import assert from 'node:assert/strict';
import {setzeWind, bewerte, kurve, KURVEN, imPolygon, naheStationen} from '../site/bewertung.js';
const lauf = f => { const h={time:[]}; const V=['temperature_2m','snowfall','precipitation','snow_depth','freezing_level_height','visibility','wind_gusts_10m','sunshine_duration']; V.forEach(k=>h[k]=[]);
  for (let d=1; d<=12; d++) for (let s=0; s<24; s++) { h.time.push(`2027-01-${String(d).padStart(2,'0')}T${String(s).padStart(2,'0')}:00`); const w={temperature_2m:-8,snowfall:0,precipitation:0,snow_depth:1.5,freezing_level_height:800,visibility:40000,wind_gusts_10m:15,sunshine_duration:s>8&&s<16?3600:0,...f(d,s)}; V.forEach(k=>h[k].push(w[k])); for (const p of [900,800,700]) (h[`wind_speed_${p}hPa`] ??= []).push(w.wind_gusts_10m*.6); } setzeWind(h, 2000); return h; };
const g = f => bewerte(lauf(f), '2027-01-08', 4);
const traum = g((d)=> d===6 ? {snowfall:1.8,precipitation:2.5} : {});
const ohne = g(()=>({})), sturm = g(d=> d===6 ? {snowfall:1.8,precipitation:2.5,wind_gusts_10m:85} : d===7?{wind_gusts_10m:85}:{});
const warm = g(d=> d===6 ? {snowfall:1.8,precipitation:2.5} : d===7 ? {temperature_2m:5} : {});
const nebel = g(d=> d===6 ? {snowfall:1.8,precipitation:2.5} : d===8 ? {visibility:200,sunshine_duration:0} : {});
const regen = g(d=> d===6 ? {snowfall:0,precipitation:2,temperature_2m:4} : {});
console.log({traum:traum.punkte,ohne:ohne.punkte,sturm:sturm.punkte,warm:warm.punkte,nebel:nebel.punkte,regen:regen.punkte});
assert(traum.punkte>=90 && Math.abs(traum.schnee-43.2)<.1);
for (const x of [ohne,sturm,warm,nebel,regen]) assert(x.punkte < traum.punkte-15);
assert.equal(regen.schnee,0); assert(regen.regen>40);
assert.equal(bewerte(lauf(()=>({})),'2027-02-01',4),null);
assert.equal(kurve(KURVEN.neuschnee,15),47.5);
assert(imPolygon(.5,.5,{type:'Polygon',coordinates:[[[0,0],[1,0],[1,1],[0,1],[0,0]]]}));
const st=[{d72:1,hs:100},{d72:0,hs:120}]; const x=bewerte(lauf(d=>d>=5&&d<=6?{snowfall:.8,precipitation:1.2}:{}),'2027-01-08',4,undefined,st,'2027-01-07T12:00');
assert.equal(x.daempfung,.7); assert.equal(x.hs,110);
for (let n=1;n<=5;n++) { const y=bewerte(lauf(d=>d>=3&&d<8?{snowfall:.5,precipitation:.7}:{}),'2027-01-08',n); assert(Math.abs(y.schnee-(n*12-4))<.6, n+' '+y.schnee); assert.equal(y.schnee,y.summen[n-1]); }
// Sturm und Wärme vor dem Neuschnee sind egal, während und danach nicht
const vorher = g(d=> d===7 ? {snowfall:1,precipitation:1.5} : d<=6 ? {wind_gusts_10m:90,temperature_2m:5} : {});
const waehrend = g(d=> d===7 ? {snowfall:1,precipitation:1.5,wind_gusts_10m:90} : {});
assert.equal(vorher.teile.windVor,100); assert.equal(vorher.teile.kaelte,100); assert(waehrend.teile.windVor<25);
// Kleine Schneeschicht nach großem, verblasenem Schneefall: der alte Sturm zählt weiter
assert(g(d=> d===5 ? {snowfall:1,precipitation:1.5,wind_gusts_10m:90} : d===7 ? {snowfall:.1,precipitation:.15} : {}).teile.windVor<100);
const wh={time:[0],wind_gusts_10m:[20],wind_speed_900hPa:[10],wind_speed_800hPa:[30],wind_speed_700hPa:[50]}; setzeWind(wh,1500); assert.equal(wh.wind[0],20); setzeWind(wh,2500); assert.equal(wh.wind[0],40); assert.equal(wh.boe[0],40);
console.log('Tests ok');
