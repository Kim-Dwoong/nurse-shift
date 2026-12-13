import * as core from './core.mjs';
import {esc} from './app.mjs';

let draft = null;
let matrix = null;
let workbook = null;
let worksheet = '';
let mapping = null;
let photo = null;
let photoRequest = 0;
let busy = false;
let progress = '';
let mode = '';
const libs = new Map();
const gridFields = [['left','이름 열 왼쪽'],['nameEnd','1일 열 왼쪽'],['right','마지막 열 오른쪽'],['top','첫 직원 행 위'],['bottom','마지막 직원 행 아래'],['rows','직원 수']];
const defaultGrid = {left:0,nameEnd:16,right:100,top:12,bottom:100,rows:10};
let grid = {...defaultGrid};
let selectingDay = false;
export const hasDraft = () => Boolean(draft);
export function discardDraft() {
  draft=null; matrix=null;workbook=null;worksheet='';mapping=null;
  photoRequest++;busy=false;progress='';mode='';grid={...defaultGrid};
  if (photo) URL.revokeObjectURL(photo.url);
  photo=null;
  selectingDay=false;
}
function lib(file,global) {
  if (!libs.has(file)) libs.set(file,new Promise((resolve,reject)=>{
    const script = document.createElement('script');
    script.src='./vendor/'+file;
    script.onload=()=>window[global]?resolve(window[global]):reject(Error('가져오기 구성 요소를 읽지 못했습니다.'));
    script.onerror=()=>reject(Error('가져오기 구성 요소를 불러오지 못했습니다.'));
    document.head.append(script);
  }).catch(error=>{libs.delete(file);throw error;}));
  return libs.get(file);
}
function begin(state,month) {
  if (!draft) draft={month,rows:state.months[month]?structuredClone(state.months[month]):[core.blankRow(month)],source:''};
}
function cellClass(code,state) {
  const type=core.typeOf(code,state.aliases);
  return type?'t-'+type:code.trim()?'unknown':'';
}
function gridTable(rows,month,state,editing) {
  const days=core.daysIn(month);
  return '<div class="scroll" tabindex="0" aria-label="근무표 가로로 스크롤"><table><thead><tr><th scope="col">이름</th>'+
    Array.from({length:days},(_,i)=>'<th scope="col">'+(i+1)+'일</th>').join('')+(editing?'<th scope="col">행 관리</th>':'')+'</tr></thead><tbody>'+
    rows.map((r,i)=>'<tr><th scope="row">'+(editing?'<input data-row="'+i+'" data-col="-1" maxlength="100" aria-label="'+(i+1)+'행 이름" value="'+esc(r.name)+'">':esc(r.name))+'</th>'+
      r.shifts.map((v,j)=>'<td class="'+cellClass(v,state)+'">'+(editing?'<input data-row="'+i+'" data-col="'+j+'" maxlength="40" aria-label="'+esc((r.name||((i+1)+'행'))+' '+(j+1)+'일')+'" value="'+esc(core.norm(v)==='VA'?'Va':v)+'">':esc(core.norm(v)==='VA'?'Va':v))+'</td>').join('')+
      (editing?'<td><button data-act="remove-row" data-value="'+i+'" aria-label="'+(i+1)+'행 삭제">삭제</button></td>':'')+'</tr>').join('')+'</tbody></table></div>';
}
export function renderRoster(state,month) {
  const rows=state.months[month];
  return '<h1>월별 근무표</h1><section class="card"><div class="bar"><h2>'+esc(core.monthLabel(month))+'</h2><input type="month" aria-label="근무표 월" data-field="roster-month" '+(busy?'disabled':'')+' value="'+month+'"></div>'+
    (draft?'<p class="muted">'+(draft.source?'가져오기 검토 · 이름과 날짜별 칸을 원본과 대조하세요. 주황색은 미분류 코드입니다.':'위에서 아래 순서로 직원 행을 편집하세요.')+'</p>'+
      (draft.source==='사진'?'<label class="row"><input type="checkbox" id="reviewed">사진과 이름, 날짜별 근무 코드를 대조했습니다.</label>':'')+
      gridTable(draft.rows,month,state,true)+'<div class="row section"><button data-act="add-row">직원 행 추가</button><button class="primary" data-act="save-roster">이 월에 저장</button><button data-act="cancel-roster">편집 취소</button></div>':
      (rows?gridTable(rows,month,state,false):'<p class="muted">이 달에 등록된 근무표가 없습니다.</p>')+
      '<div class="row section"><button class="primary" data-act="edit-roster">'+(rows?'셀 편집':'직접 작성')+'</button>'+(rows?'<button class="danger" data-act="delete-roster">이 월 삭제</button>':'')+'</div>')+'</section>';
}
export function rosterInput(input,state) {
  if (!draft || input.dataset.row===undefined) return;
  const row=draft.rows[Number(input.dataset.row)];
  const col=Number(input.dataset.col);
  if (col<0) row.name=input.value;
  else {row.shifts[col]=input.value;input.parentElement.className=cellClass(input.value,state);}
}
export async function rosterAction(act,button,{state,month,save,render,toast}) {
  if (busy && ['edit-roster','save-roster','cancel-roster','delete-roster'].includes(act)) throw Error('가져오기가 끝난 후 다시 시도하세요.');
  switch(act) {
    case 'edit-roster': begin(state,month);break;
    case 'add-row': draft.rows.push(core.blankRow(month));break;
    case 'remove-row': draft.rows.splice(Number(button.dataset.value),1);break;
    case 'cancel-roster':
      if (!confirm('저장하지 않은 변경을 취소할까요?')) return true;
      draft=null;break;
    case 'save-roster': {
      if (draft.source==='사진' && !document.querySelector('#reviewed').checked) throw Error('사진과 결과를 대조한 뒤 확인란에 체크하세요.');
      const rows=core.validateRows(draft.rows,month);
      if (draft.source && state.months[month] && !confirm('기존 월 근무표를 검토한 결과로 교체할까요?')) return true;
      save({...state,months:{...state.months,[month]:rows}});
      discardDraft();toast('근무표를 저장했습니다.');break;
    }
    case 'delete-roster': {
      if (!confirm('이 월 근무표를 삭제할까요?')) return true;
      const months={...state.months};delete months[month];
      save({...state,months});discardDraft();toast('월 근무표를 삭제했습니다.');break;
    }
    default:return false;
  }
  render();return true;
}
const field = (label,id,value,min,max,step=1) => '<label class="field">'+label+'<input type="number" data-import="'+id+'" value="'+value+'" min="'+min+'" max="'+max+'" step="'+step+'" required></label>';
function excelFields() {
  if (!workbook) return '';
  const preview=matrix.slice(0,8).map((row,i)=>'<tr><th>'+String(i+1)+'</th>'+Array.from({length:Math.min(33,Math.max(3,row.length))},(_,j)=>'<td>'+esc(row[j])+'</td>').join('')+'</tr>').join('');
  return '<div class="section"><h3>시트 미리보기 · 처음 8행</h3><div class="scroll" tabindex="0"><table><tbody>'+preview+'</tbody></table></div></div><div class="fields section">'+
    '<label class="field">시트<select data-import="sheet">'+workbook.SheetNames.map(n=>'<option '+(n===worksheet?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label>'+
    field('날짜 머리글 행','header',mapping.header,0,matrix.length)+field('이름 열','name',mapping.name,1,1000)+
    field('1일 열','first',mapping.first,1,1000)+field('마지막 직원 행','last',mapping.last,1,matrix.length)+
    '<button data-act="excel-draft">검토 표 만들기</button></div><small>행·열 번호는 1부터 셉니다. 머리글 없이 첫 행부터 직원이면 0을 입력하세요.</small>';
}
function gridOverlay() {
  const {left,nameEnd,right,top,bottom,rows}=grid;
  if (!(left<nameEnd&&nameEnd<right&&top<bottom&&rows>0&&rows<=150)) return '';
  let lines='';
  for(let r=1;r<rows;r++) {
    const y=top+(bottom-top)*r/rows;
    lines+='<path d="M '+left+' '+y+' H '+right+'"/>';
  }
  const days=core.daysIn(photo.month);
  for(let d=0;d<days;d++) {
    const x=nameEnd+(right-nameEnd)*d/days;
    lines+='<path d="M '+x+' '+top+' V '+bottom+'"/>';
  }
  return '<g fill="none" stroke="#06745e" stroke-width=".35"><rect x="'+left+'" y="'+top+'" width="'+(right-left)+'" height="'+(bottom-top)+'"/>'+lines+'</g>';
}
export function bindPhotoSelection() {
  const surface=document.querySelector('#photo-selection');
  if (!surface || busy) return;
  const overlay=surface.querySelector('svg');
  const hint=document.querySelector('#photo-selection-hint');
  let start=null;
  let before=null;
  const point=event=>{
    const bounds=surface.getBoundingClientRect();
    const pct=value=>Math.round(Math.max(0,Math.min(100,value))*10)/10;
    return {x:pct((event.clientX-bounds.left)/bounds.width*100),
      y:pct((event.clientY-bounds.top)/bounds.height*100)};
  };
  function show() {
    overlay.innerHTML=gridOverlay();
    for (const [id] of gridFields) {
      const input=document.querySelector('[data-import="'+id+'"]');
      if (input) input.value=grid[id];
    }
    hint.textContent=selectingDay
      ? '표 안에서 1일 칸의 왼쪽 선을 한 번 누르세요.'
      : '첫 직원 행부터 마지막 직원 행까지, 이름부터 마지막 날짜 칸까지 드래그하세요.';
  }
  function draw(end) {
    grid.left=Math.min(start.x,end.x);
    grid.right=Math.max(start.x,end.x);
    grid.top=Math.min(start.y,end.y);
    grid.bottom=Math.max(start.y,end.y);
    grid.nameEnd=Math.round((grid.left+(grid.right-grid.left)*0.15)*10)/10;
    show();
  }
  surface.addEventListener('pointerdown',event=>{
    if (!event.isPrimary || event.button!==0) return;
    event.preventDefault();
    before={...grid};
    start=point(event);
    surface.setPointerCapture(event.pointerId);
  });
  surface.addEventListener('pointermove',event=>{
    if (!event.isPrimary || !start) return;
    const end=point(event);
    if (Math.abs(start.x-end.x)>2 && Math.abs(start.y-end.y)>2) draw(end);
  });
  surface.addEventListener('pointerup',event=>{
    if (!event.isPrimary || !start) return;
    const end=point(event);
    if (Math.abs(start.x-end.x)>2 && Math.abs(start.y-end.y)>2) {
      draw(end);
      selectingDay=true;
    } else {
      grid=before;
      if (end.x>grid.left && end.x<grid.right && end.y>=grid.top && end.y<=grid.bottom) {
        grid.nameEnd=end.x;
        selectingDay=false;
      }
    }
    start=null;
    show();
    for (const button of document.querySelectorAll('[data-act="photo-ocr"],[data-act="photo-remap"]')) {
      button.disabled=selectingDay;
    }
  });
  surface.addEventListener('pointercancel',()=>{
    if (!start) return;
    grid=before;
    start=null;
    show();
  });
}
export function renderImport(month) {
  return '<section class="card"><h2>근무표 가져오기</h2><div class="row"><button data-act="mode-excel" aria-pressed="'+(mode==='excel')+'">엑셀</button><button data-act="mode-photo" aria-pressed="'+(mode==='photo')+'">사진 OCR</button></div>'+
    (mode==='excel'?'<div class="section"><label class="field">엑셀 파일<input id="excel-file" class="file-btn" type="file" accept=".xlsx,.xls,.csv" '+(busy?'disabled':'')+'></label><button data-act="excel-read" '+(busy?'disabled':'')+'>파일 읽기</button>'+excelFields()+'</div>':'')+
    (mode==='photo'?'<div class="section"><p class="muted">정면에서 찍은 표를 사용하세요. 이름 열과 날짜 열 사이에 다른 열이 없도록 사진을 준비하세요.</p><label class="field">근무표 사진<input id="photo-file" class="file-btn" type="file" accept="image/*"></label><button data-act="photo-read" '+(busy?'disabled':'')+'>사진 열기</button></div>':'')+
    (mode==='photo'&&photo?'<div class="section"><h3>원본 · '+esc(core.monthLabel(month))+'</h3><div class="preview" id="photo-selection"><img draggable="false" src="'+esc(photo.url)+'" alt="검토할 원본 근무표"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" id="grid-overlay">'+gridOverlay()+'</svg></div><p class="muted" id="photo-selection-hint" role="status">'+(selectingDay?'표 안에서 1일 칸의 왼쪽 선을 한 번 누르세요.':'첫 직원 행부터 마지막 직원 행까지, 이름부터 마지막 날짜 칸까지 드래그하세요.')+'</p><details><summary>격자 숫자 직접 조정</summary><div class="fields section">'+gridFields.filter(([id])=>id!=='rows').map(([id,label])=>field(label,id,grid[id],0,100,0.1)).join('')+'</div></details><div class="fields section">'+field('직원 수','rows',grid.rows,1,150)+'<button class="primary" data-act="photo-ocr" '+((busy||selectingDay)?'disabled':'')+'>기기에서 인식</button>'+(photo.words?'<button data-act="photo-remap" '+(busy?'disabled':'')+'>격자 다시 적용</button>':'')+'</div></div>':'')+
    '<p class="muted" id="import-progress" role="status">'+esc(progress)+'</p></section>';
}
function mapSheet(name,month) {
  worksheet=name;
  matrix=window.XLSX.utils.sheet_to_json(workbook.Sheets[name],{header:1,defval:'',raw:false,blankrows:true});
  if (!matrix.length) throw Error('시트에 읽을 내용이 없습니다.');
  mapping={...core.detectLayout(matrix,month),last:matrix.length};
}
export function importInput(input) {
  const name=input.dataset.import;
  if (gridFields.some(([id])=>id===name)) {
    grid[name]=input.valueAsNumber;
    if (name==='nameEnd' && grid.nameEnd>grid.left && grid.nameEnd<grid.right) {
      selectingDay=false;
      document.querySelector('[data-act=photo-ocr]').disabled=busy;
      document.querySelector('#photo-selection-hint').textContent='초록 격자가 표와 맞는지 확인하세요.';
    }
    document.querySelector('#grid-overlay').innerHTML=gridOverlay();
  }
  if (mapping && ['header','name','first','last'].includes(name)) mapping[name]=input.valueAsNumber;
  if (name==='sheet') document.querySelector('[data-act="excel-draft"]').textContent='선택한 시트 적용';
}
function setProgress(value) {
  progress=value;
  const node=document.querySelector('#import-progress');
  if(node) node.textContent=value;
}
function canReplace() {
  return !draft || confirm('현재 편집 중인 내용을 가져오기 결과로 교체할까요?');
}
function focusReview() {
  document.querySelector('.scroll')?.scrollIntoView({block:'start',behavior:'smooth'});
}
export async function importAction(act,button,{month,render,toast}) {
  if (!act?.match(/^(mode-|excel-|photo-)/)) return false;
  if (busy) throw Error('현재 가져오기가 진행 중입니다.');
  switch(act) {
    case 'mode-excel': mode='excel';break;
    case 'mode-photo': mode='photo';break;
    case 'excel-read': {
      const file=document.querySelector('#excel-file').files[0];
      if(!file) throw Error('엑셀 파일을 선택하세요.');
      busy=true;progress='엑셀 파일을 읽는 중…';render();
      try {
        const xlsx=await lib('xlsx.min.js','XLSX');
        const result=xlsx.read(await file.arrayBuffer(),{type:'array',sheetRows:1001});
        if (!result.SheetNames.length) throw Error('워크시트를 찾지 못했습니다.');
        workbook=result;
        mapSheet(result.SheetNames[0],month);
        progress='날짜 머리글 행과 이름·1일 열 번호를 확인하세요.';
      } catch (error) {workbook=null;matrix=null;progress='';throw error;}
      finally {busy=false;render();}
      return true;
    }
    case 'excel-draft': {
      const selected=document.querySelector('[data-import="sheet"]').value;
      if (selected!==worksheet) {mapSheet(selected,month);break;}
      const {header,name,first,last}=mapping;
      if (![header,name,first,last].every(Number.isInteger)||header<0||name<1||first<1||name>=first||last<=header||last>matrix.length) throw Error('날짜 머리글, 이름 열, 마지막 직원 행을 확인하세요.');
      const rows=core.fromMatrix(matrix,month,header-1,name-1,first-1,last);
      if (!rows.length) throw Error('선택한 범위에 직원 행이 없습니다.');
      if (!canReplace()) return true;
      draft={month,source:'엑셀',rows};render();focusReview();return true;
    }
    case 'photo-read': {
      const file=document.querySelector('#photo-file').files[0];
      if (!file) throw Error('사진 파일을 선택하세요.');
      const url=URL.createObjectURL(file);
      const image=new Image();
      image.src=url;
      const request=++photoRequest;
      try {await image.decode();}
      catch {URL.revokeObjectURL(url);throw Error('사진을 읽지 못했습니다. PNG, JPEG 또는 WebP 사진을 사용하세요.');}
      if (request!==photoRequest) {URL.revokeObjectURL(url);return true;}
      if(photo) URL.revokeObjectURL(photo.url);
      photo={file,url,width:image.naturalWidth,height:image.naturalHeight,month};
      grid={...defaultGrid};selectingDay=false;progress='';break;
    }
    case 'photo-ocr':
    case 'photo-remap': {
      if (!photo || !canReplace()) return true;
      if (selectingDay) throw Error('사진 위에서 1일 칸의 왼쪽 선을 눌러 주세요.');
      const inputPhoto=photo;
      core.fromOCR([],photo.width,photo.height,month,grid);
      const inputGrid={...grid};
      if (act==='photo-ocr') {
        busy=true;progress='사진 인식 준비 중…';render();
        let worker;
        try {
          const api=await lib('tesseract.min.js','Tesseract');
          const asset=name=>new URL('./vendor/'+name,location.href).href;
          worker=await api.createWorker(['kor','eng'],1,{
            workerPath:asset('worker.min.js'),workerBlobURL:false,
            corePath:asset('tesseract-core-lstm.wasm.js'),langPath:asset('').replace(/\/$/,''),
            logger:message=>{if(message.status==='recognizing text') setProgress('사진 인식 '+Math.round(message.progress*100)+'%');}
          });
          await worker.setParameters({tessedit_pageseg_mode:'11'});
          const data=(await worker.recognize(inputPhoto.file,{}, {blocks:true})).data;
          inputPhoto.words=(data.blocks ?? []).flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words)));
        } catch(error) {progress='';throw error;}
        finally {if(worker) await worker.terminate().catch(()=>{});busy=false;render();}
      }
      if (inputPhoto!==photo) return true;
      draft={month,source:'사진',rows:core.fromOCR(photo.words,photo.width,photo.height,month,inputGrid)};
      setProgress(photo.words.length?'인식 결과를 원본과 대조하세요.':'텍스트를 찾지 못했습니다. 사진을 다시 선택하거나 검토 표에 직접 입력하세요.');
      render();focusReview();toast('사진 검토 표를 열었습니다.');return true;
    }
    default:return false;
  }
  render();return true;
}


