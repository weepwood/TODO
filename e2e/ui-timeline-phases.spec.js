import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey,shiftDay} from '../src/domain.js';
const qa=process.env.TODO_TASK_PERIOD_QA==='1';
function seed(){const s=initialState(),today=dayKey();s.lists.find(l=>l.id==='work').sections=[{id:'design',name:'设计'},{id:'dev',name:'开发'}];s.tasks=[{...newTask('实现功能','work',today,'a'),sectionId:'dev',checklist:[{id:'c1',text:'A',done:true},{id:'c2',text:'B',done:false}],...(qa?{taskPeriod:{start:today,end:shiftDay(today,3)}}:{})},{...newTask('已完成设计','work',shiftDay(today,-2),'b'),sectionId:'design',status:'completed',completedAt:new Date().toISOString()},{...newTask('未安排验收','work','','c'),sectionId:'dev'},{...newTask('设计稿','work',shiftDay(today,2),'d'),sectionId:'design'}];return s}
async function setup(page,s,mobile=false){await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},s);await page.goto('/');if(mobile){await page.locator('.mobile-nav').getByRole('button',{name:'更多',exact:true}).click();await page.getByRole('button',{name:'项目时间线',exact:true}).click()}else await page.locator('.rail').getByRole('button',{name:'项目时间线',exact:true}).click();await page.locator('.timeline-display-settings summary').click()}
const snapshot=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks);
test('阶段按既有分组排序，汇总含未显示的完成任务；标记独立、取消、恢复、删除',async({page})=>{
 const s=seed();await setup(page,s);
 const groups=page.getByRole('checkbox',{name:'按阶段分组'}),toggle=page.getByRole('checkbox',{name:'显示里程碑'}),trigger=page.getByRole('button',{name:'设置里程碑 实现功能'}),dialog=page.getByRole('dialog',{name:'编辑里程碑'});
 await groups.check();await expect(page.locator('.timeline-phase-row')).toHaveCount(2);
 await expect.poll(()=>page.locator('[data-timeline-task]').evaluateAll(els=>els.map(e=>e.dataset.timelineTask))).toEqual(['d','a']);
 await page.getByText('阶段概览 · 2 组',{exact:true}).click();await expect(page.locator('.timeline-phase-summary').filter({hasText:'工作 · 设计'})).toContainText('1/2 项完成 · 50%');
 await expect(page.locator('.timeline-phase-summary').filter({hasText:'工作 · 开发'})).toContainText('已记录进度均值 50%（1/2 项有进度）');
 await toggle.check();await trigger.click();await expect(dialog).toBeVisible();
 await dialog.getByRole('textbox',{name:'里程碑日期'}).fill(shiftDay(dayKey(),5));await dialog.getByRole('button',{name:'取消',exact:true}).click();await expect(trigger).toBeFocused();await expect(page.locator('[data-milestone-task]')).toHaveCount(0);
 await trigger.click();await dialog.getByRole('textbox',{name:'里程碑日期'}).fill(shiftDay(dayKey(),5));await dialog.getByRole('button',{name:'保存里程碑'}).click();await expect(dialog).toHaveCount(0);
 await expect(page.locator('[data-milestone-task=a]')).toBeVisible();await expect(page.locator('[data-milestone-task=a] button[data-milestone-state]')).toHaveAttribute('data-milestone-state','upcoming');
 await page.getByText('未安排任务 · 1 项',{exact:true}).click();await page.getByRole('button',{name:'设置里程碑 未安排验收'}).click();await dialog.getByRole('textbox',{name:'里程碑日期'}).fill(shiftDay(dayKey(),-1));await dialog.getByRole('button',{name:'保存里程碑'}).click();
 await expect(page.locator('[data-milestone-task=c] button[data-milestone-state]')).toHaveAttribute('data-milestone-state','overdue');
 await page.screenshot({path:'test-results/timeline-phases-desktop.png',animations:'disabled'});
 await toggle.uncheck();await expect(page.locator('[data-milestone-task]')).toHaveCount(0);await toggle.check();await expect(page.locator('[data-milestone-task]')).toHaveCount(2);
 await page.reload();await page.locator('.rail').getByRole('button',{name:'项目时间线',exact:true}).click();await page.locator('.timeline-display-settings summary').click();await expect(groups).toBeChecked();await expect(toggle).toBeChecked();await expect(page.locator('[data-milestone-task]')).toHaveCount(2);
 await page.getByText('管理里程碑 · 2 项',{exact:true}).click();await page.locator('.timeline-milestone-manager').getByRole('button',{name:/实现功能/}).click();await dialog.getByRole('button',{name:'移除标记'}).click();
 await expect(page.locator('[data-milestone-task=a]')).toHaveCount(0);await expect(page.locator('[data-milestone-task=c]')).toHaveCount(1);
 expect((await snapshot(page)).map(t=>[t.id,t.date,t.deadline,t.taskPeriod,t.status,t.sectionId])).toEqual(s.tasks.map(t=>[t.id,t.date,t.deadline,t.taskPeriod,t.status,t.sectionId]));
});
test('390px里程碑日期面板与独立标记可用',async({page})=>{
 await page.setViewportSize({width:390,height:844});await setup(page,seed(),true);
 await page.getByRole('checkbox',{name:'按阶段分组'}).check();await page.getByRole('checkbox',{name:'显示里程碑'}).check();
 await page.getByRole('button',{name:'设置里程碑 实现功能'}).click();const dialog=page.getByRole('dialog',{name:'编辑里程碑'});await expect(dialog).toHaveAttribute('data-sheet','true');
 await dialog.getByRole('textbox',{name:'里程碑日期'}).fill('2027-02-29');await expect(dialog.getByRole('button',{name:'保存里程碑'})).toBeDisabled();
 await dialog.getByRole('textbox',{name:'里程碑日期'}).fill(dayKey());await dialog.getByRole('button',{name:'保存里程碑'}).click();
 await expect(page.locator('[data-milestone-task=a]')).toBeVisible();await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:'test-results/timeline-phases-mobile.png',animations:'disabled'});
});
