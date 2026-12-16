// Hanya satu entry point web app. Identitas dan izin diperiksa kembali pada setiap API.
function doGet(e) {
  const a = access_();
  if (!a.email || (!a.asuhan && !a.suhu)) return HtmlService.createHtmlOutputFromFile('AccessDenied').setTitle('Akses terbatas');
  const page = String(e && e.parameter && e.parameter.page || 'home').toLowerCase();
  const pages = {home:['Landing','Dashboard',null], asuhan:['IndexAsuhan','Asuhan Gizi','asuhan'], suhu_form:['IndexSuhu','Pencatatan Suhu','suhu'], suhu_grafik:['GrafikSuhu','Grafik Suhu','suhu']};
  const target = Object.prototype.hasOwnProperty.call(pages,page) ? pages[page] : null;
  if (!target) return HtmlService.createHtmlOutput('<!doctype html><h2>Halaman tidak ditemukan.</h2>').setTitle('Halaman tidak ditemukan');
  if (target[2] && !a[target[2]]) return HtmlService.createHtmlOutputFromFile('AccessDenied').setTitle('Akses terbatas');
  const tpl = HtmlService.createTemplateFromFile(target[0]);
  tpl.appUrl = ScriptApp.getService().getUrl() || '';
  tpl.access = a;
  return tpl.evaluate().setTitle(target[1]+' – '+APP_TITLE).addMetaTag('viewport','width=device-width, initial-scale=1');
}
function include_(name) { return HtmlService.createHtmlOutputFromFile(name).getContent(); }
function getSessionInfo() {
  const a = authorize_();
  return {email:a.email, asuhan:a.asuhan, suhu:a.suhu, today:Utilities.formatDate(new Date(),tz_(),'yyyy-MM-dd'), now:Utilities.formatDate(new Date(),tz_(),'HH:mm'), timezone:tz_()};
}
