import React,{useState,useMemo} from 'react';
import {Plus,ChevronLeft,ChevronRight} from 'lucide-react';
import {Field,Modal,NumberField} from '../ui.jsx';
import {id} from '../core/domain.js';
import {changeHabitLog,habitTotals,MAX_HABIT_LOGS,MAX_HABIT_AMOUNT} from '../core/habit-quantity.js';
import {monthDays} from '../core/calendar-projection.js';
import './quantity-habit.css';

export function QuantityHabit({habit,date,today,update,compact=false}){
 const [open,setOpen]=useState(false),[selected,setSelected]=useState(date),[amount,setAmount]=useState(habit.quantity.step);
 const [month,setMonth]=useState(date.slice(0,7));
 const q=habit.quantity,totals=useMemo(()=>habitTotals(habit),[q]),total=totals.get(date)||0;
 const add=(day,value)=>{const request={action:'add',id:id(),date:day,amount:value,today};update(d=>changeHabitLog(d,habit.id,request))};
 const show=day=>{const bounded=day<q.startedOn?q.startedOn:day>today?today:day;setSelected(bounded);setMonth(bounded.slice(0,7));setAmount(q.step);setOpen(true)};
 const moveMonth=n=>{const [y,m]=month.split('-').map(Number),d=new Date(y,m-1+n,1,12),key=String(d.getFullYear()).padStart(4,'0')+'-'+String(d.getMonth()+1).padStart(2,'0');if(key>=q.startedOn.slice(0,7)&&key<=today.slice(0,7)){setMonth(key);setSelected(key===q.startedOn.slice(0,7)?q.startedOn:key+'-01')}};
 const rows=q.records.filter(r=>r.date===selected),canAdd=selected>=q.startedOn&&selected<=today&&q.records.length<MAX_HABIT_LOGS;
 return <div className={'quantity-habit'+(compact?' compact':'')}>
  <div className="quantity-habit-summary"><span>{total} / {q.target} {q.unit}</span><progress aria-label={habit.name+' 当日目标'} max={q.target} value={Math.min(total,q.target)}/></div>
  <div className="quantity-habit-actions"><button type="button" className="secondary compact" aria-label={habit.name+' 增加 '+q.step+' '+q.unit} disabled={date<q.startedOn||date>today||q.records.length>=MAX_HABIT_LOGS} onClick={()=>add(date,q.step)}><Plus size={14}/> {q.step} {q.unit}</button><button type="button" className="text-link" onClick={()=>show(date)}>记录详情</button></div>
  {open&&<Modal open onClose={()=>setOpen(false)} title={habit.name+' · 定量记录'}>
   <div className="quantity-month-nav"><button className="icon-button" aria-label="上一月" disabled={month<=q.startedOn.slice(0,7)} onClick={()=>moveMonth(-1)}><ChevronLeft size={18}/></button><strong>{month}</strong><button className="icon-button" aria-label="下一月" disabled={month>=today.slice(0,7)} onClick={()=>moveMonth(1)}><ChevronRight size={18}/></button></div>
   <div className="quantity-month-grid" aria-label="月度打卡日历">{['一','二','三','四','五','六','日'].map(v=><small key={v}>{v}</small>)}{monthDays(+month.slice(0,4),+month.slice(5)).map((d,i)=>d?<button type="button" key={d} disabled={d<q.startedOn||d>today} aria-label={d+' '+(totals.get(d)||0)+' '+q.unit} aria-pressed={selected===d} data-level={(totals.get(d)||0)>=q.target?'done':totals.has(d)?'partial':'empty'} onClick={()=>setSelected(d)}>{+d.slice(8)}</button>:<span key={'empty'+i}/>)}</div>
   <p className="muted small">已达标 {habit.days.filter(d=>d.startsWith(month)).length} 天 · 部分记录 {Array.from(totals).filter(([d,v])=>d.startsWith(month)&&v<q.target).length} 天</p>
   <h4>{selected} · {totals.get(selected)||0} / {q.target} {q.unit}</h4>
   <div className="quantity-habit-actions"><Field label="本次增量"><NumberField label="打卡数量" min={1} max={MAX_HABIT_AMOUNT} value={amount} onCommit={setAmount} unit={q.unit}/></Field><button type="button" className="primary compact" disabled={!canAdd} onClick={()=>add(selected,amount)}>添加记录</button></div>
   {!rows.length&&<p className="muted small">当日暂无记录</p>}
   <div className="quantity-log-list">{rows.map(r=><div className="record-row" key={r.id}><NumberField label={'修改记录 '+r.id} min={1} max={MAX_HABIT_AMOUNT} value={r.amount} onCommit={amount=>update(d=>changeHabitLog(d,habit.id,{action:'edit',id:r.id,expected:r,amount,today}))} unit={q.unit}/><button type="button" className="text-link" aria-label={'删除记录 '+r.id} onClick={()=>update(d=>changeHabitLog(d,habit.id,{action:'remove',id:r.id,expected:r,today}))}>删除</button></div>)}</div>
   <p className="muted small">目标与单位在本候选中创建后固定；只在达标时计为一个已完成日。补记不能早于创建日或晚于今天。</p>
  </Modal>}
 </div>
}
