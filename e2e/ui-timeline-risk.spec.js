import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey,shiftDay} from '../src/domain.js';
import {chooseOption} from './select-helper.js';
const qa=process.env.TODO_TASK_PERIOD_QA==='1';
function seed(){const s=initialState(),today=dayKey(),t=(id,title,date,p={})=>({...newTask(title,'work',date,id),...p});
 s.tasks=[t('a','逾期交付',today,{deadline:shiftDay(today,-1)}),t('b','待联调',today,{dependsOn:['c']}),t('c','前置开发',shiftDay(today,2)),t('d','无安排',''),t('e','远期任务',shiftDay(today,30)),t('f','交付标记',today),t('g','其他清单',today,{listId:'personal',deadline:shiftDay(today,-2)})];return s}
async function setup(page,s,mobile=false){await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},s);await page.goto('/');if(mobile){await page.locator('.mobile-nav').getByRole('button',{name:'更多',exact:true}).click();await page.getByRole('button',{name:'项目时间线',exact:true}).click()}else await page.locator('.rail').getByRole('button',{name:'项目时间线',exact:true}).click();await page.locator('.timeline-display-settings summary').click()}
test('风险范围独立于视窗、明细过滤、开关和任务数据保护',async({page})=>{
 const s=seed();await setup(page,s);const toggle=page.getByRole('checkbox',{name:'风险分析',exact:true}),panel=page.getByRole('region',{name:'项目风险分析',exact:true});
 await expect(panel).toHaveCount(0);await toggle.check();await chooseOption(page.getByRole('combobox',{name:'时间线清单'}),'work');
 await expect(panel.locator('[data-risk-count=high] strong')).toHaveText('2');await expect(panel.locator('[data-risk-count=unknown] strong')).toHaveText('1');await expect(panel.locator('[data-risk-count=clear] strong')).toHaveText('3');
 await expect(page.locator('[data-timeline-task=a]')).toHaveAttribute('data-risk-level','high');
 await page.getByRole('button',{name:'下一时间段'}).click();await expect(panel.locator('[data-risk-count=high] strong')).toHaveText('2');await page.getByRole('button',{name:'今天',exact:true}).click();
 await panel.getByText('风险任务与原因',{exact:true}).click();await expect(panel.locator('[data-risk-task]')).toHaveCount(2);
 await chooseOption(panel.getByRole('combobox',{name:'风险筛选'}),'unknown');await expect(panel.locator('[data-risk-task=d]')).toBeVisible();
 await chooseOption(panel.getByRole('combobox',{name:'风险筛选'}),'all');await expect(panel.locator('[data-risk-task]')).toHaveCount(6);
 await page.getByRole('checkbox',{name:'显示里程碑'}).check();await page.getByRole('button',{name:'设置里程碑 交付标记'}).click();const dialog=page.getByRole('dialog',{name:'编辑里程碑'});await dialog.getByRole('textbox',{name:'里程碑日期'}).fill(shiftDay(dayKey(),-1));await dialog.getByRole('button',{name:'保存里程碑'}).click();await expect(panel.locator('[data-risk-count=high] strong')).toHaveText('3');
 await page.getByRole('checkbox',{name:'显示里程碑'}).uncheck();await expect(panel.locator('[data-risk-count=high] strong')).toHaveText('2');
 await page.screenshot({path:'test-results/timeline-risk-desktop.png',animations:'disabled'});
 await panel.getByText('风险任务与原因',{exact:true}).click();await page.locator('.timeline-scroll').scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/timeline-risk-chart.png',animations:'disabled'});
 if(qa){await page.getByRole('button',{name:'编辑周期',exact:true}).click();await expect(panel).toHaveCount(0);await page.getByRole('button',{name:'退出周期编辑'}).click();await expect(panel).toBeVisible()}
 await page.reload();await page.locator('.rail').getByRole('button',{name:'项目时间线',exact:true}).click();await page.locator('.timeline-display-settings summary').click();await expect(toggle).toBeChecked();await chooseOption(page.getByRole('combobox',{name:'时间线清单'}),'work');await expect(panel.locator('[data-risk-count=high] strong')).toHaveText('2');
 await toggle.uncheck();await expect(panel).toHaveCount(0);await expect(page.locator('[data-risk-level]')).toHaveCount(0);
 const actual=await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks);expect(actual.map(t=>[t.id,t.date,t.deadline,t.dependsOn])).toEqual(s.tasks.map(t=>[t.id,t.date,t.deadline,t.dependsOn]));
});
test('390px风险原因与筛选不溢出',async({page})=>{
 await page.setViewportSize({width:390,height:844});await setup(page,seed(),true);await page.getByRole('checkbox',{name:'风险分析',exact:true}).check();const panel=page.getByRole('region',{name:'项目风险分析',exact:true});await panel.getByText('风险任务与原因',{exact:true}).click();await expect(panel.getByText('截止期限已过，任务尚未完成').first()).toBeVisible();await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await panel.scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/timeline-risk-mobile.png',animations:'disabled'});
});
