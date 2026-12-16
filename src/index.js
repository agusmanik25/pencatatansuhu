import {AppError,publicError} from './errors.js';
import {appOrigin,verifyAccess,roleFor,b64url} from './auth.js';
import {API,authorizeMethod,executeRpc} from './data.js';
import {renderPage,simplePage,routes} from './ui.js';

const MAX_BODY=65536;
const securityHeaders=nonce=>({
 'Cache-Control':'no-store, private, max-age=0',
 'Pragma':'no-cache',
 'Vary':'Cf-Access-Jwt-Assertion',
 'X-Content-Type-Options':'nosniff',
 'X-Frame-Options':'DENY',
 'Referrer-Policy':'no-referrer',
 'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
 'Strict-Transport-Security':'max-age=31536000',
 'Content-Security-Policy':"default-src 'none'; script-src "+(nonce?"'nonce-"+nonce+"'":"'none'")+"; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'"
});
export function jsonResponse(payload,status=200){return new Response(JSON.stringify(payload),{status,headers:{'Content-Type':'application/json; charset=utf-8',...securityHeaders()}});}
function htmlResponse(html,status,nonce,method){return new Response(method==='HEAD'?null:html,{status,headers:{'Content-Type':'text/html; charset=utf-8',...securityHeaders(nonce)}});}
async function readBody(req,max=MAX_BODY){
  if(Number(req.headers.get('content-length'))>max)throw new AppError('Permintaan terlalu besar.',413);
  if(!req.body)throw new AppError('Data permintaan kosong.');
  const reader=req.body.getReader(),chunks=[];let size=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw new AppError('Permintaan terlalu besar.',413);}chunks.push(value);}
  }finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.byteLength;}
  let result;try{result=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new AppError('Format JSON tidak valid.');}
  if(!result||typeof result!=='object'||Array.isArray(result))throw new AppError('Data permintaan tidak valid.');
  return result;
}
function rpcMethod(url){const m=url.pathname.match(/^\/api\/rpc\/([A-Za-z][A-Za-z0-9]*)$/);return m?m[1]:null;}
function checkOrigin(req,url,env){
  const expected=appOrigin(env);
  if(url.origin!==expected)throw new AppError('Hostname aplikasi tidak diizinkan.',403);
  if(req.method==='POST'&&(req.headers.get('Origin')!==expected||(req.headers.get('Sec-Fetch-Site')&&req.headers.get('Sec-Fetch-Site')!=='same-origin')))throw new AppError('Asal permintaan tidak diizinkan.',403);
}
export function createHandler({verify=verifyAccess,execute=executeRpc}={}){
  return async function handler(request,env){
    const url=new URL(request.url),isApi=url.pathname.startsWith('/api/'),nonce=b64url(crypto.getRandomValues(new Uint8Array(18)));
    try{
      checkOrigin(request,url,env);
      if(isApi&&request.method!=='POST')throw new AppError('Metode tidak diizinkan.',405);
      if(!isApi&&!['GET','HEAD'].includes(request.method))throw new AppError('Metode tidak diizinkan.',405);
      const actor=await verify(request,env);
      if(isApi){
        const method=rpcMethod(url);
        if(!method||!Object.hasOwn(API,method))throw new AppError('Fungsi tidak ditemukan.',404);
        if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))throw new AppError('Content-Type harus application/json.',415);
        const body=await readBody(request);
        const spec=authorizeMethod(method,body.args,actor);
        if(spec.write){
          if(!env.WRITE_LOCK)throw new AppError('Konfigurasi penguncian penyimpanan belum tersedia.',503);
          const stub=env.WRITE_LOCK.get(env.WRITE_LOCK.idFromName('single-writer-rsms'));
          const answer=await stub.fetch('https://internal/write',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method,args:body.args,email:actor.email})});
          // Internal response is produced by trusted DO; preserve protected response headers.
          return answer;
        }
        return jsonResponse({result:await execute(method,body.args,actor,env,{write:false})});
      }
      if(url.pathname!=='/'&&url.pathname!=='/index.html')throw new AppError('Halaman tidak ditemukan.',404);
      const page=String(url.searchParams.get('page')||'home').toLowerCase();
      if(!Object.hasOwn(routes,page))throw new AppError('Halaman tidak ditemukan.',404);
      if(routes[page]&&!actor[routes[page]])return htmlResponse(renderPage('denied',actor,nonce),403,nonce,request.method);
      return htmlResponse(renderPage(page,actor,nonce),200,nonce,request.method);
    }catch(e){
      const err=publicError(e);
      // Log only error categories. Never log patient payload, upstream error text or credentials.
      if(err.status>=500)console.error(JSON.stringify({event:'request_error',status:err.status}));
      return isApi?jsonResponse({error:err.message},err.status):htmlResponse(simplePage(err.status===401?'Sesi diperlukan':err.status===403?'Akses terbatas':'Aplikasi tidak tersedia',err.message),err.status,nonce,request.method);
    }
  };
}
export default {fetch:createHandler()};

// Durable Object is reachable only via its private binding, not public routes.
// Its queue serializes the complete read/validate/append transaction across user requests.
export class WriteLock {
  constructor(state,env){this.state=state;this.env=env;this.tail=Promise.resolve();}
  async fetch(request){
    const previous=this.tail;let release;this.tail=new Promise(resolve=>{release=resolve;});
    try{
      await previous;
      if(request.method!=='POST'||new URL(request.url).pathname!=='/write')throw new AppError('Akses ditolak.',403);
      const body=await readBody(request,MAX_BODY+2048);
      const actor=roleFor(body.email,this.env),spec=authorizeMethod(body.method,body.args,actor);
      if(!spec.write)throw new AppError('Akses ditolak.',403);
      const result=await executeRpc(body.method,body.args,actor,this.env,{write:true});
      return jsonResponse({result});
    }catch(e){
      const err=publicError(e);if(err.status>=500)console.error(JSON.stringify({event:'write_error',status:err.status}));
      return jsonResponse({error:err.message},err.status);
    }finally{release();}
  }
}
