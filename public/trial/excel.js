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
// Columns: heading, field, width, number format. Those before the bar print; the
// rest stay on the sheet, to the right.
const bookNumber={depth:'0.00',one:'0.0',whole:'0',plain:'General',place:'0.000000',date:'dd/mm/yyyy',time:'hh:mm',allow:'+0.0;-0.0;0.0'};
// One line of the workbook. `time` keeps patches taken in the same minute in order.
const bookRow=(r,more)=>{
 const {allowance_why,allowance_range,...allowance}=typeof allowanceColumns==='function'?allowanceColumns(r):{};
 return {...dataRow(r),time:r.time,...allowance,...more,...(more&&(allowance_why||allowance_range)?{check:[allowance_why,more.check,allowance_range].filter(Boolean).join(' ')}:{})}
};
function bookSheets(rows,skips){
 const has=k=>rows.some(r=>r[k]!=null&&r[k]!==''),when=(list,ok)=>ok?list:[];
 const place=[['Road','road',24],['Stop','stop_no',8,'whole'],['Chainage (m)','chain',12,'plain'],['Direction','direction',14],...when([['Direction at the start','lane_name',14]],rows.some(r=>r.lane_name&&r.lane_name!==r.direction)),...when([['Direction check','direction_check',14]],has('direction_check')),['Position','position',22]].filter(c=>c[1]==='road'||c[1]==='position'||has(c[1])||c[1]==='chain'&&!has('stop_no'));
 const job=[['Project','project',25],['Lot','lot',14],['Tested by','tester',18],['Existing surface','surface',22]];
 const gps=[['Latitude','lat',13,'place'],['Longitude','lon',15,'place'],['GPS ± (m)','accuracy_m',10,'whole']];
 const photo=when([['Photo file','photoFile',60]],has('photoFile')),day=[['Date','date',12,'date'],['Time','clock',8,'time']];
 return {
  'Test results':[['No.','no',9,'whole'],...place,...when([['Existing stone (mm)','existing_stone_mm',11,'whole']],has('existing_stone_mm')),...[1,2,3,4].map(i=>['D'+i+' (mm)','D'+i+'_mm',9,'one']),['Mean Ø (mm)','mean_mm',10,'one'],['Texture depth (mm)','MTD_mm',11,'depth'],['How measured','status',22],...when([['Allowance (L/m²)','allowance_Lm2',16,'allow'],['Allowance from','allowance_from',20]],has('allowance_Lm2')),...when([['Please check','check',46]],has('check')),...day,null,
   ...when([['Across the lane','lane_check',46]],has('lane_check')),...when([['Surface for seal design','existing_surface',22],['Texture from whole-mm Ø (mm)','texture_1dp_mm',15,'one']],has('existing_surface')),['Volume (mL)','volume_mL',10,'plain'],...job,['Offset (m)','offset',10,'plain'],...gps,['Spreader','spreader',20],['Spreader No.','marking',14],...when([['Lighting','lighting',16]],rows.some(r=>r.lighting&&r.lighting!=='Unconfirmed')),['Notes','notes',46],...when([['Chainage source','chain_source',18]],has('chain_source')),...photo,['Test ID','id',52]],
  'Equipment':[['Tests','tests',14],['Spreader','spreader',22],['Spreader No.','marking',14],['Revision','revision',13,'whole'],['Measured on','measured_on',14],['Dimensions','dimensions_status',20],['Volume (mL)','device_volume_mL',10,'plain'],['Tube Ø (mm)','cylinder_OD_mm',10,'one'],['Tube height (mm)','height_above_disc_mm',11,'one'],['Disc Ø (mm)','disc_OD_mm',10,'one'],['Pad Ø (mm)','pad_OD_mm',10,'one'],['Disc + pad (mm)','base_thickness_mm',11,'one'],['Rubber (mm)','rubber_thickness_mm',10,'one'],['Service notes','equipment_note',40],null,['Device ID','device_id',42]],
  'Capture checks':[['No.','no',9,'whole'],['Capture','capture_mode',20],['How measured','status',22],['Scale','scale',22],...when([['Photo mean Ø (mm)','spreader_mean_mm',12,'one'],['Before correction (mm)','spreader_uncorrected_mm',15,'one'],['Correction','spreader_correction',15],['Mean Ø used (mm)','mean_mm',12,'one']],has('spreader_mean_mm')),['Series check','burst_status',14],['Axis spread (mm)','max_axis_range_mm',11,'one'],['Depth spread (mm)','depth_range_mm',11,'depth'],['Target error (mm)','frame_error_mm',11,'depth'],['Typed axes','manual_axes',12],null,['GPS source','gps_source',18],['GPS time','gps_time',28],['Photo','photo',60],['Test ID','id',52]],
  'Retakes':[['No.','no',9,'whole'],...place,['Reason','reason',22],...day,['Notes','notes',46],null,...job,...gps,['Spreader','spreader',20],['Spreader No.','marking',14],...when([['Chainage source','chain_source',18]],has('chain_source')),...photo,['Test ID','id',52]],
  ...(skips.length?{'Not tested':[['Road','road',24],['Stop','stop_no',8,'whole'],['Chainage (m)','chain',12,'plain'],['Direction','direction',14],['Position','position',24],['Reason','reason',50],['Project','project',24],['Lot','lot',14]]}:{})
 }
}
// The first page: the job, then the texture for each road, direction and path.
function bookSummary(rows,skips,made=true){
 const tests=rows.filter(r=>r.status!=='Retake'&&Number(r.MTD_mm)>0),one=k=>[...new Set(tests.map(r=>String(r[k]??'').trim()).filter(Boolean))].join(', '),
  // A test with no road, or no stop, belongs to none of the others.
  roads=[...new Set(tests.map(r=>r.road||''))],lost=tests.filter(r=>!r.road).length,placed=tests.filter(r=>r.stop_no||r.chain),
  heads=typeof listSettings==='function'?[...new Set(tests.map(r=>jobKey({fields:r})))].map(k=>listSettings().jobs?.[k]||{}):[],head=k=>[...new Set(heads.map(h=>h[k]).filter(Boolean))].join(', '),
  days=[...new Set(tests.map(r=>String(r.date||'').slice(0,10)).filter(Boolean))].sort().map(d=>d.split('-').reverse().join('/')),stops=new Set(placed.map(r=>[r.road,r.project,r.lot,r.stop_no,r.chain].join('|'))).size;
 const about=[['Customer',head('customer')],['Contract / job no.',head('job')],['Project',one('project')],['Road',one('road')+(lost&&roads.length>1?', and '+lost+(lost===1?' test':' tests')+' with no road name':'')],['Lot',one('lot')],['Date tested',days.length>2?days[0]+' to '+days.at(-1):days.join(', ')],['Tested by',one('tester')],['Existing surface',one('surface')],['Existing stone',one('existing_stone_mm')&&one('existing_stone_mm')+' mm'],['Proposed stone',head('proposed')&&head('proposed')+' mm'],['Sand volume',one('volume_mL')&&one('volume_mL')+' mL'],['File made',made&&new Date().toLocaleString('en-AU',{day:'2-digit',month:'2-digit',year:'numeric',hour:'numeric',minute:'2-digit'})],['Patches tested',tests.length+(stops>1?' at '+stops+' stops':'')]].filter(x=>x[1]);
 const groups=new Map();
 for(const r of tests){const k=[r.road||'No road name',r.lane_name||r.direction||'',r.position||'No position'],id=JSON.stringify(k);if(!groups.has(id))groups.set(id,{k,d:[]});groups.get(id).d.push(+r.MTD_mm)}
 const line=(k,d)=>[...k,d.length,d.reduce((a,b)=>a+b,0)/d.length,Math.min(...d),Math.max(...d)];
 const photos=tests.filter(r=>/^Spreader|^Estimate/.test(r.status)).length,estimates=tests.filter(r=>/^Estimate/.test(r.status)).length,questions=tests.filter(r=>r.check).length,open=skips.filter(s=>s.open),left=skips.length-open.length;
 const notes=[photos&&(photos===tests.length?'All':photos+' of '+tests.length)+' diameters were read from a photo, with the spreader as the scale. They are not yet proven against a ruler.',
  estimates&&estimates+' of them '+(estimates===1?'is an estimate':'are estimates')+', with the range given under Please check.',questions&&questions+' test'+(questions===1?' has':'s have')+' a remark under Please check on the sheet Test results.',left>0&&left+' planned spot'+(left===1?' was':'s were')+' not tested. See the sheet Not tested.',
  tests.some(r=>/first stop/i.test(r.chain_source))&&'Chainages are measured from the first stop of the run, which is set to 0. They are not the chainages of the road.',
  tests.some(r=>/^GPS/.test(r.chain_source))&&'Chainages marked GPS under Chainage source were worked out from the GPS distance between stops, to the nearest 10 m. On a bend they can be a little short.',
  tests.some(r=>r.lane_name&&r.lane_name!==r.direction)&&'The road bends. This table goes by the direction each lane had at the start; the sheet Test results has the direction at each stop.',
  tests.some(r=>r.allowance_from)&&'Allowances are the surface texture allowance for the binder rate, from '+[...new Set(tests.map(r=>r.allowance_from).filter(Boolean))].join(' and from ')+'.',
  ...[1,2,3].map(n=>tests.some(r=>String(r.allowance_Lm2??'').includes('Note '+n))&&'Note '+n+': '+guideNotes[n]),
  tests.some(r=>r.existing_surface&&Number(r.texture_1dp_mm)!==Number(texture1(r.MTD_mm)))&&'Texture from whole-mm Ø is for seal design. It uses diameters to the nearest 1 mm, as the patch list does, so it can be 0.1 mm off the texture depth rounded.',
  'Texture depth = 4,000 × volume (mL) ÷ (π × mean diameter²).'].filter(Boolean);
 return {about,open,notes,lines:[...groups.values()].map(g=>line(g.k,g.d)),totals:roads.map(road=>line([road||'No road name','All tests',''],tests.filter(r=>(r.road||'')===road).map(r=>+r.MTD_mm)))}
}
function bookFor(rows,skips=[],made=true){
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const xml=x=>String(x).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const col=i=>i>=26?col(Math.floor(i/26)-1)+col(i%26):String.fromCharCode(65+i);
 // Numbered in the order the photos were taken.
 const spot=r=>String(r.position||'').split(' · ').filter((p,i)=>i||p!==(r.lane_name||r.direction)).join(' · ');
 skips=skips.map(s=>({...s,position:spot(s)}));
 rows=rows.map((r,i)=>({r,i})).sort((a,b)=>String(a.r.date||'').localeCompare(String(b.r.date||''))||(a.r.time??0)-(b.r.time??0)||a.i-b.i).map(({r},i)=>({...r,position:spot(r),no:i+1,clock:r.date}));
 // One line for each spreader and set of sizes, with the tests it was used for.
 const kits=[],kitKeys=['spreader','marking','revision','device_id','measured_on','device_volume_mL','pad_OD_mm','disc_OD_mm','base_thickness_mm'];
 for(const r of rows){const key=JSON.stringify(kitKeys.map(k=>r[k]??'')),kit=kits.find(k=>k.key===key);if(kit)kit.nos.push(r.no);else kits.push({...r,key,nos:[r.no]})}
 for(const k of kits)k.tests=k.nos.map((n,i,a)=>n===a[i-1]+1&&n===a[i+1]-1?null:n).reduce((t,n,i,a)=>n==null?t:t+(t?a[i-1]===null?' to ':', ':'')+n,'');
 const all=bookSheets(rows,skips),shown=name=>name==='Not tested'?skips:name==='Equipment'?kits:rows.filter(r=>name==='Test results'?r.status!=='Retake':name!=='Retakes'||r.status==='Retake');
 const sheets=Object.fromEntries(Object.entries(all).filter(([name])=>name!=='Retakes'||shown(name).length)),names=['Summary',...Object.keys(sheets)],files={};
 const rels=a=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+a.map(([type,path,full],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+(full||rel+'/'+type)+'" Target="'+path+'"/>').join('')+'</Relationships>';
 files['_rels/.rels']=rels([['officeDocument','xl/workbook.xml'],['','docProps/core.xml','http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties']]);
 files['xl/_rels/workbook.xml.rels']=rels([...names.map((n,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']),['styles','styles.xml']]);
 files['[Content_Types].xml']='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+[['workbook','sheet.main'],['styles','styles'],...names.map((n,i)=>['worksheets/sheet'+(i+1),'worksheet'])].map(([part,type])=>'<Override PartName="/xl/'+part+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+type+'+xml"/>').join('')+'<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
 files['docProps/core.xml']='<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Sand patch test results</dc:title><dc:creator>SandPatch</dc:creator></cp:coreProperties>';
 // Styles are made as they are asked for: font, fill, border, number format, side.
 const fonts=['<sz val="10"/><color rgb="FF1F2A33"/>','<b/><sz val="18"/><color rgb="FF142D42"/>','<b/><sz val="10"/><color rgb="FFFFFFFF"/>','<b/><sz val="10"/><color rgb="FF1F2A33"/>','<sz val="10"/><color rgb="FF5B6B78"/>','<b/><sz val="12"/><color rgb="FF142D42"/>','<b/><sz val="10"/><color rgb="FFC00000"/>'],
  fills=['','','FF142D42','FFF4F7FA','FFFFF2CC','FFE3EAF0'],formats=[...new Set(Object.values(bookNumber))].filter(f=>f!=='General'),xfs=[],
  styled=new Map(),style=(font=0,fill=0,border=0,format='General',side='left',wrap=1)=>{const key=font+'|'+fill+'|'+border+'|'+format+'|'+side+'|'+wrap;if(!styled.has(key))styled.set(key,styleNew(font,fill,border,format,side,wrap));return styled.get(key)},
  styleNew=(font,fill,border,format,side,wrap)=>{const x='<xf numFmtId="'+(format==='General'?0:164+formats.indexOf(format))+'" fontId="'+font+'" fillId="'+fill+'" borderId="'+border+'" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="'+side+'" vertical="center"'+(side==='left'&&wrap?' indent="1"':'')+(wrap?' wrapText="1"':'')+'/></xf>',at=xfs.indexOf(x);return at<0?xfs.push(x)-1:at};
 style(0,0,0,'General','general',0);
 const excelDay=v=>{const t=Date.parse(String(v).slice(0,16)+(String(v).length>10?':00Z':'T00:00:00Z'));return Number.isFinite(t)?t/864e5+25569:null};
 const cell=(ref,x,s,numeric)=>'<c r="'+ref+'" s="'+s+'"'+(x==null||x===''||x==='—'?'/>':numeric?'><v>'+Number(x)+'</v></c>':' t="inlineStr"><is><t xml:space="preserve">'+xml(x)+'</t></is></c>');
 const row=(n,height,cells)=>'<row r="'+n+'" ht="'+height+'" customHeight="1">'+cells+'</row>';
 const page=({cols,data,panes='',merges=[],filter='',wide,colour})=>'<worksheet xmlns="'+ns+'"><sheetPr><tabColor rgb="'+colour+'"/><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"'+(colour==='FFFF823D'?' tabSelected="1"':'')+'>'+panes+'</sheetView></sheetViews><cols>'+cols.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>'+data+'</sheetData>'+(filter?'<autoFilter ref="'+filter+'"/>':'')+(merges.length?'<mergeCells count="'+merges.length+'">'+merges.map(m=>'<mergeCell ref="'+m+'"/>').join('')+'</mergeCells>':'')+
  '<printOptions horizontalCentered="1"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="'+(wide?'landscape':'portrait')+'" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;L&amp;8Sand patch test results&amp;C&amp;8&amp;A&amp;R&amp;8Page &amp;P of &amp;N</oddFooter></headerFooter></worksheet>';
 const defined=[],note={'Test results':'One line for each patch, in the order tested. More columns to the right: site, GPS, spreader, notes and test ID.','Equipment':'The spreader used, with its sizes on that day. The test numbers are those on the sheet Test results.','Capture checks':'How each photo was measured, and the checks it passed.','Retakes':'Photos that gave no reading. They are not in the results.','Not tested':'Planned spots with no test, and why.'};
 {
  const {about,open,notes,lines,totals}=bookSummary(rows,skips,made),W=[26,14,24,10,14,14,14],data=[],merges=[];let n=2;
  const add=(height,cells)=>{data.push(row(n,height,cells));n++},span=(from,to)=>merges.push(col(from)+n+':'+col(to)+n),fill=(from,to,s)=>Array.from({length:to-from+1},(_,i)=>cell(col(from+i)+n,'',s)).join('');
  span(0,6);add(30,cell('A'+n,'Sand patch test results',style(1,0,0,'General','left',0)));
  span(0,6);add(18,cell('A'+n,'Pavement surface texture depth',style(4,0,0,'General','left',0)));n++;
  for(const s of open){span(0,6);const text=(s.road?s.road+': ':'')+s.reason+'.';add(22,cell('A'+n,text,style(6,4,1))+fill(1,6,style(6,4,1)))}
  if(open.length)n++;
  for(const [k,v] of about){span(1,6);add(Math.max(20,14*Math.ceil(String(v).length/85)+6),cell('A'+n,k,style(3,3,1))+cell('B'+n,v,style(0,0,1))+fill(2,6,style(0,0,1)))}
  n++;add(22,cell('A'+n,'Texture depth by position',style(5,0,0,'General','left',0)));
  const top=n;add(32,['Road','Direction','Position','Patches','Mean (mm)','Lowest (mm)','Highest (mm)'].map((x,i)=>cell(col(i)+n,x,style(2,2,1,'General',i>2?'center':'left'))).join(''));
  const out=(v,font,bg)=>add(20,v.map((x,i)=>cell(col(i)+n,x,style(font,bg,1,i>3?bookNumber.depth:i===3?bookNumber.whole:'General',i>2?'center':'left'),i>2)).join(''));
  lines.forEach((v,i)=>out(v,0,i%2?3:0));totals.forEach(t=>out(t,3,5));
  n++;for(const t of notes){span(0,6);add(14*Math.ceil(t.length/115)+4,cell('A'+n,t,style(4)))}
  files['xl/worksheets/sheet1.xml']=page({cols:W,data:data.join(''),merges,colour:'FFFF823D'});
  defined.push(['_xlnm.Print_Area',0,"'Summary'!$A$1:$G$"+(n-1)]);
  if(lines.length>25)defined.push(['_xlnm.Print_Titles',0,"'Summary'!$"+top+':$'+top])
 }
 Object.entries(sheets).forEach(([name,full],index)=>{
  const bar=full.indexOf(null),schema=full.filter(Boolean),letters=schema.map((_,j)=>col(j)),print=bar<0?schema.length:bar,content=shown(name),end=col(schema.length-1),at=index+1;
  const height=r=>Math.min(400,Math.max(20,...schema.map(c=>13*Math.ceil(String(c[3]?'':r[c[1]]??'').length/(c[2]*.95))+7)));
  const body=content.map((r,i)=>row(i+5,height(r),schema.map((c,j)=>{
   const [,key,,kind]=c,date=kind==='date'||kind==='time',x=date?excelDay(r[key]):r[key]==='—'?'':r[key],number=!!kind&&x!=null&&x!==''&&Number.isFinite(Number(x)),value=date&&x==null?r[key]:kind==='date'?Math.floor(x):kind==='time'&&x!=null?x-Math.floor(x):x;
   const flag=key==='check'&&x||key==='status'&&/^Estimate/.test(x);
   return cell(letters[j]+(i+5),value,style(key==='MTD_mm'?3:0,flag?4:i%2?3:0,1,number?bookNumber[kind]:'General',kind||/^(direction|lane_name)/.test(key)?'center':'left'),number)
  }).join(''))).join('');
  files['xl/worksheets/sheet'+(at+1)+'.xml']=page({wide:true,colour:'FF142D42',cols:schema.map(c=>c[2]),panes:'<pane xSplit="1" ySplit="4" topLeftCell="B5" activePane="bottomRight" state="frozen"/>',filter:content.length?'A4:'+end+(content.length+4):'',
   data:row(2,28,cell('A2',name,style(1,0,0,'General','left',0)))+row(3,18,cell('A3',note[name],style(4,0,0,'General','left',0)))+row(4,34,schema.map((c,j)=>cell(col(j)+4,c[0],style(2,2,1,'General',c[3]||c[1]==='direction'?'center':'left'))).join(''))+body});
  defined.push(['_xlnm.Print_Area',at,"'"+name+"'!$A$1:$"+col(print-1)+'$'+Math.max(5,content.length+4)],['_xlnm.Print_Titles',at,"'"+name+"'!$4:$4"]);
  if(content.length)defined.push(['_xlnm._FilterDatabase',at,"'"+name+"'!$A$4:$"+end+'$'+(content.length+4),1])
 });
 files['xl/workbook.xml']='<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+names.map((n,i)=>'<sheet name="'+n+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets><definedNames>'+defined.sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]).map(([n,i,ref,hidden])=>'<definedName name="'+n+'" localSheetId="'+i+'"'+(hidden?' hidden="1"':'')+'>'+ref+'</definedName>').join('')+'</definedNames></workbook>';
 const side=k=>'<'+k+' style="thin"><color rgb="FFC9D3DB"/></'+k+'>';
 files['xl/styles.xml']='<styleSheet xmlns="'+ns+'"><numFmts count="'+formats.length+'">'+formats.map((f,i)=>'<numFmt numFmtId="'+(164+i)+'" formatCode="'+f+'"/>').join('')+'</numFmts><fonts count="'+fonts.length+'">'+fonts.map(f=>'<font>'+f+'<name val="Arial"/></font>').join('')+'</fonts><fills count="'+fills.length+'"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+fills.slice(2).map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="'+c+'"/><bgColor indexed="64"/></patternFill></fill>').join('')+'</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>'+['left','right','top','bottom'].map(side).join('')+'<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+xfs.length+'">'+xfs.join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 return zipParts(files)
}
let workbook=null;
function syncExcel(){
 const live=records.filter(r=>!r.m.sample);
 // Rendering the entire register on every shot blocks the next shutter.
 workbook=live.length?(rows=live)=>{
  const lanes=laneColumn(live),checks=checkColumn(rows,live);
  return bookFor(rows.map(r=>bookRow(r,{lane_check:lanes.get(r.id)||'',check:checks.get(r.id)||''})),typeof routeSkips!=='function'?[]:rows===live?routeSkips():listSkips(rows))
 }:null;
 if(typeof routeRefresh==='function')routeRefresh();
 if($('zipLog')&&$('zipHome'))$('zipLog').disabled=$('zipHome').disabled=!live.length;
 $('xlsx').disabled=$('excelHome').disabled=!workbook;$('listLog').disabled=$('listHome').disabled=!live.some(r=>values(r.m).depth);
 $('dbState').textContent=!live.length?'No saved tests on this device.':live.length-keptUnsafe()+' saved · '+(keptUnsafe()?keptUnsafe()+' NOT stored · ':'')+(unbackedCount()?unbackedCount()+' not backed up':'All backed up');
 if(live.length)protectStorage();fieldStatus();
}
async function refreshBook(){records=(await allRows(true)).sort((a,b)=>b.time-a.time);syncExcel()}
// One road at a time, unless there is only one. The road worked on last is first.
async function excelPick(){
 if(!workbook)return;
 // Read the storage again, so no saved test can be missing from the file.
 try{await refreshBook()}catch(e){console.error(e)}
 if(!workbook)return;
 const groups=jobGroups(records),make=rows=>{try{offerFile(workbook(rows),(rows?'-'+(jobSlug(rows[0].fields.road)||'No_road'):'')+'.xlsx','Excel ready',(rows?jobLabel(rows[0]):'All saved tests on this phone')+'. '+(rows||records.filter(r=>!r.m.sample)).length+' tests.')}catch(e){console.error(e);toast('Excel unavailable. Save a device backup.')}};
 if(groups.length<2)return make();
 const name=r=>[r.fields.road||'No road name',r.fields.project,r.fields.lot&&'Lot '+r.fields.lot].filter(Boolean).join(' · ');
 modal('Download Excel','<p>Which road?</p><div class="runBox">'+groups.map((g,i)=>'<button class="btn full'+(i?'':' primary')+'" data-book="'+i+'">'+esc(name(g[0]))+' ('+g.length+')</button>').join('')+'<button class="btn full" data-book="all">All roads in one file</button></div>');
 $('body').querySelectorAll('[data-book]').forEach(b=>b.onclick=()=>make(groups[b.dataset.book]))
}
for(const id of ['xlsx','excelHome'])on(id,excelPick);
