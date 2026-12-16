const SHEET_ID = "1qkrHH3Ck5lR-4r-cjycNhY42X8a3DOJQDSr7dtymupI";

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
      .setTitle('SuhuMonitor Pro - Sistem Pencatatan & Dashboard')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function getAppData() {
  try {
    var ss = SpreadsheetApp.openById(SHEET_ID);
    
    // 1. Ambil List Ruangan (Sesuai urutan di sheet List_Ruangan)
    var sheetRuangan = ss.getSheetByName("List_Ruangan");
    var listRuangan = [];
    if (sheetRuangan) {
      var lastR = sheetRuangan.getLastRow();
      if (lastR > 0) {
        var vals = sheetRuangan.getRange(1, 1, lastR, 1).getValues();
        listRuangan = vals.flat().map(function(v) { return String(v).trim(); }).filter(Boolean);
      }
    }
    
    // 2. Ambil List Petugas
    var sheetPetugas = ss.getSheetByName("Pencatat_Suhu");
    var listPetugas = [];
    if (sheetPetugas) {
      var lastP = sheetPetugas.getLastRow();
      if (lastP > 0) {
        var valsP = sheetPetugas.getRange(1, 1, lastP, 1).getValues();
        listPetugas = valsP.flat().map(function(v) { return String(v).trim(); }).filter(Boolean);
      }
    }
    
    // 3. Ambil Dashboard Data per Ruangan
    var dashboardData = {};
    var allSheets = ss.getSheets();
    
    listRuangan.forEach(function(roomName) {
      var matchedSheet = null;
      var targetClean = roomName.toLowerCase().replace(/\s+/g, ' ').trim();
      
      for (var i = 0; i < allSheets.length; i++) {
        var sheetClean = allSheets[i].getName().toLowerCase().replace(/\s+/g, ' ').trim();
        if (sheetClean === targetClean) {
          matchedSheet = allSheets[i];
          break;
        }
      }
      
      if (matchedSheet) {
        var lastRow = matchedSheet.getLastRow();
        if (lastRow > 1) {
          var startRow = Math.max(2, lastRow - 14); // Ambil 15 data terakhir
          var numRows = lastRow - startRow + 1;
          var rows = matchedSheet.getRange(startRow, 1, numRows, 5).getValues();
          
          dashboardData[roomName] = rows.map(function(r) {
            var tglStr = "";
            if (r[1]) {
              if (r[1] instanceof Date) {
                tglStr = Utilities.formatDate(r[1], Session.getScriptTimeZone(), "dd/MM/yyyy");
              } else {
                // Jika format string dari sheet berupa "YYYY-MM-DD", ubah ke "DD/MM/YYYY"
                var rawStr = String(r[1]).trim();
                if (rawStr.indexOf('-') !== -1) {
                  var parts = rawStr.split('T')[0].split('-');
                  if (parts.length === 3) {
                    tglStr = parts[2] + '/' + parts[1] + '/' + parts[0];
                  } else {
                    tglStr = rawStr;
                  }
                } else {
                  tglStr = rawStr;
                }
              }
            }
            
            return {
              tanggal: tglStr,
              jam: r[2] ? String(r[2]).trim() : '',
              suhu: r[3] !== "" && !isNaN(r[3]) ? parseFloat(r[3]) : 0,
              petugas: r[4] ? String(r[4]).trim() : ''
            };
          });
        } else {
          dashboardData[roomName] = [];
        }
      } else {
        dashboardData[roomName] = [];
      }
    });
    
    return {
      success: true,
      ruangan: listRuangan,
      petugas: listPetugas,
      dashboard: dashboardData
    };
    
  } catch (err) {
    return {
      success: false,
      message: err.toString()
    };
  }
}

function saveTemperatureRecord(data) {
  try {
    var ss = SpreadsheetApp.openById(SHEET_ID);
    var allSheets = ss.getSheets();
    var sheet = null;
    var targetName = data.ruangan.toLowerCase().replace(/\s+/g, ' ').trim();
    
    for (var i = 0; i < allSheets.length; i++) {
      var sheetClean = allSheets[i].getName().toLowerCase().replace(/\s+/g, ' ').trim();
      if (sheetClean === targetName) {
        sheet = allSheets[i];
        break;
      }
    }
    
    if (!sheet) {
      return { success: false, message: "Tab sheet untuk ruangan '" + data.ruangan + "' tidak ditemukan di Spreadsheet!" };
    }
    
    var lastRow = sheet.getLastRow();
    var newNo = lastRow === 0 ? 1 : lastRow;
    
    sheet.appendRow([newNo, data.tanggal, data.jam, parseFloat(data.suhu), data.petugas]);
    
    return { success: true, message: "Data pencatatan suhu berhasil disimpan!" };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}
