import {AppError} from './errors.js';
import {b64url} from './auth.js';
const encoder=new TextEncoder(), oauth='https://oauth2.googleapis.com/token', scope='https://www.googleapis.com/auth/spreadsheets';
const tokenCache=new Map();
function credentials(env){
  let json;try{json=JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON||'');}catch{throw new AppError('Konfigurasi kredensial Google belum tersedia.',503);}
  if(!json||typeof json.client_email!=='string'||!json.client_email.endsWith('.gserviceaccount.com')||typeof json.private_key!=='string')throw new AppError('Konfigurasi service account Google belum lengkap.',503);
  const pem=json.private_key.replace(/\\n/g,'\n');
  if(!pem.includes('-----BEGIN PRIVATE KEY-----')||!pem.includes('-----END PRIVATE KEY-----'))throw new AppError('Konfigurasi private key Google tidak valid.',503);
  return {email:json.client_email,key:pem,keyId:typeof json.private_key_id==='string'?json.private_key_id:''};
}
async function sha256(s){return b64url(await crypto.subtle.digest('SHA-256',encoder.encode(s)));}
export async function googleToken(env,fetcher=fetch){
  const c=credentials(env),cacheKey=c.email+':'+(c.keyId||await sha256(c.key));
  const cached=tokenCache.get(cacheKey);
  if(cached&&cached.exp>Date.now()+60000)return cached.token;
  let key;
  try{const raw=Uint8Array.from(atob(c.key.replace(/-----[A-Z ]+-----|\s/g,'')),v=>v.charCodeAt(0));key=await crypto.subtle.importKey('pkcs8',raw,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);}catch{throw new AppError('Konfigurasi private key Google tidak valid.',503);}
  const now=Math.floor(Date.now()/1000), header={alg:'RS256',typ:'JWT'};
  if(c.keyId)header.kid=c.keyId;
  const claims={iss:c.email,scope,aud:oauth,iat:now,exp:now+3600};
  const unsigned=b64url(encoder.encode(JSON.stringify(header)))+'.'+b64url(encoder.encode(JSON.stringify(claims)));
  const sig=b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(unsigned)));
  const res=await fetcher(oauth,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:unsigned+'.'+sig}),signal:AbortSignal.timeout(12000),redirect:'error'});
  if(!res.ok)throw new AppError('Autentikasi database Google gagal. Periksa service account.',503);
  let result;try{result=await res.json();}catch{throw new AppError('Respons autentikasi Google tidak valid.',503);}
  if(typeof result.access_token!=='string'||!result.access_token||!Number.isFinite(Number(result.expires_in)))throw new AppError('Respons autentikasi Google tidak valid.',503);
  tokenCache.set(cacheKey,{token:result.access_token,exp:Date.now()+Math.min(3600,Number(result.expires_in))*1000});
  return result.access_token;
}
const MAX_BYTES=24*1024*1024;
async function boundedJson(response){
  if(Number(response.headers.get('content-length'))>MAX_BYTES)throw new AppError('Dataset terlalu besar untuk satu permintaan. Hubungi administrator untuk optimasi riwayat.',413);
  if(!response.body)return {};
  const reader=response.body.getReader(),parts=[];let size=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BYTES){await reader.cancel();throw new AppError('Dataset terlalu besar untuk satu permintaan. Hubungi administrator.',413);}parts.push(value);}
  }finally{reader.releaseLock();}
  const buf=new Uint8Array(size);let offset=0;for(const p of parts){buf.set(p,offset);offset+=p.byteLength;}
  try{return JSON.parse(new TextDecoder().decode(buf));}catch{throw new AppError('Respons database Google tidak valid.',502);}
}
export class GoogleSheetsClient {
  constructor(env,fetcher=fetch){this.env=env;this.fetcher=fetcher;this.token=null;}
  async request(path,{method='GET',body}={}){
    this.token ||= await googleToken(this.env,this.fetcher);
    const res=await this.fetcher('https://sheets.googleapis.com/v4/spreadsheets/'+path,{method,headers:{Authorization:'Bearer '+this.token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(25000)});
    if(!res.ok){
      if(res.status===403||res.status===404)throw new AppError('Database tidak dapat diakses. Periksa ID dan izin service account.',503);
      if(res.status===429)throw new AppError('Kuota Google Sheets sedang penuh. Coba kembali beberapa saat lagi.',503);
      if(method==='POST')throw new AppError('Penyimpanan tidak dapat dikonfirmasi. Periksa riwayat sebelum mencoba kembali.',502);
      throw new AppError('Google Sheets sedang tidak tersedia atau struktur tidak sesuai.',502);
    }
    return boundedJson(res);
  }
  validId(id){if(typeof id!=='string'||!(/^[A-Za-z0-9_-]{10,200}$/.test(id)))throw new AppError('Konfigurasi ID database belum valid.',503);return id;}
  metadata(id){
    const query=new URLSearchParams({fields:'properties(timeZone),sheets(properties(sheetId,title,gridProperties(rowCount,columnCount),sheetType))'});
    return this.request(this.validId(id)+'?'+query);
  }
  async readSheets(id,names){
    if(!names.length)return [];
    const all=[];
    // Metadata and data fetched by exact user-independent sheet names. No direct arbitrary range RPC.
    for(let i=0;i<names.length;i+=12){
      const query=new URLSearchParams({fields:'sheets(properties(sheetId,title),data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,formattedValue,effectiveFormat(numberFormat(type)))))'});
      for(const n of names.slice(i,i+12))query.append('ranges',"'"+n.replace(/'/g,"''")+"'");
      const res=await this.request(this.validId(id)+'?'+query);
      all.push(...(res.sheets||[]));
    }
    return all;
  }
  batchUpdate(id,requests){
    return this.request(this.validId(id)+':batchUpdate',{method:'POST',body:{requests,includeSpreadsheetInResponse:false}});
  }
}
