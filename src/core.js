// Port of the v2.0.0 business rules. Clinical formulas and column mapping retained.
// Runs with a request-local snapshot and typed Google Sheets API writes, not Apps Script.
export function createCore(runtime) {
// Worker secrets and environment variables; all values resolved per request.
const APP_TITLE = 'Sistem Informasi Instalasi Gizi RSMS';
function prop_(name, fallback) { return runtime.prop(name, fallback); }
function access_() { return runtime.actor; }
function authorize_(module) {
  const a = access_();
  if (!a.email || (module === 'asuhan' && !a.asuhan) || (module === 'suhu' && !a.suhu) || (!module && !a.asuhan && !a.suhu)) {
    throw new Error('Akses ditolak. Hubungi administrator untuk mengaktifkan akun Google Anda.');
  }
  return a;
}
function spreadsheet_(module) { return runtime.spreadsheet(module); }
function tz_() { return runtime.timezone; }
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
  if (value instanceof Date && !isNaN(value.getTime())) return runtime.formatDate(value,'yyyy-MM-dd');
  const s = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}(?:$|[ T])/.test(s)) { try { return isoDate_(s.slice(0,10), 'Tanggal'); } catch(e) { return ''; } }
  const m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (m) { try { return isoDate_(m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'), 'Tanggal'); } catch(e) { return ''; } }
  return '';
}
function timeString_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return runtime.formatDate(value,'HH:mm');
  if (typeof value === 'number' && value >= 0 && value < 1) { const min = Math.min(1439,Math.floor(value * 1440 + 0.00001)); return String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0'); }
  const m = String(value == null ? '' : value).trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? m[1].padStart(2,'0')+':'+m[2] : '';
}
function safeCell_(v) { return v; } // Explicit stringValue/numberValue in Sheets adapter, never formulaValue.
function withLock_(fn) { runtime.assertWrite(); return fn(); } // Serialized by the Worker Durable Object.
function appendRecord_(sheet, values, rmIndex) {
  if (sheet.getLastRow() < 1) throw new Error('Header sheet belum tersedia: ' + sheet.getName());
  if (sheet.getMaxColumns() < values.length) throw new Error('Kolom sheet tidak cukup: ' + sheet.getName());
  return withLock_(() => {
    const row = values.map(safeCell_);
    // Kolom A merupakan nomor urut pada format yang diwarisi.
    const last = sheet.getLastRow();
    const oldNo = last > 1 ? Number(sheet.getRange(last,1).getValue()) : 0;
    row[0] = Math.max(last-1, Number.isFinite(oldNo) ? oldNo : 0) + 1;
    if (typeof rmIndex === 'number') row[rmIndex] = String(values[rmIndex]);
    sheet.appendRow(row);
    // Writes are staged and committed only after a successful operation.
    return row[0];
  });
}
function err_(e) {
  // Jangan mengirim stack trace atau ID spreadsheet ke browser.
  console.error('Operasi aplikasi gagal: ' + (e && e.name ? e.name : 'Error'));
  const message = String(e && e.message || '');
  // Jangan meneruskan pesan layanan Google yang mungkin memuat identitas file.
  if (/^(Akses ditolak|Konfigurasi |Database |Dataset |Kuota |Google Sheets |Autentikasi |Snapshot |Sheet |Header |Kolom |Data |Sistem sibuk|Tanggal |Tgl |Usia |Kategori |Jenis kelamin|Ruangan |Petugas |Nutrisionis |No\. RM|Nama |BB |TB |Aktivitas|Faktor |Metode |Diagnosis |Suhu |Jam |Mode |Rentang |Riwayat |Referensi |Keterangan|Biokimia|Fisik klinis|Diet|Alamat)/.test(message)) return message;
  return 'Operasi gagal. Periksa konfigurasi, izin dan struktur spreadsheet, lalu coba lagi.';
}
function fail_(e) { const message = err_(e); return {success:false, error:message, message:message}; }
function recordEvent_(action, actor) { runtime.recordEvent(action,actor); }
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


// Asuhan gizi: fungsi perhitungan diwarisi, bukan validasi standar klinis baru.
function hitungUmurBulan_(birth, exam) {
  birth=isoDate_(birth,'Tgl lahir'); exam=isoDate_(exam,'Tanggal pengukuran');
  if (birth > exam) throw new Error('Tanggal pengukuran tidak boleh mendahului tanggal lahir.');
  const b=birth.split('-').map(Number), d=exam.split('-').map(Number);
  return (d[0]-b[0])*12+d[1]-b[1]-(d[2]<b[2]?1:0);
}
function getDaftarRuangan() { authorize_('asuhan'); return listValues_(spreadsheet_('asuhan'),'Ruangan',true); }
function getDaftarNutrisionis() { authorize_('asuhan'); return listValues_(spreadsheet_('asuhan'),'Nama_Nutrisionis',true); }
function validateAsuhan_(data, adult) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Data tidak valid.');
  const d={};
  [['ruangan','Ruangan',true,150],['noRM','No. RM',true,100],['nutrisionis','Nutrisionis',true,150],['biokimia','Biokimia',false,2000],['fisikKlinis','Fisik klinis',false,2000],['diet','Diet',false,2000]].forEach(x=>d[x[0]]=text_(data[x[0]],x[1],x[2],x[3]));
  d.jenisKelamin=text_(data.jenisKelamin,'Jenis kelamin',true,20);
  if (!['Laki - Laki','Perempuan'].includes(d.jenisKelamin)) throw new Error('Jenis kelamin tidak valid.');
  d.bb=num_(data.bb,'BB (kg)',true); d.tb=num_(data.tb,'TB (cm)',true);
  // Tolak input yang menghasilkan nilai matematika non-finite.
  if (!Number.isFinite(d.bb/Math.pow(d.tb/100,2))) throw new Error('BB atau TB di luar rentang numerik.');
  d.tglLahir=isoDate_(data.tglLahir,'Tgl lahir');
  d.diagnosisGizi=Array.isArray(data.diagnosisGizi)? data.diagnosisGizi.map(v=>text_(v,'Diagnosis gizi',false,2000)).filter(Boolean):[text_(data.diagnosisGizi,'Diagnosis gizi',false,2000)].filter(Boolean);
  if (d.diagnosisGizi.length>30 || d.diagnosisGizi.join(' | ').length>10000) throw new Error('Diagnosis gizi terlalu panjang.');
  if (!d.diagnosisGizi.length) throw new Error('Diagnosis gizi wajib diisi.');
  const ss=spreadsheet_('asuhan');
  if (!listValues_(ss,'Ruangan',true).includes(d.ruangan)) throw new Error('Ruangan tidak tersedia pada daftar referensi.');
  if (!listValues_(ss,'Nama_Nutrisionis',true).includes(d.nutrisionis)) throw new Error('Nutrisionis tidak tersedia pada daftar referensi.');
  if (adult) {
    d.nama=text_(data.nama,'Nama pasien',true,200);
    d.tglAssesment=isoDate_(data.tglAssesment,'Tanggal asesmen');
    d.tglMasukRS=isoDate_(data.tglMasukRS,'Tanggal masuk RS');
    if(d.tglMasukRS<d.tglLahir || d.tglMasukRS>d.tglAssesment) throw new Error('Tanggal masuk RS tidak sesuai urutan tanggal.');
    if(hitungUmurBulan_(d.tglLahir,d.tglAssesment)<216) throw new Error('Usia pasien belum 18 tahun. Periksa kategori.');
    d.metodeBMR=text_(data.metodeBMR,'Metode BMR',true,20);
    if(!['mifflin','harris','perkeni'].includes(d.metodeBMR)) throw new Error('Metode BMR tidak valid.');
    d.aktivitas=num_(data.aktivitas,'Aktivitas fisik',true); d.faktorStres=num_(data.faktorStres,'Faktor stres',true);
    if(![1.2,1.375,1.55,1.725].includes(d.aktivitas)) throw new Error('Aktivitas fisik tidak valid.');
    if(![1,1.1,1.2,1.3].includes(d.faktorStres)) throw new Error('Faktor stres tidak valid.');
  } else {
    d.namaAnak=text_(data.namaAnak,'Nama anak',true,200);
    d.namaOrtu=text_(data.namaOrtu,'Nama orang tua',false,200);
    d.alamat=text_(data.alamat,'Alamat',false,1000);
    d.tglPengukuran=isoDate_(data.tglPengukuran,'Tanggal pengukuran');
    d.kategoriUsia=text_(data.kategoriUsia,'Kategori usia',true,20);
    const months=hitungUmurBulan_(d.tglLahir,d.tglPengukuran);
    if(!['balita','remaja'].includes(d.kategoriUsia) || (d.kategoriUsia==='balita' && months>60) || (d.kategoriUsia==='remaja' && (months<60 || months>=228))) throw new Error('Kategori usia tidak sesuai tanggal lahir dan tanggal pengukuran.');
  }
  return d;
}
function rows_(ss, sheetName, cols, rmIndex) {
  const sh=requireSheet_(ss,sheetName,cols), last=sh.getLastRow();
  if(last<2) return [];
  const vals=sh.getRange(2,1,last-1,cols).getValues();
  if(rmIndex != null) {
    const ids=sh.getRange(2,rmIndex+1,last-1,1).getDisplayValues();
    vals.forEach((r,i)=>r[rmIndex]=ids[i][0]);
  }
  return vals;
}
function patientSearch_(data, idx, noRM) {
  return data.filter(r=>String(r[idx]).trim()===noRM);
}
function cariPasienAnakByRM(noRM) {
  authorize_('asuhan');
  try {
    noRM=text_(noRM,'No. RM',true,100);
    const ss=spreadsheet_('asuhan');
    const all=[];
    [['Input_0_s_d_60_Bln',26,'balita'],['Input_5_s_d_18_Thn',20,'remaja']].forEach(x=>{
      if(!ss.getSheetByName(x[0])) return;
      patientSearch_(rows_(ss,x[0],x[1],2),2,noRM).reverse().forEach(r=>all.push({row:r,cat:x[2]}));
    });
    all.sort((a,b)=>dateString_(b.row[8]).localeCompare(dateString_(a.row[8])));
    if(!all.length) return {found:false};
    const r=all[0].row, cat=all[0].cat, balita=cat==='balita', i=balita?21:15;
    return {found:true,ruangan:r[1]||'',kategoriUsia:cat,namaAnak:r[3]||'',namaOrtu:r[4]||'',alamat:r[5]||'',jenisKelamin:balita?r[6]:(r[6]==='L'?'Laki - Laki':'Perempuan'),tglLahir:dateString_(r[7]),biokimia:r[i]||'',fisikKlinis:r[i+1]||'',diagnosisGizi:r[i+2]||'',diet:r[i+3]||'',nutrisionis:r[i+4]||''};
  } catch(e){return {found:false,error:err_(e)};}
}
function cariPasienDewasaByRM(noRM) {
  authorize_('asuhan');
  try {
    noRM=text_(noRM,'No. RM',true,100);
    const ss=spreadsheet_('asuhan');
    if(!ss.getSheetByName('Input_Dewasa')) return {found:false};
    const found=patientSearch_(rows_(ss,'Input_Dewasa',20,3),3,noRM).reverse().sort((a,b)=>dateString_(b[7]).localeCompare(dateString_(a[7])));
    if(!found.length) return {found:false};
    const r=found[0];return {found:true,ruangan:r[1]||'',nama:r[2]||'',tglLahir:dateString_(r[4]),jenisKelamin:r[5]||''};
  } catch(e){return {found:false,error:err_(e)};}
}
function getDaftarReferensiPESAnak() {
  authorize_('asuhan');
  try {
    const base={success:true,etiologies:['penurunan nafsu makan / anoreksia','mual dan muntah','kesulitan menelan (disfagia)','peningkatan kebutuhan metabolik akibat infeksi / demam'],signs:['asupan makanan < 50% dari kebutuhan','penurunan berat badan','status gizi kurang / buruk','anak tampak lemah']};
    // Opsional: pertahankan saran PES historis setelah administrator meninjau privasi.
    if(prop_('PES_FROM_HISTORY','false').toLowerCase()!=='true')return base;
    const ss=spreadsheet_('asuhan'), et=new Set(base.etiologies), signs=new Set(base.signs);
    [['Input_0_s_d_60_Bln',26,23],['Input_5_s_d_18_Thn',20,17]].forEach(x=>{
      if(!ss.getSheetByName(x[0]))return;
      rows_(ss,x[0],x[1]).forEach(r=>String(r[x[2]]||'').split(' | ').forEach(d=>{
        const p=d.split(/berkaitan dengan|disebabkan oleh/i);
        if(p.length<2)return;
        const q=p[1].split(/ditandai dengan|yang dibuktikan dengan/i);
        if(q[0]&&q[0].trim())et.add(q[0].trim());
        if(q[1]&&q[1].trim())signs.add(q[1].trim());
      }));
    });
    return {success:true,etiologies:Array.from(et),signs:Array.from(signs)};
  } catch(e){return fail_(e);}
}

function calculateZScore_(val, sd) {
  if (!sd || !Number.isFinite(val)) return "-";
  var ordered = [sd.sd3neg,sd.sd2neg,sd.sd1neg,sd.median,sd.sd1pos,sd.sd2pos,sd.sd3pos];
  if (!ordered.every(Number.isFinite) || !ordered.every((v,i)=>i===0||v>ordered[i-1])) return "-";
  var z = 0;
  if (val === sd.median) {
    return "0.00";
  } else if (val > sd.median) {
    if (val <= sd.sd1pos) {
      z = (val - sd.median) / (sd.sd1pos - sd.median);
    } else if (val <= sd.sd2pos) {
      z = 1 + (val - sd.sd1pos) / (sd.sd2pos - sd.sd1pos);
    } else if (val <= sd.sd3pos) {
      z = 2 + (val - sd.sd2pos) / (sd.sd3pos - sd.sd2pos);
    } else {
      var span = sd.sd3pos - sd.sd2pos;
      z = 3 + (val - sd.sd3pos) / (span > 0 ? span : 1);
    }
  } else {
    if (val >= sd.sd1neg) {
      z = (val - sd.median) / (sd.median - sd.sd1neg);
    } else if (val >= sd.sd2neg) {
      z = -1 - (sd.sd1neg - val) / (sd.sd1neg - sd.sd2neg);
    } else if (val >= sd.sd3neg) {
      z = -2 - (sd.sd2neg - val) / (sd.sd2neg - sd.sd3neg);
    } else {
      var spanNeg = sd.sd2neg - sd.sd3neg;
      z = -3 - (sd.sd3neg - val) / (spanNeg > 0 ? spanNeg : 1);
    }
  }
  return z.toFixed(2);
}

function getAKGData_(umurBulan, jk, bbAktual) {
  var umurTahun = umurBulan / 12;
  var akgStandar = null;

  if (umurBulan <= 5) {
    akgStandar = { bbStd: 6, energi: 550, protein: 9, lemak: 31, karbo: 59, serat: 0, air: 700 };
  } else if (umurBulan <= 11) {
    akgStandar = { bbStd: 9, energi: 800, protein: 15, lemak: 35, karbo: 105, serat: 11, air: 900 };
  } else if (umurTahun <= 3) {
    akgStandar = { bbStd: 13, energi: 1350, protein: 20, lemak: 45, karbo: 215, serat: 19, air: 1150 };
  } else if (umurTahun <= 6) {
    akgStandar = { bbStd: 19, energi: 1400, protein: 25, lemak: 50, karbo: 220, serat: 20, air: 1450 };
  } else if (umurTahun <= 9) {
    akgStandar = { bbStd: 27, energi: 1650, protein: 40, lemak: 55, karbo: 250, serat: 23, air: 1650 };
  } else if (umurTahun <= 12) {
    akgStandar = (jk === "Laki - Laki") ? 
      { bbStd: 36, energi: 2000, protein: 50, lemak: 65, karbo: 300, serat: 28, air: 1850 } : 
      { bbStd: 38, energi: 1900, protein: 55, lemak: 65, karbo: 280, serat: 27, air: 1850 };
  } else {
    akgStandar = (jk === "Laki - Laki") ? 
      { bbStd: 60, energi: 2650, protein: 75, lemak: 85, karbo: 400, serat: 37, air: 2300 } : 
      { bbStd: 52, energi: 2100, protein: 65, lemak: 70, karbo: 300, serat: 29, air: 2150 };
  }

  var rasio = bbAktual / akgStandar.bbStd;
  return {
    energi: Math.round(akgStandar.energi * rasio),
    protein: Math.round((akgStandar.protein * rasio) * 10) / 10,
    lemak: Math.round((akgStandar.lemak * rasio) * 10) / 10,
    karbo: Math.round((akgStandar.karbo * rasio) * 10) / 10,
    serat: Math.round((akgStandar.serat * rasio) * 10) / 10,
    air: Math.round(akgStandar.air * rasio)
  };
}

function getZScoreData_(ss, sheetName, key) {
  if (!ss) ss = spreadsheet_('asuhan');
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return null;
  
  var values = sheet.getDataRange().getValues();
  var cleanKey = String(key).trim().toLowerCase().replace(/\s+/g, '');
  for (var i = 1; i < values.length; i++) {
    var rowKey = String(values[i][0]).trim().toLowerCase().replace(/\s+/g, '');
    if (rowKey === cleanKey) {
      if(values[i].slice(1,8).length!==7 || !values[i].slice(1,8).every(v=>v!=='' && v!==null && Number.isFinite(Number(v))))return null;
      return {
        sd3neg: Number(values[i][1]), sd2neg: parseFloat(values[i][2]), sd1neg: parseFloat(values[i][3]),
        median: parseFloat(values[i][4]), sd1pos: parseFloat(values[i][5]), sd2pos: parseFloat(values[i][6]), sd3pos: parseFloat(values[i][7])
      };
    }
  }
  return null;
}

function getWHOCurveData_(ss, sheetName, jenisKelamin) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return null;
  
  var values = sheet.getDataRange().getValues();
  var curveData = { xLabels: [], sd3neg: [], sd2neg: [], sd1neg: [], median: [], sd1pos: [], sd2pos: [], sd3pos: [] };
  var cleanJK = String(jenisKelamin).trim().toLowerCase();

  for (var i = 1; i < values.length; i++) {
    var rawKey = String(values[i][0]).trim();
    var lowerKey = rawKey.toLowerCase();
    if (lowerKey.indexOf(cleanJK) !== -1) {
      var xStr = rawKey.replace(new RegExp(jenisKelamin, 'i'), "").trim();
      var xVal = parseFloat(xStr);
      if (Number.isFinite(xVal) && values[i].slice(1,8).length === 7 && values[i].slice(1,8).every(v => v !== "" && Number.isFinite(Number(v)))) {
        curveData.xLabels.push(xVal);
        curveData.sd3neg.push(parseFloat(values[i][1]));
        curveData.sd2neg.push(parseFloat(values[i][2]));
        curveData.sd1neg.push(parseFloat(values[i][3]));
        curveData.median.push(parseFloat(values[i][4]));
        curveData.sd1pos.push(parseFloat(values[i][5]));
        curveData.sd2pos.push(parseFloat(values[i][6]));
        curveData.sd3pos.push(parseFloat(values[i][7]));
      }
    }
  }
  const order=curveData.xLabels.map((x,i)=>i).sort((a,b)=>curveData.xLabels[a]-curveData.xLabels[b]);
  const sorted={}; Object.keys(curveData).forEach(k=>sorted[k]=order.map(i=>curveData[k][i]));
  return sorted;
}

function evalBB_U_(val, sd) {
  var z = parseFloat(calculateZScore_(val, sd));
  if (isNaN(z)) return "Data tidak ditemukan";
  if (z < -3) return "Berat badan sangat kurang (Gizi Buruk)";
  if (z < -2) return "Berat badan kurang (Gizi Kurang)";
  if (z <= 1) return "Berat badan normal";
  return "Risiko berat badan lebih";
}

function evalTB_U_(val, sd) {
  var z = parseFloat(calculateZScore_(val, sd));
  if (isNaN(z)) return "Data tidak ditemukan";
  if (z < -3) return "Sangat pendek";
  if (z < -2) return "Pendek";
  if (z <= 3) return "Normal";
  return "Tinggi";
}

function evalBB_TB_(val, sd) {
  var z = parseFloat(calculateZScore_(val, sd));
  if (isNaN(z)) return "Data tidak ditemukan";
  if (z < -3) return "Gizi buruk";
  if (z < -2) return "Gizi kurang";
  if (z <= 1) return "Gizi baik (Normal)";
  if (z <= 2) return "Berisiko gizi lebih";
  if (z <= 3) return "Gizi lebih";
  return "Obesitas";
}

function evalIMT_U_(val, sd) {
  var z = parseFloat(calculateZScore_(val, sd));
  if (isNaN(z)) return "Data tidak ditemukan";
  if (z < -3) return "Gizi buruk";
  if (z < -2) return "Gizi kurang";
  if (z <= 1) return "Gizi baik (Normal)";
  if (z <= 2) return "Berisiko gizi lebih";
  if (z <= 3) return "Gizi lebih";
  return "Obesitas";
}

function simpanDanHitung(data) {
  const actor=authorize_('asuhan');
  try {
    data=validateAsuhan_(data,false);
    var ss = spreadsheet_('asuhan');
    var umurBulan = hitungUmurBulan_(data.tglLahir, data.tglPengukuran);
    var tbVal = parseFloat(data.tb);
    var bbVal = parseFloat(data.bb);
    var imtVal = bbVal / Math.pow(tbVal / 100, 2);
    var akgInfo = getAKGData_(umurBulan, data.jenisKelamin, bbVal);
    if(!Object.values(akgInfo).every(Number.isFinite)) throw new Error("Data pengukuran tidak valid.");
    
    var diagnosisGiziGabungan = Array.isArray(data.diagnosisGizi) ? data.diagnosisGizi.join(" | ") : (data.diagnosisGizi || "-");

    var result = {
      ruangan: data.ruangan || "-",
      noRM: data.noRM || "-", namaAnak: data.namaAnak, namaOrtu: data.namaOrtu || "-",
      umurBulan: umurBulan, bbVal: bbVal, tbVal: tbVal, tbBulat: Math.round(tbVal * 2) / 2,
      imt: imtVal.toFixed(2), zBBU: "-", zTBU: "-", zBBTB: "-", zIMTU: "-",
      bbU: "-", tbU: "-", bbTb: "-", imtU: "-", whoCurves: null, gizi: akgInfo,
      biokimia: data.biokimia || "-", fisikKlinis: data.fisikKlinis || "-",
      diagnosisGizi: diagnosisGiziGabungan, diet: data.diet || "-", nutrisionis: data.nutrisionis || "-"
    };
    
    if (data.kategoriUsia === "balita") {
      var keyUmurJK = umurBulan + data.jenisKelamin;
      var tbBulat = Math.round(tbVal * 2) / 2;
      var keyTbJK = tbBulat + data.jenisKelamin;
      
      var sdBBU = getZScoreData_(ss, "BB_Umur", keyUmurJK);
      var sdTBU = getZScoreData_(ss, "TB_Umur", keyUmurJK);
      var sheetBBTBName = umurBulan <= 23 ? "BB_PB_0_s_d_23_Bln" : "BB_PB_24_s_d_60_Bln";
      var sdBBTB = getZScoreData_(ss, sheetBBTBName, keyTbJK);
      var sdIMTU = getZScoreData_(ss, "IMT_Umur_0_s_d_60_Bln", keyUmurJK);
      
      result.zBBU = calculateZScore_(bbVal, sdBBU);
      result.zTBU = calculateZScore_(tbVal, sdTBU);
      result.zBBTB = calculateZScore_(bbVal, sdBBTB);
      result.zIMTU = calculateZScore_(imtVal, sdIMTU);
      
      result.bbU = evalBB_U_(bbVal, sdBBU);
      result.tbU = evalTB_U_(tbVal, sdTBU);
      result.bbTb = evalBB_TB_(bbVal, sdBBTB);
      result.imtU = evalIMT_U_(imtVal, sdIMTU);

      result.whoCurves = {
        bbu: getWHOCurveData_(ss, "BB_Umur", data.jenisKelamin),
        tbu: getWHOCurveData_(ss, "TB_Umur", data.jenisKelamin),
        bbtb: getWHOCurveData_(ss, sheetBBTBName, data.jenisKelamin)
      };
      
      var sheet = requireSheet_(ss,"Input_0_s_d_60_Bln",26);
      
      var no = 0;
      appendRecord_(sheet,[
        no, data.ruangan || "-", data.noRM || "-", data.namaAnak, data.namaOrtu || "-", data.alamat || "",
        data.jenisKelamin, data.tglLahir, data.tglPengukuran, umurBulan, bbVal, tbVal,
        imtVal.toFixed(2), result.bbU, result.zBBU, result.tbU, result.zTBU,
        result.bbTb, result.zBBTB, result.imtU, result.zIMTU, data.biokimia || "-",
        data.fisikKlinis || "-", diagnosisGiziGabungan, data.diet || "-", data.nutrisionis || "-"
      ],2);
    } else {
      var tahun = Math.floor(umurBulan / 12);
      var sisaBulan = umurBulan % 12;
      var strUmurText = tahun + " Tahun " + sisaBulan + " Bulan";
      var key518 = strUmurText + " " + data.jenisKelamin;
      
      var sdIMTU518 = getZScoreData_(ss, "IMT_Umur_5_s_d_18_thn", key518);
      result.zIMTU = calculateZScore_(imtVal, sdIMTU518);
      result.imtU = evalIMT_U_(imtVal, sdIMTU518);
      
      var sheet = requireSheet_(ss,"Input_5_s_d_18_Thn",20);
      
      var no = 0;
      var jkCode = (data.jenisKelamin === "Laki - Laki") ? "L" : "P";
      
      appendRecord_(sheet,[
        no, data.ruangan || "-", data.noRM || "-", data.namaAnak, data.namaOrtu || "-", data.alamat || "",
        jkCode, data.tglLahir, data.tglPengukuran, strUmurText, bbVal, tbVal,
        imtVal.toFixed(2), result.imtU, result.zIMTU, data.biokimia || "-",
        data.fisikKlinis || "-", diagnosisGiziGabungan, data.diet || "-", data.nutrisionis || "-"
      ],2);
    }
    recordEvent_('asuhan_anak_simpan',actor);
    return { success: true, data: result };
  } catch (e) {
    return fail_(e);
  }
}

function hitungGiziDewasa(data) {
  const actor=authorize_('asuhan');
  try {
    data=validateAsuhan_(data,true);
    var ss = spreadsheet_('asuhan');
    var bb = parseFloat(data.bb);
    var tb = parseFloat(data.tb);
    var jk = data.jenisKelamin;
    var fAktivitas = parseFloat(data.aktivitas || 1.375);
    var fStres = parseFloat(data.faktorStres || 1.0);
    var metodeBMR = data.metodeBMR || "mifflin";

    var usia = Math.floor(hitungUmurBulan_(data.tglLahir,data.tglAssesment)/12);

    var tbMeter = tb / 100;
    var imt = bb / (tbMeter * tbMeter);
    
    var katGizi = "";
    if (imt < 17.0) katGizi = "Sangat Kurus";
    else if (imt <= 18.4) katGizi = "Kurus";
    else if (imt <= 25.0) katGizi = "Normal";
    else if (imt <= 27.0) katGizi = "Gemuk (Overweight)";
    else katGizi = "Obesitas";

    var bbi = (tb - 100) - (0.10 * (tb - 100));
    if ((jk === "Laki - Laki" && tb < 160) || (jk === "Perempuan" && tb < 150)) {
      bbi = tb - 100;
    }

    var bmr = 0;
    if (metodeBMR === "mifflin") {
      bmr = (jk === "Laki - Laki") ? (10 * bb) + (6.25 * tb) - (5 * usia) + 5 : (10 * bb) + (6.25 * tb) - (5 * usia) - 161;
    } else if (metodeBMR === "harris") {
      bmr = (jk === "Laki - Laki") ? 88.362 + (13.397 * bb) + (4.799 * tb) - (5.677 * usia) : 447.593 + (9.247 * bb) + (3.098 * tb) - (4.330 * usia);
    } else if (metodeBMR === "perkeni") {
      bmr = (jk === "Laki - Laki") ? bbi * 30 : bbi * 25;
    }

    var tdee = bmr * fAktivitas * fStres;
    var protein = (tdee * 0.15) / 4;
    var lemak = (tdee * 0.25) / 9;
    var karbo = (tdee * 0.60) / 4;
    var air = bb * 30;
    if(![imt,bbi,bmr,tdee,protein,lemak,karbo,air].every(Number.isFinite) || bmr<=0 || tdee<=0) throw new Error("Data pengukuran tidak menghasilkan nilai perhitungan yang valid.");

    var diagnosisGiziGabungan = Array.isArray(data.diagnosisGizi) ? data.diagnosisGizi.join(" | ") : (data.diagnosisGizi || "-");

    var resData = {
      ruangan: data.ruangan || "-",
      nama: data.nama || "-", noRM: data.noRM || "-", tglLahir: data.tglLahir || "-",
      jenisKelamin: jk, tglMasukRS: data.tglMasukRS || "-", tglAssesment: data.tglAssesment || "-",
      bb: bb, tb: tb, imt: imt.toFixed(2), bbi: bbi.toFixed(1), statusGizi: katGizi,
      metodeBMR: metodeBMR, faktorStres: fStres,
      biokimia: data.biokimia || "-", fisikKlinis: data.fisikKlinis || "-",
      diagnosisGizi: diagnosisGiziGabungan, diet: data.diet || "-",
      nutrisionis: data.nutrisionis || "-",
      bmr: Math.round(bmr), tdee: Math.round(tdee),
      protein: protein.toFixed(1), lemak: lemak.toFixed(1), karbo: karbo.toFixed(1), air: Math.round(air)
    };

    var sheet = ss.getSheetByName("Input_Dewasa");
    if (!sheet) {
      withLock_(() => {
      sheet = ss.getSheetByName("Input_Dewasa");
      if(sheet) return;
      sheet = ss.insertSheet("Input_Dewasa");
      sheet.appendRow([
        "NO", "RUANGAN", "NAMA", "No RM", "TGL LAHIR", "Jenis Kelamin", 
        "Tanggal Masuk RS", "Tanggal Assesment", "Berat Badan (Kg)", 
        "Tinggi Badan (cm)", "IMT (kg/m2)", "BBI (kg)", "STATUS GIZI", 
        "METODE BMR", "FAKTOR STRES", "BIOKIMIA", "FISIK KLINIS", "DIAGNOSIS GIZI", "DIET", "NUTRISIONIS"
      ]);
      /* staged write; commit at request boundary */
      });
    }

    sheet=requireSheet_(ss,"Input_Dewasa",20);
    var no = 0;
    appendRecord_(sheet,[
      no, resData.ruangan, resData.nama, resData.noRM, resData.tglLahir, resData.jenisKelamin,
      resData.tglMasukRS, resData.tglAssesment, resData.bb, resData.tb,
      resData.imt, resData.bbi, resData.statusGizi, resData.metodeBMR, resData.faktorStres,
      resData.biokimia, resData.fisikKlinis, resData.diagnosisGizi, resData.diet, resData.nutrisionis
    ],3);

    recordEvent_('asuhan_dewasa_simpan',actor);
    return { success: true, data: resData };
  } catch (e) {
    return fail_(e);
  }
}

function getRiwayatAnak() {
  authorize_('asuhan');
  try {
    const ss=spreadsheet_('asuhan'), listData=[];
    [['Input_0_s_d_60_Bln',26,true],['Input_5_s_d_18_Thn',20,false]].forEach(x=>{
      if(!ss.getSheetByName(x[0])) return;
      rows_(ss,x[0],x[1],2).forEach(r=>{
        if(!r[3]) return;
        const b=x[2], i=b?23:17;
        listData.push({ruangan:r[1]||'-',noRM:r[2]||'-',nama:r[3],namaOrtu:r[4]||'-',kategori:b?'Balita (0-60 Bln)':'Anak/Remaja (5-18 Thn)',tglUkur:dateString_(r[8])||'-',umur:b?r[9]+' Bln':r[9],bb:r[10],tb:r[11],imt:r[12],statusGizi:b?'BB/U: '+(r[13]||'-')+' | TB/U: '+(r[15]||'-')+' | BB/TB: '+(r[17]||'-')+' | IMT/U: '+(r[19]||'-'):'IMT/U: '+(r[13]||'-'),diagnosisGizi:r[i]||'-',diet:r[i+1]||'-',nutrisionis:r[i+2]||'-'});
      });
    });
    listData.sort((a,b)=>b.tglUkur.localeCompare(a.tglUkur));
    return {success:true,data:listData};
  } catch(e){return fail_(e);}
}
function getRiwayatDewasa() {
  authorize_('asuhan');
  try {
    const ss=spreadsheet_('asuhan');
    if(!ss.getSheetByName('Input_Dewasa')) return {success:true,data:[]};
    const data=rows_(ss,'Input_Dewasa',20,3).filter(r=>r[2]).map(r=>({ruangan:r[1]||'-',nama:r[2],noRM:r[3]||'-',jk:r[5]||'-',tglAssesment:dateString_(r[7])||'-',bb:r[8],tb:r[9],imt:r[10],bbi:r[11],statusGizi:r[12]||'-',diagnosisGizi:r[17]||'-',diet:r[18]||'-',nutrisionis:r[19]||'-'})).sort((a,b)=>b.tglAssesment.localeCompare(a.tglAssesment));
    return {success:true,data:data};
  } catch(e){return fail_(e);}
}


// Dua format penyimpanan yang ditemukan dalam sumber awal. Pilih satu format; tidak ada migrasi otomatis.
function tempMode_() {
  const mode=prop_('TEMP_STORAGE_MODE','PER_ROOM').trim().toUpperCase();
  if(!['PER_ROOM','CENTRAL'].includes(mode)) throw new Error('Mode penyimpanan suhu tidak valid.');
  return mode;
}
function tempMaster_(ss) {
  const skip=prop_('TEMP_MASTER_HAS_HEADER','false').toLowerCase()==='true';
  const rooms=listValues_(ss,'List_Ruangan',skip);
  const staff=listValues_(ss,'Pencatat_Suhu',skip);
  const keys=rooms.map(normRoom_);
  if(new Set(keys).size!==keys.length) throw new Error('Ruangan memiliki nama yang bertabrakan.');
  if(rooms.some(x=>['list_ruangan','pencatat_suhu','pencatatan_suhu'].includes(normRoom_(x)))) throw new Error('Ruangan tidak boleh menggunakan nama sheet konfigurasi.');
  return {rooms:rooms,staff:staff};
}
function normRoom_(s){return String(s).trim().replace(/\s+/g,' ').toLowerCase();}
function roomSheet_(ss,room) {
  const matches=ss.getSheets().filter(sh=>normRoom_(sh.getName())===normRoom_(room));
  if(matches.length!==1) throw new Error('Sheet ruangan tidak ditemukan atau memiliki nama ambigu.');
  if(matches[0].getLastRow()<1 || matches[0].getLastColumn()<5) throw new Error('Header sheet ruangan belum sesuai format A–E.');
  return matches[0];
}
function centralSchema_(ss, writing) {
  const sh=ss.getSheetByName('Pencatatan_Suhu');
  if(!sh || sh.getLastRow()<1) throw new Error('Sheet Pencatatan_Suhu atau header belum tersedia.');
  const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0].map(v=>String(v).toLowerCase().replace(/[^a-z0-9]/g,''));
  const find=aliases=>headers.findIndex(h=>aliases.includes(h));
  const c={timestamp:find(['timestamp','waktu','waktupencatatan','tanggaljam','datetime']),date:find(['tanggal','tgl','tanggalpengukuran','tanggalpencatatan']),time:find(['jam','jampengukuran','jampencatatan','waktupengukuran']),room:find(['ruangan','namaruangan','alat','ruanganalat','ruang','ruanganlemaripendingin']),temp:find(['suhu','suhuc','suhucelsius','temperatur','temperature','suhupengukuran','suhuderajatc']),staff:find(['petugas','namapetugas','pencatat','pencatatsuhu','namapencatatsuhu']),note:find(['keterangan','catatan','tindaklanjut']),no:find(['no','nomor','nourut'])};
  if(c.room<0 || c.temp<0 || (c.timestamp<0 && c.date<0)) throw new Error('Header Pencatatan_Suhu tidak dikenali. Periksa panduan format.');
  if(writing && (c.staff<0 || (c.timestamp<0 && c.time<0))) throw new Error('Kolom petugas dan waktu diperlukan untuk menyimpan data suhu terpusat.');
  return {sh:sh,c:c,cols:headers.length};
}
function reading_(room,date,time,temp,staff,note) {
  const d=dateString_(date), t=timeString_(time);
  if(!d) return null;
  const n=temp==null||typeof temp==='boolean'||String(temp).trim()===''?null:Number(temp);
  return {ruangan:String(room||''),tanggal:d,jam:t,timestamp:d+(t?' '+t:''),suhu:n!==null&&Number.isFinite(n)?n:null,petugas:String(staff||''),keterangan:String(note||'')};
}
function dateTimeParts_(value) {
  if(value instanceof Date && !isNaN(value.getTime())) return [dateString_(value),timeString_(value)];
  const s=String(value||'').trim(), m=s.match(/^(\d{4}-\d{2}-\d{2}|\d{1,2}[\/-]\d{1,2}[\/-]\d{4})(?:[ T](\d{1,2}:\d{2}(?::\d{2})?))?$/);
  return m?[dateString_(m[1]),timeString_(m[2])]:['',''];
}
function readTemps_(ss, master, query) {
  query=query||{};
  const selected=query.ruangan?text_(query.ruangan,'Ruangan',true,150):'';
  if(selected&&tempMode_()==='PER_ROOM'&&!master.rooms.includes(selected)) throw new Error('Ruangan tidak terdaftar.');
  const from=query.from?isoDate_(query.from,'Tanggal awal'):'';
  const to=query.to?isoDate_(query.to,'Tanggal akhir'):'';
  if(from&&to&&from>to) throw new Error('Rentang tanggal tidak valid.');
  const rows=[], warnings=[];
  let total=0,invalid=0;
  function accept(r) {
    if(!r){invalid++;return;}
    if(selected&&r.ruangan!==selected) return;
    if(from&&r.tanggal<from || to&&r.tanggal>to) return;
    rows.push(r);
  }
  if(tempMode_()==='PER_ROOM') {
    (selected?[selected]:master.rooms).forEach(room=>{
      let sh;try { sh=roomSheet_(ss,room); } catch(e) {warnings.push(room+': tab atau header tidak tersedia.'); return;}
      const n=sh.getLastRow()-1;
      if(n<=0) return;
      const hasNote=sh.getLastColumn()>=6 && /keterangan|catatan|tindak\s*lanjut/i.test(sh.getRange(1,6).getDisplayValue());
      const cells=sh.getRange(2,1,n,hasNote?6:5).getValues();
      cells.forEach(r=>{if(r.every(v=>v==='')) return;total++;accept(reading_(room,r[1],r[2],r[3],r[4],r[5]));});
    });
  } else {
    const {sh,c,cols}=centralSchema_(ss,false);
    const n=sh.getLastRow()-1;
    if(n>0) sh.getRange(2,1,n,cols).getValues().forEach(r=>{
      if(r.every(v=>v==='')) return;
      const raw=String(r[c.room]||'').trim();
      const room=master.rooms.find(x=>normRoom_(x)===normRoom_(raw))||raw;
      total++;
      const p=c.timestamp>=0?dateTimeParts_(r[c.timestamp]):dateTimeParts_(r[c.date]);
      if(c.time>=0&&r[c.time]!=='') p[1]=timeString_(r[c.time]);
      if(!room){invalid++;return;}
      accept(reading_(room,p[0],p[1],r[c.temp],c.staff>=0?r[c.staff]:'',c.note>=0?r[c.note]:''));
    });
  }
  rows.sort((a,b)=>b.timestamp.localeCompare(a.timestamp));
  return {rows:rows,total:total,invalid:invalid,warnings:warnings};
}
function getAppData() {
  authorize_('suhu');
  try{
    const ss=spreadsheet_('suhu'), m=tempMaster_(ss), res=readTemps_(ss,m,{}), dashboard=Object.create(null);
    m.rooms.forEach(room=>dashboard[room]=res.rows.filter(r=>r.ruangan===room).slice(0,15).reverse());
    return {success:true,ruangan:m.rooms,petugas:m.staff,dashboard:dashboard,warnings:res.warnings,invalid:res.invalid,mode:tempMode_(),timezone:tz_()};
  }catch(e){return fail_(e);}
}
function getSuhuData(query) {
  authorize_('suhu');
  try{
    const ss=spreadsheet_('suhu'),m=tempMaster_(ss),r=readTemps_(ss,m,query);
    return {success:true,data:r.rows.slice(0,3000),ruangan:[...new Set(m.rooms.concat(r.rows.map(v=>v.ruangan), query&&query.ruangan?[String(query.ruangan)]:[]))],total:r.rows.length,truncated:r.rows.length>3000,warnings:r.warnings,invalid:r.invalid,timezone:tz_()};
  }catch(e){return fail_(e);}
}
function saveTemperatureRecord(data) {
  const actor=authorize_('suhu');
  try{
    if(!data||typeof data!=='object'||Array.isArray(data)) throw new Error('Data tidak valid.');
    const ss=spreadsheet_('suhu'),m=tempMaster_(ss);
    const room=text_(data.ruangan,'Ruangan',true,150),staff=text_(data.petugas,'Petugas',true,150),date=isoDate_(data.tanggal,'Tanggal pencatatan'),clock=timeString_(text_(data.jam,'Jam',true,8)),temp=num_(data.suhu,'Suhu',false),note=text_(data.keterangan,'Keterangan',false,1000);
    if(!clock) throw new Error('Jam tidak valid.');
    if(!m.rooms.includes(room)) throw new Error('Ruangan tidak terdaftar.');
    if(!m.staff.includes(staff)) throw new Error('Petugas tidak terdaftar.');
    if(tempMode_()==='PER_ROOM') {
      const sh=roomSheet_(ss,room);
      const hasNote=sh.getLastColumn()>=6 && /keterangan|catatan|tindak\s*lanjut/i.test(sh.getRange(1,6).getDisplayValue());
      if(note&&!hasNote) throw new Error('Kolom Keterangan (F) belum tersedia pada sheet ruangan.');
      const values=[0,date,clock,temp,staff];if(hasNote) values.push(note);
      appendRecord_(sh,values);
    } else {
      const {sh,c,cols}=centralSchema_(ss,true);
      if(note&&c.note<0) throw new Error('Kolom Keterangan belum tersedia.');
      withLock_(()=>{
        const row=new Array(cols).fill('');
        if(c.no>=0) {
          const last=sh.getLastRow(), prior=last>1?Number(sh.getRange(last,c.no+1).getValue()):0;
          row[c.no]=Math.max(last-1,Number.isFinite(prior)?prior:0)+1;
        }
        if(c.timestamp>=0) row[c.timestamp]=date+' '+clock;
        if(c.date>=0) row[c.date]=date;
        if(c.time>=0) row[c.time]=clock;
        row[c.room]=room;row[c.temp]=temp;row[c.staff]=staff;if(c.note>=0)row[c.note]=note;
        sh.appendRow(row.map(safeCell_));/* staged write; commit at request boundary */
      });
    }
    recordEvent_('suhu_simpan',actor);
    return {success:true,message:'Data pencatatan suhu berhasil disimpan.',data:{ruangan:room,tanggal:date,jam:clock,suhu:temp,petugas:staff,keterangan:note}};
  }catch(e){return fail_(e);}
}


function getDashboardData() {
  const a=authorize_();
  const result={success:true,totalAnak:null,totalDewasa:null,totalAsuhanGizi:null,totalSuhu:null,suhuRecords:[],warnings:[]};
  if(a.asuhan) try {
    const ss=spreadsheet_('asuhan');
    const count=name=>{const sh=ss.getSheetByName(name);return sh?Math.max(0,sh.getLastRow()-1):0;};
    result.totalAnak=count('Input_0_s_d_60_Bln')+count('Input_5_s_d_18_Thn');
    result.totalDewasa=count('Input_Dewasa');result.totalAsuhanGizi=result.totalAnak+result.totalDewasa;
  }catch(e){result.warnings.push('Ringkasan asuhan: '+err_(e));}
  if(a.suhu) try {
    const ss=spreadsheet_('suhu'), m=tempMaster_(ss),r=readTemps_(ss,m,{});
    result.totalSuhu=r.total;result.suhuRecords=r.rows.slice(0,10);
    result.warnings=result.warnings.concat(r.warnings);
    if(r.invalid)result.warnings.push(r.invalid+' baris suhu memiliki tanggal/ruangan yang tidak dapat dibaca.');
  }catch(e){result.warnings.push('Ringkasan suhu: '+err_(e));}
  return result;
}

// Diagnostik baca-saja untuk administrator. Tidak mengirimkan ID atau isi data pasien.
function getConfigurationStatus() {
  const a=authorize_();
  if(!a.admin) throw new Error('Akses ditolak. Hanya administrator.');
  const checks=[];
  function check(label,fn){try{const detail=fn();checks.push({label:label,ok:true,detail:detail||'Tersedia'});}catch(e){checks.push({label:label,ok:false,detail:err_(e)});}}
  check('Database asuhan',()=>{spreadsheet_('asuhan');return 'Dapat diakses';});
  check('Daftar ruangan asuhan',()=>{const n=getDaftarRuangan().length;if(!n)throw new Error('Data daftar ruangan kosong.');return n+' entri';});
  check('Daftar nutrisionis',()=>{const n=getDaftarNutrisionis().length;if(!n)throw new Error('Data nutrisionis kosong.');return n+' entri';});
  [['Input_0_s_d_60_Bln',26],['Input_5_s_d_18_Thn',20],['BB_Umur',8],['TB_Umur',8],['BB_PB_0_s_d_23_Bln',8],['BB_PB_24_s_d_60_Bln',8],['IMT_Umur_0_s_d_60_Bln',8],['IMT_Umur_5_s_d_18_thn',8]].forEach(x=>check(x[0],()=>{requireSheet_(spreadsheet_('asuhan'),x[0],x[1]);return 'Header dan jumlah kolom minimum tersedia; cocokkan urutannya dengan panduan.';}));
  check('Input_Dewasa',()=>{const ss=spreadsheet_('asuhan');if(!ss.getSheetByName('Input_Dewasa'))return 'Belum ada; akan dibuat saat penyimpanan dewasa pertama.';requireSheet_(ss,'Input_Dewasa',20);return 'Header dan jumlah kolom minimum tersedia.';});
  check('Database suhu',()=>{spreadsheet_('suhu');return 'Dapat diakses';});
  check('Daftar master suhu',()=>{const m=tempMaster_(spreadsheet_('suhu'));if(!m.rooms.length||!m.staff.length)throw new Error('Data ruangan atau petugas kosong.');return m.rooms.length+' ruangan / alat; '+m.staff.length+' petugas';});
  check('Format penyimpanan suhu',()=>{const ss=spreadsheet_('suhu'),m=tempMaster_(ss),mode=tempMode_();if(mode==='CENTRAL'){centralSchema_(ss,true);}else m.rooms.forEach(r=>roomSheet_(ss,r));return mode+' – struktur minimum tersedia';});
  return {success:true,checks:checks,timezone:tz_()};
}


// ================================================================
// PROVIDER DATA KAMUS eNCPT 2023 UNTUK AUTOCOMPLETE
// ================================================================
function getDaftarNCPT() {
  authorize_("asuhan");
  return [
    // Domain: NI (Asupan)
  { domain: "NI - Asupan", kategori: "Keseimbangan Energi", kode: "NI-1.1", anduid: "10633", nama: "Peningkatan pengeluaran energi" },
  { domain: "NI - Asupan", kategori: "Keseimbangan Energi", kode: "NI-1.2", anduid: "10634", nama: "Asupan energi tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Keseimbangan Energi", kode: "NI-1.3", anduid: "10635", nama: "Asupan energi berlebihan" },
  { domain: "NI - Asupan", kategori: "Keseimbangan Energi", kode: "NI-1.4", anduid: "10636", nama: "Prediksi asupan energi tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Keseimbangan Energi", kode: "NI-1.5", anduid: "10637", nama: "Prediksi asupan energi berlebihan" },

  { domain: "NI - Asupan", kategori: "Asupan Diet Oral atau Dukungan Nutrisi", kode: "NI-2.1", anduid: "10639", nama: "Asupan oral tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Diet Oral atau Dukungan Nutrisi", kode: "NI-2.2", anduid: "10640", nama: "Asupan oral berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Diet Oral atau Dukungan Nutrisi", kode: "NI-2.3", anduid: "10641", nama: "Infus nutrisi enteral tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Diet Oral atau Dukungan Nutrisi", kode: "NI-2.4", anduid: "10642", nama: "Infus nutrisi enteral berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Diet Oral atau Dukungan Nutrisi", kode: "NI-2.5", anduid: "11142", nama: "Komposisi nutrisi enteral tidak sesuai dengan kebutuhan" },
  { domain: "NI - Asupan", kategori: "Asupan Diet Oral atau Dukungan Nutrisi", kode: "NI-2.6", anduid: "11143", nama: "Pemberian nutrisi enteral tidak sesuai dengan kebutuhan" },
  { domain: "NI - Asupan", kategori: "Asupan Diet Oral atau Dukungan Nutrisi", kode: "NI-2.7", anduid: "10644", nama: "Infus nutrisi parenteral tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Diet Oral atau Dukungan Nutrisi", kode: "NI-2.8", anduid: "10645", nama: "Infus nutrisi parenteral berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Diet Oral atau Dukungan Nutrisi", kode: "NI-2.9", anduid: "11144", nama: "Komposisi nutrisi parenteral tidak sesuai dengan kebutuhan" },
  { domain: "NI - Asupan", kategori: "Asupan Diet Oral atau Dukungan Nutrisi", kode: "NI-2.10", anduid: "11145", nama: "Pemberian nutrisi parenteral tidak sesuai dengan kebutuhan" },
  { domain: "NI - Asupan", kategori: "Asupan Diet Oral atau Dukungan Nutrisi", kode: "NI-2.11", anduid: "10779", nama: "Pola diet tidak seimbang" },

  { domain: "NI - Asupan", kategori: "Asupan Cairan", kode: "NI-3.1", anduid: "10649", nama: "Asupan cairan tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Cairan", kode: "NI-3.2", anduid: "10650", nama: "Asupan cairan berlebihan" },

  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.1", anduid: "10859", nama: "Asupan zat bioaktif tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.1.1", anduid: "11077", nama: "Asupan ester stanol tanaman tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.1.2", anduid: "11078", nama: "Asupan ester sterol tanaman tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.1.3", anduid: "11080", nama: "Asupan protein kedelai tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.1.4", anduid: "11079", nama: "Asupan psyllium tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.1.5", anduid: "11076", nama: "Asupan beta-glukan tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.2", anduid: "10653", nama: "Asupan zat bioaktif berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.2.1", anduid: "11084", nama: "Asupan ester stanol tanaman berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.2.2", anduid: "11085", nama: "Asupan ester sterol tanaman berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.2.3", anduid: "11087", nama: "Asupan protein kedelai berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.2.4", anduid: "11086", nama: "Asupan psyllium berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.2.5", anduid: "11081", nama: "Asupan beta-glukan berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.2.6", anduid: "11083", nama: "Asupan aditif makanan berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.2.7", anduid: "11082", nama: "Asupan kafein berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Konstituen Bioaktif", kode: "NI-4.3", anduid: "10654", nama: "Asupan alkohol berlebihan" },

  { domain: "NI - Asupan", kategori: "Asupan Zat Gizi (Nutrient)", kode: "NI-5.1", anduid: "10656", nama: "Peningkatan kebutuhan zat gizi" },
  { domain: "NI - Asupan", kategori: "Asupan Zat Gizi (Nutrient)", kode: "NI-5.2", anduid: "10658", nama: "Asupan energi protein tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Zat Gizi (Nutrient)", kode: "NI-5.3", anduid: "10659", nama: "Penurunan kebutuhan zat gizi" },
  { domain: "NI - Asupan", kategori: "Asupan Zat Gizi (Nutrient)", kode: "NI-5.4", anduid: "10660", nama: "Ketidakseimbangan zat gizi" },
  { domain: "NI - Asupan", kategori: "Asupan Lemak dan Kolesterol", kode: "NI-5.5.1", anduid: "10662", nama: "Asupan lemak tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Lemak dan Kolesterol", kode: "NI-5.5.2", anduid: "10663", nama: "Asupan lemak berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Lemak dan Kolesterol", kode: "NI-5.5.3", anduid: "10854", nama: "Asupan jenis lemak tidak sesuai dengan kebutuhan" },
  { domain: "NI - Asupan", kategori: "Asupan Protein", kode: "NI-5.6.1", anduid: "10666", nama: "Asupan protein tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Protein", kode: "NI-5.6.2", anduid: "10667", nama: "Asupan protein berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Protein", kode: "NI-5.6.3", anduid: "10855", nama: "Asupan jenis protein tidak sesuai dengan kebutuhan" },
  { domain: "NI - Asupan", kategori: "Asupan Asam Amino", kode: "NI-5.7.1", anduid: "12007", nama: "Asupan jenis asam amino tidak sesuai dengan kebutuhan" },
  { domain: "NI - Asupan", kategori: "Asupan Karbohidrat dan Serat", kode: "NI-5.8.1", anduid: "10670", nama: "Asupan karbohidrat tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Karbohidrat dan Serat", kode: "NI-5.8.2", anduid: "10671", nama: "Asupan karbohidrat berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Karbohidrat dan Serat", kode: "NI-5.8.3", anduid: "10856", nama: "Asupan jenis karbohidrat tidak sesuai dengan kebutuhan" },
  { domain: "NI - Asupan", kategori: "Asupan Karbohidrat dan Serat", kode: "NI-5.8.4", anduid: "10673", nama: "Asupan karbohidrat tidak konsisten" },
  { domain: "NI - Asupan", kategori: "Asupan Karbohidrat dan Serat", kode: "NI-5.8.5", anduid: "10675", nama: "Asupan serat tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Karbohidrat dan Serat", kode: "NI-5.8.6", anduid: "10676", nama: "Asupan serat berlebihan" },
  
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1", anduid: "10678", nama: "Asupan vitamin tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1.1", anduid: "10679", nama: "Asupan vitamin A tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1.2", anduid: "10680", nama: "Asupan vitamin C tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1.3", anduid: "10681", nama: "Asupan vitamin D tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1.4", anduid: "10682", nama: "Asupan vitamin E tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1.5", anduid: "10683", nama: "Asupan vitamin K tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1.6", anduid: "10684", nama: "Asupan tiamin tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1.7", anduid: "10685", nama: "Asupan riboflavin tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1.8", anduid: "10686", nama: "Asupan niasin tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1.9", anduid: "10687", nama: "Asupan folat tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1.10", anduid: "10688", nama: "Asupan vitamin B6 tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1.11", anduid: "10689", nama: "Asupan vitamin B12 tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1.12", anduid: "10690", nama: "Asupan asam pantotenat tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.1.13", anduid: "10691", nama: "Asupan biotin tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2", anduid: "10693", nama: "Asupan vitamin berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2.1", anduid: "10694", nama: "Asupan vitamin A berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2.2", anduid: "10695", nama: "Asupan vitamin C berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2.3", anduid: "10696", nama: "Asupan vitamin D berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2.4", anduid: "10697", nama: "Asupan vitamin E berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2.5", anduid: "10698", nama: "Asupan vitamin K berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2.6", anduid: "10699", nama: "Asupan tiamin berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2.7", anduid: "10700", nama: "Asupan riboflavin berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2.8", anduid: "10701", nama: "Asupan niasin berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2.9", anduid: "10702", nama: "Asupan folat berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2.10", anduid: "10703", nama: "Asupan vitamin B6 berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2.11", anduid: "10704", nama: "Asupan vitamin B12 berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2.12", anduid: "10705", nama: "Asupan asam pantotenat berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Vitamin", kode: "NI-5.9.2.13", anduid: "10706", nama: "Asupan biotin berlebihan" },

  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1", anduid: "10709", nama: "Asupan mineral tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.1", anduid: "10710", nama: "Asupan kalsium tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.2", anduid: "10711", nama: "Asupan klorida tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.3", anduid: "10712", nama: "Asupan zat besi tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.4", anduid: "10713", nama: "Asupan magnesium tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.5", anduid: "10714", nama: "Asupan kalium tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.6", anduid: "10715", nama: "Asupan fosfor tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.7", anduid: "10716", nama: "Asupan natrium tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.8", anduid: "10717", nama: "Asupan seng (zinc) tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.9", anduid: "10718", nama: "Asupan sulfat tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.10", anduid: "10719", nama: "Asupan fluorida tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.11", anduid: "10720", nama: "Asupan tembaga (copper) tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.12", anduid: "10721", nama: "Asupan yodium tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.13", anduid: "10722", nama: "Asupan selenium tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.14", anduid: "10723", nama: "Asupan mangan tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.15", anduid: "10724", nama: "Asupan kromium tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.16", anduid: "10725", nama: "Asupan molibdenum tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.17", anduid: "10726", nama: "Asupan boron tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.1.18", anduid: "10727", nama: "Asupan kobalt tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2", anduid: "10729", nama: "Asupan mineral berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.1", anduid: "10730", nama: "Asupan kalsium berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.2", anduid: "10731", nama: "Asupan klorida berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.3", anduid: "10732", nama: "Asupan zat besi berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.4", anduid: "10733", nama: "Asupan magnesium berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.5", anduid: "10734", nama: "Asupan kalium berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.6", anduid: "10735", nama: "Asupan fosfor berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.7", anduid: "10736", nama: "Asupan natrium berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.8", anduid: "10737", nama: "Asupan seng berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.9", anduid: "10738", nama: "Asupan sulfat berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.10", anduid: "10739", nama: "Asupan fluorida berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.11", anduid: "10740", nama: "Asupan tembaga berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.12", anduid: "10741", nama: "Asupan yodium berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.13", anduid: "10742", nama: "Asupan selenium berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.14", anduid: "10743", nama: "Asupan mangan berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.15", anduid: "10744", nama: "Asupan kromium berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.16", anduid: "10745", nama: "Asupan molibdenum berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.17", anduid: "10746", nama: "Asupan boron berlebihan" },
  { domain: "NI - Asupan", kategori: "Asupan Mineral", kode: "NI-5.10.2.18", anduid: "10747", nama: "Asupan kobalt berlebihan" },

  { domain: "NI - Asupan", kategori: "Asupan Multi-Zat Gizi", kode: "NI-5.11.1", anduid: "10750", nama: "Prediksi asupan zat gizi tidak adekuat" },
  { domain: "NI - Asupan", kategori: "Asupan Multi-Zat Gizi", kode: "NI-5.11.2", anduid: "10751", nama: "Prediksi asupan zat gizi berlebihan" },

  // Domain: NC (Klinis)
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Fungsional", kode: "NC-1.1", anduid: "10754", nama: "Kesulitan menelan" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Fungsional", kode: "NC-1.2", anduid: "10755", nama: "Kesulitan mengunyah" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Fungsional", kode: "NC-1.3", anduid: "10756", nama: "Kesulitan menyusui" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Fungsional", kode: "NC-1.4", anduid: "10757", nama: "Gangguan fungsi gastrointestinal (GI)" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Fungsional", kode: "NC-1.5", anduid: "11146", nama: "Prediksi kesulitan menyusui" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Fungsional", kode: "NC-1.6", anduid: "82165", nama: "Sarcopenia" },

  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Biokimia", kode: "NC-2.1", anduid: "10759", nama: "Gangguan utilisasi zat gizi" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Biokimia", kode: "NC-2.2", anduid: "10760", nama: "Perubahan nilai laboratorium terkait gizi" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Biokimia", kode: "NC-2.3", anduid: "10761", nama: "Interaksi makanan dan obat" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Biokimia", kode: "NC-2.4", anduid: "10762", nama: "Prediksi interaksi makanan dan obat" },

  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Berat Badan", kode: "NC-3.1", anduid: "10764", nama: "Berat badan kurang (Underweight)" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Berat Badan", kode: "NC-3.2", anduid: "10765", nama: "Penurunan berat badan yang tidak disengaja" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Berat Badan", kode: "NC-3.3", anduid: "10766", nama: "Berat badan berlebihan/obesitas" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Berat Badan", kode: "NC-3.3.1", anduid: "10767", nama: "Kelebihan berat badan, dewasa atau anak" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Berat Badan", kode: "NC-3.3.2", anduid: "82233", nama: "Obesitas, dewasa atau anak" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Berat Badan", kode: "NC-3.3.2.1", anduid: "10768", nama: "Obesitas anak" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Berat Badan", kode: "NC-3.3.2.2", anduid: "10769", nama: "Obesitas kelas I" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Berat Badan", kode: "NC-3.3.2.3", anduid: "10818", nama: "Obesitas kelas II" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Berat Badan", kode: "NC-3.3.2.4", anduid: "10819", nama: "Obesitas kelas III" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Berat Badan", kode: "NC-3.4", anduid: "10770", nama: "Kenaikan berat badan yang tidak disengaja" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Berat Badan", kode: "NC-3.5", anduid: "10802", nama: "Laju pertumbuhan di bawah yang diharapkan" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gizi Berat Badan", kode: "NC-3.6", anduid: "10803", nama: "Laju pertumbuhan berlebihan" },

  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1", anduid: "10657", nama: "Malnutrisi (kurang gizi)" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.1", anduid: "11130", nama: "Malnutrisi terkait kelaparan (starvation-related malnutrition)" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.1.1", anduid: "13210", nama: "Malnutrisi sedang terkait kelaparan" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.1.2", anduid: "13211", nama: "Malnutrisi berat terkait kelaparan" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.2", anduid: "11131", nama: "Malnutrisi terkait penyakit kronis atau kondisi kronis" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.2.1", anduid: "13212", nama: "Malnutrisi sedang terkait penyakit/kondisi kronis" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.2.2", anduid: "13213", nama: "Malnutrisi berat terkait penyakit/kondisi kronis" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.3", anduid: "11132", nama: "Malnutrisi terkait penyakit akut atau cedera" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.3.1", anduid: "13214", nama: "Malnutrisi sedang terkait penyakit akut atau cedera" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.3.2", anduid: "13215", nama: "Malnutrisi berat terkait penyakit akut atau cedera" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.4", anduid: "13017", nama: "Malnutrisi pediatrik tidak terkait penyakit" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.4.1", anduid: "13216", nama: "Malnutrisi pediatrik ringan tidak terkait penyakit" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.4.2", anduid: "13217", nama: "Malnutrisi pediatrik sedang tidak terkait penyakit" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.4.3", anduid: "13218", nama: "Malnutrisi pediatrik berat tidak terkait penyakit" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.5", anduid: "13018", nama: "Malnutrisi pediatrik terkait penyakit" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.5.1", anduid: "13219", nama: "Malnutrisi pediatrik ringan terkait penyakit" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.5.2", anduid: "13220", nama: "Malnutrisi pediatrik sedang terkait penyakit" },
  { domain: "NC - Klinis", kategori: "Diagnosis Gangguan Malnutrisi", kode: "NC-4.1.5.3", anduid: "13221", nama: "Malnutrisi pediatrik berat terkait penyakit" },

  // Domain: NB (Perilaku-Lingkungan)
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Pengetahuan dan Kepercayaan", kode: "NB-1.1", anduid: "10773", nama: "Defisit pengetahuan terkait makanan dan gizi" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Pengetahuan dan Kepercayaan", kode: "NB-1.2", anduid: "10857", nama: "Temuan keyakinan yang menghambat perubahan perilaku makanan dan/atau gizi" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Pengetahuan dan Kepercayaan", kode: "NB-1.3", anduid: "10775", nama: "Belum siap untuk perubahan perilaku terkait gizi" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Pengetahuan dan Kepercayaan", kode: "NB-1.4", anduid: "10776", nama: "Defisit pemantauan mandiri (self-monitoring)" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Pengetahuan dan Kepercayaan", kode: "NB-1.5", anduid: "10777", nama: "Pola makan terganggu (disordered eating pattern)" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Pengetahuan dan Kepercayaan", kode: "NB-1.6", anduid: "10778", nama: "Kepatuhan terbatas terhadap rekomendasi terkait gizi" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Pengetahuan dan Kepercayaan", kode: "NB-1.7", anduid: "10647", nama: "Penerimaan makanan yang terbatas" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Pengetahuan dan Kepercayaan", kode: "NB-1.8", anduid: "82167", nama: "Keterampilan terbatas terkait makanan dan gizi" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Pengetahuan dan Kepercayaan", kode: "NB-1.9", anduid: "82166", nama: "Temuan sikap yang menghambat perubahan perilaku makanan dan/atau gizi" },

  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Aktivitas Fisik dan Fungsi", kode: "NB-2.1", anduid: "10782", nama: "Inaktivitas fisik" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Aktivitas Fisik dan Fungsi", kode: "NB-2.2", anduid: "10783", nama: "Aktivitas fisik berlebihan" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Aktivitas Fisik dan Fungsi", kode: "NB-2.3", anduid: "10780", nama: "Ketidakmampuan mengelola perawatan diri" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Aktivitas Fisik dan Fungsi", kode: "NB-2.4", anduid: "10785", nama: "Keterbatasan kemampuan menyiapkan makanan untuk dikonsumsi" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Aktivitas Fisik dan Fungsi", kode: "NB-2.5", anduid: "10786", nama: "Kualitas hidup yang buruk terkait makanan dan/atau gizi" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Aktivitas Fisik dan Fungsi", kode: "NB-2.6", anduid: "10787", nama: "Kesulitan makan sendiri (self-feeding difficulty)" },

  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Keamanan Pangan dan Akses", kode: "NB-3.1", anduid: "10789", nama: "Asupan makanan yang tidak aman" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Keamanan Pangan dan Akses", kode: "NB-3.2", anduid: "12009", nama: "Kerawanan pangan (food insecurity)" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Keamanan Pangan dan Akses", kode: "NB-3.3", anduid: "10791", nama: "Keterbatasan akses terhadap perlengkapan terkait gizi" },
  { domain: "NB - Perilaku-Lingkungan", kategori: "Diagnosis Gizi Keamanan Pangan dan Akses", kode: "NB-3.4", anduid: "12010", nama: "Keterbatasan akses terhadap air layak minum" },

  // Domain: NO (Situasi Gizi)
  { domain: "NO - Situasi Gizi", kategori: "Situasi Gizi", kode: "NO-1", anduid: "10795", nama: "Tidak ada diagnosis gizi saat ini" }
  ];
}

function getSessionInfo() {
  const a = authorize_();
  return {email:a.email, asuhan:a.asuhan, suhu:a.suhu, admin:a.admin, today:runtime.formatDate(new Date(),'yyyy-MM-dd'), now:runtime.formatDate(new Date(),'HH:mm'), timezone:tz_()};
}

return Object.freeze({getSessionInfo,getDashboardData,getConfigurationStatus,getDaftarRuangan,getDaftarNutrisionis,getDaftarNCPT,getDaftarReferensiPESAnak,cariPasienAnakByRM,cariPasienDewasaByRM,simpanDanHitung,hitungGiziDewasa,getRiwayatAnak,getRiwayatDewasa,getAppData,getSuhuData,saveTemperatureRecord});
}
