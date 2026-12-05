import {useEffect,useState,useCallback} from 'react';
import type {ReactNode} from 'react';
import type {V3Application} from '../../../services/v3/web-session.ts';
import type {Command,EntityId,Cursor,SeriesRow,EntityRow,HabitRow,CheckinRow,ListRow,Priority} from '../../../core/v3/contracts.ts';
import {canonical} from '../../../core/v3/contracts.ts';
import {occursOn,defaultRecurrenceOptions,validRule} from '../../../core/v3/recurrence.ts';
import {RecurrenceControls,changeFrequency,frequencyNames} from './RecurrenceControls.tsx';
import {newEntityId,priorityFromInput,temporalLabel} from './task-intents.ts';
import type {Run} from './TaskOrganization.tsx';
import type {FixedFrequency,FixedRule} from '../../../core/v3/recurrence.ts';

export const moduleNames={series:'重复规则',habit:'习惯',focus:'专注',reward:'奖励',redemption:'兑换记录',calendar:'日历事件',template:'模板'} as const;
export type ModuleKind=keyof typeof moduleNames;
type Page=Awaited<ReturnType<V3Application['modulePage']>>;
export function localDay(now=new Date()){
 return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}
const int=(v:string,min:number,max:number)=>{
 if(!/^-?[0-9]+$/.test(v)||!Number.isSafeInteger(Number(v))||Number(v)<min||Number(v)>max)throw Error('请输入 '+min+' 至 '+max+' 的整数');
 return Number(v);
};
function Form({children,submit,disabled,label}:{children:ReactNode;submit:()=>void;disabled:boolean;label:string}){
 return <form className="v3-form" onSubmit={e=>{e.preventDefault();submit()}}>{children}<button className="primary" disabled={disabled} type="submit">{label}</button></form>;
}
function ListPicker({lists,value,set}:{lists:ListRow[];value:string;set:(v:string)=>void}){
 return <label>目标清单<select aria-label="业务目标清单" value={value} onChange={e=>set(e.target.value)}><option value="">请选择</option>{lists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>;
}
function CreateForm({kind,data,day,disabled,execute}:{kind:ModuleKind;data:Page;day:string;disabled:boolean;execute:(fn:()=>Command,done?:()=>void)=>void}){
 const [name,setName]=useState(''),[title,setTitle]=useState(''),[listId,setListId]=useState(''),[frequency,setFrequency]=useState<FixedFrequency>('daily'),[interval,setIntervalValue]=useState('1'),[start,setStart]=useState(day),[end,setEnd]=useState(''),[mode,setMode]=useState<'binary'|'quantity'>('binary'),[amount,setAmount]=useState('1'),[unit,setUnit]=useState(''),[notes,setNotes]=useState(''),[priority,setPriority]=useState<Priority>(0),[minutes,setMinutes]=useState('30'),[points,setPoints]=useState('0');
 const [options,setOptions]=useState(()=>defaultRecurrenceOptions(Intl.DateTimeFormat().resolvedOptions().timeZone));
 if(kind==='focus'||kind==='redemption')return null;
 const needsList=kind==='series'||kind==='template';
 const submit=()=>execute(()=>{
  const id=newEntityId(),clean=name.trim(),list=data.lists.find(l=>l.id===listId);
  if(needsList&&!list)throw Error('请选择有效清单');
  switch(kind){
   case 'series':return {type:'series.create',id,listId:list!.id,title:clean,notes,priority,frequency,interval:int(interval,1,365),startsOn:start,endsOn:end||null,options};
   case 'habit':return {type:'habit.create',id,name:clean,mode,target:mode==='binary'?1:int(amount,1,1000000000),unit:mode==='binary'?'':unit.trim()};
   case 'reward':return {type:'reward.create',id,name:clean,cost:int(amount,1,99999)};
   case 'calendar':return {type:'calendar.create',id,title:clean,start:{kind:'date',date:start},end:{kind:'date',date:end}};
   case 'template':return {type:'template.create',id,name:clean,listId:list!.id,title:title.trim(),notes,priority,durationMinutes:int(minutes,1,10080),points:int(points,-99999,99999)};
  }
 },()=>{setName('');setTitle('');setNotes('')});
 return <Form label={'创建'+moduleNames[kind]} disabled={disabled||!name.trim()||needsList&&!listId||kind==='template'&&!title.trim()||kind==='calendar'&&!end||kind==='series'&&!validRule({frequency,interval:Number(interval),startsOn:start,endsOn:end||null,options})} submit={submit}>
  <label>名称<input aria-label="业务名称" maxLength={kind==='reward'?100:200} value={name} onChange={e=>setName(e.target.value)}/></label>
  {needsList&&<><ListPicker lists={data.lists} value={listId} set={setListId}/>{data.listsTruncated&&<small>创建表单暂显示前 100 个清单。</small>}<label>备注<textarea aria-label="业务备注" value={notes} onChange={e=>setNotes(e.target.value)}/></label><label>优先级<select aria-label="业务优先级" value={priority} onChange={e=>setPriority(priorityFromInput(e.target.value))}>{[0,1,2,3].map(n=><option key={n} value={n}>{n}</option>)}</select></label></>}
  {kind==='series'&&<><label>频率<select aria-label="重复频率" value={frequency} onChange={e=>{const f=e.target.value as FixedFrequency;setFrequency(f);setOptions(o=>changeFrequency(o,f))}}>{(Object.keys(frequencyNames) as FixedFrequency[]).map(f=><option value={f} key={f}>{frequencyNames[f]}</option>)}</select></label><label>间隔<input aria-label="重复间隔" type="number" min="1" max="365" value={interval} onChange={e=>setIntervalValue(e.target.value)}/></label></>}
  {(kind==='series'||kind==='calendar')&&<><label>开始日期<input aria-label="业务开始日期" type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>{kind==='calendar'?'结束日期（不含当天）':'结束日期（可空）'}<input aria-label="业务结束日期" type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label></>}
  {kind==='series'&&<RecurrenceControls frequency={frequency} value={options} onChange={setOptions} disabled={disabled}/>}
  {kind==='habit'&&<label>模式<select aria-label="习惯模式" value={mode} onChange={e=>setMode(e.target.value as 'binary'|'quantity')}><option value="binary">打卡</option><option value="quantity">数量</option></select></label>}
  {(kind==='reward'||kind==='habit'&&mode==='quantity')&&<label>{kind==='reward'?'积分成本':'目标数量'}<input aria-label="业务数量" type="number" min="1" value={amount} onChange={e=>setAmount(e.target.value)}/></label>}
  {kind==='habit'&&mode==='quantity'&&<label>单位<input aria-label="习惯单位" maxLength={32} value={unit} onChange={e=>setUnit(e.target.value)}/></label>}
  {kind==='template'&&<><label>任务标题<input aria-label="模板任务标题" value={title} onChange={e=>setTitle(e.target.value)}/></label><label>分钟<input aria-label="模板时长" type="number" value={minutes} onChange={e=>setMinutes(e.target.value)}/></label><label>积分<input aria-label="模板积分" type="number" value={points} onChange={e=>setPoints(e.target.value)}/></label></>}
 </Form>;
}
type Execute=(fn:()=>Command,done?:()=>void)=>void;
function SeriesActions({row,day,disabled,execute,onDirty}:{row:SeriesRow;day:string;disabled:boolean;execute:Execute;onDirty:(id:EntityId,dirty:boolean)=>void}){
 const [date,setDate]=useState(row.frequency==='completion'?row.startsOn:day);
 const [base,setBase]=useState<SeriesRow|null>(null),[draft,setDraft]=useState<FixedRule>({frequency:row.frequency,interval:row.interval,startsOn:row.startsOn,endsOn:row.endsOn,...(row.options?{options:row.options}:{})});
 const [title,setTitle]=useState(row.title);
 const stale=base!==null&&canonical(base)!==canonical(row);
 const cancel=()=>{setBase(null);onDirty(row.id,false)};
 useEffect(()=>{onDirty(row.id,base!==null);return()=>onDirty(row.id,false)},[row.id,base,onDirty]);
 const begin=()=>{setBase(row);setDraft({frequency:row.frequency,interval:row.interval,startsOn:row.startsOn,endsOn:row.endsOn,options:row.options??defaultRecurrenceOptions(Intl.DateTimeFormat().resolvedOptions().timeZone)});setTitle(row.title)};
 const opts=draft.options??defaultRecurrenceOptions();
 return <><small>{frequencyNames[row.frequency]} · 每 {row.interval} 周期 · {row.startsOn}{row.endsOn?' 至 '+row.endsOn:''} · {row.options?.automatic?'自动生成':'手动生成'}</small>
  {row.options?.automatic?<small>服务端按 {row.options.timeZone} / {row.options.reset} 调度；{row.options.miss==='keep'?'补齐遗漏':'跳过历史'}。</small>:<><label>实例日期<input type="date" aria-label={'实例日期 '+row.title} value={date} onChange={e=>setDate(e.target.value)}/></label><button className="secondary" disabled={disabled||row.archived||!occursOn(row,date)} onClick={()=>execute(()=>({type:'series.materialize',id:newEntityId(),seriesId:row.id,seriesRevision:row.revision,day:date}))}>生成实例 {row.title}</button></>}
  {!base?<button className="secondary" disabled={disabled} onClick={begin}>编辑规则 {row.title}</button>:<form className="v3-form" onSubmit={e=>{e.preventDefault();if(!base||stale||!validRule(draft))return;execute(()=>({type:'series.edit',id:base.id,baseRevision:base.revision,listId:base.listId,title:title.trim(),notes:base.notes,priority:base.priority,archived:base.archived,...draft}),cancel)}}>
   {stale&&<p role="alert">重复规则已变化，保留草稿。取消后重新编辑。</p>}
   <label>规则标题<input aria-label="编辑规则标题" maxLength={1000} value={title} onChange={e=>setTitle(e.target.value)} disabled={disabled||stale}/></label>
   <label>频率<select aria-label="编辑重复频率" value={draft.frequency} disabled={disabled||stale} onChange={e=>{const f=e.target.value as FixedFrequency;setDraft(d=>({...d,frequency:f,options:changeFrequency(opts,f)}))}}>{(Object.keys(frequencyNames) as FixedFrequency[]).filter(f=>(f==='completion')===(base.frequency==='completion')).map(f=><option key={f} value={f}>{frequencyNames[f]}</option>)}</select></label>
   <label>间隔<input aria-label="编辑重复间隔" type="number" min={1} max={365} value={draft.interval} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,interval:Number(e.target.value)}))}/></label>
   <label>开始日期<input aria-label="编辑重复开始日期" type="date" value={draft.startsOn} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,startsOn:e.target.value}))}/></label>
   <label>结束日期<input aria-label="编辑重复结束日期" type="date" value={draft.endsOn??''} disabled={disabled||stale} onChange={e=>setDraft(d=>({...d,endsOn:e.target.value||null}))}/></label>
   <RecurrenceControls frequency={draft.frequency} value={opts} onChange={options=>setDraft(d=>({...d,options}))} disabled={disabled||stale}/>
   <small>变更周期规则会重新检查开始日期之后缺失的实例，已有实例保留原版本。</small>
   <button className="primary" disabled={disabled||stale||!title.trim()||!validRule(draft)}>保存重复规则</button><button type="button" className="secondary" onClick={cancel}>取消规则编辑</button>
  </form>}
 </>
}
function HabitActions({row,checkin,day,disabled,execute}:{row:HabitRow;checkin:CheckinRow|undefined;day:string;disabled:boolean;execute:Execute}){
 const [amount,setAmount]=useState(String(checkin?.amount??0));
 const [base,setBase]=useState(()=>({day,value:String(checkin?.amount??0),identity:canonical(checkin??null)}));
 const value=String(checkin?.amount??0),identity=canonical(checkin??null),stale=base.day!==day||base.identity!==identity;
 useEffect(()=>{
  if(stale&&amount===base.value){setAmount(value);setBase({day,value,identity})}
 },[stale,amount,base,day,value,identity]);
 const make=(n:number):Command=>checkin?{type:'habit.correct',id:checkin.id,baseRevision:checkin.revision,amount:n}:{type:'habit.checkin',id:newEntityId(),habitId:row.id,day,amount:n};
 const submit=(value:number)=>execute(()=>make(value),()=>{setAmount(String(value));setBase({day,value:String(value),identity})});
 return <><small>{day} · {checkin?.amount??0} / {row.target} {row.unit}</small>{row.mode==='binary'?<button className="secondary" disabled={disabled||row.archived&&!checkin} onClick={()=>submit(checkin?.amount===1?0:1)}>{checkin?.amount===1?'取消打卡':'打卡'} {row.name}</button>:<>
  {stale&&<div role="status">打卡记录已变化。<button className="secondary" disabled={disabled} onClick={()=>{if(window.confirm('放弃数量草稿并载入当前记录？')){setAmount(value);setBase({day,value,identity})}}}>载入数量 {row.name}</button></div>}
  <Form label={'保存数量 '+row.name} disabled={disabled||stale||row.archived&&!checkin||amount===value} submit={()=>execute(()=>make(int(amount,0,1000000000)),()=>setBase({day,value:amount,identity}))}><input aria-label={'数量 '+row.name} type="number" min="0" disabled={disabled||stale} value={amount} onChange={e=>setAmount(e.target.value)}/></Form>
 </>}</>;
}
function archiveCommand(row:EntityRow):Command|null{
 switch(row.kind){
 case 'series':return {type:'series.edit',id:row.id,baseRevision:row.revision,listId:row.listId,frequency:row.frequency,interval:row.interval,startsOn:row.startsOn,endsOn:row.endsOn,title:row.title,notes:row.notes,priority:row.priority,archived:!row.archived,...(row.options?{options:row.options}:{})};
 case 'habit':return {type:'habit.edit',id:row.id,baseRevision:row.revision,name:row.name,target:row.target,archived:!row.archived};
 case 'reward':return {type:'reward.edit',id:row.id,baseRevision:row.revision,name:row.name,cost:row.cost,archived:!row.archived};
 case 'calendar':return {type:'calendar.edit',id:row.id,baseRevision:row.revision,title:row.title,start:row.start,end:row.end,archived:!row.archived};
 case 'template':return {type:'template.edit',id:row.id,baseRevision:row.revision,name:row.name,listId:row.listId,title:row.title,notes:row.notes,priority:row.priority,durationMinutes:row.durationMinutes,points:row.points,archived:!row.archived};
 default:return null;
 }
}
function FocusControls({data,taskId,disabled,execute}:{data:Page;taskId:EntityId|null;disabled:boolean;execute:Execute}){
 const running=data.running;
 const [now,setNow]=useState(Date.now());
 useEffect(()=>{if(!running)return;setNow(Date.now());const t=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(t)},[running?.id,running?.revision]);
 const elapsed=running?Math.max(0,Math.floor((now-Date.parse(running.startedAt))/1000)):0;
 return <div className="v3-form" aria-label="专注计时">
  {running?<><strong>{Math.floor(elapsed/60)} 分 {elapsed%60} 秒</strong><small>{running.taskId?'关联任务':'独立专注'} · {running.ownerDeviceId===data.deviceId?'本设备':'其他设备'}</small>
   {running.ownerDeviceId!==data.deviceId?<button className="secondary" disabled={disabled} onClick={()=>{if(window.confirm('将进行中的专注转移到此设备？'))execute(()=>({type:'focus.takeover',id:running.id,baseRevision:running.revision}))}}>接管专注</button>:<div className="v3-actions"><button className="primary" disabled={disabled||elapsed<60||elapsed>86400} onClick={()=>execute(()=>({type:'focus.finish',id:running.id,baseRevision:running.revision,endedAt:new Date().toISOString()}))}>结束并保存专注</button><button className="secondary" disabled={disabled} onClick={()=>execute(()=>({type:'focus.cancel',id:running.id,baseRevision:running.revision,endedAt:new Date().toISOString()}))}>取消专注</button></div>}</>:<button className="primary" disabled={disabled} onClick={()=>execute(()=>({type:'focus.start',id:newEntityId(),taskId,startedAt:new Date().toISOString()}))}>{taskId?'开始任务专注':'开始专注'}</button>}
 </div>;
}
export function BusinessWorkspace({app,kind,version,busy,run,taskId,onDirty}:{app:V3Application;kind:ModuleKind;version:Cursor;busy:boolean;run:Run;taskId:EntityId|null;onDirty:(dirty:boolean)=>void}){
 const [day,setDay]=useState(localDay),[anchors,setAnchors]=useState<(EntityId|undefined)[]>([undefined]),[data,setResult]=useState<Page|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 useEffect(()=>{let active=true;setLoading(true);setError('');app.modulePage(kind,day,anchors.at(-1)).then(r=>{if(active)setResult(r)}).catch(e=>{if(active)setError(String(e))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[app,kind,version,day,anchors]);
 const [seriesDrafts,setSeriesDrafts]=useState<EntityId[]>([]);
 const reportDirty=useCallback((id:EntityId,dirty:boolean)=>setSeriesDrafts(prev=>dirty?(prev.includes(id)?prev:[...prev,id]):(prev.includes(id)?prev.filter(v=>v!==id):prev)),[]);
 useEffect(()=>{onDirty(seriesDrafts.length>0);return()=>onDirty(false)},[seriesDrafts.length,onDirty]);
 const disabled=busy||loading||!!error||data?.viewVersion!==version||data?.day!==day||data?.kind!==kind;
 const execute:Execute=(fn,done)=>{if(!data||disabled)return;void run(()=>app.executeFromView(fn(),data.viewVersion),done)};
 return <section className="v3-form" aria-label={moduleNames[kind]}><h2>{moduleNames[kind]}</h2>
  {kind==='habit'&&<label>打卡日期<input aria-label="打卡日期" type="date" value={day} onChange={e=>{if(e.target.value)setDay(e.target.value)}}/></label>}
  {error&&<div role="alert">{error}<button className="secondary" onClick={()=>setAnchors([undefined])}>重新读取</button></div>}
  {!data&&<p>正在读取…</p>}
  {data&&<>
   <CreateForm key={kind} kind={kind} data={data} day={day} disabled={disabled} execute={execute}/>
   {kind==='focus'&&<FocusControls data={data} taskId={taskId} disabled={disabled} execute={execute}/>}
   {(kind==='reward'||kind==='redemption')&&<p role="status">可用积分：{data.balance}（含本地待确认操作）</p>}
   {data.rows.map(row=>{
    const archive=archiveCommand(row);
    const name='name' in row?row.name:'title' in row?row.title:row.kind==='focus'?'专注 '+row.startedAt:row.id;
    return <article className="v3-form" key={row.id}><strong>{name}</strong>
     {row.kind==='series'&&<SeriesActions row={row} day={day} disabled={disabled} execute={execute} onDirty={reportDirty}/>}
     {row.kind==='habit'&&<HabitActions row={row} checkin={data.checkins.find(c=>c.habitId===row.id)} day={day} disabled={disabled} execute={execute}/>}
     {row.kind==='focus'&&<small>{row.status} · {row.startedAt}{row.endedAt?' → '+row.endedAt:''}</small>}
     {row.kind==='reward'&&<><small>{row.cost} 积分</small><button className="secondary" disabled={disabled||row.archived||data.balance<row.cost} onClick={()=>execute(()=>({type:'reward.redeem',id:newEntityId(),rewardId:row.id,rewardRevision:row.revision}))}>兑换 {row.name}</button></>}
     {row.kind==='redemption'&&<><small>{row.cost} 积分 · {row.refundedAt?'已退款':'已兑换'}</small><button className="secondary" disabled={disabled||row.refundedAt!==null} onClick={()=>execute(()=>({type:'reward.refund',id:row.id,baseRevision:row.revision}))}>退回积分 {row.name}</button></>}
     {row.kind==='calendar'&&<small>{temporalLabel(row.start)} → {temporalLabel(row.end)}</small>}
     {row.kind==='template'&&<><small>{row.title} · {row.durationMinutes} 分钟 · {row.points} 积分</small><button className="secondary" disabled={disabled||row.archived} onClick={()=>execute(()=>({type:'template.instantiate',id:newEntityId(),templateId:row.id,templateRevision:row.revision}))}>从模板创建 {row.name}</button></>}
     {archive&&'archived' in row&&<button className="secondary" disabled={disabled||seriesDrafts.includes(row.id)} onClick={()=>execute(()=>archive)}>{row.archived?'恢复':'归档'} {name}</button>}
    </article>
   })}
   {data.rows.length===0&&<p className="muted">本页暂无记录</p>}
   <div className="v3-actions"><button className="secondary" disabled={disabled||seriesDrafts.length>0||anchors.length===1} onClick={()=>setAnchors(p=>p.slice(0,-1))}>上一页业务</button><button className="secondary" disabled={disabled||seriesDrafts.length>0||!data.next} onClick={()=>setAnchors(p=>[...p,data.next!])}>下一页业务</button></div>
  </>}
 </section>;
}
