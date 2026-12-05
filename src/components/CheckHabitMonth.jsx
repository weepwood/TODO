import {useDialogPresence} from '../design-system/useDialogPresence.js';
import {habitActive} from '../core/habit-lifecycle.ts';
import React,{useState} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import {Modal} from '../ui.jsx';
import {monthDays} from '../core/calendar-projection.js';
import {setHabitChecked} from '../core/habit-quantity.js';
import {isHabitRest} from '../core/habit-rhythm.ts';
import './quantity-habit.css';

export function CheckHabitMonth({habit,today,update}){
 const [open,setOpen]=useState(false),[month,setMonth]=useState(today.slice(0,7));
 const presence=useDialogPresence(open);
 const checked=new Set(habit.days);
 function move(n){const [y,m]=month.split('-').map(Number),d=new Date(y,m-1+n,1,12),next=String(d.getFullYear()).padStart(4,'0')+'-'+String(d.getMonth()+1).padStart(2,'0');if(next>='1900-01'&&next<=today.slice(0,7))setMonth(next)}
 return <><button className="text-link" type="button" onClick={()=>{setMonth(today.slice(0,7));setOpen(true)}}>月度记录</button>{presence.present&&<Modal open={open} onExited={presence.onExited} onClose={()=>setOpen(false)} title={habit.name+' · 月度记录'}>
 <div className="quantity-month-nav"><button className="icon-button" aria-label="上一月" disabled={month<='1900-01'} onClick={()=>move(-1)}><ChevronLeft size={18}/></button><strong>{month}</strong><button className="icon-button" aria-label="下一月" disabled={month>=today.slice(0,7)} onClick={()=>move(1)}><ChevronRight size={18}/></button></div>
 <div className="quantity-month-grid" aria-label="月度打卡日历">{['一','二','三','四','五','六','日'].map(d=><small key={d}>{d}</small>)}{monthDays(+month.slice(0,4),+month.slice(5)).map((d,i)=>d?<button type="button" key={d} disabled={d>today||!habitActive(habit,today)||!habitActive(habit,d)&&!checked.has(d)} aria-label={d+(checked.has(d)?' 已打卡':!habitActive(habit,d)?' 非活动日':isHabitRest(habit,d)?' 休息日':' 未打卡')} aria-pressed={checked.has(d)} data-level={checked.has(d)?'done':!habitActive(habit,d)||isHabitRest(habit,d)?'rest':'empty'} onClick={()=>update(s=>setHabitChecked(s,habit.id,d,!checked.has(d),today))}>{+d.slice(8)}</button>:<span key={'empty'+i}/>)}</div>
 <p className="muted small">本月已打卡 {habit.days.filter(d=>d.startsWith(month)).length} 天。点击日期补记或取消；旧习惯没有创建日期，因此允许历史补记，不允许未来打卡。</p>
 </Modal>}</>
}
