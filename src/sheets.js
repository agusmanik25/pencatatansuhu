import {AppError} from './errors.js';

function serialText(n,kind){
  if(!Number.isFinite(n))return '';
  if(kind==='TIME'){
    const minutes=Math.min(1439,Math.round(((n%1+1)%1)*1440));
    return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
  }
  const dt=new Date(Date.UTC(1899,11,30)+Math.round(n*86400000));
  if(isNaN(dt.getTime()))return '';
  const iso=dt.toISOString();
  return kind==='DATE_TIME'?iso.slice(0,10)+' '+iso.slice(11,16):iso.slice(0,10);
}
export function readCell(cell={}){
  const x=cell.effectiveValue||{}, entered=cell.userEnteredValue||{};
  let v='';
  if(Object.hasOwn(x,'numberValue')){
    let type=cell.effectiveFormat?.numberFormat?.type;
    v=['DATE','TIME','DATE_TIME'].includes(type)?serialText(x.numberValue,type):x.numberValue;
  }else if(Object.hasOwn(x,'stringValue'))v=x.stringValue;
  else if(Object.hasOwn(x,'boolValue'))v=x.boolValue;
  else if(Object.hasOwn(entered,'stringValue'))v=entered.stringValue;
  else if(Object.hasOwn(entered,'numberValue'))v=entered.numberValue;
  else if(Object.hasOwn(entered,'boolValue'))v=entered.boolValue;
  return {v,d:typeof cell.formattedValue==='string'?cell.formattedValue:String(v??''),present:Object.keys(x).length>0||Object.keys(entered).length>0};
}
function writeCell(v){
  // Explicit ExtendedValue types prevent formula execution. Never use formulaValue.
  if(v===null||v===undefined||v==='')return {};
  if(typeof v==='number'){if(!Number.isFinite(v))throw new AppError('Data numerik tidak valid.');return {userEnteredValue:{numberValue:v}};}
  if(typeof v==='boolean')return {userEnteredValue:{boolValue:v}};
  return {userEnteredValue:{stringValue:String(v)}};
}
const empty={v:'',d:'',present:false};
export class SnapshotSheet {
  constructor(book,props,loaded=false){
    this.book=book;this.props=props;this.loaded=loaded;this.cells=[];this.lastCol=0;
  }
  getName(){return this.props.title;}
  checkLoaded(){if(!this.loaded)throw new AppError('Snapshot sheet belum tersedia.',503);}
  getLastRow(){this.checkLoaded();return this.cells.length;}
  getLastColumn(){this.checkLoaded();return this.lastCol;}
  getMaxColumns(){return Number(this.props.gridProperties?.columnCount)||26;}
  hydrate(grid){
    this.cells=[];this.lastCol=0;let count=0;
    for(const block of grid.data||[]){
      const startRow=block.startRow||0,startCol=block.startColumn||0;
      for(let i=0;i<(block.rowData||[]).length;i++){
        const values=block.rowData[i].values||[];
        let row;
        for(let j=0;j<values.length;j++){
          if(++count>750000)throw new AppError('Dataset terlalu besar. Hubungi administrator untuk optimasi riwayat.',413);
          const c=readCell(values[j]);if(!c.present)continue;
          row ||= (this.cells[startRow+i] ||= []);
          row[startCol+j]=c;
          this.lastCol=Math.max(this.lastCol,startCol+j+1);
        }
      }
    }
    this.book.totalCells+=count;
    if(this.book.totalCells>750000)throw new AppError('Dataset terlalu besar. Hubungi administrator untuk optimasi riwayat.',413);
    this.loaded=true;
  }
  getRange(r,c,n=1,m=1){
    this.checkLoaded();
    if(![r,c,n,m].every(x=>Number.isInteger(x)&&x>0)||n*m>750000)throw new AppError('Rentang data tidak valid atau terlalu besar.',413);
    const get=field=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>(this.cells[r-1+i]?.[c-1+j]||empty)[field]));
    return {getValues:()=>get('v'),getDisplayValues:()=>get('d'),getValue:()=>get('v')[0][0],getDisplayValue:()=>get('d')[0][0]};
  }
  getDataRange(){return this.getRange(1,1,Math.max(1,this.getLastRow()),Math.max(1,this.getLastColumn()));}
  appendRow(values){
    this.checkLoaded();this.book.assertWrite();
    if(!Array.isArray(values)||values.length<1||values.length>this.getMaxColumns())throw new AppError('Kolom sheet tidak cukup.');
    this.book.pending.push({appendCells:{sheetId:this.props.sheetId,rows:[{values:values.map(writeCell)}],fields:'userEnteredValue'}});
    this.cells.push(values.map(v=>({v:v??'',d:String(v??''),present:v!==null&&v!==undefined&&v!==''})));
    this.lastCol=Math.max(this.lastCol,values.length);
  }
}
export class SnapshotBook {
  constructor(id,meta,write=false){
    this.id=id;this.write=write;this.totalCells=0;this.pending=[];
    this.timezone=meta.properties?.timeZone;
    this.sheets=new Map((meta.sheets||[]).filter(s=>!s.properties?.sheetType||s.properties.sheetType==='GRID').map(s=>[s.properties.title,new SnapshotSheet(this,s.properties)]));
  }
  assertWrite(){if(!this.write)throw new AppError('Operasi tulis tidak diizinkan.',403);}
  getSheetByName(name){return this.sheets.get(name)||null;}
  getSheets(){return [...this.sheets.values()];}
  async load(client,names){
    const need=[...new Set(names)].filter(n=>this.sheets.has(n)&&!this.sheets.get(n).loaded);
    if(!need.length)return;
    const data=await client.readSheets(this.id,need);
    const map=new Map(data.map(s=>[s.properties.title,s]));
    for(const n of need){if(!map.has(n))throw new AppError('Snapshot database tidak lengkap.',502);this.sheets.get(n).hydrate(map.get(n));}
  }
  insertSheet(name){
    this.assertWrite();
    if(this.sheets.has(name))throw new AppError('Sheet sudah tersedia. Muat ulang data.');
    const ids=new Set(this.getSheets().map(x=>x.props.sheetId));
    let sheetId;
    do{sheetId=(crypto.getRandomValues(new Uint32Array(1))[0]%2147483646)+1;}while(ids.has(sheetId));
    const properties={sheetId,title:name,gridProperties:{rowCount:1000,columnCount:26}};
    this.pending.push({addSheet:{properties}});
    const sh=new SnapshotSheet(this,properties,true);this.sheets.set(name,sh);return sh;
  }
  async commit(client){
    this.assertWrite();
    if(!this.pending.length)return;
    // One atomic spreadsheets.batchUpdate call. Never replays or overwrites existing rows.
    await client.batchUpdate(this.id,this.pending);
    this.pending=[];
  }
}
