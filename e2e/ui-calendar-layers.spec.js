import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey,shiftDay} from '../src/domain.js';
import {chooseOption} from './select-helper.js';
function seed(){const s=initialState(),today=dayKey(),at=new Date(today+'T12:00:00').toISOString();
 s.tasks=[{...newTask('计划任务','work',today,'a'),deadline:today},{...newTask('已完成任务','work',shiftDay(today,-1),'b'),status:'completed',completedAt:at}];
 s.habits=[{id:'h',name:'阅读',days:[today],weeklyGoal:7}];
 s.sessions=[{id:'s',taskId:'a',startedAt:at,seconds:1500,mode:'focus'}];
 s.calendarEvents=[{id:'e',title:'外部会议',start:today,allDay:true,source:'测试日历'}];return s}
async function setup(page,mobile=false){const s=seed();await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},s);await page.goto('/');if(mobile)await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'日历',exact:true}).click();return s}
test('独立图层、单类筛选、年度密度及刷新保留，不修改业务快照',async({page})=>{
 await setup(page);const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));
 const panel=page.locator('.calendar-layers'),history=page.locator('.workspace-event-completed,.workspace-event-habit,.workspace-event-focus');
 await expect(history).toHaveCount(0);await panel.locator('summary').click();
 for(const name of ['完成记录','习惯达标','专注记录'])await panel.getByRole('checkbox',{name,exact:true}).check();
 await page.getByRole('button',{name:'年度日历',exact:true}).click();const year=page.getByRole('region',{name:'年度日历'});
 await expect(year.getByRole('button',{name:dayKey()+' · 6 项日程',exact:true})).toBeVisible();
 for(const name of ['任务安排','截止日期','外部日程'])await panel.getByRole('checkbox',{name,exact:true}).uncheck();
 await expect(year.getByRole('button',{name:dayKey()+' · 3 项日程',exact:true})).toBeVisible();
 await chooseOption(page.getByRole('combobox',{name:'日历清单筛选'}),'work');
 await expect(year.getByRole('button',{name:dayKey()+' · 2 项日程',exact:true})).toBeVisible();
 await chooseOption(page.getByRole('combobox',{name:'日历清单筛选'}),'all');
 await year.getByRole('button',{name:dayKey()+' · 3 项日程',exact:true}).click();await expect(history).toHaveCount(3);
 await page.locator('.workspace-event-habit').first().click();await expect(page.getByText('习惯 · 阅读（历史记录，只读）')).toBeVisible();
 await chooseOption(page.getByRole('combobox',{name:'日历内容类型'}),'focus');await expect(history).toHaveCount(1);
 await panel.getByRole('checkbox',{name:'专注记录',exact:true}).uncheck();await expect(page.getByRole('combobox',{name:'日历内容类型'})).toHaveAttribute('data-value','all');await expect(history).toHaveCount(2);
 await chooseOption(page.getByRole('combobox',{name:'日历内容类型'}),'focus');await expect(panel.getByRole('checkbox',{name:'专注记录',exact:true})).toBeChecked();
 await page.reload();await page.getByRole('button',{name:'日历',exact:true}).click();await expect(history).toHaveCount(3);await expect(page.locator('.workspace-event-task,.workspace-event-deadline,.workspace-event-external')).toHaveCount(0);
 await page.screenshot({path:'test-results/calendar-layers-desktop.png',animations:'disabled'});
 const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));for(const key of ['tasks','habits','sessions','calendarEvents'])expect(after[key]).toEqual(before[key]);
});
test('390px图层展开和年度统计不造成横向溢出',async({page})=>{
 await setup(page,true);const panel=page.locator('.calendar-layers');await panel.locator('summary').click();await panel.getByRole('checkbox',{name:'完成记录',exact:true}).check();await panel.getByRole('checkbox',{name:'习惯达标',exact:true}).check();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await panel.scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/calendar-layers-mobile.png',animations:'disabled'});
});
