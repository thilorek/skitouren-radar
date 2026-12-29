// Farbskalen: [Wert, Farbe]. Schnee von Hellgrün über Blau und Violett bis Gelb, Wind von Blassblau über Grün bis Violett.
export const SKALEN = {
  schnee: [[0,'#e6f6df'],[1,'#d3f0c8'],[5,'#a2dc9c'],[10,'#6fcbb4'],[15,'#55b0dc'],[20,'#3583d6'],[30,'#2f50bd'],[40,'#5f35b0'],[50,'#9a33b5'],[75,'#f08a2c'],[100,'#ffe640']],
  hs:     [[0,'#eaf6e4'],[10,'#d3f0c8'],[30,'#a2dc9c'],[50,'#6fcbb4'],[80,'#55b0dc'],[120,'#3583d6'],[160,'#2f50bd'],[200,'#5f35b0'],[250,'#9a33b5'],[300,'#f08a2c'],[400,'#ffe640']],
  wind:   [[0,'#d5e6f5'],[8,'#9cc7ea'],[15,'#62b7c4'],[22,'#4fb56f'],[30,'#3b9a3f'],[40,'#c2b93e'],[50,'#de8b3c'],[65,'#c24a80'],[80,'#7a3da3']],
  temp:   [[-30,'#8a4fa8'],[-20,'#5a55b8'],[-15,'#3f74cc'],[-10,'#4a9bdc'],[-5,'#7cc7e8'],[0,'#c9ecdf'],[3,'#b9dd7a'],[8,'#f2df55'],[15,'#f0a03a'],[25,'#d8432f']],
  sonne:  [[0,'#8f969c'],[2,'#b5b4a8'],[4,'#dccf8a'],[6,'#ffdf4d'],[8,'#ffc400']],
  sicht:  [[0,'#7d848a'],[3,'#a7adb2'],[8,'#cfd8dc'],[15,'#a5d6ee'],[30,'#4fa9e0']],
};
const rgb = h => [1,3,5].map(i => parseInt(h.slice(i,i+2),16));
const cache = {}; for (const k in SKALEN) cache[k] = SKALEN[k].map(([w,h]) => [w, rgb(h)]);
export function farbwert(name, x) {
  const s = cache[name]; if (x <= s[0][0]) return s[0][1];
  for (let i = 1; i < s.length; i++) if (x <= s[i][0]) { const [a,p] = s[i-1], [b,q] = s[i], t = (x-a)/(b-a); return p.map((v,k) => v+(q[k]-v)*t); }
  return s[s.length-1][1];
}
export function kreisfarbe(name, x) {
  if (x == null || !isFinite(x)) return {bg:'#fff', fg:'#4d616b'};
  const c = farbwert(name, x), l = .299*c[0]+.587*c[1]+.114*c[2];
  return {bg:`rgb(${c.map(Math.round)})`, fg:l > 140 ? '#10222c' : '#fff'};
}
export function legende(name, einheit) {
  const s = SKALEN[name], n = s.length-1, zeig = s.length > 9 ? s.filter((_, i) => i % 2 === 0) : s;
  return `<div class="skala" style="background:linear-gradient(90deg,${s.map(([,f], i) => `${f} ${i/n*100}%`)})"></div><div class="ticks">${zeig.map(([w]) => `<span style="left:${s.findIndex(x => x[0] === w)/n*100}%">${w}</span>`).join('')}</div><p>${einheit}</p>`;
}

// ---------- Fläche aus dem Raster ----------
export function rasterwerte(r, ansicht, tag, fenster, hoehe) {
  const e = r.tage.indexOf(tag); if (e < 0) return null;
  const f = r.f, N = r.lat[2]*r.lon[2];
  const direkt = {windTag:'tWind', temp:'t'+hoehe, sonne:'sonne', sicht:'sicht', hs:'hs'}[ansicht];
  if (direkt) return f[direkt][e];
  const von = Math.max(0, e-fenster+1), aus = new Array(N);
  for (let p = 0; p < N; p++) {
    let summe = 0; for (let d = von; d <= e; d++) summe += f.schnee[d][p];
    if (ansicht === 'schnee') { aus[p] = summe; continue; }
    // wie bei den Regionen: erst ab dem Schnee zählen, der oben liegt
    let ab = von; if (summe >= 3) { let s = 0; ab = e+1; while (s < Math.min(20, summe*.9) && ab > von) s += f.schnee[--ab][p]; }
    const w = []; for (let d = ab; d <= e; d++) { const x = f[ansicht === 'windVor' ? 'wind' : 'max'+hoehe][d][p]; if (x != null) w.push(x); }
    aus[p] = !w.length ? null : ansicht === 'windVor' ? w.reduce((a,b) => a+b)/w.length : Math.max(...w);
  }
  return aus;
}
export function maleFlaeche(r, werte, skala) {
  const [la0,la1,ny] = r.lat, [lo0,lo1,nx] = r.lon, W = 588, M = l => Math.log(Math.tan(Math.PI/4+l*Math.PI/360));
  const m0 = M(la0), m1 = M(la1), H = Math.round(W*(m1-m0)/((lo1-lo0)*Math.PI/180));
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), b = g.createImageData(W,H);
  const leer = skala === 'schnee' ? 1 : skala === 'hs' ? 5 : 0;
  for (let y = 0; y < H; y++) {
    const lat = (2*Math.atan(Math.exp(m1-(m1-m0)*(y+.5)/H))-Math.PI/2)*180/Math.PI, gy = Math.min(ny-1.0001, Math.max(0,(lat-la0)/(la1-la0)*(ny-1))), j = gy|0, v = gy-j;
    for (let x = 0; x < W; x++) {
      const gx = (x+.5)/W*(nx-1.0001), i = gx|0, u = gx-i, o = j*nx+i;
      let s = 0, t = 0; for (const [k,q] of [[o,(1-u)*(1-v)],[o+1,u*(1-v)],[o+nx,(1-u)*v],[o+nx+1,u*v]]) if (werte[k] != null) { s += werte[k]*q; t += q; }
      if (t < .3) continue; const w = s/t, f = farbwert(skala, w), n = (y*W+x)*4;
      const rand = Math.min(1, gx, nx-1-gx, gy, ny-1-gy);
      b.data[n] = f[0]; b.data[n+1] = f[1]; b.data[n+2] = f[2]; b.data[n+3] = 255*Math.max(0,rand)*(leer ? Math.min(1, w/leer) : 1);
    }
  }
  g.putImageData(b,0,0); return c.toDataURL();
}
