import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey,shiftDay} from '../src/domain.js';
const qa=process.env.TODO_TASK_PERIOD_QA==='1';
function seed(){
 const s=initialState(),today=dayKey(),task=(id,title,date,patch={})=>({...newTask(title,'work',date,id),...patch});
 s.tasks=[task('a','前置设计',shiftDay(today,2),qa?{taskPeriod:{start:today,end:shiftDay(today,2)}}:{}),task('b','功能开发',shiftDay(today,1),{dependsOn:['a','c','d'],...(qa?{taskPeriod:{start:shiftDay(today,1),end:shiftDay(today,3)}}:{})}),task('c','范围外依赖',shiftDay(today,45)),task('d','未安排依赖',''),task('e','独立前置',shiftDay(today,3)),task('f','独立后续',shiftDay(today,4),{dependsOn:['e']})];return s;
}
async function setup(page,s,mobile=false){
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},s);
 await page.goto('/');
 if(mobile){await page.locator('.mobile-nav').getByRole('button',{name:'更多',exact:true}).click();await page.getByRole('button',{name:'项目时间线',exact:true}).click()}
 else await page.locator('.rail').getByRole('button',{name:'项目时间线',exact:true}).click();
 await page.locator('.timeline-display-settings summary').click();
}
test('依赖连线、直接关系聚焦、阻塞及页外说明、缩放与持久化',async({page})=>{
 const s=seed();await setup(page,s);
 const toggle=page.getByRole('checkbox',{name:'显示依赖',exact:true}),lines=page.locator('[data-dependency-from]');
 await expect(toggle).not.toBeChecked();await expect(lines).toHaveCount(0);await toggle.check();
 await expect(lines).toHaveCount(2);await expect(page.locator('[data-dependency-from=a][data-dependency-to=b]')).toHaveAttribute('data-conflict','true');
 await expect(page.locator('[data-timeline-task=b]')).toHaveAttribute('data-dependency-blocked','true');
 await expect(page.locator('.timeline-dependency-summary')).toContainText('2 条可连线 · 2 条关联在当前页外');
 await page.getByRole('button',{name:'查看依赖 功能开发',exact:true}).click();
 await expect(lines).toHaveCount(1);
 const detail=page.getByRole('region',{name:'任务依赖详情'});
 await expect(detail.getByText('前置任务 · 3')).toBeVisible();
 await expect(detail.getByText('范围外依赖', {exact:true})).toBeVisible();
 await expect(detail.getByText('未安排依赖',{exact:true})).toBeVisible();
 await expect(detail.getByText(/计划日期冲突/).first()).toBeVisible();
 await expect(detail.getByText(/未安排 · 前置未完成/)).toBeVisible();
 await detail.getByRole('button',{name:'显示全部连线'}).click();await expect(lines).toHaveCount(2);
 const path=page.locator('[data-dependency-from=a][data-dependency-to=b]'),before=await path.getAttribute('d');
 await page.getByRole('button',{name:'放大时间线'}).click();await expect.poll(()=>path.getAttribute('d')).not.toBe(before);
 await page.screenshot({path:'test-results/timeline-dependencies-desktop.png',animations:'disabled'});
 if(qa){await page.getByRole('button',{name:'编辑周期',exact:true}).click();await expect(lines).toHaveCount(0);await page.getByRole('button',{name:'退出周期编辑'}).click();await expect(lines).toHaveCount(2)}
 await page.reload();await page.locator('.rail').getByRole('button',{name:'项目时间线',exact:true}).click();await page.locator('.timeline-display-settings summary').click();await expect(toggle).toBeChecked();await expect(lines).toHaveCount(2);
 await toggle.uncheck();await expect(lines).toHaveCount(0);
 const actual=await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks);
 expect(actual.map(t=>[t.id,t.date,t.taskPeriod,t.dependsOn])).toEqual(s.tasks.map(t=>[t.id,t.date,t.taskPeriod,t.dependsOn]));
});
test('390px依赖详情可达且不引起页面横向溢出',async({page})=>{
 await page.setViewportSize({width:390,height:844});await setup(page,seed(),true);
 await page.getByRole('checkbox',{name:'显示依赖',exact:true}).check();
 await page.getByRole('button',{name:'查看依赖 功能开发',exact:true}).click();
 const detail=page.getByRole('region',{name:'任务依赖详情'});await expect(detail.getByText('前置任务 · 3')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await detail.scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/timeline-dependencies-mobile.png',animations:'disabled'});
});
