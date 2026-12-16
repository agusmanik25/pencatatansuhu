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
        sh.appendRow(row.map(safeCell_));SpreadsheetApp.flush();
      });
    }
    recordEvent_('suhu_simpan',actor);
    return {success:true,message:'Data pencatatan suhu berhasil disimpan.',data:{ruangan:room,tanggal:date,jam:clock,suhu:temp,petugas:staff,keterangan:note}};
  }catch(e){return fail_(e);}
}
