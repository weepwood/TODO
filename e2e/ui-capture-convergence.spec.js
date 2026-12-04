import {openQuickCapture} from './quick-capture-helper.js';
import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey,shiftDay} from '../src/domain.js';
const snapshot=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));
async function setup(page,width=1440){
 await page.setViewportSize({width,height:900});
 const s=initialState();s.tasks=[newTask('现有任务','inbox',dayKey(),'existing')];
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},s);
 await page.goto('/');
}
for(const width of [1440,390])test('连续录入保留今日视图、草稿及关闭的详情 '+width,async({page})=>{
 await setup(page,width);
 const input=page.getByRole('textbox',{name:'新任务名称'}),form=page.locator('.task-capture-toolbar .quick-add'),panel=page.getByRole('region',{name:'今日执行'});
 if(width===1440){const toggle=page.getByRole('button',{name:'切换详情面板'});if(await toggle.getAttribute('aria-expanded')==='true')await toggle.click()}
 await expect(page.locator('aside.details')).toHaveCount(0);
 await expect(panel.getByText('下一项建议')).toHaveCount(0);
 await expect.poll(()=>panel.locator('.today-execution-meta > span').evaluateAll(els=>els.every(e=>e.scrollWidth<=e.clientWidth+1&&getComputedStyle(e).whiteSpace==='nowrap'))).toBe(true);
 await input.fill('明天 !3');await expect(form.getByRole('button',{name:'添加',exact:true})).toBeDisabled();await input.press('Enter');expect((await snapshot(page)).tasks.length).toBe(1);
 await input.fill('普通任务');await expect(page.getByLabel('录入解析预览')).toHaveCount(0);
 await input.evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true})));expect((await snapshot(page)).tasks.length).toBe(1);
 await input.press('Enter');await expect(input).toHaveValue('');await expect(input).toBeFocused();await expect(page.locator('aside.details')).toHaveCount(0);await expect(page.locator('.task-body').filter({hasText:'普通任务'})).toBeVisible();
 await input.fill('未来任务 明天 09:30 !3');await expect(page.getByLabel('录入解析预览')).toContainText(shiftDay(dayKey(),1));await input.press('Enter');await expect(input).toHaveValue('');await expect(input).toBeFocused();
 await expect(page.locator('.workspace-title h1,.mobile-toolbar-title').first()).toHaveText('今天');await expect(page.locator('.task-body').filter({hasText:'未来任务'})).toHaveCount(0);
 await expect.poll(async()=>(await snapshot(page)).tasks.find(t=>t.title==='未来任务')?.date).toBe(shiftDay(dayKey(),1));
 await expect(page.getByRole('status').filter({hasText:'当前视图可能不显示'})).toBeVisible();
 await panel.getByRole('button',{name:'展开执行清单'}).click();await expect(panel.getByText('下一项建议')).toBeVisible();await panel.getByRole('button',{name:'收起执行清单'}).click();
 await expect(page.locator('.task-capture-toolbar').getByRole('button',{name:'批量创建',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'分组、排序与顺序'}).click();await expect(page.getByRole('menuitem',{name:'批量创建',exact:true})).toBeVisible();await page.keyboard.press('Escape');
 await page.screenshot({path:'test-results/capture-convergence-'+width+'.png',animations:'disabled'});
 await page.getByRole('button',{name:'完成 普通任务',exact:true}).click();await expect(page.getByRole('button',{name:'撤销完成',exact:true})).toBeVisible();await page.getByRole('button',{name:'撤销完成',exact:true}).click();await expect(page.locator('.task-body').filter({hasText:'普通任务'})).toBeVisible();
});
test('全局连续录入不清除列表草稿，取消后保留输入',async({page})=>{
 await setup(page);const listInput=page.getByRole('textbox',{name:'新任务名称'});await listInput.fill('列表草稿');
 await openQuickCapture(page);const dialog=page.getByRole('dialog',{name:'快速新建任务'}),input=dialog.getByRole('textbox',{name:'快速任务名称'});
 await input.fill('明天');await expect(dialog.getByRole('button',{name:'创建任务',exact:true})).toBeDisabled();
 await input.fill('全局草稿');await dialog.getByRole('button',{name:'关闭',exact:true}).click();await expect(listInput).toHaveValue('列表草稿');
 await openQuickCapture(page);await expect(input).toHaveValue('全局草稿');await dialog.getByRole('button',{name:'创建并继续',exact:true}).click();await expect(input).toHaveValue('');await expect(input).toBeFocused();
 await input.fill('另一任务');await dialog.getByRole('button',{name:'创建并继续',exact:true}).click();await expect(input).toHaveValue('');await dialog.getByRole('button',{name:'关闭',exact:true}).click();await expect(listInput).toHaveValue('列表草稿');
 await expect.poll(async()=>(await snapshot(page)).tasks.map(t=>t.title)).toEqual(['现有任务','全局草稿','另一任务']);
});

test('打开任务排序菜单时不触发工作区快捷键，关闭后恢复',async({page})=>{
 await setup(page);
 const draft=page.getByRole('textbox',{name:'新任务名称'});
 await draft.fill('菜单打开时保留的任务');await draft.press('Enter');
 const created=page.locator('.task-body').filter({hasText:'菜单打开时保留的任务'});
 await expect(created).toBeVisible();
 const trigger=page.getByRole('button',{name:'分组、排序与顺序'});
 await trigger.press('Enter');
 const menu=page.locator('[role=menu][data-state=open]');
 await expect(menu).toBeVisible();
 const quick=page.getByRole('dialog',{name:'快速新建任务'});
 await page.keyboard.press('Control+n');
 await expect(quick).toBeHidden();
 await page.keyboard.press('Control+k');
 await expect(page.getByRole('dialog',{name:'命令面板'})).toBeHidden();
 await page.keyboard.press('Control+z');
 await expect(created).toBeVisible();
 await expect(menu).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(menu).toHaveCount(0);
 await expect(trigger).toBeFocused();
 await page.keyboard.press('Control+z');
 await expect(created).toHaveCount(0);
 await page.keyboard.press('Control+n');
 await expect(quick.getByRole('textbox',{name:'快速任务名称'})).toBeFocused();
});
