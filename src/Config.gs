// Konfigurasi disimpan di Project Settings > Script properties (bukan kode).
const APP_TITLE = 'Sistem Informasi Instalasi Gizi RSMS';
function prop_(name, fallback) {
  return PropertiesService.getScriptProperties().getProperty(name) || fallback || '';
}
function access_() {
  const email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  const inList = name => prop_(name).split(/[,;\s]+/).map(s => s.toLowerCase()).includes(email);
  const admin = !!email && inList('ADMIN_EMAILS');
  return { email: email, asuhan: admin || (!!email && inList('ASUHAN_EMAILS')), suhu: admin || (!!email && inList('SUHU_EMAILS')), admin: admin };
}
function authorize_(module) {
  const a = access_();
  if (!a.email || (module === 'asuhan' && !a.asuhan) || (module === 'suhu' && !a.suhu) || (!module && !a.asuhan && !a.suhu)) {
    throw new Error('Akses ditolak. Hubungi administrator untuk mengaktifkan akun Google Anda.');
  }
  return a;
}
function spreadsheet_(module) {
  const key = module === 'suhu' ? 'TEMP_SPREADSHEET_ID' : 'ASUHAN_SPREADSHEET_ID';
  const id = prop_(key).trim();
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('Konfigurasi ' + key + ' belum valid.');
  return SpreadsheetApp.openById(id);
}
function tz_() { return Session.getScriptTimeZone(); }
function text_(value, label, required, max) {
  if (value != null && typeof value !== 'string' && typeof value !== 'number') throw new Error(label + ' tidak valid.');
  const s = String(value == null ? '' : value).trim();
  if (required && !s) throw new Error(label + ' wajib diisi.');
  if (s.length > (max || 2000)) throw new Error(label + ' terlalu panjang.');
  return s;
}
function num_(value, label, positive) {
  if (value === '' || value == null || typeof value === 'boolean' || !['number','string'].includes(typeof value) || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(String(value).trim())) throw new Error(label + ' harus berupa angka.');
  const n = Number(value);
  if (!Number.isFinite(n) || Math.abs(n)>1000000 || (positive && n <= 0)) throw new Error(label + ' tidak valid.');
  return n;
}
function isoDate_(value, label) {
  const s = text_(value, label, true, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(label + ' tidak valid.');
  const dt = new Date(s + 'T00:00:00Z');
  if (isNaN(dt.getTime()) || dt.toISOString().slice(0,10) !== s) throw new Error(label + ' tidak valid.');
  return s;
}
function dateString_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return Utilities.formatDate(value, tz_(), 'yyyy-MM-dd');
  const s = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}(?:$|[ T])/.test(s)) { try { return isoDate_(s.slice(0,10), 'Tanggal'); } catch(e) { return ''; } }
  const m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (m) { try { return isoDate_(m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'), 'Tanggal'); } catch(e) { return ''; } }
  return '';
}
function timeString_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return Utilities.formatDate(value,tz_(),'HH:mm');
  if (typeof value === 'number' && value >= 0 && value < 1) { const min = Math.min(1439,Math.floor(value * 1440 + 0.00001)); return String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0'); }
  const m = String(value == null ? '' : value).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? m[1].padStart(2,'0')+':'+m[2] : '';
}
function safeCell_(v) {
  // Cegah nilai dari formulir dibaca sebagai formula spreadsheet.
  return typeof v === 'string' && /^[\s]*[=+\-@]/.test(v) && v !== '-' ? "'" + v : v;
}
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('Sistem sibuk. Mohon coba kembali.');
  try { return fn(); } finally { lock.releaseLock(); }
}
function appendRecord_(sheet, values, rmIndex) {
  if (sheet.getLastRow() < 1) throw new Error('Header sheet belum tersedia: ' + sheet.getName());
  if (sheet.getMaxColumns() < values.length) throw new Error('Kolom sheet tidak cukup: ' + sheet.getName());
  return withLock_(() => {
    const row = values.map(safeCell_);
    // Kolom A merupakan nomor urut pada format yang diwarisi.
    const last = sheet.getLastRow();
    const oldNo = last > 1 ? Number(sheet.getRange(last,1).getValue()) : 0;
    row[0] = Math.max(last-1, Number.isFinite(oldNo) ? oldNo : 0) + 1;
    if (typeof rmIndex === 'number') row[rmIndex] = "'" + String(values[rmIndex]);
    sheet.appendRow(row);
    SpreadsheetApp.flush();
    return row[0];
  });
}
function err_(e) {
  // Jangan mengirim stack trace atau ID spreadsheet ke browser.
  console.error('Operasi aplikasi gagal: ' + (e && e.name ? e.name : 'Error'));
  const message = String(e && e.message || '');
  // Jangan meneruskan pesan layanan Google yang mungkin memuat identitas file.
  if (/^(Akses ditolak|Konfigurasi |Sheet |Header |Kolom |Data |Sistem sibuk|Tanggal |Tgl |Usia |Kategori |Jenis kelamin|Ruangan |Petugas |Nutrisionis |No\. RM|Nama |BB |TB |Aktivitas|Faktor |Metode |Diagnosis |Suhu |Jam |Mode |Rentang |Riwayat |Referensi |Keterangan|Biokimia|Fisik klinis|Diet|Alamat)/.test(message)) return message;
  return 'Operasi gagal. Periksa konfigurasi, izin dan struktur spreadsheet, lalu coba lagi.';
}
function fail_(e) { const message = err_(e); return {success:false, error:message, message:message}; }
function recordEvent_(action, actor) { console.info(JSON.stringify({action:action, actor:actor.email, at:new Date().toISOString()})); }
function listValues_(ss, name, skipHeader) {
  const sh = ss.getSheetByName(name);
  if (!sh) throw new Error('Sheet ' + name + ' tidak ditemukan.');
  const start = skipHeader ? 2 : 1;
  if (sh.getLastRow() < start) return [];
  return [...new Set(sh.getRange(start,1,sh.getLastRow()-start+1,1).getDisplayValues().map(r=>r[0].trim()).filter(Boolean))];
}
function requireSheet_(ss, name, columns) {
  const sh = ss.getSheetByName(name);
  if (!sh) throw new Error('Sheet ' + name + ' tidak ditemukan.');
  if (sh.getLastRow() < 1 || sh.getLastColumn() < columns) throw new Error('Header atau kolom sheet ' + name + ' tidak sesuai. Periksa panduan.');
  return sh;
}
