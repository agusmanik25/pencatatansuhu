import {AppError} from './errors.js';
import {SnapshotBook} from './sheets.js';
import {GoogleSheetsClient} from './google.js';
import {createCore} from './core.js';

export const API=Object.freeze({
 getSessionInfo:{role:'any',args:0},getDashboardData:{role:'any',args:0},getConfigurationStatus:{role:'admin',args:0},
 getDaftarRuangan:{role:'asuhan',args:0},getDaftarNutrisionis:{role:'asuhan',args:0},getDaftarNCPT:{role:'asuhan',args:0},getDaftarReferensiPESAnak:{role:'asuhan',args:0},
 cariPasienAnakByRM:{role:'asuhan',args:1},cariPasienDewasaByRM:{role:'asuhan',args:1},
 simpanDanHitung:{role:'asuhan',args:1,write:true},hitungGiziDewasa:{role:'asuhan',args:1,write:true},getRiwayatAnak:{role:'asuhan',args:0},getRiwayatDewasa:{role:'asuhan',args:0},
 getAppData:{role:'suhu',args:0},getSuhuData:{role:'suhu',args:1,optional:true},saveTemperatureRecord:{role:'suhu',args:1,write:true}
});
export function authorizeMethod(method,args,actor){
  if(!Object.hasOwn(API,method))throw new AppError('Fungsi tidak ditemukan.',404);
  const spec=API[method];
  if(!actor?.email||(!actor.asuhan&&!actor.suhu)|| (spec.role!=='any'&&!actor[spec.role]))throw new AppError('Akses ditolak.',403);
  if(!Array.isArray(args)||args.length>spec.args||(!spec.optional&&args.length!==spec.args))throw new AppError('Parameter tidak valid.');
  return spec;
}
const children=['Input_0_s_d_60_Bln','Input_5_s_d_18_Thn'];
const masters=['Ruangan','Nama_Nutrisionis'];
const refSheets=['BB_Umur','TB_Umur','BB_PB_0_s_d_23_Bln','BB_PB_24_s_d_60_Bln','IMT_Umur_0_s_d_60_Bln','IMT_Umur_5_s_d_18_thn'];
const adult='Input_Dewasa';
const tempMaster=['List_Ruangan','Pencatat_Suhu'];
const norm=s=>String(s).trim().replace(/\s+/g,' ').toLowerCase();
function config(env,name,fallback=''){return String(env[name]??fallback).trim();}
function validateTimezone(tz){
  try{return new Intl.DateTimeFormat('en-US',{timeZone:tz}).resolvedOptions().timeZone;}catch{throw new AppError('Konfigurasi zona waktu tidak valid.',503);}
}
export function formatDate(date,tz,format){
  if(!(date instanceof Date)||isNaN(date.getTime()))return '';
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(x=>[x.type,x.value]));
  return format==='HH:mm'?parts.hour+':'+parts.minute:parts.year+'-'+parts.month+'-'+parts.day;
}
function asuhanNames(method,arg,env){
  switch(method){
   case 'getDaftarRuangan':return ['Ruangan'];
   case 'getDaftarNutrisionis':return ['Nama_Nutrisionis'];
   case 'getRiwayatAnak':case 'cariPasienAnakByRM':return children;
   case 'getRiwayatDewasa':case 'cariPasienDewasaByRM':return [adult];
   case 'getDaftarReferensiPESAnak':return config(env,'PES_FROM_HISTORY','false').toLowerCase()==='true'?children:null;
   case 'simpanDanHitung':return [...masters,...(arg?.kategoriUsia==='balita'?[children[0],...refSheets.slice(0,5)]:[children[1],refSheets[5]])];
   case 'hitungGiziDewasa':return [...masters,adult];
   case 'getDashboardData':return [...children,adult];
   case 'getConfigurationStatus':return [...masters,...children,adult,...refSheets];
   default:return null;
  }
}
async function bookFor(client,env,module,write,tz){
  const id=config(env,module==='suhu'?'TEMP_SPREADSHEET_ID':'ASUHAN_SPREADSHEET_ID');
  if(!id)throw new AppError('Konfigurasi database '+module+' belum tersedia.',503);
  const metadata=await client.metadata(id);
  const book=new SnapshotBook(id,metadata,write);
  if(!book.timezone||validateTimezone(book.timezone)!==validateTimezone(tz))throw new AppError('Konfigurasi zona waktu spreadsheet '+module+' harus sesuai dengan APP_TIMEZONE.',503);
  return book;
}
async function loadSuhu(client,env,book,method,arg){
  await book.load(client,tempMaster);
  const mode=config(env,'TEMP_STORAGE_MODE','PER_ROOM').toUpperCase();
  if(mode==='CENTRAL'){await book.load(client,['Pencatatan_Suhu']);return;}
  if(mode!=='PER_ROOM')throw new AppError('Mode penyimpanan suhu tidak valid.');
  const master=book.getSheetByName('List_Ruangan');
  if(!master||master.getLastRow()<1)return; // The core supplies master validation/error.
  const skip=config(env,'TEMP_MASTER_HAS_HEADER','false').toLowerCase()==='true';
  const start=skip?2:1;if(master.getLastRow()<start)return;
  const rooms=master.getRange(start,1,master.getLastRow()-start+1,1).getDisplayValues().map(r=>r[0].trim()).filter(Boolean);
  const selected=(method==='saveTemperatureRecord'||method==='getSuhuData')&&typeof arg?.ruangan==='string'&&arg.ruangan.trim()!==''?arg.ruangan.trim():null;
  const allowed=(selected?rooms.filter(r=>r===selected):rooms).map(norm).filter(x=>!['list_ruangan','pencatat_suhu','pencatatan_suhu'].includes(x));
  const names=book.getSheets().filter(s=>allowed.includes(norm(s.getName()))).map(s=>s.getName());
  await book.load(client,names);
}
export async function executeRpc(method,args,actor,env,{client,write=false,logger=console}={}){
  const spec=authorizeMethod(method,args,actor);
  if(Boolean(spec.write)!==write)throw new AppError('Jalur operasi tulis tidak valid.',403);
  const tz=config(env,'APP_TIMEZONE','Asia/Makassar');validateTimezone(tz);
  const clientInstance=client||new GoogleSheetsClient(env);
  const books=new Map(),failures=new Map(),events=[];
  const combined=method==='getDashboardData'||method==='getConfigurationStatus';
  const asuhan=actor.asuhan?asuhanNames(method,args[0],env):null;
  const suhu=actor.suhu&&(combined||['getAppData','getSuhuData','saveTemperatureRecord'].includes(method));
  const stage=async(module,fn)=>{
    try{const book=await bookFor(clientInstance,env,module,write,tz);await fn(book);books.set(module,book);}
    catch(e){if(combined)failures.set(module,e);else throw e;}
  };
  // Read only the sheets needed for the permitted endpoint and selected module.
  if(asuhan)await stage('asuhan',book=>book.load(clientInstance,asuhan));
  if(suhu)await stage('suhu',book=>loadSuhu(clientInstance,env,book,method,args[0]));
  const runtime={
    actor,timezone:tz,prop:(name,fallback)=>config(env,name,fallback),
    spreadsheet(module){if(failures.has(module))throw failures.get(module);const book=books.get(module);if(!book)throw new AppError('Konfigurasi snapshot database belum tersedia.',503);return book;},
    formatDate:(date,fmt)=>formatDate(date,tz,fmt),
    assertWrite(){if(!write)throw new AppError('Operasi tulis tidak diizinkan.',403);},
    recordEvent:(action,a)=>events.push({action,actor:a.email,at:new Date().toISOString()})
  };
  const core=createCore(runtime);
  const result=core[method](...args);
  if(write&&result?.success===true){
    const changed=[...books.values()].filter(b=>b.pending.length>0);
    if(changed.length!==1)throw new AppError('Penyimpanan tidak dapat dikonfirmasi. Periksa riwayat sebelum mencoba kembali.',502);
    try{await changed[0].commit(clientInstance);}
    catch(e){if(e instanceof AppError&&e.status===503)throw e;throw new AppError('Penyimpanan tidak dapat dikonfirmasi. Periksa riwayat sebelum mencoba kembali.',502);}
    for(const event of events)logger.info?.(JSON.stringify(event));
  }
  return result;
}
