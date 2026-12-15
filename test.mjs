import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as c from './core.mjs';

const row=(month,name,codes)=>({name,shifts:Array.from({length:c.daysIn(month)},(_,d)=>codes[d+1]??'')});
const state={version:1,me:'가상 A', aliases:{DAY:'D'},months:{
  '2026-12':[row('2026-12','가상 Z',{30:'N',31:'DE'}),row('2026-12','가상 A',{30:'E',31:'DAY'}),row('2026-12','가상 C',{31:'N'})],
  '2027-01':[row('2027-01','가상 Z',{1:'N'}),row('2027-01','가상 A',{1:'DE',2:'Va',3:'T'}),row('2027-01','가상 C',{1:'D'})]
}};
test('all shift plans, DE membership and source order',()=>{
  const d=c.shiftPlan(state,'2026-12-31');
  assert.deepEqual(d.groups.map(g=>[g.date,g.group]),[['2026-12-30','N'],['2026-12-31','D'],['2026-12-31','E']]);
  assert.deepEqual(d.groups[1].names,['가상 Z(DE)','가상 A']);
  assert.deepEqual(d.groups[2].names,['가상 Z(DE)']);
  assert.deepEqual(c.shiftPlan(state,'2026-12-30').groups.map(g=>g.group),['D','E','N']);
  assert.deepEqual(c.shiftPlan(state,'2026-12-31','가상 C').groups[2].names,['가상 A(DE)','가상 C']);
  assert.deepEqual(c.shiftPlan(state,'2027-01-01').groups.map(g=>[g.date,g.group]),
    [['2026-12-31','N'],['2027-01-01','D'],['2027-01-01','E'],['2027-01-01','N']]);
  assert.equal(c.shiftPlan(state,'2027-01-02').groups.length,0);
  assert.equal(c.shiftPlan(state,'2027-01-03').raw,'T');
  assert.equal(c.shiftPlan(state,'2027-01-03').type,'');
});
test('month rollover, leap year and distinguishing a missing roster',()=>{
  assert.equal(c.shiftDate('2028-03-01',-1),'2028-02-29');
  assert.equal(c.shiftDate('2026-12-31',1),'2027-01-01');
  assert.equal(c.groupOn(state,'2026-11-30','N').loaded,false);
  assert.equal(c.groupOn(state,'2026-12-01','N').loaded,true);
});
test('overlap includes DE with D and counts a date once',()=>{
  assert.deepEqual(c.overlaps(state,'2026-12','가상 Z').map(x=>x.groups),[['D']]);
  const dual={...state,me:'가상 Z',months:{'2027-01':[row('2027-01','가상 Z',{1:'DE'}),row('2027-01','가상 A',{1:'DE'})]}};
  assert.deepEqual(c.overlaps(dual,'2027-01','가상 A').map(x=>x.groups),[['D','E']]);
});
test('backup validation and exact unknown-code behavior',()=>{
  assert.deepEqual(c.readBackup(JSON.parse(JSON.stringify(state))),state);
  assert.throws(()=>c.readBackup({...state,aliases:{N:'D'}}));
  assert.throws(()=>c.validateRows([state.months['2026-12'][0],state.months['2026-12'][0]],'2026-12'));
  assert.equal(c.typeOf('__PROTO__',{}),'');
  assert.equal(c.typeOf('Va'),'Va');
});
test('Excel layout detects a heading after a title and preserves blank shift cells',()=>{
  const header=['번호','성명',...Array.from({length:31},(_,d)=>d+1+'일')];
  const matrix=[['근무표'],header,[1,'가상 Z','DE','','N'],[2,'가상 A','D'],['합계']];
  assert.deepEqual(c.detectLayout(matrix,'2026-12'),{header:2,name:2,first:3});
  const rows=c.fromMatrix(matrix,'2026-12',1,1,2,4);
  assert.deepEqual(rows.map(r=>r.name),['가상 Z','가상 A']);
  assert.deepEqual(rows[0].shifts.slice(0,4),['DE','','N','']);
});
test('photo geometry keeps empty dates and staff row order',()=>{
  const word=(text,x,y)=>({text,bbox:{x0:x-1,x1:x+1,y0:y-1,y1:y+1}});
  const grid={left:0,nameEnd:10,right:72,top:20,bottom:40,rows:2};
  const words=[word('N',15,25),word('Z',4,25),word('A',4,35),word('D',11,35),word('1',11,10)];
  const rows=c.fromOCR(words,100,100,'2026-12',grid);
  assert.deepEqual(rows.map(r=>r.name),['Z','A']);
  assert.deepEqual(rows[0].shifts.slice(0,4),['','','N','']);
  assert.deepEqual(rows[1].shifts.slice(0,3),['D','','']);
  assert.throws(()=>c.fromOCR([],100,100,'2026-12',{...grid,left:NaN}));
});
test('charge exception, DE, missing history and handover gap',()=>{
 const m='2026-12'; const s={aliases:{},months:{[m]:[row(m,'박지영',{6:'D'}),row(m,'A',{3:'N',4:'OFF',5:'OFF',6:'D'}),row(m,'B',{6:'D'})]}};
 assert.deepEqual(c.chargeHandover(s,'2026-12-06','D'),{name:'A',last:{date:'2026-12-03',group:'N',type:'N'},days:3,elapsed:7});
 s.months[m][1].shifts[5]='DE';
 assert.equal(c.chargeHandover(s,'2026-12-06','E').elapsed,1);
 assert.equal(c.chargeHandover(s,'2026-12-03','N').last,null);
});
