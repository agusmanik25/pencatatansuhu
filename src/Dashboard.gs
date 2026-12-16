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
