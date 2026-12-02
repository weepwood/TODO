import {test,expect} from '@playwright/test';
import {initialState,dayKey,shiftDay} from '../src/domain.js';
const qa=process.env.TODO_HABIT_QUANTITY_QA==='1';
async function seed(page,state){
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},state);
 await page.goto('/');await page.locator('.rail').getByRole('button',{name:'习惯',exact:true}).click();
}
const snapshot=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));
test('普通习惯月历跨月补记取消，不可选择未来日期',async({page})=>{
 const today=dayKey(),state=initialState();
 state.habits=[{id:'h',name:'普通阅读',days:[],weeklyGoal:5}];await seed(page,state);
 await page.getByRole('button',{name:'月度记录',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'普通阅读 · 月度记录'});
 const tomorrow=shiftDay(today,1);
 if(tomorrow.slice(0,7)===today.slice(0,7))await expect(dialog.getByRole('button',{name:tomorrow+' 未打卡'})).toBeDisabled();
 await dialog.getByRole('button',{name:'上一月'}).click();
 const first=shiftDay(today.slice(0,7)+'-01',-1);
 await dialog.getByRole('button',{name:first+' 未打卡'}).click();
 await expect.poll(async()=>(await snapshot(page)).habits[0].days).toEqual([first]);
 await dialog.getByRole('button',{name:first+' 已打卡'}).click();
 await expect.poll(async()=>(await snapshot(page)).habits[0].days).toEqual([]);
});
test('周期独立设置与目标次日生效，保留今日达标',async({page})=>{
 test.skip(!qa,'隔离QA才允许版本规则');
 const today=dayKey(),state=initialState();
 state.habits=[{id:'h',name:'定量阅读',days:[today],weeklyGoal:7,quantity:{target:30,step:10,unit:'分钟',startedOn:today,records:[{id:'r',date:today,amount:30}]}}];
 await seed(page,state);
 await page.locator('.habit-management summary').click();await page.getByRole('button',{name:'习惯周期',exact:true}).click();
 const rhythm=page.getByRole('dialog',{name:'定量阅读 · 习惯周期'});
 await rhythm.getByRole('button',{name:'习惯星期六',exact:true}).click();
 await rhythm.getByRole('button',{name:'习惯星期日',exact:true}).click();
 await rhythm.getByRole('button',{name:'保存周期'}).click();
 await expect.poll(async()=>(await snapshot(page)).habits[0].rhythm?.[0].goal).toBe(5);
 expect((await snapshot(page)).habits[0].includeInPlan).toBeUndefined();
 await page.getByRole('button',{name:'记录详情'}).click();
 const dialog=page.getByRole('dialog',{name:'定量阅读 · 定量记录'});
 await dialog.getByText('调整每日目标与历史版本',{exact:true}).click();
 const target=dialog.getByRole('spinbutton',{name:'新每日目标'});
 await target.fill('60');await target.press('Enter');
 await dialog.getByRole('button',{name:'保存新目标'}).click();
 await expect.poll(async()=>(await snapshot(page)).habits[0].quantity.targetVersions).toEqual([{from:shiftDay(today,1),target:60}]);
 expect((await snapshot(page)).habits[0].days).toEqual([today]);
 await expect(page.getByText('30 / 30 分钟',{exact:true})).toBeVisible();
 await page.reload();await page.locator('.rail').getByRole('button',{name:'习惯',exact:true}).click();
 await page.getByRole('button',{name:'记录详情'}).click();
 await dialog.getByText('调整每日目标与历史版本',{exact:true}).click();
 await expect(dialog.getByText(shiftDay(today,1)+' · 60 分钟',{exact:true})).toBeVisible();
 await page.screenshot({path:'test-results/habit-rhythm.png',animations:'disabled'});
});
