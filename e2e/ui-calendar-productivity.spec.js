import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey,shiftDay} from '../src/domain.js';
import {chooseOption} from './select-helper.js';
async function seed(page,state){
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},state);
 await page.goto('/');
}
test('年度规则仍保存兼容月周期字段',async({page})=>{
 const state=initialState();state.tasks=[newTask('年度续费','inbox',dayKey())];
 await seed(page,state);
 await page.locator('.task-body').filter({hasText:'年度续费'}).click();
 await page.getByRole('button',{name:'重复',exact:true}).click();
 await chooseOption(page.getByRole('combobox',{name:'重复规则'}),'yearly');
 await page.getByRole('dialog',{name:'重复设置'}).getByRole('button',{name:'确定',exact:true}).click();
 const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks[0]);
 await expect.poll(async()=>[(await read()).repeat,(await read()).interval]).toEqual(['monthly',12]);
 await page.reload();await page.locator('.task-body').filter({hasText:'年度续费'}).click();
 await page.getByRole('button',{name:'重复',exact:true}).click();
 await expect(page.getByRole('combobox',{name:'重复规则'})).toHaveAttribute('data-value','yearly');
});
test('年度热力、只读未来预测及筛选不改变任务记录',async({page})=>{
 const today=dayKey(),tomorrow=shiftDay(today,1),state=initialState();
 const recurring={...newTask('每日阅读','work',today),repeat:'daily',repeatCount:3,tags:[]};
 state.tasks=[recurring,newTask('私人日程','personal',tomorrow)];
 await seed(page,state);
 const snapshot=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks);
 const before=await snapshot();
 await page.getByRole('button',{name:'日历',exact:true}).click();
 await page.getByRole('button',{name:'未来重复预测',exact:true}).click();
 await expect(page.locator('.workspace-event-forecast').first()).toBeVisible();
 await page.getByRole('button',{name:'年度日历',exact:true}).click();
 const year=page.getByRole('region',{name:'年度日历'});
 await expect(year).toBeVisible();
 if(tomorrow.slice(0,4)!==today.slice(0,4))await year.getByRole('button',{name:'下一年'}).click();
 await expect(year.getByRole('button',{name:tomorrow+' · 2 项日程',exact:true})).toBeVisible();
 await chooseOption(page.getByRole('combobox',{name:'日历清单筛选'}),'work');
 await expect(year.getByRole('button',{name:tomorrow+' · 1 项日程',exact:true})).toBeVisible();
 await page.setViewportSize({width:390,height:844});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'test-results/calendar-year-mobile.png',animations:'disabled'});
 await year.getByRole('button',{name:tomorrow+' · 1 项日程',exact:true}).click();
 await expect(year).toHaveCount(0);
 await expect(page.locator('.workspace-event-forecast').first()).toBeVisible();
 expect(await snapshot()).toEqual(before);
});
test('月末重复沿用日期锚点且不改变当前任务日期',async({page})=>{
 const state=initialState();const date=dayKey();state.tasks=[{...newTask('月末账单','inbox',date),repeat:'monthly'}];await seed(page,state);
 await page.locator('.task-body').filter({hasText:'月末账单'}).click();
 await page.getByRole('button',{name:'重复',exact:true}).click();
 await chooseOption(page.getByRole('combobox',{name:'月度重复日期'}),'31');
 await page.getByRole('dialog',{name:'重复设置'}).getByRole('button',{name:'确定',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>{const t=JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks[0];return [t.repeat,t.date,t.anchor]})).toEqual(['monthly',date,31]);
});
