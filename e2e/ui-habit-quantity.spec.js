import {test,expect} from '@playwright/test';
import {initialState,dayKey,shiftDay} from '../src/domain.js';
import {chooseOption} from './select-helper.js';
const qa=process.env.TODO_HABIT_QUANTITY_QA==='1';
async function seed(page,state){
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},state);
 await page.goto('/');
 await page.locator('.rail').getByRole('button',{name:'习惯',exact:true}).click();
}
const snapshot=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));
test('创建定量习惯、多次累加、修改删除、月历与刷新恢复',async({page})=>{
 const today=dayKey();await seed(page,initialState());
 const kind=page.getByRole('combobox',{name:'习惯记录方式'});
 if(!qa){await expect(kind).toHaveCount(0);return}
 await chooseOption(kind,'quantity');
 await page.getByRole('textbox',{name:'习惯名称'}).fill('定量阅读');
 await page.getByRole('button',{name:'添加',exact:true}).click();
 const row=page.locator('.habit-row').filter({hasText:'定量阅读'});
 const increment=row.getByRole('button',{name:'定量阅读 增加 10 分钟'});
 await increment.click();await increment.click();
 await expect(row.getByText('20 / 30 分钟',{exact:true})).toBeVisible();
 expect((await snapshot(page)).habits[0].days).toEqual([]);
 await increment.click();
 await expect.poll(async()=>(await snapshot(page)).habits[0].days).toEqual([today]);
 await page.reload();await page.locator('.rail').getByRole('button',{name:'习惯',exact:true}).click();
 await expect(row.getByText('30 / 30 分钟',{exact:true})).toBeVisible();
 await row.getByRole('button',{name:'记录详情'}).click();
 const dialog=page.getByRole('dialog',{name:'定量阅读 · 定量记录'});
 await expect(dialog.getByRole('button',{name:today+' 30 分钟',exact:true})).toHaveAttribute('data-level','done');
 await dialog.getByRole('button',{name:/删除记录 /}).first().click();
 await expect(dialog.getByRole('button',{name:today+' 20 分钟',exact:true})).toHaveAttribute('data-level','partial');
 await expect.poll(async()=>(await snapshot(page)).habits[0].days).toEqual([]);
 const field=dialog.getByRole('spinbutton',{name:/修改记录 /}).first();await field.fill('25');await field.press('Enter');
 await expect.poll(async()=>(await snapshot(page)).habits[0].days).toEqual([today]);
 await expect.poll(async()=>Math.round((await field.boundingBox()).width)).toBeGreaterThanOrEqual(65);
 await page.screenshot({path:'test-results/habit-quantity-desktop.png',animations:'disabled'});
});
test('月度补记与规划共享同一记录，不允许未来打卡',async({page})=>{
 test.skip(!qa,'隔离QA才允许定量数据');
 const today=dayKey(),yesterday=shiftDay(today,-1),state=initialState();
 state.habits=[{id:'habit',name:'饮水',days:[],weeklyGoal:7,includeInPlan:true,quantity:{target:2000,step:500,unit:'ml',startedOn:yesterday,records:[]}}];
 await seed(page,state);
 await page.locator('.habit-row').getByRole('button',{name:'记录详情'}).click();
 const dialog=page.getByRole('dialog',{name:'饮水 · 定量记录'});
 if(yesterday.slice(0,7)!==today.slice(0,7))await dialog.getByRole('button',{name:'上一月'}).click();
 await dialog.getByRole('button',{name:yesterday+' 0 ml',exact:true}).click();
 await dialog.getByRole('button',{name:'添加记录',exact:true}).click();
 await expect.poll(async()=>(await snapshot(page)).habits[0].quantity.records[0].date).toBe(yesterday);
 await page.keyboard.press('Escape');
 await page.locator('.rail').getByRole('button',{name:'每日规划',exact:true}).click();
 const plan=page.getByRole('region',{name:'规划习惯'});
 await plan.getByRole('button',{name:'饮水 增加 500 ml'}).click();
 await expect.poll(async()=>(await snapshot(page)).habits[0].quantity.records.length).toBe(2);
 expect((await snapshot(page)).habits[0].days).toEqual([]);
 await page.locator('.rail').getByRole('button',{name:'习惯',exact:true}).click();
 await page.setViewportSize({width:390,height:844});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'test-results/habit-quantity-mobile.png',animations:'disabled'});
});
