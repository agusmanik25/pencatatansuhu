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
      SpreadsheetApp.flush();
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
