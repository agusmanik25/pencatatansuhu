var SPREADSHEET_ID = '1_WoFLiaVPj4TmDJScPo00yTc5CFOYWEY__2Se2gjt3k';

function doGet() {
  return HtmlService.createTemplateFromFile('IndexAsuhan')
    .evaluate()
    .setTitle('Sistem Informasi Instalasi Gizi RSMS')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// ================================================================
// HELPER UMUR & Z-SCORE PRESISI TINGGI
// ================================================================
function hitungUmurBulan(tglLahirStr, tglUkurStr) {
  var dLahir = new Date(tglLahirStr);
  var dUkur = new Date(tglUkurStr);
  var months = (dUkur.getFullYear() - dLahir.getFullYear()) * 12;
  months -= dLahir.getMonth();
  months += dUkur.getMonth();
  if (dUkur.getDate() < dLahir.getDate()) {
    months--;
  }
  return months < 0 ? 0 : months;
}

function calculateZScore(val, sd) {
  if (!sd || isNaN(sd.median) || isNaN(val)) return "-";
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

// ================================================================
// FUNGSI REFERENSI (RUANGAN, NUTRISIONIS & PES)
// ================================================================
function getDaftarRuangan() {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName("Ruangan");
    if (!sheet) return ["Ruang Melati", "Ruang Anggrek", "Ruang Mawar", "ICU Anak"];
    var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
    var list = [];
    for (var i = 0; i < data.length; i++) {
      if (data[i][0]) list.push(String(data[i][0]));
    }
    return list.length > 0 ? list : ["Ruang Melati", "Ruang Anggrek"];
  } catch (e) {
    return ["Ruang Melati", "Ruang Anggrek", "ICU Anak"];
  }
}

function getDaftarNutrisionis() {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName("Nama_Nutrisionis");
    if (!sheet) return ["Nutrisionis A", "Nutrisionis B"];
    var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
    var list = [];
    for (var i = 0; i < data.length; i++) {
      if (data[i][0]) list.push(String(data[i][0]));
    }
    return list.length > 0 ? list : ["Nutrisionis 1", "Nutrisionis 2"];
  } catch (e) {
    return ["Nutrisionis 1", "Nutrisionis 2"];
  }
}

function getDaftarReferensiPESAnak() {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var setEtiologi = new Set([
      "penurunan nafsu makan / anoreksia",
      "mual dan muntah",
      "kesulitan menelan (disfagia)",
      "peningkatan kebutuhan metabolik akibat infeksi / demam"
    ]);
    var setSign = new Set([
      "asupan makanan < 50% dari kebutuhan",
      "penurunan berat badan",
      "status gizi kurang / buruk",
      "anak tampak lemah"
    ]);

    var sheetNames = ["Input_0_s_d_60_Bln", "Input_5_s_d_18_Thn"];
    sheetNames.forEach(function(sName) {
      var sheet = ss.getSheetByName(sName);
      if (sheet && sheet.getLastRow() > 1) {
        var vals = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
        for (var i = 0; i < vals.length; i++) {
          for (var c = 0; c < vals[i].length; c++) {
            var valStr = String(vals[i][c] || "");
            if (valStr.indexOf("berkaitan dengan") !== -1 || valStr.indexOf("ditandai dengan") !== -1) {
              var parts = valStr.split(/berkaitan dengan|disebabkan oleh/i);
              if (parts.length > 1) {
                var sisa = parts[1].trim();
                var partsSign = sisa.split(/ditandai dengan|yang dibuktikan dengan/i);
                if (partsSign[0]) setEtiologi.add(partsSign[0].trim());
                if (partsSign[1]) setSign.add(partsSign[1].trim());
              }
            }
          }
        }
      }
    });

    return {
      success: true,
      etiologies: Array.from(setEtiologi),
      signs: Array.from(setSign)
    };
  } catch (e) {
    return { success: false, etiologies: [], signs: [] };
  }
}

// ================================================================
// PENCARIAN DATA PASIEN BERDASARKAN No. RM
// ================================================================
function cariPasienAnakByRM(noRM) {
  try {
    if (!noRM) return { found: false };
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    
    var sheetBalita = ss.getSheetByName("Input_0_s_d_60_Bln");
    if (sheetBalita && sheetBalita.getLastRow() > 1) {
      var vals = sheetBalita.getRange(2, 1, sheetBalita.getLastRow() - 1, sheetBalita.getLastColumn()).getValues();
      for (var i = vals.length - 1; i >= 0; i--) {
        if (String(vals[i][2]).trim() === String(noRM).trim()) {
          return {
            found: true,
            ruangan: vals[i][1] || "",
            kategoriUsia: "balita",
            namaAnak: vals[i][3] || "",
            namaOrtu: vals[i][4] || "",
            alamat: vals[i][5] || "",
            jenisKelamin: vals[i][6] || "",
            tglLahir: vals[i][7] ? Utilities.formatDate(new Date(vals[i][7]), "Asia/Jakarta", "yyyy-MM-dd") : "",
            biokimia: vals[i][21] || "",
            fisikKlinis: vals[i][22] || "",
            diagnosisGizi: vals[i][23] || "",
            diet: vals[i][24] || "",
            nutrisionis: vals[i][25] || ""
          };
        }
      }
    }
    
    var sheetRemaja = ss.getSheetByName("Input_5_s_d_18_Thn");
    if (sheetRemaja && sheetRemaja.getLastRow() > 1) {
      var valsR = sheetRemaja.getRange(2, 1, sheetRemaja.getLastRow() - 1, sheetRemaja.getLastColumn()).getValues();
      for (var j = valsR.length - 1; j >= 0; j--) {
        if (String(valsR[j][2]).trim() === String(noRM).trim()) {
          var jkFull = (valsR[j][6] === "L") ? "Laki - Laki" : "Perempuan";
          return {
            found: true,
            ruangan: valsR[j][1] || "",
            kategoriUsia: "remaja",
            namaAnak: valsR[j][3] || "",
            namaOrtu: valsR[j][4] || "",
            alamat: valsR[j][5] || "",
            jenisKelamin: jkFull,
            tglLahir: valsR[j][7] ? Utilities.formatDate(new Date(valsR[j][7]), "Asia/Jakarta", "yyyy-MM-dd") : "",
            biokimia: valsR[j][20] || "",
            fisikKlinis: valsR[j][21] || "",
            diagnosisGizi: valsR[j][22] || "",
            diet: valsR[j][23] || "",
            nutrisionis: valsR[j][24] || ""
          };
        }
      }
    }
    
    return { found: false };
  } catch (e) {
    return { found: false, error: e.toString() };
  }
}

function cariPasienDewasaByRM(noRM) {
  try {
    if (!noRM) return { found: false };
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName("Input_Dewasa");
    
    if (sheet && sheet.getLastRow() > 1) {
      var vals = sheet.getRange(2, 1, sheet.getLastRow() - 1, 7).getValues();
      for (var i = vals.length - 1; i >= 0; i--) {
        if (String(vals[i][3]).trim() === String(noRM).trim()) {
          return {
            found: true,
            ruangan: vals[i][1] || "",
            nama: vals[i][2],
            tglLahir: vals[i][4] ? Utilities.formatDate(new Date(vals[i][4]), "Asia/Jakarta", "yyyy-MM-dd") : "",
            jenisKelamin: vals[i][5] || ""
          };
        }
      }
    }
    return { found: false };
  } catch (e) {
    return { found: false, error: e.toString() };
  }
}

// ================================================================
// KAMUS eNCPT
// ================================================================
function getDaftarNCPT() {
  return [
    { domain: "NI - Asupan", kategori: "Keseimbangan Energi", kode: "NI-1.1", nama: "Peningkatan pengeluaran energi" },
    { domain: "NI - Asupan", kategori: "Keseimbangan Energi", kode: "NI-1.2", nama: "Asupan energi tidak adekuat" },
    { domain: "NI - Asupan", kategori: "Diet Oral", kode: "NI-2.1", nama: "Asupan oral tidak adekuat" },
    { domain: "NI - Asupan", kategori: "Asupan Zat Gizi", kode: "NI-5.1", nama: "Peningkatan kebutuhan zat gizi" },
    { domain: "NC - Klinis", kategori: "Fungsional", kode: "NC-1.1", nama: "Kesulitan menelan" },
    { domain: "NC - Klinis", kategori: "Berat Badan", kode: "NC-3.1", nama: "Berat badan kurang (Underweight)" },
    { domain: "NC - Klinis", kategori: "Malnutrisi", kode: "NC-4.1", nama: "Malnutrisi (undernutrisi)" }
  ];
}

// ================================================================
// PERHITUNGAN AKG & SIMPAN DATA ANAK
// ================================================================
function getAKGData(umurBulan, jk, bbAktual) {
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

function simpanDanHitung(data) {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var umurBulan = hitungUmurBulan(data.tglLahir, data.tglPengukuran);
    var tbVal = parseFloat(data.tb);
    var bbVal = parseFloat(data.bb);
    var imtVal = bbVal / Math.pow(tbVal / 100, 2);
    var akgInfo = getAKGData(umurBulan, data.jenisKelamin, bbVal);
    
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
      
      var sdBBU = getZScoreData(ss, "BB_Umur", keyUmurJK);
      var sdTBU = getZScoreData(ss, "TB_Umur", keyUmurJK);
      var sheetBBTBName = umurBulan <= 23 ? "BB_PB_0_s_d_23_Bln" : "BB_PB_24_s_d_60_Bln";
      var sdBBTB = getZScoreData(ss, sheetBBTBName, keyTbJK);
      var sdIMTU = getZScoreData(ss, "IMT_Umur_0_s_d_60_Bln", keyUmurJK);
      
      result.zBBU = calculateZScore(bbVal, sdBBU);
      result.zTBU = calculateZScore(tbVal, sdTBU);
      result.zBBTB = calculateZScore(bbVal, sdBBTB);
      result.zIMTU = calculateZScore(imtVal, sdIMTU);
      
      result.bbU = evalBB_U(bbVal, sdBBU);
      result.tbU = evalTB_U(tbVal, sdTBU);
      result.bbTb = evalBB_TB(bbVal, sdBBTB);
      result.imtU = evalIMT_U(imtVal, sdIMTU);

      result.whoCurves = {
        bbu: getWHOCurveData(ss, "BB_Umur", data.jenisKelamin),
        tbu: getWHOCurveData(ss, "TB_Umur", data.jenisKelamin),
        bbtb: getWHOCurveData(ss, sheetBBTBName, data.jenisKelamin)
      };
      
      var sheet = ss.getSheetByName("Input_0_s_d_60_Bln");
      if (!sheet) throw new Error("Sheet 'Input_0_s_d_60_Bln' tidak ditemukan!");
      
      var lastRow = sheet.getLastRow();
      var no = lastRow > 1 ? lastRow : 1;
      sheet.appendRow([
        no, data.ruangan || "-", data.noRM || "-", data.namaAnak, data.namaOrtu || "-", data.alamat || "",
        data.jenisKelamin, data.tglLahir, data.tglPengukuran, umurBulan, bbVal, tbVal,
        imtVal.toFixed(2), result.bbU, result.zBBU, result.tbU, result.zTBU,
        result.bbTb, result.zBBTB, result.imtU, result.zIMTU, data.biokimia || "-",
        data.fisikKlinis || "-", diagnosisGiziGabungan, data.diet || "-", data.nutrisionis || "-"
      ]);
    } else {
      var tahun = Math.floor(umurBulan / 12);
      var sisaBulan = umurBulan % 12;
      var strUmurText = tahun + " Tahun " + sisaBulan + " Bulan";
      var key518 = strUmurText + " " + data.jenisKelamin;
      
      var sdIMTU518 = getZScoreData(ss, "IMT_Umur_5_s_d_18_thn", key518);
      result.zIMTU = calculateZScore(imtVal, sdIMTU518);
      result.imtU = evalIMT_U(imtVal, sdIMTU518);
      
      var sheet = ss.getSheetByName("Input_5_s_d_18_Thn");
      if (!sheet) throw new Error("Sheet 'Input_5_s_d_18_Thn' tidak ditemukan!");
      
      var lastRow = sheet.getLastRow();
      var no = lastRow > 1 ? lastRow : 1;
      var jkCode = (data.jenisKelamin === "Laki - Laki") ? "L" : "P";
      
      sheet.appendRow([
        no, data.ruangan || "-", data.noRM || "-", data.namaAnak, data.namaOrtu || "-", data.alamat || "",
        jkCode, data.tglLahir, data.tglPengukuran, strUmurText, bbVal, tbVal,
        imtVal.toFixed(2), result.imtU, result.zIMTU, data.biokimia || "-",
        data.fisikKlinis || "-", diagnosisGiziGabungan, data.diet || "-", data.nutrisionis || "-"
      ]);
    }
    return { success: true, data: result };
  } catch (e) {
    return { success: false, error: e.toString() };
  }
}

// ================================================================
// MODULE 2: ASSESMENT & STATUS GIZI DEWASA
// ================================================================
function hitungGiziDewasa(data) {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var bb = parseFloat(data.bb);
    var tb = parseFloat(data.tb);
    var jk = data.jenisKelamin;
    var fAktivitas = parseFloat(data.aktivitas || 1.375);
    var fStres = parseFloat(data.faktorStres || 1.0);
    var metodeBMR = data.metodeBMR || "mifflin";

    var usia = 30; 
    if (data.tglLahir) {
      var dLahir = new Date(data.tglLahir);
      var dUkur = data.tglAssesment ? new Date(data.tglAssesment) : new Date();
      var diffYear = dUkur.getFullYear() - dLahir.getFullYear();
      if (dUkur < new Date(dUkur.getFullYear(), dLahir.getMonth(), dLahir.getDate())) diffYear--;
      usia = diffYear > 0 ? diffYear : 18;
    }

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
      sheet = ss.insertSheet("Input_Dewasa");
      sheet.appendRow([
        "NO", "RUANGAN", "NAMA", "No RM", "TGL LAHIR", "Jenis Kelamin", 
        "Tanggal Masuk RS", "Tanggal Assesment", "Berat Badan (Kg)", 
        "Tinggi Badan (cm)", "IMT (kg/m2)", "BBI (kg)", "STATUS GIZI", 
        "METODE BMR", "FAKTOR STRES", "BIOKIMIA", "FISIK KLINIS", "DIAGNOSIS GIZI", "DIET", "NUTRISIONIS"
      ]);
    }

    var lastRow = sheet.getLastRow();
    var no = lastRow > 1 ? lastRow : 1;
    sheet.appendRow([
      no, resData.ruangan, resData.nama, resData.noRM, resData.tglLahir, resData.jenisKelamin,
      resData.tglMasukRS, resData.tglAssesment, resData.bb, resData.tb,
      resData.imt, resData.bbi, resData.statusGizi, resData.metodeBMR, resData.faktorStres,
      resData.biokimia, resData.fisikKlinis, resData.diagnosisGizi, resData.diet, resData.nutrisionis
    ]);

    return { success: true, data: resData };
  } catch (e) {
    return { success: false, error: e.toString() };
  }
}

// ================================================================
// MODULE 3: BACA RIWAYAT ANAK & DEWASA
// ================================================================
function getRiwayatAnak() {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var listData = [];
    
    var sheetBalita = ss.getSheetByName("Input_0_s_d_60_Bln");
    if (sheetBalita && sheetBalita.getLastRow() > 1) {
      var vals = sheetBalita.getRange(2, 1, sheetBalita.getLastRow() - 1, sheetBalita.getLastColumn()).getValues();
      for (var i = 0; i < vals.length; i++) {
        var r = vals[i];
        if (r[3]) {
          listData.push({
            ruangan: r[1] || "-", noRM: r[2] || "-", nama: r[3], namaOrtu: r[4] || "-",
            kategori: "Balita (0-60 Bln)", tglUkur: r[8] ? Utilities.formatDate(new Date(r[8]), "Asia/Jakarta", "yyyy-MM-dd") : "-",
            umur: r[9] + " Bln", bb: r[10], tb: r[11], imt: r[12],
            statusGizi: "BB/U: " + r[13] + " | TB/U: " + r[15] + " | BB/TB: " + r[17],
            diagnosisGizi: r[23] || "-", diet: r[24] || "-", nutrisionis: r[25] || "-"
          });
        }
      }
    }
    
    var sheetRemaja = ss.getSheetByName("Input_5_s_d_18_Thn");
    if (sheetRemaja && sheetRemaja.getLastRow() > 1) {
      var valsR = sheetRemaja.getRange(2, 1, sheetRemaja.getLastRow() - 1, sheetRemaja.getLastColumn()).getValues();
      for (var j = 0; j < valsR.length; j++) {
        var rR = valsR[j];
        if (rR[3]) {
          listData.push({
            ruangan: rR[1] || "-", noRM: rR[2] || "-", nama: rR[3], namaOrtu: rR[4] || "-",
            kategori: "Anak/Remaja (5-18 Thn)", tglUkur: rR[8] ? Utilities.formatDate(new Date(rR[8]), "Asia/Jakarta", "yyyy-MM-dd") : "-",
            umur: rR[9], bb: rR[10], tb: rR[11], imt: rR[12], statusGizi: "IMT/U: " + rR[13],
            diagnosisGizi: rR[22] || "-", diet: rR[23] || "-", nutrisionis: rR[24] || "-"
          });
        }
      }
    }

    listData.sort(function(a, b) { return new Date(b.tglUkur) - new Date(a.tglUkur); });
    return { success: true, data: listData };
  } catch (e) {
    return { success: false, error: e.toString() };
  }
}

function getRiwayatDewasa() {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName("Input_Dewasa");
    var listData = [];

    if (sheet && sheet.getLastRow() > 1) {
      var vals = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
      for (var i = 0; i < vals.length; i++) {
        var r = vals[i];
        if (r[2]) {
          listData.push({
            ruangan: r[1] || "-",
            nama: r[2],
            noRM: r[3] || "-",
            jk: r[5] || "-",
            tglAssesment: r[7] ? Utilities.formatDate(new Date(r[7]), "Asia/Jakarta", "yyyy-MM-dd") : "-",
            bb: r[8], tb: r[9], imt: r[10], bbi: r[11], statusGizi: r[12], diagnosisGizi: r[17] || "-", diet: r[18] || "-",
            nutrisionis: r[19] || "-"
          });
        }
      }
    }

    listData.sort(function(a, b) { return new Date(b.tglAssesment) - new Date(a.tglAssesment); });
    return { success: true, data: listData };
  } catch (e) {
    return { success: false, error: e.toString() };
  }
}

// ================================================================
// HELPER EVALUASI Z-SCORE WHO & KEY LOOKUP ROBUST
// ================================================================
function getZScoreData(ss, sheetName, key) {
  if (!ss) ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return null;
  
  var values = sheet.getDataRange().getValues();
  var cleanKey = String(key).trim().toLowerCase().replace(/\s+/g, '');
  for (var i = 1; i < values.length; i++) {
    var rowKey = String(values[i][0]).trim().toLowerCase().replace(/\s+/g, '');
    if (rowKey === cleanKey) {
      return {
        sd3neg: parseFloat(values[i][1]), sd2neg: parseFloat(values[i][2]), sd1neg: parseFloat(values[i][3]),
        median: parseFloat(values[i][4]), sd1pos: parseFloat(values[i][5]), sd2pos: parseFloat(values[i][6]), sd3pos: parseFloat(values[i][7])
      };
    }
  }
  return null;
}

function getWHOCurveData(ss, sheetName, jenisKelamin) {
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
      if (!isNaN(xVal)) {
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
  return curveData;
}

function evalBB_U(val, sd) {
  var z = parseFloat(calculateZScore(val, sd));
  if (isNaN(z)) return "Data tidak ditemukan";
  if (z < -3) return "Berat badan sangat kurang (Gizi Buruk)";
  if (z < -2) return "Berat badan kurang (Gizi Kurang)";
  if (z <= 1) return "Berat badan normal";
  return "Risiko berat badan lebih";
}

function evalTB_U(val, sd) {
  var z = parseFloat(calculateZScore(val, sd));
  if (isNaN(z)) return "Data tidak ditemukan";
  if (z < -3) return "Sangat pendek";
  if (z < -2) return "Pendek";
  if (z <= 3) return "Normal";
  return "Tinggi";
}

function evalBB_TB(val, sd) {
  var z = parseFloat(calculateZScore(val, sd));
  if (isNaN(z)) return "Data tidak ditemukan";
  if (z < -3) return "Gizi buruk";
  if (z < -2) return "Gizi kurang";
  if (z <= 1) return "Gizi baik (Normal)";
  if (z <= 2) return "Berisiko gizi lebih";
  if (z <= 3) return "Gizi lebih";
  return "Obesitas";
}

function evalIMT_U(val, sd) {
  var z = parseFloat(calculateZScore(val, sd));
  if (isNaN(z)) return "Data tidak ditemukan";
  if (z < -3) return "Gizi buruk";
  if (z < -2) return "Gizi kurang";
  if (z <= 1) return "Gizi baik (Normal)";
  if (z <= 2) return "Berisiko gizi lebih";
  if (z <= 3) return "Gizi lebih";
  return "Obesitas";
}
