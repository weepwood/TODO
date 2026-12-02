import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCalendarDisplay,readCalendarDisplay,applyCalendarDisplay,calendarLegendItems} from '../src/core/calendar-display.js';
import {CALENDAR_LAYERS,normalizeCalendarLayers} from '../src/core/calendar-layers.js';
test('显示配置有界且保留旧默认，非法颜色和未知键被忽略',()=>{
 const defaults={density:'standard',dayMaxEvents:4,titleMode:'single',legend:false,colors:{}};
 assert.deepEqual(normalizeCalendarDisplay(null),defaults);assert.deepEqual(readCalendarDisplay({getItem:()=>'{bad'}),defaults);
 assert.deepEqual(normalizeCalendarDisplay({density:'giant',dayMaxEvents:999,titleMode:'html',legend:'true',colors:{task:'url(x)',habit:'#ABCDEF',extra:'#123456'}}),{...defaults,colors:{habit:'#abcdef'}});
 assert.equal(normalizeCalendarDisplay({dayMaxEvents:6,density:'comfortable',titleMode:'wrap',legend:true}).dayMaxEvents,6);
});
test('覆盖只修改事件颜色，不改变事件、日期、编辑契约和原数据',()=>{
 const event={id:'a',title:'任务',start:'2028-02-29T09:00',end:'2028-02-29T10:00',color:'#123456',editable:true,extendedProps:{task:true,snapshot:{id:'a'}}};
 assert.equal(applyCalendarDisplay(event,normalizeCalendarDisplay(null)),event);
 const next=applyCalendarDisplay(event,normalizeCalendarDisplay({colors:{task:'#fedcba'}}));
 assert.deepEqual(next,{...event,color:'#fedcba'});assert.equal(event.color,'#123456');
 const history={...event,editable:false,extendedProps:{historyKind:'focus'}};
 assert.equal(applyCalendarDisplay(history,normalizeCalendarDisplay({colors:{task:'#fedcba',focus:'#abcdef'}})).color,'#abcdef');
});
test('图例只展示启用且符合内容筛选的可用图层，明确区分清单色与固定覆盖',()=>{
 const layers=normalizeCalendarLayers({habit:true}),available=CALENDAR_LAYERS.filter(([k])=>k!=='period'),display=normalizeCalendarDisplay({colors:{habit:'#abcdef',task:'#123456'}});
 const items=calendarLegendItems(available,layers,{kind:'all'},display);
 assert.deepEqual(items.map(i=>i.key),['task','deadline','external','habit']);
 assert.deepEqual(items[0],{key:'task',label:'任务安排',color:'#123456',followsList:false});assert.equal(items[1].followsList,true);
 assert.deepEqual(calendarLegendItems(available,layers,{kind:'habit'},display).map(i=>i.color),['#abcdef']);
 assert.equal(calendarLegendItems(available,layers,{kind:'focus'},display).length,0);
});
