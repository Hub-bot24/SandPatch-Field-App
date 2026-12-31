'use strict';
// Fill the tester's own sand patch form. The blank form is chosen once and kept
// on this phone only. Its layout, logos and formulas are left as they are: only
// the entry cells are written, and every reading already in the file is cleared.
const listBlocks=[[16,17,18,19],[20,21,22,23],[24,25,26]],listRows=listBlocks.flat(),listDiameters=['V','X','Z','AB'];
const listEntry=['H','K','N','P','R','S',...listDiameters],listFormula=['U','AD','AG','AK','AL','AM'];
const listLabels={A14:/street name/i,H14:/existing surface/i,N15:/^ch/i,P15:/offset/i,V14:/sand diameter/i,AG14:/texture depth/i};
const listKnown={U:'IF(P16=100,100,50)',AD:'IFERROR(AVERAGE(V16:AC16),"")',AG:'IFERROR((4*U16*1000)/(PI()*AD16*AD16),"")',AK:'IF(AG16="","",H16&" - "&(LEFT(H$10,2))&" - "&(ROUND(AG16,1)))',AL:'AG16'};
const listXML=s=>String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const listText=s=>s.replace(/<[^>]+>/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
const listError=s=>Object.assign(Error(s),{told:true});

async function unzipParts(file){
 const bytes=new Uint8Array(await file.arrayBuffer()),v=new DataView(bytes.buffer);
 let end=bytes.length-22;
 while(end>=0&&v.getUint32(end,true)!==0x06054b50)end--;
 if(end<0)throw Error();
 const parts={};let p=v.getUint32(end+16,true);
 for(let n=v.getUint16(end+10,true);n--;){
  if(v.getUint32(p,true)!==0x02014b50)throw Error();
  const method=v.getUint16(p+10,true),size=v.getUint32(p+20,true),names=v.getUint16(p+28,true),at=v.getUint32(p+42,true);
  const name=new TextDecoder().decode(bytes.subarray(p+46,p+46+names));
  const from=at+30+v.getUint16(at+26,true)+v.getUint16(at+28,true),data=bytes.subarray(from,from+size);
  if(!name.endsWith('/')){
   if(method===0)parts[name]=data;
   else if(method===8){
    if(typeof DecompressionStream!=='function')throw listError('This needs iOS 16.4 or later. Update the phone, then try again.');
    parts[name]=new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
   }else throw Error()
  }
  p+=46+names+v.getUint16(p+30,true)+v.getUint16(p+32,true)
 }
 return parts
}
const listCell=ref=>new RegExp('<c r="'+ref+'"([^>]*?)(?:/>|>([\\s\\S]*?)</c>)');
// A sheet cut into its cells. Filling a form writes a few hundred cells on every
// page, and a new copy of the whole sheet for each of them does not fit in a
// phone once a road has hundreds of pages.
function listCut(xml){
 const bits=[],at=new Map();let from=0;
 for(const c of xml.matchAll(/<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)){bits.push(xml.slice(from,c.index));if(!at.has(c[1]))at.set(c[1],bits.length);bits.push(c[0]);from=c.index+c[0].length}
 bits.push(xml.slice(from));return {bits,at}
}
// Write one cell and keep its style. `xml` is a sheet, or one that was cut.
function listSet(xml,ref,value,formula,style){
 if(typeof xml!=='string'){const i=xml.at.get(ref);xml.bits[i??0]=listSet(i===undefined?'':xml.bits[i],ref,value,formula,style);return xml}
 const hit=xml.match(listCell(ref));
 if(!hit)throw listError('Cell '+ref+' is missing from that form.');
 const s=style??hit[1].match(/ s="(\d+)"/)?.[1],head='<c r="'+ref+'"'+(s==null?'':' s="'+s+'"');
 const blank=value==null||value===''&&!formula,number=typeof value==='number';
 const out=blank&&!formula?head+'/>':formula?head+(number||value==null?'':' t="'+(value==='#N/A'?'e':'str')+'"')+'><f>'+listXML(formula)+'</f>'+(value==null?'':'<v>'+listXML(value)+'</v>')+'</c>':
  number?head+'><v>'+value+'</v></c>':head+' t="inlineStr"><is><t xml:space="preserve">'+listXML(value)+'</t></is></c>';
 return xml.replace(hit[0],()=>out)
}
const listShift=(f,by)=>f.split(/("[^"]*")/).map((t,i)=>i%2?t:t.replace(/(\$?[A-Z]{1,3})(\$?)(\d+)(?![\d(])/g,(x,c,d,r)=>c+d+(d?r:+r+by))).join('');

// Read the form once, check it is the right one and clear the old readings.
async function readForm(file){
 let parts;
 try{parts=await unzipParts(file)}catch(e){throw e?.told?e:listError('That file could not be read. Choose the Excel (.xlsx) form.')}
 const text=k=>parts[k]?new TextDecoder().decode(parts[k]):'';
 const strings=[...text('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map(x=>listText((x[1]||'').replace(/<rPh[\s\S]*?<\/rPh>/g,'')));
 const rels=text('xl/_rels/workbook.xml.rels');
 const target=id=>{const t=[...rels.matchAll(/<Relationship [^>]*>/g)].find(x=>x[0].includes(' Id="'+id+'"'))?.[0].match(/ Target="([^"]+)"/)[1];return t&&(t[0]==='/'?t.slice(1):'xl/'+t)};
 let form;
 for(const tag of text('xl/workbook.xml').match(/<sheet [^>]*>/g)||[]){
  const path=target(tag.match(/r:id="([^"]+)"/)?.[1]);let xml=text(path);
  const read=ref=>{const c=xml.match(listCell(ref));if(!c?.[2])return '';const v=c[2].match(/<v>([\s\S]*?)<\/v>/)?.[1]??'';return / t="s"/.test(c[1])?strings[v]??'':/ t="inlineStr"/.test(c[1])?listText(c[2]):listText(v)};
  if(!xml||Object.entries(listLabels).some(([ref,want])=>!want.test(read(ref).trim())))continue;
  // Readings on a second patch sheet would stay in every new list.
  if(form)throw listError('That file has more than one patch sheet. Choose your blank form, not a filled list.');
  // Shared formulas are written out so any one row can be changed safely.
  const shared={},formulas={};
  for(const [,ref,body] of xml.matchAll(/<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)){
   const f=body?.match(/<f([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/);if(!f)continue;
   const si=f[1].match(/ si="(\d+)"/)?.[1],row=+ref.match(/\d+/)[0];
   if(f[2]&&si!=null)shared[si]={text:listText(f[2]),row};
   formulas[ref]=f[2]?listText(f[2]):listShift(shared[si].text,row-shared[si].row)
  }
  const name=listText(tag.match(/ name="([^"]*)"/)[1]),own=f=>f.split("'"+name.replace(/'/g,"''")+"'!").join('').split(name+'!').join('');
  const first=Object.fromEntries(listFormula.filter(c=>formulas[c+16]).map(c=>[c,own(formulas[c+16])]));
  if(['U','AD','AG'].some(c=>!first[c]))throw listError('The formulas are missing from row 16 of that form.');
  for(const row of listRows){
   for(const c of listEntry)xml=listSet(xml,c+row);
   for(const c of listFormula)if(formulas[c+row])xml=listSet(xml,c+row,null,listShift(first[c],row-16))
  }
  const method=read('AB10');
  for(const ref of ['H5','H6','H7','H8','H9','H10','H12','V12','AB5','AB6','AB7','AB8','AB9','A16','A23','A24','A28','A29'])xml=listSet(xml,ref);
  // The chainage box is two narrow columns under one heading. Joined, a chainage
  // such as 12500.00 shows in full. In one column Excel shows ### instead.
  if(xml.includes('ref="N15:O15"'))xml=xml.replace(/<mergeCells[^>]*>/,()=>{
   const add=listRows.filter(r=>!read('O'+r)&&!new RegExp('ref="(N|O)'+r+':').test(xml)).map(r=>'<mergeCell ref="N'+r+':O'+r+'"/>').join('');
   return '<mergeCells>'+add
  });
  const known=Object.entries(listKnown).every(([c,f])=>!first[c]||first[c].replace(/\s/g,'')===f.replace(/\s/g,''));
  form={parts,path,name,xml,tag,filled:c=>c in formulas,method,first,known}
 }
 if(form)return form;
 throw listError('That is not the sand patch form. It needs Street Name in A14 and the first patch in row 16.')
}

// Patches in walking order, three or four to a block, a new block for each lane.
const listStone=v=>stoneSize(v)?+v:/asphalt/i.test(v)?'AC':v==='MicroSurfacing'?'Slurry':v||'';
const stopName=s=>{const ch=typeof slotChain==='function'?slotChain(s):s.chain;return ch===''?'Stop '+(s.station+1):'CH '+ch};
function listSpot(r){
 const s=r.m.route,f=r.fields,ch=typeof chainFor==='function'?chainFor(r):f.chain,offset=String(f.offset??'').trim();
 const names={'Left WP':'LWP','Right WP':'RWP',Shoulder:'SH','Centre line':'CL'},bits=String(r.m.position||'').split(' · '),path=bits.at(-1),lane=bits[0]==='Centre lane'?'Centre':s?(s.lane>1||/Lane/.test(s.position)?'L'+s.lane:''):bits[0].match(/^Lane (\d+)$/)?'L'+bits[0].slice(5):'';
 const side=/shoulder$/.test(path)?path.replace(' shoulder','')+' SH':names[path]||path;
 const spot=[lane,side].filter(Boolean).join(' ');
 // Only a volume may put a bare 100 in this column: the form reads it as 100 mL.
 return {group:JSON.stringify([s?.id,s?.station,f.chain,s?s.side+(s.lane||1):lane||side]),chain:ch!==''&&ch!=null&&Number.isFinite(+ch)?+ch:s?'Stop '+(s.station+1):'',offset:[offset,spot].filter(Boolean).join(' ')||'',direction:s?(typeof laneWay==='function'?laneWay(s):s.direction):f.direction||''}
}
// The form takes diameters to the nearest 1 mm and works from those.
function listReading(r){
 const ds=values(r.m).ds.map(Math.round),mean=ds.reduce((a,b)=>a+b)/4;
 return {ds,mean,texture:4*r.m.vol*1000/(Math.PI*mean*mean)}
}
const listKey=(r,proposed)=>[listStone(r.fields.stone),String(proposed).slice(0,2),Number(texture1(listReading(r).texture))].join(' - ');
// The allowance as a formula, so it follows a diameter corrected in Excel. It
// says so when a stone size there no longer matches the bands it was made for.
function listAllowance(r,row,head){
 const {bands,paved}=allowanceRow(head.guide,r.fields.stone,head.proposed);if(!bands)return;
 const quote=v=>typeof v==='number'?v:'"'+v+'"',stone=listStone(r.fields.stone),same='H'+row+'='+quote(stone)+(paved?'':',H$10='+head.proposed);
 return 'IF(AG'+row+'="","",IF(AND('+same+'),LOOKUP(ROUND(10*ROUND(AG'+row+',1),0),{'+bands.map(b=>Math.round(b[0]*10))+'},{'+bands.map(([,...v])=>v.length>1?quote(v.map(allowanceNumber).join(' or ')):quote(v[0]))+'}),"Remake list"))'
}
function listPages(rows){
 const plans=[...new Set(rows.map(r=>r.m.route?.id))],day=r=>String(r.fields.date||'').slice(0,10);
 // Planned stops go by chainage along the run, so a stop added later still lands in its place.
 const back=id=>{const p=routeStore.plans.find(x=>x.id===id);return p&&p.end<p.start?-1:1};
 const along=(s,t)=>s.chain!==''&&t.chain!==''&&(s.chain-t.chain)*back(s.id)||s.station-t.station;
 const order=(a,b)=>{const s=a.m.route,t=b.m.route;return day(a)<day(b)?-1:day(a)>day(b)?1:s?.id!==t?.id?plans.indexOf(s?.id)-plans.indexOf(t?.id):s?along(s,t)||s.number-t.number:String(a.fields.date).localeCompare(String(b.fields.date))||a.time-b.time};
 const sorted=[...rows].sort(order),pages=[];let page,block,date;
 for(let i=0;i<sorted.length;){
  const key=listSpot(sorted[i]).group,d=day(sorted[i]);let j=i+1;
  // A centre line spot stays with the lane walked just before it.
  const joins=(r,prev)=>r.m.route?.path==='C'&&r.m.route.id===prev.m.route?.id&&r.m.route.station===prev.m.route.station;
  while(j<sorted.length&&day(sorted[j])===d&&(listSpot(sorted[j]).group===key||joins(sorted[j],sorted[j-1])))j++;
  let left=sorted.slice(i,j);i=j;
  while(left.length){
   const take=left.length===4?4:Math.min(3,left.length);
   if(!page||d!==date||block>2||take>listBlocks[block].length){page={day:d,rows:[]};pages.push(page);block=0;date=d}
   left.slice(0,take).forEach((r,k)=>page.rows.push([listBlocks[block][k],r]));
   left=left.slice(take);block++
  }
 }
 return pages
}
// Plain dark notes, so that only what is unfinished stands out in red.
function listNotes(text){
 const run=(t,bold,color='FF1F2A33')=>'<r><rPr>'+(bold?'<b/>':'')+'<color rgb="'+color+'"/><sz val="10"/><rFont val="Arial"/></rPr><t xml:space="preserve">'+listXML(t)+'</t></r>';
 return text.split('\n').map((line,i,all)=>{
  const end=i<all.length-1?'\n':'',at=/^(Please check|Not tested|Readings|Allowances|Variable spray rate)\b/.test(line)?line.indexOf(':')+1:0;
  return /^\w+ NOT FINISHED/.test(line)?run(line+end,true,'FFC00000'):(at?run(line.slice(0,at),true):'')+run(line.slice(at)+end)
 }).join('')
}
function listPage(form,page,head,skips,flags=[],checks=new Map()){
 let xml={bits:[...form.cut.bits],at:form.cut.at};const rows=page.rows.map(x=>x[1]),lanes=flags.filter(f=>rows.some(r=>f.ids.has(r.id))),one=a=>[...new Set(a.map(x=>String(x??'').trim()).filter(Boolean))];
 const put=(ref,v)=>{if(v!==''&&v!=null)xml=listSet(xml,ref,v)};
 const stones=one(rows.map(r=>listStone(r.fields.stone))),number=v=>v!==''&&Number.isFinite(+v)?+v:v;
 const lot=one(rows.map(r=>r.fields.lot)).map(x=>/^lot/i.test(x)?x:'Lot '+x);
 put('H5',head.customer);put('H6',head.job);put('H7',[...one(rows.map(r=>r.fields.project)),...lot].join(' · '));
 put('H8',one(rows.map(r=>r.fields.surface)).join(' / '));
 put('H9',stones.length===1?number(stones[0]):stones.join(' / '));put('H10',number(head.proposed));
 put('H12',head.mould);put('V12',head.ruler);put('AB8',one(rows.map(r=>r.fields.tester)).join(', '));
 // A diameter from a photo is not how Q705 or T250 measures it, so say so.
 const photo=rows.filter(r=>!values(r.m).hand).length;put('AB10',photo?(photo<rows.length?head.method+' / ':'')+'Diameter from photo':head.method);
 if(/^\d{4}-\d\d-\d\d$/.test(page.day))put('AB7',Date.parse(page.day+'T00:00:00Z')/864e5+25569);
 const road=rows[0].fields.road;put('A16',road);if(page.rows.some(([n])=>n>=24))put('A24',road);
 const used=new Map(page.rows),notes=[],told=new Set;
 for(const row of listRows){
  const r=used.get(row),f=Object.fromEntries(Object.entries(form.first).map(([c,t])=>[c,listShift(t,row-16)]));
  if(r){
   const spot=listSpot(r),stone=listStone(r.fields.stone),{ds,mean,texture}=listReading(r),key=listKey(r,head.proposed);
   put('H'+row,stone);if(typeof stone==='number')put('K'+row,'mm');
   put('N'+row,spot.chain);put('R'+row,spot.direction);put('P'+row,number(spot.offset)===100?spot.offset+' m':number(spot.offset));
   ds.forEach((d,i)=>put(listDiameters[i]+row,d));
   if(r.fields.notes)notes.push([spot.chain===''?'':typeof spot.chain==='number'?'CH '+spot.chain:spot.chain,spot.direction,spot.offset].filter(x=>x!=='').join(' ')+': '+String(r.fields.notes).trim());
   // The form works out 50 mL. Any other volume is written in its place.
   xml=r.m.vol===50?listSet(xml,'U'+row,form.known?50:null,f.U):listSet(xml,'U'+row,r.m.vol);
   if(form.known){
    const v={AD:mean,AG:texture,AK:key,AL:texture};
    for(const c in v)if(f[c])xml=listSet(xml,c+row,v[c],f[c]);
   }
   if(f.AM){
    const a=rowAllowance(r,head);const wide=guideRange(r.m,r,head).range;if(wide)notes.push('Allowance at '+[typeof spot.chain==='number'?'CH '+spot.chain:spot.chain,spot.direction,spot.offset].filter(x=>x!=='').join(' ')+': '+wide);if(a.note)told.add('Note '+a.note+': '+a.why);if(a.borderline)told.add('Two values: that texture is in two bands of the table, so choose one.');
    xml=listSet(xml,'AM'+row,a.text?a.value??a.text:a.missing?'':'Not in '+guideNames[head.guide],listAllowance(r,row,head))
   }
  }else if(form.known){
   for(const c of ['AD','AG','AK','AL'])if(form.filled(c+row))xml=listSet(xml,c+row,'',f[c]);
   // No volume on a line without a patch. It comes back when a reading is typed in.
   if(form.filled('U'+row))xml=listSet(xml,'U'+row,'','IF(COUNT(V'+row+':AC'+row+')=0,"",'+f.U+')')
  }
  // The form's own allowance table may not match the guide chosen for this road.
  if(!r&&form.filled('AM'+row))xml=listSet(xml,'AM'+row)
 }
 const unproven=rows.filter(r=>r.m.frame?.spreader&&!values(r.m).hand).length,taken=100*(1-photoTrim.spreader);
 if(unproven)notes.push('Readings: '+(unproven===rows.length?'all':unproven+' of '+rows.length)+' diameters on this page were read from a photo, with the spreader as the scale'+(taken?' and '+taken.toFixed(1)+'% taken off as a correction':'')+'. Not yet proven against a ruler. Sand spread as in '+head.method+'.');
 // The same remark is written once, with every patch it is about.
 const remarks=new Map();
 for(const [,r] of page.rows)if(checks.has(r.id)){const s=listSpot(r),text=checks.get(r.id);remarks.set(text,[...(remarks.get(text)||[]),[typeof s.chain==='number'?'CH '+s.chain:s.chain,s.direction,s.offset].filter(x=>x!=='').join(' ')])}
 if(typeof chainNotes==='function')notes.push(...chainNotes(page.rows.map(([,r])=>r)));
 if(typeof bendNotes==='function')notes.push(...bendNotes(page.rows.map(([,r])=>r)));
 for(const [text,spots] of remarks)notes.push('Please check '+spots.join(', ')+': '+text)
 if(form.first.AM)notes.push('Allowances: L/m² from '+guideTable[head.guide]+(head.proposed?', '+head.proposed+' mm proposed':'')+'.',...told);
 if(form.first.AM&&lanes.length)notes.push('Variable spray rate: consider a variable spray rate. The allowance differs by 0.3 L/m² or more across the lane at: '+lanes.map(x=>stopName(x.stop)+' '+x.place+(x.sure?'':x.rough?' (from an estimated size)':' (borderline)')).join('; ')+'.');
 for(const s of skips.filter(s=>s.open))notes.unshift(s.reason.replace(/^\w+ not finished/,t=>t.toUpperCase())+'. Next: '+[s.stop_no&&!s.chain?'Stop '+s.stop_no:'CH '+s.chain,s.position].join(' ')+'.');
 skips=skips.filter(s=>!s.open);
 if(skips.length)notes.push('Not tested: '+skips.map(s=>[s.stop_no&&!s.chain?'Stop '+s.stop_no:'CH '+s.chain,s.position].join(' ')+' ('+s.reason+')').join('; '));
 const text=notes.join('\n');xml=xml.bits.join('');
 if(text){
  const lines=text.split('\n').reduce((n,t)=>n+Math.ceil(t.length/120),0);
  xml=listSet(xml,'A28',text,null,form.noteStyle).replace(/<is><t [^>]*>[\s\S]*?<\/t><\/is>/g,t=>t.includes(listXML(text))?'<is>'+listNotes(text)+'</is>':t).replace(/<row r="28"[^>]*>/,t=>t.replace(/ (ht|customHeight)="[^"]*"/g,'').replace('>',' ht="'+Math.min(400,Math.max(20,14*lines+6))+'" customHeight="1">'))
 }
 return xml
}
function fillForm(form,rows,head,skips=[],checks=new Map()){
 const parts={...form.parts},text=k=>new TextDecoder().decode(parts[k]),pages=listPages(rows),flags=laneFlags(rows,()=>head);
 // A copy of the notes style that wraps long notes.
 const styles=text('xl/styles.xml'),set=styles.match(/<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/),id=+form.xml.match(listCell('A28'))[1].match(/ s="(\d+)"/)?.[1]||0;
 const base=set[2].match(/<xf [^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)[id],align=base.match(/<alignment([^>]*)\/>/)?.[1].replace(/ (wrapText|vertical)="[^"]*"/g,'')||'';
 const wrapped=base.match(/^<xf [^>]*?(?=\/?>)/)[0].replace(/ applyAlignment="[^"]*"/,'')+' applyAlignment="1"><alignment'+align+' vertical="top" wrapText="1"/>'+(base.match(/<protection[^>]*\/>/)?.[0]||'')+'</xf>';
 // The same lines and centring on every reading, and one decimal for the average.
 const added=[wrapped],all=set[2].match(/<xf [^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g),styleOf=(xml,ref)=>xml.match(listCell(ref))?.[1].match(/ s="(\d+)"/)?.[1],made=new Map();
 const own=(xf,k)=>xf.match(new RegExp(' '+k+'="(\\d+)"'))?.[1];
 let sheet=form.xml;
 const restyle=(ref,like,{num,border,centre})=>{
  const id=styleOf(sheet,ref);if(id==null)return;
  const key=[id,styleOf(form.xml,like),num,border,centre].join();
  if(!made.has(key)){
   let xf=all[id];const from=all[styleOf(form.xml,like)]||xf,set=(k,v)=>{if(v!=null)xf=own(xf,k)==null?xf.replace('<xf','<xf '+k+'="'+v+'"'):xf.replace(new RegExp(' '+k+'="\\d+"'),' '+k+'="'+v+'"')},use=k=>{xf=xf.replace(new RegExp(' '+k+'="[^"]*"'),'').replace('<xf','<xf '+k+'="1"')};
   if(num){set('numFmtId',own(from,'numFmtId'));use('applyNumberFormat')}
   if(border){set('borderId',own(from,'borderId'));use('applyBorder')}
   use('applyAlignment');
   const a=(xf.match(/<alignment([^>]*)\/>/)?.[1]||'').replace(/ vertical="[^"]*"/,'').replace(centre?/ horizontal="[^"]*"/:/$^/,'')+(centre?' horizontal="center"':'')+' vertical="center"';
   xf=/<alignment/.test(xf)?xf.replace(/<alignment[^>]*\/>/,'<alignment'+a+'/>'):/\/>$/.test(xf)&&!/<\/xf>$/.test(xf)?xf.replace(/\/>$/,'><alignment'+a+'/></xf>'):xf.replace(/>/,'><alignment'+a+'/>');
   made.set(key,+set0+added.push(xf)-1)
  }
  sheet=sheet.replace(listCell(ref),t=>t.replace(/ s="\d+"/,' s="'+made.get(key)+'"'))
 },set0=set[1];
 for(const row of listRows){
  for(const c of ['N','O'])restyle(c+row,'R'+row,{border:true,centre:true});
  for(const c of ['H','K','U'])restyle(c+row,c+row,{});
  restyle('AD'+row,'AG'+row,{num:true})
 }
 parts['xl/styles.xml']=styles.replace(set[0],()=>'<cellXfs count="'+(+set[1]+added.length)+'">'+set[2]+added.join('')+'</cellXfs>');form={...form,xml:sheet,cut:listCut(sheet),noteStyle:+set[1]};const newTypes=[],newRels=[];
 let types=text('[Content_Types].xml'),rels=text('xl/_rels/workbook.xml.rels'),book=text('xl/workbook.xml');
 // These describe the old contents. Excel rebuilds them.
 const drop=name=>{delete parts[name];types=types.replace(new RegExp('<Override [^>]*PartName="/'+name.replace(/\./g,'\\.')+'"[^>]*/>'),'')};
 drop('xl/calcChain.xml');rels=rels.replace(/<Relationship [^>]*calcChain[^>]*\/>/,'');
 drop('docProps/app.xml');parts['_rels/.rels']=text('_rels/.rels').replace(/<Relationship [^>]*docProps\/app\.xml[^>]*\/>/,'');
 const road=String(rows[0].fields.road||'Sand patch').replace(/[\[\]:*?\/\\']/g,' ').replace(/\s+/g,' ').trim().slice(0,24)||'Sand patch';
 const names=pages.map((_,i)=>road+(pages.length>1?' '+(i+1):'')),tags=[],areas=[];
 const folder=form.path.replace(/[^/]+$/,''),relFile=p=>p.replace(/([^/]+)$/,'_rels/$1.rels'),sheetRels=parts[relFile(form.path)]&&text(relFile(form.path));
 const area=book.match(/<definedName [^>]*_xlnm\.Print_Area"[^>]*>([^<]*)<\/definedName>/)?.[1].replace(/^.*!/,'');
 let sheetId=Math.max(...[...book.matchAll(/ sheetId="(\d+)"/g)].map(x=>+x[1]));
 pages.forEach((page,i)=>{
  const last=i===pages.length-1;
  // A shared page break must not hide untested spots, so list them once at the end.
  let xml=listPage(form,page,head,last?skips:[],flags,checks).replace(/ topLeftCell="[^"]*"(?=[^>]*workbookViewId)/,'');
  if(!i){tags.push(form.tag.replace(/ name="[^"]*"/,()=>' name="'+listXML(names[0])+'"'));parts[form.path]=utf.encode(xml)}
  else{
   const path=folder+'patches'+(i+1)+'.xml',rid='rIdPatches'+(i+1);
   xml=xml.replace(/ xr:uid="[^"]*"/g,'').replace(/ tabSelected="1"/,'');parts[path]=utf.encode(xml);
   if(sheetRels)parts[relFile(path)]=sheetRels.replace(/ Target="\.\.\/((?:drawings|printerSettings)\/)([^"]+?)(\.\w+)"/g,(t,dir,file,ext)=>{
    const from='xl/'+dir+file+ext,to='xl/'+dir+file+'p'+(i+1)+ext;
    parts[to]=parts[from];if(parts[relFile(from)])parts[relFile(to)]=parts[relFile(from)];
    const kind=types.match(new RegExp('<Override [^>]*PartName="/'+from.replace(/\./g,'\\.')+'"[^>]*/>'));
    if(kind)newTypes.push(kind[0].replace(from,to));
    return ' Target="../'+dir+file+'p'+(i+1)+ext+'"'
   });
   newTypes.push('<Override PartName="/'+path+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
   newRels.push('<Relationship Id="'+rid+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="'+path.replace(/^xl\//,'')+'"/>');
   tags.push('<sheet name="'+listXML(names[i])+'" sheetId="'+(++sheetId)+'" r:id="'+rid+'"/>')
  }
 });
 types=types.replace('</Types>',()=>newTypes.join('')+'</Types>');rels=rels.replace('</Relationships>',()=>newRels.join('')+'</Relationships>');
 const old=(book.match(/<sheet [^>]*>/g)||[]).indexOf(form.tag);
 if(area)pages.forEach((_,i)=>areas.push('<definedName name="_xlnm.Print_Area" localSheetId="'+(old+i)+'">\''+listXML(names[i])+"'!"+area+'</definedName>'));
 book=book.replace(form.tag,()=>tags.join(''))
  .replace(/<definedName [^>]*_xlnm\.Print_Area"[^>]*>[^<]*<\/definedName>/g,t=>t.includes('localSheetId="'+old+'"')?'':t)
  .replace(/ localSheetId="(\d+)"/g,(t,n)=>' localSheetId="'+(+n>old?+n+pages.length-1:n)+'"')
  .replace('<definedNames>',()=>'<definedNames>'+areas.join(''))
  .replace(/<calcPr([^>]*)\/>/,(t,a)=>'<calcPr'+a.replace(/ fullCalcOnLoad="[^"]*"/,'')+' fullCalcOnLoad="1"/>')
  // The path this form was last saved to means nothing on another device.
  .replace(/<mc:AlternateContent[^>]*><mc:Choice Requires="x15"><x15ac:absPath[\s\S]*?<\/mc:AlternateContent>/,'');
 parts['xl/workbook.xml']=book;parts['xl/_rels/workbook.xml.rels']=rels;parts['[Content_Types].xml']=types;
 return zipParts(parts)
}

const listPref='sandpatch.list.v1',listStore='patchForm';
async function formStore(value){
 // As bytes: a Private tab does not store files.
 if(value)value={name:value.name,bytes:await value.file.arrayBuffer()};
 const tx=await storeTx('drafts',value?'readwrite':'readonly');
 return new Promise((ok,bad)=>{const tab=tx.objectStore('drafts'),r=value?tab.put(value,listStore):tab.get(listStore);tx.oncomplete=()=>ok(!value&&r.result?.bytes?{name:r.result.name,file:new Blob([r.result.bytes])}:r.result);tx.onabort=tx.onerror=()=>bad(tx.error)})
}
function listSettings(){try{return JSON.parse(pref(listPref))||{}}catch{return {}}}
// What the form's heading needs for one road: what was used for it last time,
// else what was used last on any road.
function listHead(r){
 const all=listSettings(),mine=all.jobs?.[jobKey(r[0])]||{},last=all.last||{},marks=[...new Set(r.map(x=>x.m.tool?.mark).filter(Boolean))].join(', ');
 return {...guideOf(r[0].fields),job:mine.job||'',customer:mine.customer??last.customer??'',method:mine.method||last.method||'Q705',mould:mine.mould??(marks||last.mould||''),ruler:mine.ruler??last.ruler??''}
}
const listSkips=r=>{const key=JSON.parse(jobKey(r[0]));return routeSkips().filter(s=>['project','road','lot'].every((k,i)=>String(s[k]??'').trim()===key[i]))};
async function patchList(){
 modal('My patch list','<p id="listWait" role="status">Reading saved tests…</p>');
 const wait=$('listWait');let saved,groups;
 try{[saved,groups]=[await formStore(),jobGroups((await allRows()).filter(r=>values(r.m).depth))]}catch{wait.textContent='Cannot read saved records. Check device storage.';return}
 if(!$('modal').open||wait!==$('listWait'))return;
 const file='<input type="file" id="listInput" hidden><p id="listError" class="fieldWarn" role="alert"></p>';
 const choose=()=>{$('listInput').onchange=async()=>{
  const f=$('listInput').files[0];$('listInput').value='';if(!f)return;$('listError').textContent='Checking…';
  try{await readForm(f);await formStore({name:f.name,file:new Blob([await f.arrayBuffer()])});patchList()}
  catch(e){if($('listError'))$('listError').textContent=e?.told?e.message:'Could not keep that form. Check device storage.'}
 }};
 if(!saved){
  modal('My patch list','<div class="runBox"><p>Choose your blank sand patch Excel form once. The app keeps it on this phone and fills it in from then on. Old readings in it are cleared.</p><button class="btn primary full" id="listChoose">Choose my form</button>'+file+'</div>');
  on('listChoose',()=>$('listInput').click());choose();return
 }
 if(!groups.length){modal('My patch list','<p>Save a test first.</p>');return}
 const all=listSettings();
 modal('My patch list','<div class="runBox"><label>Road<select id="listJob"></select></label><div class="runGrid">'+guideFields('list')+'<label>Test method, for ruler readings<select id="listMethod"><option>Q705</option><option>AG:PT/T250</option></select></label><label>Customer<input id="listCustomer"></label><label>Contract / job no.<input id="listContract"></label><label>Mould ID<input id="listMould"></label><label>Ruler<input id="listRuler"></label></div><p id="listNote"></p><button class="btn primary full" id="listMake">Make Excel list</button><button class="textBtn" id="listChange">Use a different blank form</button>'+file+'</div>');
 groups.forEach((g,i)=>$('listJob').add(new Option(jobLabel(g[0])+' ('+g.length+')',String(i))));
 const rows=()=>groups[+$('listJob').value];
 function show(){
  const r=rows(),h=listHead(r);
  guideFill('list',r[0].fields);$('listContract').value=h.job;$('listCustomer').value=h.customer;
  $('listMethod').value=h.method;$('listMould').value=h.mould;$('listRuler').value=h.ruler;note()
 }
 function note(){
  const r=rows(),n=r.filter(x=>!x.fields.stone).length,v=r.filter(x=>x.m.vol!==50).length;
  $('listNote').textContent=[n?n+' of '+r.length+' patches have no existing stone size.':'',$('listProposed').value?'':'Without a proposed size, seals get no allowance.',v?v+' used a sand volume other than 50 mL. The list shows the volume used.':''].filter(Boolean).join(' ')
 }
 $('listJob').onchange=show;$('listProposed').onchange=note;show();
 on('listChange',()=>$('listInput').click());choose();
 on('listMake',async()=>{
  const r=rows(),head={...guideRead('list'),method:$('listMethod').value,customer:$('listCustomer').value.trim(),job:$('listContract').value.trim(),mould:$('listMould').value.trim(),ruler:$('listRuler').value.trim()},button=$('listMake');
  button.disabled=true;button.textContent='Filling the list…';
  guideKeep(r[0].fields,guideRead('list'));
  persist(listPref,JSON.stringify({last:{customer:head.customer,method:head.method,mould:head.mould,ruler:head.ruler},jobs:{...all.jobs,[jobKey(r[0])]:head}}));
  try{
   const form=await readForm(saved.file),out=fillForm(form,r,head,listSkips(r),checkColumn(r));
   const got=r.map(x=>rowAllowance(x,head)),count=(n,one,many)=>n?' '+n+' '+(n===1?one:many)+'.':'';
   offerFile(out,'-'+(jobSlug(r[0].fields.road)||'Road')+'.xlsx','List ready',r.length+' patch'+(r.length===1?'':'es')+' in your own form. Allowances from '+guideNames[head.guide]+'.'+count(got.filter(a=>a.note).length,'patch has a note instead of a number','patches have a note instead of a number')+count(got.filter(a=>a.borderline).length,'patch is borderline and shows two values','patches are borderline and show two values')+count(got.filter(a=>!a.text).length,'patch has no allowance','patches have no allowance'))
  }catch(e){button.disabled=false;button.textContent='Make Excel list';$('listError').textContent=e?.told?e.message:'Could not fill the list. Your tests are safe.'}
 })
}
on('listLog',patchList);on('listHome',patchList);
