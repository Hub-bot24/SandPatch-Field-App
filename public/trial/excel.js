'use strict';
// Client-side, dependency-free XLSX export. Only typed numeric cells or literal strings.
const utf=new TextEncoder(),crcTable=Uint32Array.from({length:256},(_,n)=>{
 for(let i=0;i<8;i++)n=n&1?(n>>>1)^0xedb88320:n>>>1;
 return n>>>0
});
function crc32(bytes){
 let crc=-1;for(let i=0;i<bytes.length;i++)crc=(crc>>>8)^crcTable[(crc^bytes[i])&255];
 return (crc^-1)>>>0
}
function zipParts(parts){
 const chunks=[],dir=[];
 const u16=n=>[n&255,(n>>>8)&255],u32=n=>[...u16(n),...u16(n>>>16)];
 let size=0,dirSize=0;
 const entries=Object.entries(parts);
 for(const [path,data] of entries){
  const name=utf.encode(path),b=typeof data==='string'?utf.encode(data):data;
  const info=[20,0,0,0,0,0,0,0,33,0,...u32(crc32(b)),...u32(b.length),...u32(b.length),...u16(name.length),0,0];
  const head=new Uint8Array([80,75,3,4,...info,...name]);
  const entry=new Uint8Array([80,75,1,2,20,0,...info,0,0,0,0,0,0,0,0,0,0,...u32(size),...name]);
  chunks.push(head,b);dir.push(entry);size+=head.length+b.length;dirSize+=entry.length
 }
 return new Blob([...chunks,...dir,new Uint8Array([80,75,5,6,0,0,0,0,...u16(entries.length),...u16(entries.length),...u32(dirSize),...u32(size),0,0])],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
}
function bookFor(rows,skips=[]){
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const xml=x=>String(x).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const col=i=>i>=26?col(Math.floor(i/26)-1)+col(i%26):String.fromCharCode(65+i);
 const sheets={
 'Test results':[
 ['Test ID','id',23],['Road','road',24],['Chainage (m)','chain',16],['Position','position',23],['Depth (mm)','MTD_mm',16],['Mean Ø (mm)','mean_mm',17],...[1,2,3,4].map(i=>['D'+i+' (mm)','D'+i+'_mm',14]),['Volume (mL)','volume_mL',16],['Status','status',24],['Test date and time','date',24],['Spreader','spreader',23],['Spreader No.','marking',21],['Revision','revision',12],['Direction','direction',18],['Offset (m)','offset',14],['Latitude','lat',19],['Longitude','lon',19],['GPS ± (m)','accuracy_m',15],['Project','project',25],['Lot','lot',17],['Tester','tester',20],['Surface','surface',22],['Lighting','lighting',18],['Notes','notes',58]],
 'Equipment':[['Test ID','id',23],['Spreader','spreader',24],['Spreader No.','marking',21],['Revision','revision',13],['Measured on','measured_on',17],['Dimensions','dimensions_status',25],['Volume (mL)','device_volume_mL',16],['Tube Ø (mm)','cylinder_OD_mm',17],['Tube height (mm)','height_above_disc_mm',21],['Disc Ø (mm)','disc_OD_mm',17],['Pad Ø (mm)','pad_OD_mm',17],['Disc + pad (mm)','base_thickness_mm',21],['Rubber (mm)','rubber_thickness_mm',17],['Service notes','equipment_note',62],['Device ID','device_id',42]],
 'Capture checks':[['Test ID','id',23],['Capture','capture_mode',24],['Status','status',25],['Scale','scale',23],['Series check','burst_status',19],['Axis spread (mm)','max_axis_range_mm',22],['Depth spread (mm)','depth_range_mm',24],['Target error (mm)','frame_error_mm',23],['Manual axes','manual_axes',19],['GPS source','gps_source',22],['GPS timestamp','gps_time',31],['Photo','photo',30]],
 'Retakes':[['Test ID','id',23],['Road','road',24],['Chainage (m)','chain',16],['Position','position',22],['Reason','reason',23],['Test date and time','date',24],['Spreader','spreader',23],['Spreader No.','marking',21],['Revision','revision',12],['Latitude','lat',19],['Longitude','lon',19],['Project','project',24],['Lot','lot',18],['Notes','notes',56]]};
 if(rows.some(r=>r.existing_surface)){
  for(const name of ['Test results','Retakes'])sheets[name].splice(4,0,['Existing stone (mm)','existing_stone_mm',21],['Existing surface','existing_surface',24],...(name==='Retakes'?[]:[['Texture, 0.1 mm','texture_1dp_mm',18]]))
 }
 if(rows.some(r=>r.stop_no)){
  for(const name of ['Test results','Retakes'])sheets[name].push(['Stop number','stop_no',16])
 }
 if(rows.some(r=>r.chain_source)){
  for(const name of ['Test results','Retakes'])sheets[name].push(['Chainage source','chain_source',21]);
  sheets.Retakes.push(['Direction','direction',16])
 }
 if(rows.some(r=>r.spreader_mean_mm))sheets['Capture checks'].splice(4,0,['Spreader photo mean Ø (mm)','spreader_mean_mm',28],['Before correction (mm)','spreader_uncorrected_mm',25],['Correction','spreader_correction',15],['Mean Ø used (mm)','mean_mm',19]);
 if(rows.some(r=>r.lane_check))sheets['Test results'].push(['Across the lane','lane_check',58]);
 if(rows.some(r=>r.check))sheets['Test results'].splice(sheets['Test results'].findIndex(c=>c[1]==='status')+1,0,['Please check','check',58]);
 if(rows.some(r=>r.photoFile)){
  for(const name of ['Test results','Retakes'])sheets[name].push(['Photo file','photoFile',55]);
  sheets['Capture checks'].at(-1)[2]=55
 }
 if(skips.length)sheets['Not tested']=[['Road','road',24],['Stop number','stop_no',16],['Chainage (m)','chain',16],['Position','position',26],['Reason','reason',26],['Direction','direction',16],['Project','project',24],['Lot','lot',18]];
 const names=Object.keys(sheets),files={};
 const rels=a=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+a.map(([type,path],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+path+'"/>').join('')+'</Relationships>';
 files['_rels/.rels']=rels([['officeDocument','xl/workbook.xml']]);
 files['xl/_rels/workbook.xml.rels']=rels([...names.map((n,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']),['styles','styles.xml']]);
 files['[Content_Types].xml']='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+[['workbook','sheet.main'],['styles','styles'],...names.map((n,i)=>['worksheets/sheet'+(i+1),'worksheet'])].map(([part,type])=>'<Override PartName="/xl/'+part+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+type+'+xml"/>').join('')+'</Types>';
 files['xl/workbook.xml']='<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+names.map((n,i)=>'<sheet name="'+n+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>';
 files['xl/styles.xml']='<styleSheet xmlns="'+ns+'"><fonts count="3">'+[0,1,2].map(i=>'<font>'+(i?'<b/>':'')+'<sz val="'+(i===1?14:10)+'"/><color rgb="'+(i===2?'FFFFFFFF':'FF162C3F')+'"/><name val="Arial"/></font>').join('')+'</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+['FF142D42','FFF0F5F9'].map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="'+c+'"/><bgColor indexed="64"/></patternFill></fill>').join('')+'</fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4">'+[[0,0],[1,0],[2,2],[0,3]].map(([a,b])=>'<xf numFmtId="0" fontId="'+a+'" fillId="'+b+'" borderId="0" xfId="0" applyFill="1" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>').join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 names.forEach((name,index)=>{
  const schema=sheets[name],end=col(schema.length-1);
  const content=name==='Not tested'?skips:rows.filter(r=>index===3?r.status==='Retake':index===0?r.status!=='Retake':true);
  function row(n,values,style,height){
   return '<row r="'+n+'" ht="'+height+'" customHeight="1">'+values.map((x,i)=>{
    if(x==null||x===''||x==='—')return '';
    const key=schema[i][1],numeric=n>4&&(typeof x==='number'||/_mm$|^(chain|offset)$/.test(key))&&Number.isFinite(Number(x));
    return '<c r="'+col(i)+n+'" s="'+style+'" '+(numeric?'t="n"><v>'+Number(x)+'</v>':'t="inlineStr"><is><t xml:space="preserve">'+xml(x)+'</t></is>')+'</c>'
   }).join('')+'</row>'
  }
  files['xl/worksheets/sheet'+(index+1)+'.xml']='<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="1" ySplit="4" topLeftCell="B5" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>'+schema.map((c,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+c[2]+'" customWidth="1"/>').join('')+'</cols><sheetData>'+row(2,['SandPatch Field   /   '+name],1,26)+row(3,[[(skips.some(s=>s.open)?'A run is NOT FINISHED, see the sheet Not tested. ':'')+'Saved readings only. Verify experimental photo results before QA use.','Spreader dimensions at capture. Test volume overrides appear on Test results.','Device GPS and image checks for all field records.','Depth withheld. These entries are excluded from Test results.','Positions skipped on site, with the reason given.'][index]],0,23)+row(4,schema.map(c=>c[0]),2,25)+content.map((r,i)=>row(i+5,schema.map(c=>r[c[1]]),i%2?3:0,Math.min(405,Math.max(33,...schema.map(c=>15*Math.ceil(String(r[c[1]]??'').length/(c[2]*.85))))))).join('')+'</sheetData><autoFilter ref="A4:'+end+(content.length+4)+'"/><mergeCells count="2"><mergeCell ref="A2:F2"/><mergeCell ref="A3:F3"/></mergeCells></worksheet>'
 });
 return zipParts(files)
}
let workbook=null;
function syncExcel(){
 const live=records.filter(r=>!r.m.sample);
 // Rendering the entire register on every shot blocks the next shutter.
 workbook=live.length?()=>{const lanes=laneColumn(live),checks=checkColumn(live);return bookFor(live.map(r=>({...dataRow(r),lane_check:lanes.get(r.id)||'',check:checks.get(r.id)||''})),typeof routeSkips==='function'?routeSkips():[])}:null;
 if(typeof routeRefresh==='function')routeRefresh();
 if($('zipLog')&&$('zipHome'))$('zipLog').disabled=$('zipHome').disabled=!live.length;
 $('xlsx').disabled=$('excelHome').disabled=!workbook;$('listLog').disabled=$('listHome').disabled=!live.some(r=>values(r.m).depth);
 $('dbState').textContent=!live.length?'No saved tests on this device.':live.length-keptUnsafe()+' saved · '+(keptUnsafe()?keptUnsafe()+' NOT stored · ':'')+(unbackedCount()?unbackedCount()+' not backed up':'All backed up');
 if(live.length)protectStorage();fieldStatus();
}
async function refreshBook(){records=(await allRows()).sort((a,b)=>b.time-a.time);syncExcel()}
for(const id of ['xlsx','excelHome'])on(id,()=>{if(workbook)try{offerFile(workbook(),'.xlsx','Excel ready','All saved tests on this phone.')}catch{toast('Excel unavailable. Save a device backup.')}});
