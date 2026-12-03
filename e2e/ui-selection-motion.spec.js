import {test,expect,devices} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
async function seed(page,width=1440,theme='light'){
 await page.setViewportSize({width,height:900});const s=initialState();s.theme=theme;s.tasks=[newTask('测试任务','work',dayKey(),'a')];await page.addInitScript(s=>{localStorage.setItem('todo-workbench-v1',JSON.stringify(s))},s);await page.goto('/');
}
const button=(track,name)=>track.getByRole('button',{name,exact:true});
async function noMorph(track){await expect(track.locator('.selection-motion-indicator')).toHaveCount(0);await expect(track).not.toHaveAttribute('data-selection-moving','true');}
test('侧栏切换立即更新真实选中项，不创建移动形变层',async({page})=>{
 await seed(page);const sidebar=page.locator('.sidebar');for(const key of ['today','upcoming','work','inbox','today']){
 const target=sidebar.locator(`[data-view-key=${key}]`);await target.click();await expect(target).toHaveAttribute('aria-current','page');await expect(sidebar.locator('.nav-row[data-view-key].active')).toHaveCount(1);await noMorph(sidebar);
 const state=await target.evaluate(e=>({marker:getComputedStyle(e,'::before').transitionProperty,rect:e.getBoundingClientRect().toJSON(),hit:e.contains(document.elementFromPoint(e.getBoundingClientRect().x+15,e.getBoundingClientRect().y+15))}));expect(state.marker).toContain('height');expect(state.hit).toBe(true);
 }
});
test('桌面导航和清单分段立即切换、保留键盘焦点及业务视图',async({page})=>{
 await seed(page,1440,'dark');const rail=page.getByRole('navigation',{name:'桌面主导航'});await button(rail,'日历').click();await expect(button(rail,'日历')).toHaveAttribute('aria-pressed','true');await noMorph(rail);await button(rail,'任务').click();await page.locator('[data-view-key=work]').click();const track=page.getByRole('group',{name:'清单视图'});await button(track,'四象限').focus();await page.keyboard.press('Enter');await expect(button(track,'四象限')).toHaveAttribute('aria-pressed','true');await expect(button(track,'四象限')).toBeFocused();await noMorph(track);await button(track,'列表').click();await expect(page.locator('.task-body').filter({hasText:'测试任务'})).toBeVisible();await noMorph(track);
});
test('移动导航仅保留原有固定尺寸平移，快速切换和减少动效可用',async({browser})=>{
 const ctx=await browser.newContext({...devices['Pixel 7'],baseURL:'http://127.0.0.1:4178'});try{const page=await ctx.newPage();await seed(page,390,'dark');const nav=page.getByRole('navigation',{name:'移动端主导航'}),indicator=nav.locator('.mobile-nav-indicator');const start=await indicator.boundingBox();await button(nav,'日历').tap();await expect(button(nav,'日历')).toHaveAttribute('aria-pressed','true');await noMorph(nav);const mid=await indicator.boundingBox();expect(Math.abs(mid.width-start.width)).toBeLessThan(1);expect(Math.abs(mid.height-start.height)).toBeLessThan(1);await button(nav,'任务').tap();await expect(button(nav,'任务')).toHaveAttribute('aria-pressed','true');await page.emulateMedia({reducedMotion:'reduce'});await button(nav,'统计').tap();await expect(button(nav,'统计')).toHaveAttribute('aria-pressed','true');await noMorph(nav);await expect.poll(async()=>Math.abs((await indicator.boundingBox()).x-(await button(nav,'统计').boundingBox()).x)).toBeLessThan(2);
 }finally{await ctx.close()}
});
test('组件展厅单选、多选、禁用项及无WAAPI环境保持原语义',async({page})=>{
 await page.addInitScript(()=>{Element.prototype.animate=undefined});await seed(page);await button(page.getByRole('navigation',{name:'桌面主导航'}),'设置').click();await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'组件展厅',exact:true}).click();const single=page.getByRole('group',{name:'演示分段'}),multi=page.getByRole('group',{name:'演示多选'});await button(multi,'选项二').click();await expect(multi.locator('button[aria-pressed=true]')).toHaveCount(2);await button(single,'选项二').click();await expect(single.locator('button[aria-pressed=true]')).toHaveCount(1);await expect(button(single,'禁用')).toBeDisabled();await expect(button(multi,'禁用')).toBeDisabled();await noMorph(single);await noMorph(multi);
});
