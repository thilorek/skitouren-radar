import {chromium} from 'playwright'; import {spawn} from 'child_process'; import fs from 'fs';
fs.mkdirSync('out',{recursive:true}); const gh=async u=>(await fetch('https://api.github.com/repos/thilorek/skitouren-radar/'+u,{headers:{authorization:'Bearer '+process.env.GH}})).json();
for(let i=0;i<45;i++){const x=(await gh('actions/workflows/veroeffentlichen.yml/runs?per_page=2')).workflow_runs; if(x?.[0]?.status!=='completed'){await new Promise(r=>setTimeout(r,12000));continue} console.log(x.map(y=>y.status+' '+y.conclusion+' '+y.head_sha.slice(0,7))); const j=(await gh('actions/runs/'+x[0].id+'/jobs')).jobs; for(const k of j){console.log(k.steps.map(s=>s.name+': '+s.conclusion).join(' | ')); console.log(JSON.stringify(await gh('check-runs/'+k.id+'/annotations')).slice(0,1500));} break;}
console.log('Pages',JSON.stringify(await gh('pages')).slice(0,400));
 spawn('python3',['-m','http.server','8080','-d','site'],{stdio:'ignore'}).unref();
await new Promise(r=>setTimeout(r,1500)); const b=await chromium.launch();
for (const n of ['skitouren-radar']) try { const l=await fetch(`https://thilorek.github.io/${n}/`), t=await l.text(); console.log('Live',n,l.status,'neu:',t.includes('id="vorschlaege"')); const d=await fetch(`https://thilorek.github.io/${n}/daten/schweiz.json`); console.log('Live-Daten',d.status,d.ok&&(await d.json()).stationen.length);} catch(e){console.log('live',e)}
for (const [n,o] of [['handy',{viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true}],['rechner',{viewport:{width:1360,height:850},colorScheme:'light'}],['dunkel',{viewport:{width:390,height:844},deviceScaleFactor:2,colorScheme:'dark'}]]) {
  const c=await b.newContext(o), p=await c.newPage(); p.on('pageerror',e=>console.log(n,'FEHLER',e.message)); p.on('console',m=>m.type()==='error'&&console.log(n,m.text()));
  await p.goto('http://localhost:8080/'); await p.waitForSelector('.region',{timeout:60000}); await p.waitForTimeout(5000);
  if(n==='rechner')console.log('ohne Stufe:',await p.$$eval('.l0',a=>a.length));console.log(n, await p.textContent('#lage'), '|', await p.textContent('#stand'), '| breit:', await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth));
  if(n==='rechner') { console.log(await p.innerText('#vorschlaege')); await p.hover('#vorschlaege .region-v'); }
  await p.screenshot({path:`out/${n}.png`});
  if(n==='handy'){ await p.selectOption('#ansicht','windTag'); await p.waitForTimeout(500); await p.screenshot({path:'out/handy-wind.png'}); await p.locator('[data-id=ortler]').click(); await p.click('[data-karte]'); await p.waitForTimeout(1500); await p.screenshot({path:'out/handy-gezeigt.png'}); await p.selectOption('#ansicht','punkte'); }
  if(n==='rechner'){ await p.selectOption('#umkreis','0'); console.log(await p.$$eval('.region',a=>a.map(x=>x.innerText.replace(/\n/g,' | ')).join('\n')));
    await p.check('.leaflet-control-layers-selector'); await p.waitForTimeout(3000); await p.screenshot({path:'out/lawinen.png'}); await p.uncheck('.leaflet-control-layers-selector');
    for (const k of ['schnee','windTag','windVor','waerme','temp','sonne','sicht','hs']) { await p.selectOption('#ansicht',k); console.log(k,await p.textContent('#legende'),(await p.$$eval('.marke',a=>a.slice(0,8).map(x=>x.innerText.replace(/\n/g,'/')))).join(' ')); await p.waitForTimeout(300); await p.screenshot({path:`out/a-${k}.png`}); }
    await p.selectOption('#ansicht','temp'); for (const m of ['1000','3000']) { await p.selectOption('#hoehe',m); console.log(m,(await p.$$eval('.marke',a=>a.slice(0,8).map(x=>x.textContent))).join(' ')); } await p.selectOption('#ansicht','schnee'); await p.hover('[data-id=ortler]'); await p.waitForTimeout(400); await p.screenshot({path:'out/hover.png'});
    await p.selectOption('#ansicht','schnee'); for (const f of ['1','2','3','4','5']) { await p.selectOption('#fenster',f); console.log('Fenster',f,await p.innerText('.region')); } await p.screenshot({path:'out/schnee.png'}); await p.selectOption('#ansicht','punkte'); await p.selectOption('#fenster','4'); await p.evaluate(()=>document.getElementById('einstellungen').open=true); await p.fill('#ort','Engelberg'); await p.click('#suche button'); await p.waitForSelector('#treffer button'); await p.click('#treffer button'); await p.waitForSelector('dialog[open]'); console.log('Eigener Ort:',await p.textContent('#d-name')); await p.click('[data-zu]'); }
  await p.locator('.region').first().click(); await p.waitForTimeout(500); await p.screenshot({path:`out/${n}-detail.png`});
  if(n==='rechner') { await p.waitForTimeout(4000); await p.screenshot({path:'out/rechner-detail.png'}); }
  if(n==='handy'){ for (const id of ['tux','engadin','mangfall']) { await p.evaluate(()=>document.getElementById('detail').close()); await p.locator(`[data-id=${id}]`).click(); console.log((await p.innerText('.d')).replace(/\n+/g,' / ')); }
    await p.evaluate(()=>document.querySelector('dialog').scrollTop=600); await p.screenshot({path:'out/detail2.png'}); }
}
await b.close();
const {REGIONEN}=await import('../site/regionen.js'); const {imPolygon}=await import('../site/bewertung.js'); const g=JSON.parse(fs.readFileSync('site/daten/lawinenregionen.json'));
const el=await (await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${REGIONEN.map(r=>r.lat)}&longitude=${REGIONEN.map(r=>r.lon)}`)).json();
REGIONEN.forEach((r,i)=>console.log(r.id,r.hoehe,'Gelände',el.elevation[i],g.features.filter(f=>imPolygon(r.lon,r.lat,f.geometry)).map(f=>f.properties.id).join()||'KEINE REGION'));
process.exit(0);
