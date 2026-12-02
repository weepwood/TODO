import {taskPeriodQA} from '../core/task-period.js';
import {taskStatusQA} from '../core/task-status.js';
import React from 'react';
import {Switch} from '../design-system/Controls.jsx';
import {SettingsGroup} from './SettingsLayout.jsx';
import {MODULE_PRESETS,moduleVisible,setModuleVisible,applyModulePreset} from '../core/module-preferences.js';
const groups=[
 ['工作台',[['calendar','日历'],['board','看板'],['matrix','四象限'],['planner','每日规划'],['focus','专注'],['habits','习惯'],['stats','统计']]],
 ['高级工作台',[['workflow','自动化工作台'],['goals','目标管理'],['report','回顾报告']]]
];
export function ModuleSettings({value,onChange,timerActive}){
 return <>
 <SettingsGroup title="功能组合" description="仅调整本机导航入口，不删除数据、不停止计时、提醒或自动化规则。任务、设置和提醒入口始终保留。">
 <div className="settings-action-grid">{MODULE_PRESETS.map(([key,label])=><button type="button" key={key} className="secondary" onClick={()=>onChange(applyModulePreset(value,key))}>{label}</button>)}</div>
 </SettingsGroup>
 {groups.map(([name,rows])=><SettingsGroup key={name} title={name}>{rows.map(([key,label])=><div className="module-preference-row" key={key}><span>{label}{key==='focus'&&timerActive&&<small className="muted">计时仍在运行</small>}</span><Switch aria-label={'显示'+label} checked={moduleVisible(value,key)} onCheckedChange={visible=>onChange(setModuleVisible(value,key,visible))}/></div>)}</SettingsGroup>)}
 <SettingsGroup title="任务能力"><div className="module-preference-row"><span>任务进度<small className="muted">显示进度与进度排序，关闭后保留原有进度和检查清单。</small></span><Switch aria-label="显示任务进度" checked={value.taskProgress} onCheckedChange={taskProgress=>onChange({...value,taskProgress})}/></div>{taskStatusQA&&<div className="module-preference-row"><span>清单自定义状态<small className="muted">关闭后使用基础阶段，不删除配置及状态记录。</small></span><Switch aria-label="显示自定义状态" checked={value.customStatuses} onCheckedChange={customStatuses=>onChange({...value,customStatuses})}/></div>}{taskPeriodQA&&<div className="module-preference-row"><span>多日任务周期<small className="muted">显示起止日期和日历周期图层，关闭后保留数据。</small></span><Switch aria-label="显示任务周期" checked={value.taskPeriods} onCheckedChange={taskPeriods=>onChange({...value,taskPeriods})}/></div>}</SettingsGroup>
 <SettingsGroup title="后台行为" description="与入口显示独立控制。自动化执行继续使用自动化工作台已有总开关。"><div className="module-preference-row"><span>外部日历自动刷新<small className="muted">关闭后暂停定时及联网自动更新，保留已有订阅、日程和手动刷新。</small></span><Switch aria-label="外部日历自动刷新" checked={value.autoCalendarRefresh} onCheckedChange={autoCalendarRefresh=>onChange({...value,autoCalendarRefresh})}/></div></SettingsGroup>
 </>
}
