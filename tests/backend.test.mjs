import test from 'node:test';
import assert from 'node:assert/strict';
import {executeRpc,authorizeMethod,formatDate,API} from '../src/data.js';
import {readCell,SnapshotBook} from '../src/sheets.js';
const ENV={ASUHAN_SPREADSHEET_ID:'asuhan_test_001',TEMP_SPREADSHEET_ID:'temp_test_001',APP_TIMEZONE:'Asia/Makassar',TEMP_STORAGE_MODE:'PER_ROOM',TEMP_MASTER_HAS_HEADER:'false'};
const admin={email:'admin@example.invalid',admin:true,asuhan:true,suhu:true};
const temperature={email:'suhu@example.invalid',admin:false,asuhan:false,suhu:true};
const clinical={email:'gizi@example.invalid',admin:false,asuhan:true,suhu:false};
const header=n=>Array.from({length:n},(_,i)=>'col'+(i+1));
const room=['NO','Tanggal','Jam','Suhu','Petugas','Keterangan'];
const input={ruangan:'Melati',noRM:'000123',nutrisionis:'Demo Gizi',namaAnak:'Pasien Uji',namaOrtu:'Ortu Uji',alamat:'',jenisKelamin:'Laki - Laki',tglLahir:'2022-12-17',tglPengukuran:'2026-12-17',kategoriUsia:'balita',bb:15,tb:100,biokimia:'bio',fisikKlinis:'klinis',diagnosisGizi:['P berkaitan dengan E ditandai dengan S'],diet:'diet uji'};
const rec={ruangan:'Chiller 1',petugas:'Demo Petugas',tanggal:'2026-12-17',jam:'07:10',suhu:'-4.2',keterangan:'Catatan uji'};
const adult={...input,noRM:'000789',nama:'Pasien Dewasa Uji',tglLahir:'1990-01-01',tglMasukRS:'2026-12-16',tglAssesment:'2026-12-17',bb:60,tb:165,aktivitas:'1.375',faktorStres:'1.0',metodeBMR:'mifflin'};
const ref=(name,key)=>[name,[header(8),[key,1,2,3,4,5,6,7]]];
function cell(v){
 if(v&&typeof v==='object'&&v.effectiveValue)return v;
 if(v===''||v==null)return {};
 const x=typeof v==='number'?{numberValue:v}:typeof v==='boolean'?{boolValue:v}:{stringValue:String(v)};
 return {effectiveValue:x,userEnteredValue:x,formattedValue:String(v)};
}
class MockSheets{
 constructor(){
  const a=[['Input_0_s_d_60_Bln',[header(26)]],['Input_5_s_d_18_Thn',[header(20)]],['Input_Dewasa',[header(20)]],['Ruangan',[['Ruangan'],['Melati']]],['Nama_Nutrisionis',[['Nama'],['Demo Gizi']]],ref('BB_Umur','48Laki - Laki'),ref('TB_Umur','48Laki - Laki'),ref('BB_PB_24_s_d_60_Bln','100Laki - Laki'),ref('IMT_Umur_0_s_d_60_Bln','48Laki - Laki'),ref('IMT_Umur_5_s_d_18_thn','10 Tahun 0 Bulan Laki - Laki')];
  const t=[['Chiller 1',[room,[1,'2026-12-15','06:00',0,'Demo Petugas',''],[2,'2026-12-16','08:00','','Demo Petugas','']]],['Pencatatan_Suhu',[['Timestamp','Ruangan','Suhu (°C)','Petugas','Keterangan'],['2026-12-16 06:00','Chiller 1',-3,'Demo Petugas','']]],['List_Ruangan',[['Chiller 1']]],['Pencatat_Suhu',[['Demo Petugas']]],['RAHASIA_BUKAN_MASTER',[['jangan dibaca']]]];
  this.store=new Map([[ENV.ASUHAN_SPREADSHEET_ID,this.sheetMap(a)],[ENV.TEMP_SPREADSHEET_ID,this.sheetMap(t)]]);this.reads=[];this.writes=[];this.fail=false;
 }
 sheetMap(list){return new Map(list.map(([name,rows],i)=>[name,{properties:{title:name,sheetId:i+1,gridProperties:{rowCount:1000,columnCount:100}},rows:rows.map(r=>[...r])}]));}
 rows(module,name){return this.store.get(ENV[module]).get(name).rows;}
 async metadata(id){this.reads.push({id,meta:true});const store=this.store.get(id);if(!store)throw Error('not mapped');return {properties:{timeZone:'Asia/Makassar'},sheets:[...store.values()].map(s=>({properties:s.properties}))};}
 async readSheets(id,names){this.reads.push({id,names:[...names]});return names.map(name=>{const s=this.store.get(id).get(name);return {properties:s.properties,data:[{startRow:0,startColumn:0,rowData:s.rows.map(r=>({values:r.map(cell)}))}]};});}
 async batchUpdate(id,requests){
  if(this.fail)throw Error('mock commit failure');
  this.writes.push({id,requests:structuredClone(requests)});const book=this.store.get(id);
  for(const r of requests){if(r.addSheet){const p=r.addSheet.properties;book.set(p.title,{properties:p,rows:[]});}
   if(r.appendCells){const sh=[...book.values()].find(s=>s.properties.sheetId===r.appendCells.sheetId);
    for(const row of r.appendCells.rows)sh.rows.push(row.values.map(c=>{const v=c.userEnteredValue||{};assert.ok(!Object.hasOwn(v,'formulaValue'));return v.stringValue??v.numberValue??v.boolValue??'';}));}}
  return {};
 }
}
function setup(env=ENV){
 const client=new MockSheets(),events=[];
 const call=(name,args=[],actor=admin)=>executeRpc(name,args,actor,env,{client,write:!!API[name]?.write,logger:{info:v=>events.push(v)}});
 return {client,env,call,events};
}
test('16 public business endpoints and role gate',async()=>{
 assert.equal(Object.keys(API).length,16);
 const {call,client}=setup();
 await assert.rejects(()=>call('getRiwayatAnak',[],temperature),/Akses ditolak/);
 await assert.rejects(()=>call('saveTemperatureRecord',[rec],clinical),/Akses ditolak/);
 await assert.rejects(()=>call('getConfigurationStatus',[],clinical),/Akses ditolak/);
 assert.equal(client.reads.length,0);
 assert.throws(()=>authorizeMethod('constructor',[],admin),/tidak ditemukan/);
 assert.throws(()=>authorizeMethod('getDaftarRuangan',[1],admin),/Parameter/);
});
test('session: WITA and NCPT, no access to spreadsheet',async()=>{
 const {client,call}=setup();
 const session=await call('getSessionInfo');assert.equal(session.timezone,'Asia/Makassar');
 assert.equal(formatDate(new Date('2026-12-16T17:10:00Z'),'Asia/Makassar','yyyy-MM-dd'),'2026-12-17');
 assert.equal(formatDate(new Date('2026-12-16T17:10:00Z'),'Asia/Makassar','HH:mm'),'01:10');
 assert.ok((await call('getDaftarNCPT')).length>100);assert.equal(client.reads.length,0);
});
test('per-room temperature, actual zero, blank, negative and filter',async()=>{
 const {client,call,events}=setup();
 const d=await call('getSuhuData',[{}],temperature);assert.equal(d.data.length,2);assert.equal(d.data[0].suhu,null);assert.equal(d.data[1].suhu,0);
 assert.equal((await call('saveTemperatureRecord',[rec],temperature)).success,true);
 const r=client.rows('TEMP_SPREADSHEET_ID','Chiller 1').at(-1);assert.equal(r[3],-4.2);assert.equal(r[0],3);
 assert.equal((await call('getSuhuData',[{from:'2026-12-17'}])).data.length,1);
 assert.equal((await call('getAppData')).dashboard['Chiller 1'].length,3);
 assert.equal(events.length,1);assert.ok(!events[0].includes(rec.keterangan));
 assert.ok(client.reads.every(x=>x.id===ENV.TEMP_SPREADSHEET_ID));assert.ok(client.reads.every(x=>!x.names?.includes('RAHASIA_BUKAN_MASTER')));
});
test('invalid temperature rejected and text is never a formula',async()=>{
 const {client,call}=setup();
 for(const x of [{ruangan:'List_Ruangan'},{petugas:'Unknown'},{tanggal:'2026-02-30'},{jam:'25:00'},{suhu:'2abc'},{suhu:''},{suhu:'=1+1'}])assert.equal((await call('saveTemperatureRecord',[{...rec,...x}])).success,false);
 assert.equal(client.writes.length,0);
 assert.equal((await call('saveTemperatureRecord',[{...rec,suhu:0,keterangan:'=1+1'}])).success,true);
 assert.deepEqual(client.writes[0].requests[0].appendCells.rows[0].values[5],{userEnteredValue:{stringValue:'=1+1'}});
});
test('central temperature storage and filtering',async()=>{
 const {client,call}=setup({...ENV,TEMP_STORAGE_MODE:'CENTRAL'});
 assert.equal((await call('getSuhuData',[{}])).data[0].suhu,-3);
 assert.equal((await call('saveTemperatureRecord',[rec])).success,true);
 const r=client.rows('TEMP_SPREADSHEET_ID','Pencatatan_Suhu').at(-1);assert.equal(r[0],'2026-12-17 07:10');assert.equal(r[3],'Demo Petugas');
 assert.equal((await call('getSuhuData',[{ruangan:'Chiller 1',from:'2026-12-17',to:'2026-12-17'}])).data.length,1);
});
test('child assessment, WHO data, exact RM text and history',async()=>{
 const {client,call}=setup();
 const r=await call('simpanDanHitung',[input]);assert.equal(r.success,true,r.error);assert.equal(r.data.umurBulan,48);assert.ok(r.data.whoCurves);
 const row=client.rows('ASUHAN_SPREADSHEET_ID','Input_0_s_d_60_Bln').at(-1);
 assert.equal(row.length,26);assert.equal(row[2],'000123');
 assert.equal((await call('cariPasienAnakByRM',['000123'])).namaAnak,'Pasien Uji');assert.equal((await call('getRiwayatAnak')).data[0].noRM,'000123');
 assert.notEqual((await call('getRiwayatAnak')).data[0].statusGizi,'Normal');
 assert.deepEqual(client.writes[0].requests[0].appendCells.rows[0].values[2],{userEnteredValue:{stringValue:'000123'}});
});
test('adolescent column mapping and clinical history',async()=>{
 const {client,call}=setup();const r=await call('simpanDanHitung',[{...input,noRM:'000456',tglLahir:'2016-12-17',kategoriUsia:'remaja'}]);assert.equal(r.success,true,r.error);
 assert.equal(client.rows('ASUHAN_SPREADSHEET_ID','Input_5_s_d_18_Thn').at(-1).length,20);
 const p=await call('cariPasienAnakByRM',['000456']);assert.equal(p.biokimia,'bio');assert.equal(p.diagnosisGizi,input.diagnosisGizi[0]);assert.equal(p.diet,input.diet);assert.equal(p.nutrisionis,'Demo Gizi');assert.equal((await call('getRiwayatAnak')).data[0].diagnosisGizi,input.diagnosisGizi[0]);
});
test('invalid assessment rejected with no writes; missing standards not fabricated',async()=>{
 const {client,call}=setup();
 for(const x of [{bb:0},{tb:0},{tglPengukuran:'2020-01-01'},{kategoriUsia:'remaja'},{jenisKelamin:'x'},{tglLahir:'2022-02-31'}])assert.equal((await call('simpanDanHitung',[{...input,...x}])).success,false);
 assert.equal(client.writes.length,0);
 client.store.get(ENV.ASUHAN_SPREADSHEET_ID).delete('BB_Umur');
 const r=await call('simpanDanHitung',[input]);assert.equal(r.success,true,r.error);assert.equal(r.data.bbU,'Data tidak ditemukan');assert.equal(r.data.zBBU,'-');
});
test('adult assessment, persistence and creation in a single batch when missing tab',async()=>{
 const {client,call}=setup();
 const r=await call('hitungGiziDewasa',[adult]);assert.equal(r.success,true,r.error);assert.ok(Number.isFinite(r.data.tdee));
 assert.equal(client.rows('ASUHAN_SPREADSHEET_ID','Input_Dewasa').at(-1).length,20);
 assert.equal((await call('cariPasienDewasaByRM',['000789'])).nama,adult.nama);
 assert.equal((await call('getRiwayatDewasa')).data[0].diet,'diet uji');
 assert.equal((await call('hitungGiziDewasa',[{...adult,metodeBMR:'unknown'}])).success,false);
 const b=setup();b.client.store.get(ENV.ASUHAN_SPREADSHEET_ID).delete('Input_Dewasa');
 assert.equal((await b.call('hitungGiziDewasa',[adult])).success,true);
 assert.equal(b.client.writes.length,1);assert.equal(b.client.writes[0].requests.length,3);
 assert.equal(b.client.rows('ASUHAN_SPREADSHEET_ID','Input_Dewasa').length,2);
});
test('dashboard and module separation',async()=>{
 const {client,call}=setup();
 const r=await call('getDashboardData',[],temperature);assert.equal(r.totalAnak,null);assert.equal(r.totalSuhu,2);
 assert.ok(client.reads.every(x=>x.id===ENV.TEMP_SPREADSHEET_ID));
 client.reads=[];const a=await call('getDashboardData',[],clinical);assert.equal(a.totalSuhu,null);assert.equal(a.totalAsuhanGizi,0);assert.ok(client.reads.every(x=>x.id===ENV.ASUHAN_SPREADSHEET_ID));
});
test('PES suggestion opt-in and diagnostics',async()=>{
 const {client,call}=setup({...ENV,PES_FROM_HISTORY:'true'});
 await call('simpanDanHitung',[input]);const p=await call('getDaftarReferensiPESAnak');
 assert.ok(p.etiologies.includes('E'));
 const r=await call('getConfigurationStatus');assert.ok(r.checks.length>10);assert.ok(!JSON.stringify(r).includes('000123'));
});
test('error after stage never returns success or logs record event',async()=>{
 const {client,call,events}=setup();
 client.fail=true;await assert.rejects(()=>call('saveTemperatureRecord',[rec]),/tidak dapat dikonfirmasi/);assert.equal(events.length,0);assert.equal(client.rows('TEMP_SPREADSHEET_ID','Chiller 1').length,3);
});
test('Google serial dates, midnight, leading-zero display, empty cells and formula blank',()=>{
 const n=(Date.UTC(2026,11,17)-Date.UTC(1899,11,30))/86400000;
 const formatted=(value,kind)=>readCell({effectiveValue:{numberValue:value},formattedValue:'formatted',effectiveFormat:{numberFormat:{type:kind}}});
 assert.equal(formatted(n,'DATE').v,'2026-12-17');assert.equal(formatted(n+7.5/24,'DATE_TIME').v,'2026-12-17 07:30');assert.equal(formatted(0,'TIME').v,'00:00');
 assert.deepEqual(readCell({effectiveValue:{numberValue:123},formattedValue:'000123'}),{v:123,d:'000123',present:true});
 assert.equal(readCell({}).present,false);assert.equal(readCell({userEnteredValue:{formulaValue:'=""'},effectiveValue:{stringValue:''}}).present,true);
});
test('timezone mismatch fails safely before writing',async()=>{
 const {client,call}=setup({...ENV,APP_TIMEZONE:'Asia/Jakarta'});
 await assert.rejects(()=>call('saveTemperatureRecord',[rec]),/zona waktu/);assert.equal(client.writes.length,0);
});
