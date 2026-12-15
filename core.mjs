export const BUILTIN = Object.freeze({D:'D', E:'E', N:'N', DE:'DE', OFF:'OFF', VA:'Va'});
export const TYPES = ['D','E','N','DE','OFF','Va'];
export const norm = value => String(value ?? '').trim().toUpperCase();
export const clean = value => String(value ?? '').trim();
export const typeOf = (value, aliases = {}) => {
  const code = norm(value);
  return Object.hasOwn(BUILTIN, code) ? BUILTIN[code] :
    Object.hasOwn(aliases, code) ? aliases[code] : '';
};
const pad = n => String(n).padStart(2,'0');
export const iso = d => [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
export const fromISO = s => new Date(s+'T12:00:00');
export const shiftDate = (s,n) => {
  const d = fromISO(s);
  d.setDate(d.getDate()+n);
  return iso(d);
};
export const validMonth = s => typeof s === 'string' && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(s);
export const daysIn = m => {
  const [y,n] = m.split('-').map(Number);
  return new Date(y,n,0).getDate();
};
export const monthOf = date => date.slice(0,7);
export const dateAt = (month, day) => month+'-'+pad(day);
export const dateLabel = s => new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'long'}).format(fromISO(s));
export const monthLabel = m => new Intl.DateTimeFormat('ko-KR',{year:'numeric',month:'long'}).format(fromISO(m+'-01'));
export const rawOn = (state, date, name) => state.months[monthOf(date)]
  ?.find(row => row.name === name)?.shifts[Number(date.slice(-2))-1] ?? '';
const matches = (type, group) => type === group || (type === 'DE' && ['D','E'].includes(group));
export function groupOn(state, date, group) {
  const rows = state.months[monthOf(date)];
  return {date, group, loaded: Boolean(rows), names: (rows ?? []).flatMap(row => {
    const type = typeOf(row.shifts[Number(date.slice(-2))-1],state.aliases);
    return matches(type,group) ? [row.name+(type==='DE'?'(DE)':'')] : [];
  })};
}
export function shiftPlan(state, date, name = state.me) {
  const raw = rawOn(state,date,name);
  const type = typeOf(raw,state.aliases);
  const layouts = {
    D:[[-1,'N'],[0,'D'],[0,'E']],
    E:[[0,'D'],[0,'E'],[0,'N']],
    N:[[0,'E'],[0,'N'],[1,'D']],
    DE:[[-1,'N'],[0,'D'],[0,'E'],[0,'N']]
  };
  return {raw,type,groups:(layouts[type] ?? []).map(([offset,group],i,list) => ({
    ...groupOn(state,shiftDate(date,offset),group),
    role:i===0?'이전 근무조':i===list.length-1?'다음 근무조':'같은 근무조'
  }))};
}
export function overlaps(state, month, colleague) {
  return Array.from({length:daysIn(month)},(_,i) => {
    const date = dateAt(month,i+1);
    const mine = typeOf(rawOn(state,date,state.me),state.aliases);
    const theirs = typeOf(rawOn(state,date,colleague),state.aliases);
    return {date,mine,theirs,groups:['D','E','N'].filter(g => matches(mine,g)&&matches(theirs,g))};
  }).filter(row => row.groups.length);
}
export function validateRows(rows, month) {
  if (!validMonth(month) || !Array.isArray(rows) || !rows.length) throw Error('월과 직원 행을 확인하세요.');
  const seen = new Set();
  return rows.map(row => {
    if (typeof row?.name !== 'string' || !row.name.trim() || row.name.length > 100 ||
        !Array.isArray(row.shifts) || row.shifts.length !== daysIn(month) ||
        row.shifts.some(code => typeof code !== 'string' || code.length > 40)) throw Error('이름과 날짜별 근무 칸을 확인하세요.');
    const name = clean(row.name);
    if (seen.has(name)) throw Error('중복 이름: '+name+' (동명이인은 구분자를 붙여 주세요.)');
    seen.add(name);
    return {name, shifts:row.shifts.map(clean)};
  });
}
export function readBackup(value) {
  if (value?.version !== 1 || typeof value.me !== 'string' ||
      !value.months || Array.isArray(value.months) || typeof value.months !== 'object' ||
      !value.aliases || Array.isArray(value.aliases) || typeof value.aliases !== 'object') throw Error('Nurse Shift 백업 형식이 아닙니다.');
  const months = Object.fromEntries(Object.entries(value.months).map(([month,rows]) => [month,validateRows(rows,month)]));
  const aliases = Object.fromEntries(Object.entries(value.aliases).map(([code,type]) => {
    if (!code || code.length>40 || code!==norm(code) || Object.hasOwn(BUILTIN,code) || !TYPES.includes(type))
      throw Error('백업의 근무 코드 설정이 올바르지 않습니다.');
    return [code,type];
  }));
  return {version:1, months, aliases, me:clean(value.me)};
}
export function fromMatrix(matrix, month, headerIndex, nameCol, firstDayCol, lastRow = matrix.length) {
  return matrix.slice(headerIndex+1,lastRow).flatMap(row => {
    if (!row?.some(value => clean(value))) return [];
    return [{name:clean(row[nameCol]),shifts:Array.from({length:daysIn(month)},(_,d)=>clean(row[firstDayCol+d]))}];
  });
}
const dayHeader = value => clean(value).match(/^(\d{1,2})(?:일)?$/)?.[1];
export function detectLayout(matrix, month) {
  const dayCount = daysIn(month);
  for (const [rowIndex,row] of matrix.entries()) {
    const firstDay = row.findIndex((v,i) => i>0 && Array.from({length:dayCount},(_,d)=>Number(dayHeader(row[i+d]))===d+1).every(Boolean));
    if (firstDay>0) {
      const name = row.findIndex((v,i) => i<firstDay && /^(이름|성명|직원명|name)$/i.test(clean(v).replace(/\s/g,'')));
      return {header:rowIndex+1,name:name>=0?name+1:firstDay,first:firstDay+1};
    }
  }
  return {header:1,name:1,first:2};
}
export function fromOCR(words, width, height, month, grid) {
  const {left,right,top,bottom,nameEnd,rows} = grid;
  if (![left,right,top,bottom,nameEnd].every(Number.isFinite) || left<0 || top<0 || right>100 || bottom>100 || nameEnd<=left || right<=nameEnd ||
      bottom<=top || !Number.isInteger(rows) || rows<1 || rows>150) throw Error('격자 범위와 직원 수를 확인하세요.');
  const days = daysIn(month);
  const slots = Array.from({length:rows},()=>Array.from({length:days+1},()=>[]));
  for (const word of words) {
    const {x0,x1,y0,y1} = word.bbox;
    const x = (x0+x1)/2/width*100;
    const y = (y0+y1)/2/height*100;
    if (x<left || x>=right || y<top || y>=bottom) continue;
    const row = Math.floor((y-top)/(bottom-top)*rows);
    const col = x<nameEnd ? 0 : 1+Math.floor((x-nameEnd)/(right-nameEnd)*days);
    slots[row][col].push(word);
  }
  return slots.map(cells => {
    const [name,...shifts] = cells.map(cell=>cell.sort((a,b)=>a.bbox.x0-b.bbox.x0).map(w=>clean(w.text)).join(''));
    return {name,shifts};
  });
}
export const blankRow = month => ({name:'',shifts:Array(daysIn(month)).fill('')});


// Charge selection follows roster order; the head nurse is excluded from D.
export function chargeHandover(state,date,group) {
  const rows=state.months[monthOf(date)];
  const idx=Number(date.slice(-2))-1;
  const charge=rows?.find(r=>!(group==='D'&&r.name.replace(/\s/g,'')==='박지영')&&matches(typeOf(r.shifts[idx],state.aliases),group));
  if(!charge) return null;
  const order=['D','E','N'];
  let day=date, slot=order.indexOf(group)-1, elapsed=1;
  while(true){
    if(slot<0){day=shiftDate(day,-1);slot=2;}
    const previous=state.months[monthOf(day)]?.find(r=>r.name===charge.name);
    if(!previous) return {name:charge.name,last:null};
    const raw=previous.shifts[Number(day.slice(-2))-1];
    const type=typeOf(raw,state.aliases);
    if(!type) return {name:charge.name,last:null};
    if(matches(type,order[slot])) return {name:charge.name,last:{date:day,group:order[slot],type},days:Math.ceil(elapsed/3),elapsed};
    slot--;elapsed++;
  }
}
