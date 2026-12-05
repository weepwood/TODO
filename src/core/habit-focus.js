// Explicitly bind one timer to one minute-based quantitative habit. The
// credit is a transaction with the saved session, not a background import.
import {dayKey,validDate} from './domain.js';
import {habitActive} from './habit-lifecycle.ts';
import {MAX_HABIT_LOGS,MAX_HABIT_AMOUNT,completedHabitDays} from './habit-quantity.js';

export const focusHabitEligible=(h,date)=>!!h?.quantity&&typeof h.id==='string'&&h.id.length>0&&h.id.length<=100&&h.quantity.unit==='分钟'&&validDate(date)&&date>=h.quantity.startedOn&&habitActive(h,date)&&h.quantity.records.length<MAX_HABIT_LOGS;
export const validHabitBinding=b=>b===undefined||!!b&&!Array.isArray(b)&&Object.keys(b).length===2&&typeof b.habitId==='string'&&b.habitId.length>0&&b.habitId.length<=100&&validDate(b.date);
export const hasHabitFocus=state=>state?.timer?.habitBinding!==undefined;
export const focusLogId=sessionId=>'focus:'+sessionId;

export function creditHabitFocus(state,timer,session,now){
 const binding=timer.habitBinding;
 if(!binding||!validHabitBinding(binding)||!session||!['focus','stopwatch'].includes(session.mode)||!Number.isFinite(now))return state;
 const today=dayKey(new Date(now)),habit=state.habits.find(h=>h.id===binding.habitId),q=habit?.quantity;
 const amount=Math.floor(session.seconds/60),id=focusLogId(session.id);
 if(!focusHabitEligible(habit,binding.date)||!habitActive(habit,today)||binding.date>today||!Number.isInteger(amount)||amount<1||amount>MAX_HABIT_AMOUNT||typeof session.id!=='string'||id.length>2048||state.habits.some(h=>h.quantity?.records.some(r=>r.sourceSessionId===session.id))||q.records.some(r=>r.id===id))return state;
 const next={...habit,quantity:{...q,records:[...q.records,{id,date:binding.date,amount,sourceSessionId:session.id}]}};
 next.days=completedHabitDays(next);
 return {...state,habits:state.habits.map(h=>h===habit?next:h)};
}

// Deleting the authoritative source withdraws only its linked credit,
// even for an archived habit; unrelated manual and focus logs survive.
export function deleteFocusSession(state,expected){
 const session=state.sessions.find(s=>s.id===expected?.id);
 if(!session||JSON.stringify(session)!==JSON.stringify(expected))return state;
 const habits=state.habits.map(h=>{
  if(!h.quantity?.records.some(r=>r.sourceSessionId===session.id))return h;
  const next={...h,quantity:{...h.quantity,records:h.quantity.records.filter(r=>r.sourceSessionId!==session.id)}};
  next.days=completedHabitDays(next);return next;
 });
 return {...state,sessions:state.sessions.filter(s=>s!==session),habits};
}

export function validFocusCredits(state){
 const sessions=new Map(state.sessions.map(s=>[s.id,s])),seen=new Set();
 for(const h of state.habits)for(const r of h.quantity?.records||[]){
  if(r.sourceSessionId===undefined)continue;
  const s=sessions.get(r.sourceSessionId);
  if(!s||seen.has(s.id)||h.quantity.unit!=='分钟'||!['focus','stopwatch'].includes(s.mode)||r.id!==focusLogId(s.id)||r.amount!==Math.floor(s.seconds/60))return false;
  seen.add(s.id);
 }
 return true;
}
