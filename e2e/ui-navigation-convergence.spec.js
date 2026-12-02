import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
const key='todo-module-preferences-v1';
test.use({storageState:{cookies:[],origins:[{origin:'http://127.0.0.1:4178',localStorage:[{name:'todo-detail-mode-v1',value:'edit'}]}]}});
async function setup(page,legacy=false){
 const s=initialState();s.tasks=[newTask('导航治理验收','work',dayKey(),'a')];
 await page.addInitScript(({s,key,legacy})=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(s));if(legacy&&!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({version:2,hidden:['matrix'],autoCalendarRefresh:false}))},{s,key,legacy});
 await page.goto('/');
}
async function settings(page,mobile=false){
 if(mobile)await page.locator('.mobile-nav').getByRole('button',{name:'更多',exact:true}).click();
 await page.getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'功能管理',exact:true}).click();
 return page.getByRole('region',{name:'功能管理',exact:true});
}
const names=rail=>rail.locator(':scope > button').evaluateAll(els=>els.map(e=>e.getAttribute('aria-label')));
test('新配置桌面精简、更多可达且选择态准确、固定与隐藏分离',async({page})=>{
 await setup(page);const rail=page.getByRole('navigation',{name:'桌面主导航'}),more=rail.getByRole('button',{name:'更多工作台',exact:true});
 await expect.poll(()=>names(rail)).toEqual(['任务','日历','专注','习惯','统计','更多工作台','命令面板','提醒','设置']);
 await more.click();const menu=page.getByRole('menu');await expect(menu.getByRole('menuitem',{name:'项目时间线',exact:true})).toBeVisible();await menu.getByRole('menuitem',{name:'看板',exact:true}).click();
 await expect(page.locator('[data-workspace-module=board]')).toBeVisible();await expect(more).toHaveAttribute('aria-pressed','true');await expect(rail.locator('button[aria-pressed=true]')).toHaveCount(1);
 await more.focus();await page.keyboard.press('Enter');await expect(menu.getByRole('menuitem',{name:'看板',exact:true})).toHaveAttribute('aria-current','page');await page.keyboard.press('Escape');await expect(more).toBeFocused();
 await rail.getByRole('button',{name:'命令面板'}).click();const command=page.getByRole('dialog',{name:'命令面板'});await command.getByRole('combobox').fill('打开 看板');await expect(command.getByRole('option').filter({hasText:'打开 看板'})).toBeVisible();await page.keyboard.press('Escape');
 const section=await settings(page);await section.getByRole('button',{name:'桌面固定看板'}).click();await expect(section.getByRole('button',{name:'桌面固定看板'})).toHaveAttribute('aria-pressed','true');await expect(section.getByRole('switch',{name:'显示看板'})).toHaveAttribute('aria-checked','true');
 await page.keyboard.press('Escape');await expect(rail.getByRole('button',{name:'看板',exact:true})).toHaveAttribute('aria-pressed','true');await expect(more).toHaveAttribute('aria-pressed','false');
 await page.reload();await expect(rail.getByRole('button',{name:'看板',exact:true})).toBeVisible();
 await rail.getByRole('button',{name:'看板',exact:true}).click();
 const again=await settings(page);await again.getByRole('button',{name:'桌面固定看板'}).click();await page.keyboard.press('Escape');
 await expect(page.locator('[data-workspace-module=board]')).toBeVisible();await expect(more).toHaveAttribute('aria-pressed','true');
 const hide=await settings(page);await hide.getByRole('switch',{name:'显示看板'}).click();await page.keyboard.press('Escape');await expect(page.locator('[data-workspace-module=tasks]')).toBeVisible();await more.click();await expect(menu.getByRole('menuitem',{name:'看板',exact:true})).toHaveCount(0);await page.keyboard.press('Escape');
 await page.screenshot({path:'test-results/navigation-convergence-desktop.png',animations:'disabled'});
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks.map(t=>t.title))).toEqual(['导航治理验收']);
});
test('移动独立固定、容量保护、旧配置及恢复推荐',async({page})=>{
 await page.setViewportSize({width:390,height:844});await setup(page,true);
 const rail=page.getByRole('navigation',{name:'移动端主导航'});await expect.poll(()=>names(rail)).toEqual(['任务','日历','每日规划','统计','更多']);
 const section=await settings(page,true);
 await expect(section.getByRole('button',{name:'移动固定专注'})).toBeDisabled();
 await section.getByRole('button',{name:'移动固定每日规划'}).click();await section.getByRole('button',{name:'移动固定专注'}).click();
 await page.keyboard.press('Escape');await expect.poll(()=>names(rail)).toEqual(['任务','日历','统计','专注','更多']);
 await rail.getByRole('button',{name:'更多',exact:true}).click();await page.getByRole('dialog',{name:'工作空间'}).getByRole('button',{name:'每日规划',exact:true}).click();await expect(page.locator('[data-workspace-module=planner]')).toBeVisible();await expect(rail.getByRole('button',{name:'更多',exact:true})).toHaveAttribute('aria-pressed','true');
 const again=await settings(page,true);await again.getByRole('button',{name:'恢复推荐导航'}).click();await page.keyboard.press('Escape');
 await expect.poll(()=>names(rail)).toEqual(['任务','日历','专注','习惯','更多']);
 const prefs=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);expect(prefs.hidden).toEqual(['matrix']);expect(prefs.autoCalendarRefresh).toBe(false);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:'test-results/navigation-convergence-mobile.png',animations:'disabled'});
});

test('新移动配置可固定专业工作台，窄屏短标签保留完整无障碍名称',async({page})=>{
 await page.setViewportSize({width:320,height:700});await setup(page);
 const rail=page.getByRole('navigation',{name:'移动端主导航'});
 await expect.poll(()=>names(rail)).toEqual(['任务','日历','专注','习惯','更多']);
 const section=await settings(page,true);await section.getByRole('button',{name:'移动固定习惯'}).click();await section.getByRole('button',{name:'移动固定自动化工作台'}).click();
 await page.screenshot({path:'test-results/navigation-convergence-mobile-settings.png',animations:'disabled'});
 await page.keyboard.press('Escape');
 const button=rail.getByRole('button',{name:'自动化工作台',exact:true});await expect(button).toHaveText('自动化');
 await expect.poll(()=>button.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 await button.click();await expect(page.locator('[data-workspace-module=workflow]')).toBeVisible();
 await expect(rail.locator('button[aria-pressed=true]')).toHaveCount(1);
});
