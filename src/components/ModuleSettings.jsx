import {taskMergeQA} from '../core/task-merge.js';
import {taskFieldsQA} from '../core/task-custom-fields.js';
import {taskPeriodQA} from '../core/task-period.js';
import {taskStatusQA} from '../core/task-status.js';
import React,{useId} from 'react';
import {Check} from 'lucide-react';
import {Switch} from '../design-system/Controls.jsx';
import {SettingsGroup} from './SettingsLayout.jsx';
import {MODULE_PRESETS,moduleVisible,setModuleVisible,applyModulePreset,currentModulePreset,OPTIONAL_MODULES,setModulePin,recommendedPins,MOBILE_PIN_LIMIT} from '../core/module-preferences.js';
const groups=[
 ['工作台',[['calendar','日历'],['board','看板'],['matrix','四象限'],['timeline','项目时间线'],['planner','每日规划'],['focus','专注'],['habits','习惯'],['stats','统计']]],
 ['高级工作台',[['workflow','自动化工作台'],['goals','目标管理'],['report','回顾报告'],['activity','活动分析']]]
];
const presetDescriptions={minimal:'只保留基础任务',schedule:'日历与每日规划',study:'安排、专注、习惯与统计',professional:'全部工作台'};
function PreferenceRow({label,switchLabel=label,description,checked,onChange}){
 const id=useId();
 return <div className="module-preference-row"><label htmlFor={id} className="module-preference-label">{label}{description&&<small id={id+'-hint'} className="muted">{description}</small>}</label><Switch id={id} aria-label={switchLabel} aria-describedby={description?id+'-hint':undefined} checked={checked} onCheckedChange={onChange}/></div>;
}
export function ModuleSettings({value,onChange,timerActive}){
 const preset=currentModulePreset(value),count=OPTIONAL_MODULES.length-value.hidden.length;
 return <>
 <SettingsGroup title="功能组合" description="选择可访问的工作台，独立于导航固定和后台运行。">
 <div className="module-preset-summary" role="status" aria-live="polite"><span>当前：{MODULE_PRESETS.find(([key])=>key===preset)?.[1]||'自定义组合'}</span><small className="muted">{count}/{OPTIONAL_MODULES.length} 个可选工作台</small></div>
 <div className="settings-action-grid module-preset-grid" role="group" aria-label="功能组合预设">{MODULE_PRESETS.map(([key,label])=><button type="button" key={key} className="secondary module-preset" aria-label={label} aria-pressed={preset===key} onClick={()=>onChange(applyModulePreset(value,key))}><span className="module-preset-title">{label}{preset===key&&<Check size={15} aria-hidden="true"/>}</span><small className="muted">{presetDescriptions[key]}</small></button>)}</div>
 <p className="muted small">保留固定项和数据；计时、提醒、自动化继续运行。</p>
 </SettingsGroup>
 <SettingsGroup title="导航固定" description="未固定的工作台仍可从更多和命令面板打开。移动端最多固定 3 个可选项，任务始终保留。">
 <div className="module-pin-summary"><span className="muted small">移动固定 {value.mobilePins.length}/{MOBILE_PIN_LIMIT} · 含隐藏项</span><button type="button" className="secondary compact" onClick={()=>onChange(recommendedPins(value))}>恢复推荐导航</button></div>
 </SettingsGroup>
 {groups.map(([name,rows])=><SettingsGroup key={name} title={name}>{rows.map(([key,label])=><div key={key} className="module-pin-row"><PreferenceRow label={label} switchLabel={'显示'+label} description={key==='focus'&&timerActive?'计时仍在运行':undefined} checked={moduleVisible(value,key)} onChange={visible=>onChange(setModuleVisible(value,key,visible))}/><div className="module-pin-actions" role="group" aria-label={label+'导航固定'}>{[['desktop','桌面'],['mobile','移动']].map(([platform,text])=>{const pins=platform==='mobile'?value.mobilePins:value.desktopPins,selected=pins.includes(key),limited=platform==='mobile'&&!selected&&pins.length>=MOBILE_PIN_LIMIT;return <button type="button" key={platform} className="secondary compact" aria-label={text+'固定'+label} aria-pressed={selected} disabled={!selected&&!moduleVisible(value,key)||limited} onClick={()=>onChange(setModulePin(value,platform,key,!selected))}>{selected&&<Check size={12} aria-hidden="true"/>}{text}</button>})}</div></div>)}</SettingsGroup>)}
 <SettingsGroup title="任务能力"><PreferenceRow label="任务进度" switchLabel="显示任务进度" description="显示进度与进度排序，关闭后保留原有进度和检查清单。" checked={value.taskProgress} onChange={taskProgress=>onChange({...value,taskProgress})}/>{taskStatusQA&&<PreferenceRow label="清单自定义状态" switchLabel="显示自定义状态" description="关闭后使用基础阶段，不删除配置及状态记录。" checked={value.customStatuses} onChange={customStatuses=>onChange({...value,customStatuses})}/>}{taskPeriodQA&&<PreferenceRow label="多日任务周期" switchLabel="显示任务周期" description="显示起止日期和日历周期图层，关闭后保留数据。" checked={value.taskPeriods} onChange={taskPeriods=>onChange({...value,taskPeriods})}/>}{taskFieldsQA&&<PreferenceRow label="自定义属性" switchLabel="显示自定义属性" description="显示清单属性及历史值，关闭后保留数据。" checked={value.customFields} onChange={customFields=>onChange({...value,customFields})}/>}{taskMergeQA&&<PreferenceRow label="多任务合并" switchLabel="显示任务合并" description="选中多个任务时显示合并入口；关闭不影响已合并数据。" checked={value.taskMerge} onChange={taskMerge=>onChange({...value,taskMerge})}/>}</SettingsGroup>
 <SettingsGroup title="后台行为" description="与入口显示独立控制。自动化执行继续使用自动化工作台已有总开关。"><PreferenceRow label="外部日历自动刷新" description="关闭后暂停定时及联网自动更新，保留已有订阅、日程和手动刷新。" checked={value.autoCalendarRefresh} onChange={autoCalendarRefresh=>onChange({...value,autoCalendarRefresh})}/></SettingsGroup>
 </>
}
