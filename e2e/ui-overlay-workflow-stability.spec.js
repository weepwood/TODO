import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey,shiftDay} from '../src/domain.js';
const qa=process.env.TODO_TASK_PERIOD_QA==='1';
const snapshot=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));
async function setup(p){const d=initialState(),today=dayKey(),a=newTask('业务浮层测试','inbox',today,'a');d.tasks=[{...a,duration:60,...(qa?{taskPeriod:{start:today,end:shiftDay(today,2)}}:{})},newTask('第二项','inbox',today,'b')];d.templates=[{id:'template-a',name:'测试模板',task:a}];await p.addInitScript(d=>localStorage.setItem('todo-workbench-v1',JSON.stringify(d)),d);await p.goto('/');return today}
async function clean(p){await expect(p.locator('.dialog[data-state=closed],.overlay[data-state=closed],[data-anchored-popup][data-state=closed]')).toHaveCount(0)}
async function exit(d,label,selector){const result=await d.evaluate((e,{label,selector})=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>{observer.disconnect();reject(Error('missing exit'))},2000);const observer=new MutationObserver(()=>{if(e.dataset.state!=='closed')return;clearTimeout(timer);observer.disconnect();resolve({body:!!e.querySelector(selector),animation:getComputedStyle(e).animationName,inert:e.inert,pointer:getComputedStyle(e).pointerEvents})});observer.observe(e,{attributes:true,attributeFilter:['data-state']});const b=[...e.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===label||b.textContent.trim()===label);if(!b){clearTimeout(timer);observer.disconnect();reject(Error('missing button '+label));return}b.click()}),{label,selector});expect(result.body).toBe(true);expect(result.animation).not.toBe('none');expect(result.inert).toBe(true);expect(result.pointer).toBe('none')}
test('时间线周期退出保留正文，取消与重新编辑不修改原数据',async({page})=>{test.skip(!qa,'隔离QA');const today=await setup(page);await page.locator('.rail').getByRole('button',{name:'项目时间线',exact:true}).click();await page.getByRole('button',{name:'编辑周期',exact:true}).click();const trigger=page.getByRole('button',{name:'编辑周期 业务浮层测试'}),d=page.getByRole('dialog',{name:'调整任务周期'});await trigger.click();await d.getByRole('textbox',{name:'时间线周期结束'}).fill(shiftDay(today,4));await exit(d,'取消','.task-period-editor');await clean(page);await expect(trigger).toBeFocused();await trigger.click();await expect(d.getByRole('textbox',{name:'时间线周期结束'})).toHaveValue(shiftDay(today,2));await page.keyboard.press('Escape');await clean(page);expect((await snapshot(page)).tasks[0].taskPeriod).toEqual({start:today,end:shiftDay(today,2)})});
test('里程碑退出保持真实正文，重开丢弃未提交日期',async({page})=>{const today=await setup(page);await page.locator('.rail').getByRole('button',{name:'项目时间线',exact:true}).click();await page.locator('.timeline-display-settings summary').click();await page.getByRole('checkbox',{name:'显示里程碑'}).check();const trigger=page.getByRole('button',{name:'设置里程碑 业务浮层测试'}),d=page.getByRole('dialog',{name:'编辑里程碑'});await trigger.click();const initial=await d.getByRole('textbox',{name:'里程碑日期'}).inputValue();await d.getByRole('textbox',{name:'里程碑日期'}).fill(shiftDay(today,4));await exit(d,'取消','.custom-field-form');await clean(page);await expect(trigger).toBeFocused();await trigger.click();await expect(d.getByRole('textbox',{name:'里程碑日期'})).toHaveValue(initial);await page.keyboard.press('Escape');await clean(page);await expect(page.locator('[data-milestone-task]')).toHaveCount(0)});
test('批量编辑和延期取消：退出正文完整，不改变任务，重开重置',async({page})=>{const today=await setup(page);await page.locator('[data-view-key=inbox]').click();await page.locator('[data-row-id=a] .task-body').click({modifiers:['ControlOrMeta']});const props=page.getByRole('button',{name:'批量属性',exact:true}),d=page.getByRole('dialog',{name:'批量属性编辑'});await props.click();const field=d.getByRole('spinbutton',{name:'批量预计时长'});await field.fill('75');await field.press('Enter');await d.getByRole('button',{name:'预览修改'}).click();await exit(d,'取消','.professional-preview');await clean(page);await props.click();await expect(field).toHaveValue('30');await page.keyboard.press('Escape');await clean(page);await page.getByRole('button',{name:'批量延期',exact:true}).click();const delay=page.getByRole('dialog',{name:'批量延期'});await delay.getByRole('button',{name:'一周',exact:true}).click();await exit(delay,'取消','.postpone-preview');await clean(page);expect((await snapshot(page)).tasks.map(t=>[t.date,t.duration])).toEqual([[today,60],[today,30]])});
test('批量创建取消保留退出预览，模板列表退出保留内容',async({page})=>{await setup(page);await page.getByRole('button',{name:'分组、排序与顺序'}).click();await page.getByRole('menuitem',{name:'批量创建',exact:true}).click();const d=page.getByRole('dialog',{name:'批量创建任务'});await d.getByRole('textbox',{name:'批量任务文本'}).fill('未提交任务');await exit(d,'取消','.professional-preview');await clean(page);expect((await snapshot(page)).tasks).toHaveLength(2);const trigger=page.getByRole('button',{name:/任务模板/}),templates=page.getByRole('dialog',{name:'任务模板'});await trigger.click();await expect(templates.getByRole('button',{name:'测试模板'})).toBeVisible();await exit(templates,'关闭','.professional-preview');await clean(page);await trigger.click();await templates.getByRole('button',{name:'测试模板'}).click();const create=page.getByRole('dialog',{name:'从模板创建任务'});await expect(create).toBeVisible();await create.getByRole('button',{name:'取消',exact:true}).click();await expect(templates).toBeVisible();await page.keyboard.press('Escape');await clean(page);expect((await snapshot(page)).tasks).toHaveLength(2)});

test('批量延期按实际结果提示部分跳过，并支持整体撤销',async({page})=>{
 const d=initialState(),today=dayKey(),tomorrow=shiftDay(today,1),reminder=tomorrow+'T08:00';
 d.tasks=[{...newTask('可延期待办','inbox',today,'delay-ok'),time:'09:00',duration:45,reminderAt:reminder},
  newTask('未安排日期','inbox','','delay-skip')];
 await page.addInitScript(d=>localStorage.setItem('todo-workbench-v1',JSON.stringify(d)),d);
 await page.goto('/');await page.locator('[data-view-key=inbox]').click();
 await page.locator('[data-row-id=delay-ok] .task-body').click({modifiers:['ControlOrMeta']});
 await page.getByRole('button',{name:'全选',exact:true}).click();
 await page.getByRole('button',{name:'批量延期',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'批量延期'});
 await expect(dialog.getByRole('status')).toContainText('可延期 1 项 · 跳过 1 项');
 await dialog.getByRole('button',{name:'应用延期'}).press('Enter');
 await expect(dialog).toHaveCount(0);
 await expect(page.getByRole('status').filter({hasText:'已延期 1 项，跳过 1 项，可撤销'})).toBeVisible();
 const read=async()=> (await snapshot(page)).tasks.map(({date,time,duration,reminderAt})=>[date,time,duration,reminderAt]);
 await expect.poll(read).toEqual([[tomorrow,'09:00',45,reminder],['','',30,'']]);
 await page.getByRole('button',{name:'撤销',exact:true}).click();
 await expect.poll(read).toEqual([[today,'09:00',45,reminder],['','',30,'']]);
 await page.locator('[data-row-id=delay-skip] .task-body').click();
 await page.locator('[data-row-id=delay-skip] .task-body').click({modifiers:['Shift']});
 await page.getByRole('button',{name:'批量延期',exact:true}).click();
 await expect(dialog.getByRole('button',{name:'应用延期'})).toBeDisabled();
 await expect(dialog.getByRole('status')).toContainText('可延期 0 项 · 跳过 1 项');
});
