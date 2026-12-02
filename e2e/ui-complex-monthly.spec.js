import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
import {chooseOption} from './select-helper.js';
const qa=process.env.TODO_COMPLEX_RECURRENCE_QA==='1';
test('复杂月度入口隔离与真实重复实例',async({page})=>{
 const date=dayKey(),state=initialState();state.tasks=[newTask('复杂账单','inbox',date)];
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},state);
 await page.goto('/');
 await page.locator('.task-body').filter({hasText:'复杂账单'}).click();
 await page.getByRole('button',{name:'重复',exact:true}).click();
 const rule=page.getByRole('combobox',{name:'重复规则'});
 if(!qa){await rule.click();await expect(page.getByRole('option',{name:'复杂月度（隔离测试）'})).toHaveCount(0);return}
 await chooseOption(rule,'monthly-rule');
 await chooseOption(page.getByRole('combobox',{name:'复杂月度方式'}),'weekday');
 await chooseOption(page.getByRole('combobox',{name:'月度星期'}),'3');
 await page.getByRole('dialog',{name:'重复设置'}).getByRole('button',{name:'确定',exact:true}).click();
 const snapshot=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks);
 await expect.poll(async()=>[ (await snapshot())[0].repeat,(await snapshot())[0].monthlyRule]).toEqual(['monthly-rule',{mode:'weekday',ordinal:1,weekday:3}]);
 await page.reload();
 await page.getByRole('button',{name:'完成 复杂账单',exact:true}).click();
 await expect.poll(async()=> (await snapshot()).length).toBe(2);
 const tasks=await snapshot(),next=tasks.find(t=>t.status==='pending');
 const [y,m]=date.split('-').map(Number),first=new Date(y,m,1,12);
 first.setDate(1+(3-first.getDay()+7)%7);
 expect(next.date).toBe(dayKey(first));
 expect(next.monthlyRule).toEqual({mode:'weekday',ordinal:1,weekday:3});
});
