// --- KONFIGURASI GLOBAL ---
var SPREADSHEET_ID = '1_WoFLiaVPj4TmDJScPo00yTc5CFOYWEY__2Se2gjt3k';

// --- ROUTING UTAMA WEB APP ---
function doGet(e) {
  var page = e && e.parameter && e.parameter.page ? e.parameter.page : 'home';
  
  if (page === 'home') {
    return HtmlService.createHtmlOutputFromFile('Landing')
        .setTitle('Sistem Informasi Instalasi Gizi RSMS')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
        .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } else if (page === 'Asuhan' || page === 'asuhan') {
    return HtmlService.createTemplateFromFile('IndexAsuhan')
        .evaluate()
        .setTitle('Modul Asuhan Gizi - RSMS')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
        .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } else if (page === 'suhu_form') {
    return HtmlService.createHtmlOutputFromFile('IndexSuhu')
        .setTitle('Form Pencatatan Suhu - RSMS')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
        .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } else if (page === 'suhu_grafik') {
    return HtmlService.createHtmlOutputFromFile('GrafikSuhu')
        .setTitle('Grafik Pencatatan Suhu - RSMS')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
        .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } else {
    return HtmlService.createHtmlOutput('<h3>Halaman tidak ditemukan</h3>');
  }
}

// --- DASHBOARD INFOGRAFIS ---
function getDashboardData() {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    
    var totalAnak = 0;
    var sheetBalita = ss.getSheetByName("Input_0_s_d_60_Bln");
    if (sheetBalita && sheetBalita.getLastRow() > 1) {
      totalAnak += (sheetBalita.getLastRow() - 1);
    }
    var sheetRemaja = ss.getSheetByName("Input_5_s_d_18_Thn");
    if (sheetRemaja && sheetRemaja.getLastRow() > 1) {
      totalAnak += (sheetRemaja.getLastRow() - 1);
    }

    var totalDewasa = 0;
    var sheetDewasa = ss.getSheetByName("Input_Dewasa");
    if (sheetDewasa && sheetDewasa.getLastRow() > 1) {
      totalDewasa += (sheetDewasa.getLastRow() - 1);
    }

    var totalSuhu = 0;
    var sheetSuhu = ss.getSheetByName("Pencatatan_Suhu");
    var suhuRecords = [];
    if (sheetSuhu && sheetSuhu.getLastRow() > 1) {
      var dataSuhu = sheetSuhu.getRange(2, 1, sheetSuhu.getLastRow() - 1, sheetSuhu.getLastColumn()).getValues();
      totalSuhu = dataSuhu.length;
      for (var i = Math.max(0, dataSuhu.length - 10); i < dataSuhu.length; i++) {
        suhuRecords.push({
          tanggal: dataSuhu[i][0] ? Utilities.formatDate(new Date(dataSuhu[i][0]), "Asia/Jakarta", "yyyy-MM-dd HH:mm") : "-",
          ruangan: dataSuhu[i][1] || "-",
          suhu: dataSuhu[i][2] || "-",
          keterangan: dataSuhu[i][3] || "-"
        });
      }
    }

    return {
      success: true,
      totalAsuhanGizi: totalAnak + totalDewasa,
      totalAnak: totalAnak,
      totalDewasa: totalDewasa,
      totalSuhu: totalSuhu,
      suhuRecords: suhuRecords.reverse()
    };
  } catch (e) {
    return { success: false, error: e.toString() };
  }
}

// --- HELPER UMUR & Z-SCORE ---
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

// --- REFERENSI RUANGAN, NUTRISIONIS & PES ---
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

// --- PENCARIAN & PENYIMPANAN DATA PASIEN ---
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
    return { found: false };
  } catch (e) {
    return { found: false, error: e.toString() };
  }
}

function simpanDanHitung(data) {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var umurBulan = hitungUmurBulan(data.tglLahir, data.tglPengukuran);
    var tbVal = parseFloat(data.tb);
    var bbVal = parseFloat(data.bb);
    var imtVal = bbVal / Math.pow(tbVal / 100, 2);
    
    var diagnosisGiziGabungan = Array.isArray(data.diagnosisGizi) ? data.diagnosisGizi.join(" | ") : (data.diagnosisGizi || "-");

    var result = {
      ruangan: data.ruangan || "-",
      noRM: data.noRM || "-", namaAnak: data.namaAnak, namaOrtu: data.namaOrtu || "-",
      umurBulan: umurBulan, bbVal: bbVal, tbVal: tbVal,
      imt: imtVal.toFixed(2), zBBU: "-", zTBU: "-", zBBTB: "-", zIMTU: "-",
      bbU: "-", tbU: "-", bbTb: "-", imtU: "-",
      biokimia: data.biokimia || "-", fisikKlinis: data.fisikKlinis || "-",
      diagnosisGizi: diagnosisGiziGabungan, diet: data.diet || "-", nutrisionis: data.nutrisionis || "-"
    };
    
    var sheet = ss.getSheetByName("Input_0_s_d_60_Bln");
    if (sheet) {
      var lastRow = sheet.getLastRow();
      var no = lastRow > 1 ? lastRow : 1;
      sheet.appendRow([
        no, data.ruangan || "-", data.noRM || "-", data.namaAnak, data.namaOrtu || "-", data.alamat || "",
        data.jenisKelamin, data.tglLahir, data.tglPengukuran, umurBulan, bbVal, tbVal,
        imtVal.toFixed(2), result.bbU, result.zBBU, result.tbU, result.zTBU,
        result.bbTb, result.zBBTB, result.imtU, result.zIMTU, data.biokimia || "-",
        data.fisikKlinis || "-", diagnosisGiziGabungan, data.diet || "-", data.nutrisionis || "-"
      ]);
    }
    return { success: true, data: result };
  } catch (e) {
    return { success: false, error: e.toString() };
  }
}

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
            kategori: "Balita", tglUkur: r[8] ? Utilities.formatDate(new Date(r[8]), "Asia/Jakarta", "yyyy-MM-dd") : "-",
            umur: r[9] + " Bln", bb: r[10], tb: r[11], imt: r[12],
            statusGizi: "Normal", diagnosisGizi: r[23] || "-", diet: r[24] || "-", nutrisionis: r[25] || "-"
          });
        }
      }
    }
    return { success: true, data: listData };
  } catch (e) {
    return { success: false, error: e.toString() };
  }
}
