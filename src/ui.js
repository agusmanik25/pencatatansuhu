import pages from './generated/pages.js';
export const routes=Object.freeze({home:null,asuhan:'asuhan',suhu_form:'suhu',suhu_grafik:'suhu'});
const escapeHtml=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
export function renderPage(page,actor,nonce){
  let html=Object.hasOwn(pages,page)?pages[page]:pages.denied;
  html=html.replace(/<!--ROLE:(asuhan|suhu|admin)-->([\s\S]*?)<!--\/ROLE-->/g,(_,role,body)=>actor?.[role]?body:'');
  if(/<!--(?:ROLE:|\/ROLE|INCLUDE:)/.test(html))throw Error('Unexpanded template');
  return html.replaceAll('<!--USER_EMAIL-->',escapeHtml(actor?.email||'')).replace(/<script(?=[\s>])/gi,'<script nonce="'+nonce+'"');
}
export function simplePage(title,msg){
  return '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeHtml(title)+'</title><style>body{font:16px system-ui;background:#f2f7f8;color:#16383f;display:grid;min-height:100vh;place-items:center;margin:0}main{background:white;padding:24px;border-radius:16px;border:1px solid #d9e5e8;max-width:480px;margin:16px}h1{font-size:22px}p{line-height:1.6}</style></head><body><main><h1>'+escapeHtml(title)+'</h1><p>'+escapeHtml(msg)+'</p><a href="/">Kembali ke aplikasi</a></main></body></html>';
}
