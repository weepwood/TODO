import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey,shiftDay} from '../src/domain.js';
function seed(){const s=initialState(),today=dayKey();s.tasks=[{...newTask('执行任务','work',today,'a'),duration:120,stage:'doing',checklist:[{id:'a1',text:'A',done:true},{id:'a2',text:'B',done:false}]},{...newTask('完成任务','work',shiftDay(today,-1),'b'),duration:60,status:'completed',completedAt:new Date().toISOString()},newTask('未安排任务','work','','c')];return s}
async function setup(page,mobile=false){const s=seed();await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},s);await page.goto('/');if(mobile){await page.locator('.mobile-nav').getByRole('button',{name:'更多',exact:true}).click();await page.getByRole('button',{name:'项目时间线',exact:true}).click()}else await page.locator('.rail').getByRole('button',{name:'项目时间线',exact:true}).click();return s}
test('预设创建、切换、重命名、确认更新与删除，保留标记和任务',async({page})=>{
 const s=await setup(page),trigger=page.getByRole('button',{name:/^时间线预设/}),dialog=page.getByRole('dialog',{name:'时间线预设'}),display=page.locator('.timeline-display-settings'),overview=page.getByRole('region',{name:'项目进度概览'});
 await expect(display).not.toHaveAttribute('open','');await trigger.click();await dialog.getByRole('button',{name:'应用时间线 长期交付规划'}).click();await expect(trigger).toBeFocused();
 await expect(page.locator('.timeline-scroll')).toHaveAttribute('data-scale','month');await expect(overview.locator('[data-weighted-progress]')).toHaveText('66%');await expect(overview).toContainText('覆盖 2/3 项有效任务，180/210 分钟');
 await page.getByRole('button',{name:'设置里程碑 执行任务'}).click();const md=page.getByRole('dialog',{name:'编辑里程碑'});await md.getByRole('textbox',{name:'里程碑日期'}).fill(dayKey());await md.getByRole('button',{name:'保存里程碑'}).click();await expect(page.locator('[data-milestone-task=a]')).toBeVisible();
 await trigger.click();await dialog.getByRole('button',{name:'保存当前时间线'}).click();await dialog.getByRole('textbox',{name:'时间线预设名称'}).fill('交付视图');await dialog.getByRole('button',{name:'保存预设'}).click();await expect(dialog.getByRole('button',{name:'应用时间线 交付视图'})).toBeVisible();
 await dialog.getByRole('button',{name:'应用时间线 日常任务安排'}).click();await expect(overview).toHaveCount(0);await expect(page.locator('[data-milestone-task]')).toHaveCount(0);
 await trigger.click();await dialog.getByRole('button',{name:'应用时间线 交付视图'}).click();await expect(page.locator('[data-milestone-task=a]')).toBeVisible();
 await page.getByRole('button',{name:'放大时间线'}).click();await trigger.click();await dialog.getByRole('button',{name:'重命名时间线 交付视图'}).click();await dialog.getByRole('textbox',{name:'时间线预设名称'}).fill('交付计划');await dialog.getByRole('button',{name:'保存预设'}).click();
 await dialog.getByRole('button',{name:'更新时间线 交付计划'}).click();await dialog.getByRole('button',{name:'取消操作'}).click();await dialog.getByRole('button',{name:'应用时间线 交付计划'}).click();await expect(page.getByRole('slider',{name:'时间线缩放'})).toHaveValue('100');
 await page.getByRole('button',{name:'放大时间线'}).click();await trigger.click();await dialog.getByRole('button',{name:'更新时间线 交付计划'}).click();await dialog.getByRole('button',{name:'确认更新预设'}).click();await dialog.getByRole('button',{name:'关闭',exact:true}).click();
 await page.reload();await page.locator('.rail').getByRole('button',{name:'项目时间线',exact:true}).click();await expect(trigger).toContainText('交付计划');await expect(page.getByRole('slider',{name:'时间线缩放'})).toHaveValue('110');
 await trigger.click();await dialog.getByRole('button',{name:'删除时间线 交付计划'}).click();await dialog.getByRole('button',{name:'确认删除预设'}).click();await expect(dialog.getByRole('button',{name:'应用时间线 交付计划'})).toHaveCount(0);await dialog.getByRole('button',{name:'关闭',exact:true}).click();
 await expect(page.locator('[data-milestone-task=a]')).toBeVisible();await expect(overview.locator('[data-weighted-progress]')).toHaveText('66%');
 await page.screenshot({path:'test-results/timeline-presets-desktop.png',animations:'disabled'});
 await page.locator('[data-milestone-task=a] .timeline-milestone-marker').click();await md.getByRole('button',{name:'移除标记'}).click();await expect(page.locator('[data-milestone-task=a]')).toHaveCount(0);await expect(display.locator('summary')).toBeFocused();
 const actual=await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks);expect(actual.map(t=>[t.id,t.date,t.status])).toEqual(s.tasks.map(t=>[t.id,t.date,t.status]));
});
test('390px显示选项、进度汇总与预设对话框',async({page})=>{
 await page.setViewportSize({width:390,height:844});await setup(page,true);const trigger=page.getByRole('button',{name:/^时间线预设/}),dialog=page.getByRole('dialog',{name:'时间线预设'});
 await trigger.click();await expect(dialog).toHaveAttribute('data-sheet','true');await dialog.getByRole('button',{name:'应用时间线 项目执行管理'}).click();await page.locator('.timeline-display-settings summary').click();await expect(page.getByRole('checkbox',{name:'项目进度',exact:true})).toBeChecked();await expect(page.getByRole('checkbox',{name:'按阶段分组'})).toBeChecked();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:'test-results/timeline-presets-mobile.png',animations:'disabled'});
});
