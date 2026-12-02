import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey,shiftDay} from '../src/domain.js';
import {chooseOption} from './select-helper.js';
const qa=process.env.TODO_TASK_PERIOD_QA==='1';
function seed(){const s=initialState(),today=dayKey();const make=(id,title,offset,days,deps=[])=>({...newTask(title,'work',shiftDay(today,offset),id),dependsOn:deps,...(qa?{taskPeriod:{start:shiftDay(today,offset),end:shiftDay(today,offset+days-1)}}:{})});
 s.tasks=[make('a','需求分析',0,2),make('b','功能开发',2,5,['a']),make('c','文档整理',2,2,['a']),make('d','联调验收',7,3,['b','c']),make('e','正式验收',10,1,['d'])];return s}
async function setup(page,s,mobile=false){await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},s);await page.goto('/');if(mobile){await page.locator('.mobile-nav').getByRole('button',{name:'更多',exact:true}).click();await page.getByRole('button',{name:'项目时间线',exact:true}).click()}else await page.locator('.rail').getByRole('button',{name:'项目时间线',exact:true}).click();await page.locator('.timeline-display-settings summary').click()}
test('清单CPM、时差与高亮，假设及显示开关持久化且不改任务',async({page})=>{
 const s=seed();await setup(page,s);
 const toggle=page.getByRole('checkbox',{name:'关键路径',exact:true}),panel=page.getByRole('region',{name:'关键路径分析',exact:true}),assume=panel.getByRole('checkbox',{name:'允许无明确周期的单日计划按 1 天估算'});
 await expect(panel).toHaveCount(0);await toggle.check();await expect(panel.getByText('请先选择一个清单，避免将无关项目合并分析。')).toBeVisible();
 await chooseOption(page.getByRole('combobox',{name:'时间线清单'}),'work');
 if(!qa){await expect(panel.getByText('数据不足，未计算关键路径')).toBeVisible();await assume.check()}
 await expect(panel.locator('[data-cpm-duration]')).toHaveText(qa?'11 天':'4 天');
 await expect(page.locator('[data-timeline-task=b]')).toHaveAttribute('data-critical','true');
 if(qa)await expect(page.locator('[data-timeline-task=c]')).not.toHaveAttribute('data-critical','true');
 else await expect(page.locator('[data-timeline-task=c]')).toHaveAttribute('data-critical','true');
 await page.getByRole('checkbox',{name:'显示依赖',exact:true}).check();await expect(page.locator('[data-dependency-from=a][data-dependency-to=b]')).toHaveAttribute('data-critical-edge','true');
 await page.locator('.timeline-scroll').scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/timeline-cpm-chart.png',animations:'disabled'});
 const detail=page.getByRole('region',{name:'关键路径明细',exact:true});await detail.getByText('任务时差与模型时间',{exact:true}).click();await expect(detail.locator('[data-cpm-task=c] td').last()).toHaveText(qa?'3':'0');
 await detail.getByRole('checkbox',{name:'仅关键任务'}).check();await expect(detail.locator('[data-cpm-task]')).toHaveCount(qa?4:5);
 await page.screenshot({path:'test-results/timeline-cpm-desktop.png',animations:'disabled'});
 if(qa){await page.getByRole('button',{name:'编辑周期',exact:true}).click();await expect(panel).toHaveCount(0);await expect(detail).toHaveCount(0);await page.getByRole('button',{name:'退出周期编辑'}).click();await expect(panel.locator('[data-cpm-duration]')).toHaveText('11 天')}
 await page.reload();await page.locator('.rail').getByRole('button',{name:'项目时间线',exact:true}).click();await page.locator('.timeline-display-settings summary').click();await expect(toggle).toBeChecked();await chooseOption(page.getByRole('combobox',{name:'时间线清单'}),'work');await expect(panel.locator('[data-cpm-duration]')).toHaveText(qa?'11 天':'4 天');
 await toggle.uncheck();await expect(page.locator('[data-critical=true]')).toHaveCount(0);
 const actual=await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks);expect(actual.map(t=>[t.id,t.date,t.taskPeriod,t.dependsOn])).toEqual(s.tasks.map(t=>[t.id,t.date,t.taskPeriod,t.dependsOn]));
});
test('未安排任务阻止模型工期；390px显示完整不溢出',async({page})=>{
 const s=seed();s.tasks.push(newTask('无安排任务','work','','missing'));
 await page.setViewportSize({width:390,height:844});await setup(page,s,true);
 await page.getByRole('checkbox',{name:'关键路径',exact:true}).check();await chooseOption(page.getByRole('combobox',{name:'时间线清单'}),'work');
 const panel=page.getByRole('region',{name:'关键路径分析',exact:true});await panel.getByRole('checkbox',{name:'允许无明确周期的单日计划按 1 天估算'}).check();
 await expect(panel.getByText('数据不足，未计算关键路径')).toBeVisible();await expect(panel.getByRole('button',{name:'无安排任务',exact:true})).toBeVisible();await expect(panel.locator('[data-cpm-duration]')).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await panel.scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/timeline-cpm-mobile.png',animations:'disabled'});
});
