import * as core from './core.mjs';
import {renderRoster, rosterAction, rosterInput, discardDraft, hasDraft, renderImport, importAction, importInput, bindPhotoSelection} from './roster.mjs';

const main = document.querySelector('#main');
const toastNode = document.querySelector('#toast');
const cacheKey = 'nurse-shift:'+new URL('.',location.href).pathname;
const empty = () => ({version:1,me:'',aliases:{},months:{}});
let state = empty();
let storageProblem = '';
try {
  const saved = localStorage.getItem(cacheKey);
  if (saved) state = core.readBackup(JSON.parse(saved));
} catch {
  storageProblem = '저장된 데이터를 읽을 수 없습니다. 변경 내용을 저장하기 전에 JSON 백업을 확인하세요.';
}
let page = 'home';
let selected = core.iso(new Date());
let month = core.monthOf(selected);
let rosterMonth = month;
let colleague = '';
let query = '';
let toastTimer;
let installEvent;
const labels = {D:'DAY',E:'EVENING',N:'NIGHT',DE:'DAY + EVENING',OFF:'OFF',Va:'VACATION'};
export const esc = value => String(value ?? '').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const chip = (raw,type) => '<span class="badge '+(type?'t-'+type:'')+'">'+esc(type==='Va' && core.norm(raw)==='VA'?'Va':raw || '—')+'</span>';
const names = () => [...new Set(Object.values(state.months).flatMap(rows=>rows.map(row=>row.name)))];

function toast(message) {
  toastNode.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>toastNode.textContent='',5500);
}
function save(next) {
  localStorage.setItem(cacheKey,JSON.stringify(next));
  state = next;
  storageProblem = '';
}
function handover(g) {
  if(g.role!=='다음 근무조') return '';
  const h=core.chargeHandover(state,g.date,g.group);
  if(!h) return '';
  const label=h.last?(h.elapsed===1?'직전 근무 · 추가 인계 없음':h.days+'일치 인계'):'인계 일수 확인 불가';
  const last=h.last?'마지막 근무 '+h.last.date.slice(5).replace('-','/')+' ('+h.last.group+')':'이전 근무표 또는 근무 코드 확인 필요';
  return '<div class="handover"><div><strong>차지 '+esc(h.name)+'</strong><small>'+esc(last)+'</small></div><strong class="handover-count '+(h.days>=3?'handover-high':h.days===2?'handover-mid':'')+'">'+esc(label)+'</strong></div>';
}
function groups(plan) {
  if (!plan.groups.length) return '';
  return '<div class="groups section">'+plan.groups.map(g=>'<article class="card group t-'+g.group+'"><div class="muted group-date">'+esc(g.role)+' · '+esc(core.dateLabel(g.date))+'</div><h3>'+chip(g.group,g.group)+' '+labels[g.group]+'</h3><div class="chips">'+(g.loaded?(g.names.length?g.names.map(n=>'<span class="person">'+esc(n)+'</span>').join(''):'<small>배정된 직원 없음</small>'):'<small>이 달 근무표가 없습니다.</small>')+'</div>'+handover(g)+'</article>').join('')+'</div>';
}
function shiftPanel(date, heading) {
  const plan = core.shiftPlan(state,date);
  let status = labels[plan.type] || plan.raw || '배정 정보 없음';
  let hint = state.me;
  if (!state.months[core.monthOf(date)]) { status='등록된 근무표 없음'; hint='근무표를 등록하면 내 일정을 확인할 수 있습니다.'; }
  else if (!state.me) { status='내 이름을 선택하세요'; hint='설정에서 근무표에 있는 이름을 선택하세요.'; }
  else if (plan.raw && !plan.type) hint+=' · 설정에서 근무 코드를 분류할 수 있습니다.';
  return '<section class="card hero '+(plan.type?'t-'+plan.type:'')+'"><small>'+heading+'</small><strong>'+esc(status)+'</strong><div>'+esc(hint)+'</div><div class="row">'+(!state.months[core.monthOf(date)]?'<a class="button" href="#roster">근무표 등록</a>':'')+(!state.me&&names().length?'<a class="button" href="#settings">내 이름 선택</a>':'')+'</div></section>'+groups(plan);
}
function home() {
  const today = core.iso(new Date());
  return '<h1>오늘</h1><p class="muted">'+esc(core.dateLabel(today))+'</p>'+shiftPanel(today,'오늘 내 근무');
}
function monthField(value,field) {
  return '<input type="month" aria-label="조회할 월" data-field="'+field+'" value="'+value+'">';
}
function calendar() {
  const first = core.fromISO(month+'-01').getDay();
  const today = core.iso(new Date());
  const stats = {};
  const buttons = Array.from({length:core.daysIn(month)},(_,i)=>{
    const date = core.dateAt(month,i+1);
    const raw = core.rawOn(state,date,state.me);
    const type = core.typeOf(raw,state.aliases);
    if (raw) stats[type || '미분류'] = (stats[type || '미분류'] ?? 0)+1;
    return '<button class="day '+(type?'t-'+type:'')+'" data-act="day" data-value="'+date+'" aria-label="'+esc(core.dateLabel(date)+' '+raw)+'" aria-pressed="'+(date===selected)+'" '+(date===today?'aria-current="date"':'')+'>'+String(i+1)+'<span>'+esc(core.norm(raw)==='VA'?'Va':raw)+'</span></button>';
  }).join('');
  return '<h1>근무 달력</h1><section class="card"><div class="bar"><h2>'+esc(core.monthLabel(month))+'</h2><div class="row">'+monthField(month,'month')+'<button data-act="today">오늘</button></div></div><div class="grid section">'+['일','월','화','수','목','금','토'].map(d=>'<div class="weekday">'+d+'</div>').join('')+'<div></div>'.repeat(first)+buttons+'</div></section><h2 class="section">'+esc(core.dateLabel(selected))+'</h2>'+shiftPanel(selected,'선택한 날 내 근무')+'<section class="card"><h2>이번 달 근무 횟수</h2><div class="chips">'+[...core.TYPES,'미분류'].map(t=>chip(t+' '+(stats[t]??0)+'회',t==='미분류'?'':t)).join('')+'</div></section>';
}
function peopleList() {
  const rows = state.months[month] ?? [];
  return rows.filter(r=>r.name!==state.me && r.name.toLowerCase().includes(query.trim().toLowerCase()))
    .map(r=>'<button aria-pressed="'+(colleague===r.name)+'" class="'+(colleague===r.name?'primary':'')+'" data-act="colleague" data-value="'+esc(r.name)+'">'+esc(r.name)+'</button>').join('') || '<small>이 월에 검색 결과가 없습니다.</small>';
}
function people() {
  const hits = core.overlaps(state,month,colleague);
  return '<h1>동료 검색</h1><section class="card"><div class="fields"><label class="field">조회 월'+monthField(month,'month')+'</label><label class="field">동료 이름<input type="search" data-field="query" value="'+esc(query)+'" placeholder="이름 검색"></label></div><div class="chips section" id="people-list">'+peopleList()+'</div></section>'+
    (colleague?'<section class="card"><h2>'+esc(colleague)+' · 함께 근무 '+hits.length+'일</h2><div class="chips">'+['D','E','N'].map(g=>chip(g+' '+hits.filter(h=>h.groups.includes(g)).length+'회',g)).join('')+'</div><div class="results section">'+(hits.map(h=>'<div class="row"><strong>'+esc(core.dateLabel(h.date))+'</strong>'+h.groups.map(g=>chip(g,g)).join('')+'</div>').join('') || '<small>겹치는 근무가 없습니다.</small>')+'</div></section>':'')+(!state.me?'<p><a href="#settings">내 이름</a>을 선택하면 겹치는 일정을 확인할 수 있습니다.</p>':'');
}
function settings() {
  const allUnknown = [...new Set(Object.values(state.months).flatMap(rows=>rows.flatMap(r=>r.shifts.map(core.norm))))]
    .filter(code=>code&&!core.typeOf(code,state.aliases));
  return '<h1>설정</h1><section class="card"><h2>내 이름</h2><select data-field="me" aria-label="내 이름"><option value="">이름 선택</option>'+[...new Set([...names(),...(state.me?[state.me]:[])])].map(n=>'<option '+(n===state.me?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select></section>'+
    '<section class="card"><h2>근무 코드</h2><p class="muted">기본 코드 '+core.TYPES.join(' · ')+'</p>'+
    (allUnknown.length?'<p>미분류 코드 '+allUnknown.map(v=>chip(v,'')).join(' ')+'</p>':'')+
    '<form id="alias-form" class="fields"><label class="field">추가 코드<input name="code" maxlength="40" required placeholder="예시 S"></label><label class="field">근무 유형<select name="type">'+core.TYPES.map(t=>'<option>'+t+'</option>').join('')+'</select></label><button class="primary">저장</button></form>'+
    '<div class="results section">'+Object.entries(state.aliases).map(([v,t])=>'<div class="bar"><div>'+esc(v)+' → '+chip(t,t)+'</div><button data-act="remove-alias" data-value="'+esc(v)+'">삭제</button></div>').join('')+'</div></section>'+
    '<section class="card"><h2>백업 및 복원</h2><p class="muted">근무표와 내 이름, 코드 설정은 이 브라우저에 저장됩니다. 백업 파일에는 직원 이름이 포함됩니다.</p><button data-act="backup">JSON 내려받기</button><label class="field section">JSON으로 복원<input class="file-btn" type="file" accept=".json,application/json" data-field="restore"></label></section>'+
    '<section class="card"><h2>홈 화면 설치</h2><p>아이폰 Safari에서 공유 → 홈 화면에 추가를 선택하세요. 안드로이드 Chrome에서는 메뉴 → 앱 설치 또는 홈 화면에 추가를 선택하세요.</p><small id="offline-state"></small></section>';
}
function render() {
  const next = location.hash.slice(1);
  page = ['home','calendar','people','roster','settings'].includes(next)?next:'home';
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash==='#'+page) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  main.innerHTML = (storageProblem?'<p class="card" role="alert">'+esc(storageProblem)+'</p>':'')+
    ({home,calendar,people,settings,roster:()=>renderRoster(state,rosterMonth)+renderImport(rosterMonth)}[page])();
  bindPhotoSelection();
  showOffline();
}
function showOffline() {
  const node = document.querySelector('#offline-state');
  if (node) node.textContent = navigator.serviceWorker?.controller?'오프라인 사용 준비 완료':'첫 접속 후 오프라인 파일이 저장되면 새로 열어 확인하세요.';
}
function context() {return {state,month:rosterMonth,save,render,toast};}
function download(content,filename) {
  const url = URL.createObjectURL(new Blob([content],{type:'application/json'}));
  const link = document.createElement('a');
  link.href=url; link.download=filename; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
main.addEventListener('click',async event=>{
  const button = event.target.closest('[data-act]');
  if (!button) return;
  const {act,value} = button.dataset;
  try {
    if (await rosterAction(act,button,context()) || await importAction(act,button,context())) return;
    switch(act) {
      case 'day': selected=value; break;
      case 'today': selected=core.iso(new Date());month=core.monthOf(selected);break;
      case 'colleague': colleague=value;break;
      case 'backup': download(JSON.stringify(state,null,2),'nurse-shift-'+core.iso(new Date())+'.json');return;
      case 'remove-alias': {
        const aliases = {...state.aliases};
        delete aliases[value]; save({...state,aliases}); break;
      }
      default:return;
    }
    render();
  } catch(error) {toast(error.message);}
});
main.addEventListener('input',event=>{
  const input = event.target;
  if (input.dataset.field==='query') {
    query=input.value;
    document.querySelector('#people-list').innerHTML=peopleList();
  }
  rosterInput(input,state);
  importInput(input);
});
main.addEventListener('change',async event=>{
  const input = event.target;
  const {field} = input.dataset;
  try {
    if (field==='roster-month' && core.validMonth(input.value)) {
      if (hasDraft() && !confirm('저장하지 않은 근무표 변경을 취소하고 월을 바꿀까요?')) {input.value=rosterMonth;return;}
      discardDraft();rosterMonth=input.value;
    } else if (field==='month' && core.validMonth(input.value)) {
      month=input.value;selected=core.dateAt(month,1);colleague='';
    } else if (field==='me') save({...state,me:input.value});
    else if (field==='restore' && input.files[0]) {
      const restored = core.readBackup(JSON.parse(await input.files[0].text()));
      if (!confirm('현재 근무표와 설정을 백업 파일의 내용으로 교체할까요?')) {input.value='';return;}
      save(restored);discardDraft();toast('백업을 복원했습니다.');
    } else return;
    render();
  } catch(error) {input.value='';toast(error.message);}
});
main.addEventListener('submit',event=>{
  if (event.target.id!=='alias-form') return;
  event.preventDefault();
  const data=new FormData(event.target);
  const code=core.norm(data.get('code'));
  if (!code || Object.hasOwn(core.BUILTIN,code)) {toast('기본 코드와 다른 이름을 입력하세요.');return;}
  try {save({...state,aliases:{...state.aliases,[code]:data.get('type')}});render();}
  catch(error){toast(error.message);}
});
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0);});
window.addEventListener('beforeunload',event=>{if(hasDraft()){event.preventDefault();event.returnValue='';}});
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();installEvent=event;document.querySelector('#install').hidden=false;
});
document.querySelector('#install').addEventListener('click',async()=>{
  if (!installEvent) return;
  await installEvent.prompt();installEvent=null;document.querySelector('#install').hidden=true;
});
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(()=>{});
  let refreshing=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!refreshing){refreshing=true;location.reload();}});
}
let lastDate = core.iso(new Date());
setInterval(()=>{
  const date=core.iso(new Date());
  if(date!==lastDate){lastDate=date;if(page==='home'||page==='calendar') render();}
},30000);
render();

