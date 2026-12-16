import {AppError} from './errors.js';

const enc=new TextEncoder(), decoder=new TextDecoder();
export const b64url=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
export function fromB64url(s){
  if(typeof s!=='string'||!s.length||!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw Error('base64url');
  return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
}
function jwtJson(s){const o=JSON.parse(decoder.decode(fromB64url(s)));if(!o||typeof o!=='object'||Array.isArray(o))throw Error('jwt json');return o;}
export function appOrigin(env){
  let u;
  try{u=new URL(env.APP_ORIGIN||'');}catch{throw new AppError('Konfigurasi APP_ORIGIN belum tersedia.',503);}
  if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw new AppError('Konfigurasi APP_ORIGIN tidak valid.',503);
  return u.origin;
}
function issuer(env){
  const d=String(env.ACCESS_TEAM_DOMAIN||'').trim().toLowerCase().replace(/^https:\/\//,'').replace(/\/$/,'');
  if(!/^[a-z0-9](?:[a-z0-9-]{0,62})\.cloudflareaccess\.com$/.test(d))throw new AppError('Konfigurasi Cloudflare Access belum valid.',503);
  return 'https://'+d;
}
function audience(env){
  const a=String(env.ACCESS_AUDIENCE||'').trim();
  if(!a||!/^[A-Za-z0-9_-]{16,200}$/.test(a))throw new AppError('Konfigurasi Access AUD belum valid.',503);
  return a;
}
const keyCache=new Map();
async function keys(iss,fetcher,force=false){
  const cached=keyCache.get(iss);
  if(!force&&cached&&cached.exp>Date.now())return cached.keys;
  const res=await fetcher(iss+'/cdn-cgi/access/certs',{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!res.ok)throw new AppError('Validasi sesi Cloudflare Access sementara tidak tersedia.',503);
  const json=await res.json();
  if(!Array.isArray(json.keys)||json.keys.length>30)throw Error('Invalid key set');
  const list=new Map();
  for(const jwk of json.keys){
    if(jwk.kty!=='RSA'||typeof jwk.kid!=='string'||!jwk.n||!jwk.e||(jwk.alg&&jwk.alg!=='RS256')||(jwk.use&&jwk.use!=='sig'))continue;
    try{list.set(jwk.kid,await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']));}catch{}
  }
  if(!list.size)throw Error('No signing keys');
  keyCache.set(iss,{keys:list,exp:Date.now()+5*60*1000});
  return list;
}
export function roleFor(email,env){
  const normalized=String(email||'').trim().toLowerCase();
  if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(normalized)||normalized.length>254)return {email:'',asuhan:false,suhu:false,admin:false};
  const inList=n=>String(env[n]||'').split(/[,;\s]+/).map(s=>s.toLowerCase()).includes(normalized);
  const admin=inList('ADMIN_EMAILS');
  return {email:normalized,asuhan:admin||inList('ASUHAN_EMAILS'),suhu:admin||inList('SUHU_EMAILS'),admin};
}
export async function verifyAccess(request,env,fetcher=fetch){
  const iss=issuer(env),aud=audience(env);
  const token=request.headers.get('Cf-Access-Jwt-Assertion')||'';
  const denied=()=>new AppError('Sesi tidak valid. Masuk melalui Cloudflare Access.',401);
  if(!token||token.length>16000)throw denied();
  let header,claims,parts;
  try{
    parts=token.split('.');if(parts.length!==3)throw Error();
    header=jwtJson(parts[0]);claims=jwtJson(parts[1]);
    if(header.alg!=='RS256'||typeof header.kid!=='string'||header.kid.length>200)throw Error();
    if(claims.iss!==iss||!(Array.isArray(claims.aud)?claims.aud:[claims.aud]).includes(aud))throw Error();
    const now=Math.floor(Date.now()/1000);
    if(!Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+60||(claims.nbf!==undefined&&(!Number.isFinite(claims.nbf)||claims.nbf>now+60)))throw Error();
    if(claims.type&&claims.type!=='app')throw Error();
  }catch{throw denied();}
  let pub;
  try{let ks=await keys(iss,fetcher);pub=ks.get(header.kid);if(!pub){ks=await keys(iss,fetcher,true);pub=ks.get(header.kid);}}catch(e){throw e instanceof AppError?e:new AppError('Validasi sesi sementara tidak tersedia.',503);}
  if(!pub)throw denied();
  let good=false;
  try{good=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',pub,fromB64url(parts[2]),enc.encode(parts[0]+'.'+parts[1]));}catch{}
  if(!good)throw denied();
  const actor=roleFor(claims.email,env);
  if(!actor.email||(!actor.asuhan&&!actor.suhu))throw new AppError('Akses ditolak. Hubungi administrator.',403);
  return actor;
}
