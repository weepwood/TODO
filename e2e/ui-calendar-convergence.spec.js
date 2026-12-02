import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey,shiftDay} from '../src/domain.js';
import {chooseOption} from './select-helper.js';
async function seed(page,width=1440,theme='light'){
 await page.setViewportSize({width,height:900});
 const state=initialState(),date=shiftDay(dayKey(),2);state.theme=theme;
 state.tasks=[{...newTask('计划任务','work',date,'a'),time:'09:00',duration:60,planMinutes:45},newTask('待安排任务','work',date,'b'),{...newTask('私人任务','personal',date,'p'),time:'11:00',duration:30}];
 state.sessions=[{id:'s',taskId:'a',mode:'focus',seconds:1250,startedAt:date+'T09:00:00'},{id:'u',taskId:null,mode:'stopwatch',seconds:120,startedAt:date+'T10:00:00'},{id:'r',mode:'break',seconds:300,startedAt:date+'T10:00:00'}];
 await page.addInitScript(s=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(s))},state);await page.goto('/');return date;
}
const snapshot=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));
const panes=p=>p.getByRole('group',{name:'日历工作区'});
for(const [width,theme] of [[1440,'light'],[390,'dark']])test('日历内规划、日期往返、筛选恢复及实际记录 '+width,async({page})=>{
 const date=await seed(page,width,theme);await page.locator('.rail').getByRole('button',{name:'日历',exact:true}).click();
 await page.getByLabel('联动日期',{exact:true}).fill(date);
 await page.locator('.calendar-main').getByRole('tab',{name:'周',exact:true}).click();
 await chooseOption(page.getByRole('combobox',{name:'日历清单筛选'}),'work');
 await expect(page.locator('.workspace-event-task').filter({hasText:'计划任务'})).toBeVisible();
 const before=await snapshot(page);
 await panes(page).getByRole('button',{name:'每日规划视图'}).click();
 await expect(page.locator('[data-workspace-module=calendar]')).toBeVisible();await expect(page.getByLabel('规划日期',{exact:true})).toHaveValue(date);await expect(page.locator('.calendar-main')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'智能安排',exact:true})).toHaveCount(0);
 await expect(page.getByLabel('工作开始时间',{exact:true})).toBeHidden();
 await page.getByRole('button',{name:/^规划设置/}).click();await expect(page.getByRole('button',{name:'智能安排',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'智能安排',exact:true}).click();await expect(page.getByRole('dialog',{name:'智能时间安排'})).toBeVisible();await page.getByRole('dialog',{name:'智能时间安排'}).getByRole('button',{name:'关闭',exact:true}).click();
 await page.getByRole('button',{name:/^收起规划设置/}).click();
 const comparison=page.locator('.planner-comparison');await comparison.locator('summary').click();
 await expect(comparison).toContainText('75 分钟');await expect(comparison).toContainText('22 分 50 秒');await expect(comparison).toContainText('未绑定任务');
 await expect(comparison).toContainText('暂停区间与历史计划快照未记录');
 await page.locator('.task-content').evaluate(e=>e.scrollTop=0);
 await page.screenshot({path:'test-results/calendar-convergence-'+width+'.png',animations:'disabled'});
 await page.getByRole('button',{name:'后一天',exact:true}).click();
 const next=shiftDay(date,1);await expect(page.getByLabel('规划日期',{exact:true})).toHaveValue(next);
 await panes(page).getByRole('button',{name:'日历视图',exact:true}).click();
 await expect(page.getByLabel('联动日期',{exact:true})).toHaveValue(next);
 await expect(page.locator('.calendar-main').getByRole('tab',{name:'周',exact:true})).toHaveAttribute('aria-selected','true');await expect(page.getByRole('combobox',{name:'日历清单筛选'})).toContainText('工作');
 expect((await snapshot(page)).tasks).toEqual(before.tasks);expect((await snapshot(page)).sessions).toEqual(before.sessions);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test('今日规划进入日历工作区，关闭规划回退且保留独立入口',async({page})=>{
 await seed(page);await page.getByRole('button',{name:/^今日规划/}).click();
 await expect(page.locator('[data-workspace-module=calendar] .planner')).toBeVisible();
 await page.locator('.rail').getByRole('button',{name:'每日规划',exact:true}).click();
 await expect(page.locator('[data-workspace-module=planner] .planner')).toBeVisible();
 await page.getByRole('button',{name:'查看日历',exact:true}).click();await panes(page).getByRole('button',{name:'每日规划视图'}).click();
 await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'功能管理',exact:true}).click();
 await page.getByRole('switch',{name:'显示每日规划'}).click();await page.keyboard.press('Escape');
 await expect(page.locator('.calendar-main')).toBeVisible();await expect(panes(page)).toHaveCount(0);
});

test('嵌入规划实际安排任务，往返年度日历及撤销保持一致',async({page})=>{
 const date=await seed(page);await page.locator('.rail').getByRole('button',{name:'日历',exact:true}).click();
 await page.getByLabel('联动日期',{exact:true}).fill(date);
 await page.getByRole('button',{name:'年度日历',exact:true}).click();
 await panes(page).getByRole('button',{name:'每日规划视图'}).click();
 const backlog=page.locator('.planner .unscheduled'),task=backlog.locator('.view-task').filter({hasText:'待安排任务'});await expect(task).toBeVisible();
 await backlog.getByRole('button',{name:'寻找空闲时间',exact:true}).click();
 await expect(task).toHaveCount(0);await expect.poll(async()=>(await snapshot(page)).tasks.find(t=>t.id==='b').time).toMatch(/^\d{2}:\d{2}$/);
 await panes(page).getByRole('button',{name:'日历视图',exact:true}).click();
 await expect(page.getByRole('region',{name:'年度日历'})).toBeVisible();
 await page.getByRole('button',{name:'返回月历'}).click();
 await expect(page.locator('.workspace-event-task').filter({hasText:'待安排任务'})).toBeVisible();
 await page.getByRole('button',{name:'撤销',exact:true}).click();
 await expect.poll(async()=>(await snapshot(page)).tasks.find(t=>t.id==='b').time).toBe('');
 await panes(page).getByRole('button',{name:'每日规划视图'}).click();await expect(task).toBeVisible();
});
