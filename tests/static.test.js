const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=path.join(__dirname,'../src'),files=fs.readdirSync(src);
const contents=Object.fromEntries(files.map(f=>[f,fs.readFileSync(path.join(src,f),'utf8')]));
const gs=files.filter(f=>f.endsWith('.gs'));
let funcs=new Map();
for(const f of gs){
  new vm.Script(contents[f],{filename:f});
  for(const m of contents[f].matchAll(/^function\s+(\w+)\s*\(/gm)){assert.ok(!funcs.has(m[1]),'duplicate '+m[1]);funcs.set(m[1],f);}
}
assert.equal(funcs.get('doGet'),'Code.gs');
for(const publicApi of ['getSessionInfo','getDashboardData','getConfigurationStatus','getDaftarRuangan','getDaftarNutrisionis','getDaftarNCPT','getDaftarReferensiPESAnak','cariPasienAnakByRM','cariPasienDewasaByRM','simpanDanHitung','hitungGiziDewasa','getRiwayatAnak','getRiwayatDewasa','getAppData','getSuhuData','saveTemperatureRecord'])assert.ok(funcs.has(publicApi),publicApi);
for(const f of files.filter(f=>f.endsWith('.html'))){
 const s=contents[f];
 for(const match of s.matchAll(/<\?!= include_\('([^']+)'\) \?>/g))assert.ok(contents[match[1]+'.html'],f+' includes '+match[1]);
 for(const m of s.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi))if(m[1].trim())new vm.Script(m[1],{filename:f});
 const ids=[...s.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,new Set(ids).size,f+' duplicate ID');
 for(const m of s.matchAll(/document\.getElementById\(['"]([^'"]+)['"]\)/g))assert.ok(ids.includes(m[1]),f+' missing DOM target '+m[1]);
 assert.ok(!/<script\b[^>]*\bsrc\s*=|<link\b[^>]*\bhref\s*=\s*["']https?:/i.test(s),f+' remote JS/CSS');
 for(const m of s.matchAll(/\}\)\.(\w+)\((?:[^\n]*)\);/g)){if(/^(?:getDaftar|getRiwayat|cariPasien|hitungGizi|simpanDan)/.test(m[1]))assert.ok(funcs.has(m[1]),f+' missing server '+m[1]);}
}
for(const page of ['Landing','IndexAsuhan','IndexSuhu','GrafikSuhu','AccessDenied'])assert.ok(contents[page+'.html']);
const manifest=JSON.parse(contents['appsscript.json']);assert.equal(manifest.runtimeVersion,'V8');assert.equal(manifest.timeZone,'Asia/Makassar');
assert.ok(!gs.some(f=>/\b(?:SPREADSHEET_ID|SHEET_ID)\s*=\s*['"][\w-]{20,}/.test(contents[f])));
console.log('PASS all server/client syntax, unique functions, API presence, include files, DOM IDs, routes, no remote JS/CSS, manifest, no hard-coded spreadsheet ID');
