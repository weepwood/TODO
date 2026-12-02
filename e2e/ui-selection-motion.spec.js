import {test,expect,devices} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
async function seed(page,width=1440,theme='light'){
 await page.setViewportSize({width,height:900});
 const s=initialState();s.theme=theme;s.tasks=[newTask('测试任务','work',dayKey(),'a')];
 await page.addInitScript(s=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(s))},s);await page.goto('/');
}
const settle=async track=>expect(track).not.toHaveAttribute('data-selection-moving','true');
const motionLayer=track=>track.locator(':scope > .selection-motion-indicator,:scope > .mobile-nav-indicator');
const button=(track,name)=>track.getByRole('button',{name,exact:true});
const activeMotion=async track=>expect(track).toHaveAttribute('data-selection-moving','true');
async function frame(track,time){
 return motionLayer(track).evaluate(async(el,time)=>{const a=el.getAnimations().find(a=>a.effect?.getKeyframes().some(k=>k.transform||k.opacity));if(!a)throw Error('missing animation');a.pause();await a.ready;a.currentTime=time;const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,duration:a.effect.getTiming().duration,frames:a.effect.getKeyframes(),pointer:getComputedStyle(el).pointerEvents}},time)
}
function closeRect(a,b,tolerance=1.5){for(const k of ['x','y','w','h'])expect(Math.abs(a[k]-b[k]),k).toBeLessThan(tolerance)}
async function rect(loc){return loc.evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})}
async function resume(track){await motionLayer(track).evaluate(el=>el.getAnimations().forEach(a=>a.play()))}
test('desktop segments: first/last frames, live shape, reverse interruption, actual hitboxes',async({page})=>{
 await seed(page);await page.locator('[data-view-key=work]').click();
 const track=page.getByRole('group',{name:'清单视图'}),first=button(track,'列表'),last=button(track,'四象限');
 const start=await rect(first);await last.click();await activeMotion(track);
 const f0=await frame(track,0);closeRect(f0,start);expect(f0.duration).toBe(280);expect(f0.pointer).toBe('none');
 const mid=await frame(track,140);expect(mid.w).toBeGreaterThan(start.w);expect(mid.h).toBeLessThan(start.h);await page.screenshot({path:"test-results/selection-motion-desktop-mid.png"});
 const hit=await first.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))});expect(hit).toBe(true);
 await first.click();await activeMotion(track);const reverse=await frame(track,0);closeRect(reverse,mid,2);
 const finish=await frame(track,280);closeRect(finish,await rect(first));await resume(track);await settle(track);
 await expect(first).toHaveAttribute('aria-pressed','true');await expect(motionLayer(track)).toBeHidden();
 await expect(page.locator('.task-body').filter({hasText:'测试任务'})).toBeVisible();
 await page.screenshot({path:'test-results/selection-motion-desktop.png',animations:'disabled'});
 await last.focus();await page.keyboard.press('Enter');await activeMotion(track);expect((await frame(track,0)).duration).toBe(180);await resume(track);await settle(track);await expect(last).toBeFocused();
});
test('desktop rail and sidebar vertical movement, resize and reduced motion',async({page})=>{
 await seed(page,1440,'dark');
 const sidebar=page.locator('.sidebar'),first=sidebar.locator('[data-view-key=today]'),last=sidebar.locator('[data-view-key=work]');
 const r=await rect(first);await last.click();await activeMotion(sidebar);closeRect(await frame(sidebar,0),r);
 const mid=await frame(sidebar,140);expect(mid.h).toBeGreaterThan(r.h);expect(mid.w).toBeLessThan(r.w);
 await page.setViewportSize({width:1300,height:850});await settle(sidebar);await expect(last).toHaveAttribute('aria-current','page');
 const rail=page.getByRole('navigation',{name:'桌面主导航'});await button(rail,'日历').click();await activeMotion(rail);expect((await frame(rail,0)).duration).toBe(280);await resume(rail);await settle(rail);
 await page.emulateMedia({reducedMotion:'reduce'});await button(rail,'任务').click();await activeMotion(rail);
 const reduced=await frame(rail,0);expect(reduced.duration).toBe(150);expect(reduced.frames.every(k=>!k.transform)).toBe(true);closeRect(reduced,await rect(button(rail,'任务')));await resume(rail);await settle(rail);
 await page.screenshot({path:'test-results/selection-motion-sidebar-dark.png',animations:'disabled'});
});
test('mobile indicator reuses existing element, rapid reversal and static alignment',async({page})=>{
 await seed(page,390,'dark');const nav=page.getByRole('navigation',{name:'移动端主导航'}),first=button(nav,'任务'),last=button(nav,'统计'),indicator=motionLayer(nav);
 const handle=await indicator.elementHandle(),start=await rect(indicator);
 await last.click();await activeMotion(nav);const f0=await frame(nav,0);expect(f0.duration).toBe(420);closeRect(f0,start);
 const mid=await frame(nav,210);expect(mid.w).toBeGreaterThan(start.w);expect(mid.h).toBeLessThan(start.h);await page.screenshot({path:"test-results/selection-motion-mobile-mid.png"});
 await first.click();await activeMotion(nav);closeRect(await frame(nav,0),mid,2);await resume(nav);await settle(nav);
 expect(await indicator.evaluate((el,old)=>el===old,handle)).toBe(true);closeRect(await rect(indicator),await rect(first));
 await page.setViewportSize({width:320,height:750});await settle(nav);closeRect(await rect(indicator),await rect(first));await page.screenshot({path:'test-results/selection-motion-mobile-dark.png',animations:'disabled'});
});
test('unsupported WAAPI uses original resting style',async({page})=>{
 await page.addInitScript(()=>{Element.prototype.animate=undefined});await seed(page);
 const rail=page.getByRole('navigation',{name:'桌面主导航'});await button(rail,'日历').click();await settle(rail);await expect(button(rail,'日历')).toHaveAttribute('aria-pressed','true');await expect(motionLayer(rail)).toBeHidden();
 await button(rail,'任务').click();await page.locator('[data-view-key=work]').click();const track=page.getByRole('group',{name:'清单视图'});await button(track,'看板').click();await settle(track);await expect(button(track,'看板')).toHaveAttribute('aria-pressed','true');
});

test('existing gallery: multiselect, disabled options, and single selection',async({page})=>{
 await seed(page);await button(page.getByRole('navigation',{name:'桌面主导航'}),'设置').click();
 await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'组件展厅',exact:true}).click();
 const single=page.getByRole('group',{name:'演示分段'}),multi=page.getByRole('group',{name:'演示多选'});
 await button(multi,'选项二').click();await expect(multi.locator('button[aria-pressed=true]')).toHaveCount(2);await expect(motionLayer(multi)).toHaveCount(0);await expect(button(multi,'禁用')).toBeDisabled();
 await button(single,'选项二').click();await activeMotion(single);expect((await frame(single,0)).duration).toBe(280);await resume(single);await settle(single);await expect(single.locator('button[aria-pressed=true]')).toHaveCount(1);await expect(button(single,'禁用')).toBeDisabled();
});
test('touch input: active shape stays on the actual mobile track',async({browser})=>{
 const ctx=await browser.newContext({...devices['Pixel 7'],baseURL:'http://127.0.0.1:4178'});
 try{const page=await ctx.newPage();await seed(page,390,'light');const nav=page.getByRole('navigation',{name:'移动端主导航'});
 await button(nav,'日历').tap();await activeMotion(nav);expect((await frame(nav,0)).duration).toBe(420);const mid=await frame(nav,180);
 await button(nav,'任务').tap();await activeMotion(nav);closeRect(await frame(nav,0),mid,2);await resume(nav);await settle(nav);closeRect(await rect(motionLayer(nav)),await rect(button(nav,'任务')));
 }finally{await ctx.close()}
});
