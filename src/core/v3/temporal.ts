import {validDate,validTime} from '../civil-date.ts';
import {exact,instant,isRecord} from './primitives.ts';
export type TemporalValue=
 |{kind:'date';date:string}
 |{kind:'floating';dateTime:string}
 |{kind:'instant';timestamp:string}
 // Explicit UTC instant is mandatory: repeated DST minutes must be chosen
 // rather than guessed, and nonexistent wall times cannot be represented.
 |{kind:'zoned';dateTime:string;timeZone:string;timestamp:string};
export const civilDateTime=(v:unknown):v is string=>typeof v==='string'&&v.length===16&&v[10]==='T'&&validDate(v.slice(0,10))&&validTime(v.slice(11));
const zoneName=(v:unknown):v is string=>typeof v==='string'&&v.length<=100&&(v==='UTC'||/^[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+)+$/.test(v));
export function validateTemporal(v:unknown):asserts v is TemporalValue{
 if(!isRecord(v))throw Error('invalid temporal value');
 switch(v.kind){
 case 'date':if(!exact(v,['kind','date'])||!validDate(v.date))throw Error('invalid civil date');return;
 case 'floating':if(!exact(v,['kind','dateTime'])||!civilDateTime(v.dateTime))throw Error('invalid floating time');return;
 case 'instant':if(!exact(v,['kind','timestamp'])||!instant(v.timestamp)||!validDate(v.timestamp.slice(0,10)))throw Error('invalid instant');return;
 case 'zoned':{
  if(!exact(v,['kind','dateTime','timeZone','timestamp'])||!civilDateTime(v.dateTime)||!zoneName(v.timeZone)||!instant(v.timestamp)||!validDate(v.timestamp.slice(0,10))||!v.timestamp.endsWith(':00.000Z'))throw Error('invalid zoned time');
  let parts:Intl.DateTimeFormatPart[];
  try{parts=new Intl.DateTimeFormat('en-CA',{timeZone:v.timeZone,calendar:'gregory',numberingSystem:'latn',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).formatToParts(new Date(v.timestamp))}
  catch{throw Error('invalid time zone')}
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
  if(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute!==v.dateTime)throw Error('zoned time does not match selected instant');
  return;
 }
 default:throw Error('unsupported temporal value');
 }
}
export function nullableTemporal(v:unknown):asserts v is TemporalValue|null{if(v!==null)validateTemporal(v)}
// A calendar range compares like semantics only. Zoned endpoints may use
// different named zones, but both must have explicitly resolved instants.
export function validateCalendarRange(start:unknown,end:unknown):void{
 validateTemporal(start);validateTemporal(end);
 if(start.kind!==end.kind)throw Error('calendar time kinds differ');
 const key=(v:TemporalValue)=>v.kind==='date'?v.date:v.kind==='floating'?v.dateTime:v.timestamp;
 if(key(end)<=key(start))throw Error('calendar end must follow start');
}
