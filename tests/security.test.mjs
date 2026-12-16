import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {b64url,fromB64url,verifyAccess,roleFor} from '../src/auth.js';
import {createHandler,WriteLock} from '../src/index.js';
import {GoogleSheetsClient,googleToken} from '../src/google.js';
import {renderPage,routes} from '../src/ui.js';

const enc=new TextEncoder(),dec=new TextDecoder();
const env={APP_ORIGIN:'https://demo.example.com',ACCESS_TEAM_DOMAIN:'test-rsms.cloudflareaccess.com',ACCESS_AUDIENCE:'test-audience-00012345678',ADMIN_EMAILS:'admin@example.invalid',ASUHAN_EMAILS:'gizi@example.invalid',SUHU_EMAILS:'suhu@example.invalid'};
const rsa=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const pub={...(await crypto.subtle.exportKey('jwk',rsa.publicKey)),kid:'test-key',alg:'RS256',use:'sig'};
const jwks=async(url)=>{assert.equal(url,'https://test-rsms.cloudflareaccess.com/cdn-cgi/access/certs');return Response.json({keys:[pub]});};
async function signed(claimPatch={},headerPatch={}){
 const now=Math.floor(Date.now()/1000), h={alg:'RS256',kid:pub.kid,...headerPatch},p={iss:'https://test-rsms.cloudflareaccess.com',aud:[env.ACCESS_AUDIENCE],iat:now,exp:now+120,email:'gizi@example.invalid',type:'app',...claimPatch};
 const unsigned=b64url(enc.encode(JSON.stringify(h)))+'.'+b64url(enc.encode(JSON.stringify(p)));
 return unsigned+'.'+b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',rsa.privateKey,enc.encode(unsigned)));
}
const request=token=>new Request(env.APP_ORIGIN,{headers:token?{'Cf-Access-Jwt-Assertion':token}:{}});
test('Access validates the RSA signature and maps only allowed email',async()=>{
 const a=await verifyAccess(request(await signed()),env,jwks);assert.deepEqual(a,{email:'gizi@example.invalid',asuhan:true,suhu:false,admin:false});
 assert.equal((await verifyAccess(request(await signed({email:'ADMIN@EXAMPLE.INVALID'})),env,jwks)).admin,true);
 assert.equal(roleFor('other@example.invalid',env).asuhan,false);
 await assert.rejects(()=>verifyAccess(request(),env,jwks),e=>e.status===401);
 const tok=await signed();const [h,p,s]=tok.split('.');const bytes=fromB64url(s);bytes[0]^=1;
 await assert.rejects(()=>verifyAccess(request(h+'.'+p+'.'+b64url(bytes)),env,jwks),e=>e.status===401);
});
test('Access fails closed on wrong issuer/audience, expiry, non-app JWT and unlisted account',async()=>{
 const now=Math.floor(Date.now()/1000);
 for(const patch of [{iss:'https://evil.example'},{aud:['bad']},{exp:now-10},{iat:now+400},{nbf:now+400},{type:'service'}]){
  const tok=await signed(patch);await assert.rejects(()=>verifyAccess(request(tok),env,jwks),e=>e.status===401);
 }
 const anon=await signed({email:'unknown@example.invalid'});await assert.rejects(()=>verifyAccess(request(anon),env,jwks),e=>e.status===403);
 const alg=await signed({},{alg:'none'});await assert.rejects(()=>verifyAccess(request(alg),env,jwks),e=>e.status===401);
});
const admin=roleFor('admin@example.invalid',env),suhu=roleFor('suhu@example.invalid',env);
const post=(method,args=[],headers={})=>new Request(env.APP_ORIGIN+'/api/rpc/'+method,{method:'POST',headers:{Origin:env.APP_ORIGIN,'Content-Type':'application/json',...headers},body:JSON.stringify({args})});
test('HTTP rejects cross-origin, GET RPC, unknown method, wrong content type, large JSON and forbidden role',async()=>{
 let calls=0;const handler=createHandler({verify:async()=>suhu,execute:async()=>{calls++;}});
 for(const [req,status] of [
  [post('getAppData',[],{Origin:'https://evil.example'}),403],
  [post('getAppData',[],{'Sec-Fetch-Site':'cross-site'}),403],
  [new Request(env.APP_ORIGIN+'/api/rpc/getAppData'),405],
  [post('constructor'),404],
  [post('getAppData',[],{'Content-Type':'text/plain'}),415],
  [post('getAppData',['x'.repeat(66000)]),413],
  [post('getRiwayatAnak'),403],
  [new Request('https://different.example.com'),403],
  [post('getAppData',[1]),400],
  [new Request(env.APP_ORIGIN+'/api/rpc/getAppData',{method:'POST',headers:{Origin:env.APP_ORIGIN,'Content-Type':'application/json'},body:'{' }),400],
 ])assert.equal((await handler(req,env)).status,status,req.url);
 assert.equal(calls,0);
});
test('HTTP serves role-limited pages and routes writes only through private Durable Object',async()=>{
 let readCount=0,writeCount=0;const handler=createHandler({verify:async()=>suhu,execute:async()=>{readCount++;return {ok:true};}});
 const res=await handler(new Request(env.APP_ORIGIN),env);assert.equal(res.status,200);assert.match(res.headers.get('Cache-Control'),/no-store/);assert.match(res.headers.get('Content-Security-Policy'),/nonce-/);assert.doesNotMatch(res.headers.get('Content-Security-Policy'),/unsafe-eval|script-src[^;]*unsafe-inline/);
 assert.equal((await handler(new Request(env.APP_ORIGIN+'/?page=asuhan'),env)).status,403);
 assert.equal((await handler(new Request(env.APP_ORIGIN+'/?page=suhu_form'),env)).status,200);
 assert.equal((await handler(new Request(env.APP_ORIGIN+'/?page=unknown'),env)).status,404);
 assert.deepEqual(await (await handler(post('getAppData'),env)).json(),{result:{ok:true}});
 const binding={idFromName:n=>{assert.equal(n,'single-writer-rsms');return n;},get:()=>({fetch:async(url,opts)=>{writeCount++;assert.equal(url,'https://internal/write');assert.equal(JSON.parse(opts.body).email,suhu.email);return Response.json({result:{success:true}});}})};
 assert.equal((await handler(post('saveTemperatureRecord',[{}]),{...env,WRITE_LOCK:binding})).status,200);
 assert.equal((await handler(post('saveTemperatureRecord',[{}]),env)).status,503);
 assert.equal(readCount,1);assert.equal(writeCount,1);
 const lock=new WriteLock({},env);
 assert.equal((await lock.fetch(new Request('https://internal/write',{method:'POST',body:JSON.stringify({email:suhu.email,method:'getAppData',args:[]})}))).status,403);
});
test('all roles render complete script templates with CSP nonce and no inline event attributes',()=>{
 for(const actor of [admin,suhu,roleFor('gizi@example.invalid',env)])for(const page of [...Object.keys(routes),'denied']){
  const html=renderPage(page,actor,'test-nonce');
  assert.doesNotMatch(html,/<!--(?:ROLE:|\/ROLE|INCLUDE:|USER_EMAIL)|<\?!=?|\son[a-z]+\s*=\s*["']/i);
  for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){assert.match(m[1],/nonce="test-nonce"/);new vm.Script(m[2]);}
 }
});
test('Google service-account assertion signed and scoped to Sheets; exact ranges and typed writes',async()=>{
 const key=Buffer.from(await crypto.subtle.exportKey('pkcs8',rsa.privateKey)).toString('base64');
 const credential={client_email:'test@rsms-project.iam.gserviceaccount.com',private_key_id:'test-generate-key',private_key:'-----BEGIN PRIVATE KEY-----\n'+key+'\n-----END PRIVATE KEY-----'};
 const googleEnv={GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify(credential)};let oauthCount=0,gets=0,writes=0;
 const fetcher=async(raw,opts)=>{
  const url=new URL(raw);
  if(url.hostname==='oauth2.googleapis.com'){
   oauthCount++;const params=new URLSearchParams(opts.body);const parts=params.get('assertion').split('.');
   assert.equal(params.get('grant_type'),'urn:ietf:params:oauth:grant-type:jwt-bearer');
   const p=JSON.parse(dec.decode(fromB64url(parts[1])));assert.equal(p.iss,credential.client_email);assert.equal(p.scope,'https://www.googleapis.com/auth/spreadsheets');assert.equal(p.aud,'https://oauth2.googleapis.com/token');assert.equal(p.exp-p.iat,3600);
   assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',rsa.publicKey,fromB64url(parts[2]),enc.encode(parts[0]+'.'+parts[1])));
   return Response.json({access_token:'synthetic-test-token',expires_in:3600});
  }
  assert.equal(url.hostname,'sheets.googleapis.com');assert.equal(opts.headers.Authorization,'Bearer synthetic-test-token');
  if(opts.method==='POST'){writes++;assert.match(url.pathname,/:batchUpdate$/);const p=JSON.parse(opts.body);assert.equal(p.requests[0].appendCells.rows[0].values[0].userEnteredValue.stringValue,'=1+1');return Response.json({});}
  gets++;if(url.searchParams.has('ranges')){assert.equal(url.searchParams.get('ranges'),"'A''B'");return Response.json({sheets:[]});}
  return Response.json({properties:{timeZone:'Asia/Makassar'},sheets:[]});
 };
 assert.equal(await googleToken(googleEnv,fetcher),'synthetic-test-token');
 const client=new GoogleSheetsClient(googleEnv,fetcher);await client.metadata('test_spreadsheet_123');await client.readSheets('test_spreadsheet_123',["A'B"]);
 await client.batchUpdate('test_spreadsheet_123',[{appendCells:{rows:[{values:[{userEnteredValue:{stringValue:'=1+1'}}]}]}}]);
 assert.equal(oauthCount,1);assert.equal(gets,2);assert.equal(writes,1);
 assert.throws(()=>client.metadata('https://evil.example'),e=>e.status===503);
});
