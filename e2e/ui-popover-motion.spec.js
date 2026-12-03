import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
async function seed(page,width=1440,theme='light'){
 await page.setViewportSize({width,height:900});const d=initialState();d.theme=theme;d.tasks=[newTask('锚点测试任务','work',dayKey(),'a')];
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},d);await page.goto('/');
}
async function gallery(page){await expect(page.locator('.rail')).toBeVisible();if(await page.locator('.rail').getByRole('button',{name:'更多',exact:true}).isVisible()){await page.locator('.rail').getByRole('button',{name:'更多',exact:true}).click();await page.getByRole('dialog',{name:'工作空间'}).getByRole('button',{name:'设置',exact:true}).click()}else await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'组件展厅',exact:true}).click()}
const bounds=loc=>loc.evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}});
const compare=(a,b,t=2)=>{for(const k of ['x','y','w','h'])expect(Math.abs(a[k]-b[k]),k).toBeLessThan(t)};
async function frame(p,t){
 return p.evaluate(async(el,t)=>{const surface=el.parentElement.querySelector(':scope > .anchored-popup-surface')||el;const a=surface.getAnimations().find(a=>a.effect?.target===surface);if(!a)throw Error('missing popup animation');a.pause();await a.ready;a.currentTime=t;const r=surface.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,duration:a.effect.getTiming().duration,opacity:getComputedStyle(surface).opacity,frames:a.effect.getKeyframes(),side:el.dataset.side,rows:[...el.querySelectorAll('[role=option],[role=menuitem],.date-presets')].map(n=>n.getAnimations().map(a=>a.effect.getTiming().delay))}},t)
}
async function resume(p){await p.evaluate(el=>(el.parentElement.querySelector(':scope > .anchored-popup-surface')||el).getAnimations().forEach(a=>a.play()))}
test('普通下拉实际锚点、首末帧、即时关闭与焦点恢复',async({page})=>{
 await seed(page);await gallery(page);const trigger=page.getByRole('combobox',{name:'演示下拉'});await trigger.scrollIntoViewIfNeeded();const source=await bounds(trigger);await trigger.click();
 const popup=page.locator('.smart-select-content[data-state=open]');await expect(popup).toHaveAttribute('data-popup-moving','true');const first=await frame(popup,0);expect(first.duration).toBe(260);expect(first.opacity).toBe('1');
 await frame(popup,130);await page.screenshot({path:'test-results/popover-motion-desktop-mid.png'});const end=await frame(popup,260);expect(end.h).toBeGreaterThan(first.h);expect(first.x).toBeGreaterThanOrEqual(end.x-1);expect(first.x+first.w).toBeLessThanOrEqual(end.x+end.w+1);expect(first.side==='top'?Math.abs(first.y+first.h-end.y-end.h):Math.abs(first.y-end.y)).toBeLessThan(2);expect(first.w).toBeLessThanOrEqual(source.w+2);
 await resume(popup);await expect(popup).not.toHaveAttribute('data-popup-moving','true');compare(await bounds(popup),end);
 await page.keyboard.press('Escape');await expect(popup).toHaveCount(0);await expect(trigger).toBeFocused();
 await page.keyboard.press('Enter');await expect(popup).toHaveAttribute('data-popup-moving','true');expect((await frame(popup,0)).duration).toBe(160);
 await expect(popup.getByRole('option',{name:'选项一'})).toBeFocused();await page.keyboard.press('ArrowDown');await expect(popup.getByRole('option',{name:'选项二'})).toBeFocused();await page.keyboard.press('Enter');await expect(trigger).toContainText('选项二');await expect(popup).toHaveCount(0);
});
test('日期浮层同一触发器关闭与重新打开、取消不写入数据',async({page})=>{
 await seed(page);await gallery(page);const trigger=page.getByRole('button',{name:'演示日期',exact:true});await trigger.scrollIntoViewIfNeeded();await trigger.click();const popup=page.getByRole('dialog',{name:'演示日期选择器'});
 await expect(popup).toHaveAttribute('data-popup-moving','true');const beforeClose=await frame(popup,100);
 await trigger.click();const closed=page.locator('.date-popover[data-state=closed]');await expect(closed).toHaveCount(1);compare(await frame(closed,0),beforeClose,3);
 const beforeReopen=await frame(closed,100);
 await trigger.click();await expect(popup).toBeVisible();await expect(popup).toHaveAttribute('data-popup-moving','true');compare(await frame(popup,0),beforeReopen,3);await resume(popup);
 await page.keyboard.press('Escape');await expect(popup).toHaveCount(0);await expect(trigger).toBeFocused();
});
test('实际任务菜单高亮和右键坐标，键盘及嵌套菜单原有语义',async({page})=>{
 await seed(page);await page.locator('[data-view-key=work]').click();const trigger=page.getByRole('button',{name:'分组、排序与顺序'});await trigger.click();
 const popup=page.locator('.task-view-menu[data-state=open]');await expect(popup).toHaveAttribute('data-popup-moving','true');await expect(popup).not.toHaveAttribute('data-popup-moving','true');
 await page.keyboard.press('ArrowDown');await expect(popup.locator('[data-highlighted]')).toHaveCount(1);await page.keyboard.press('ArrowDown');await expect(popup).toHaveAttribute('data-menu-highlight-moving','true');const highlight=popup.locator('.menu-motion-highlight');await expect(highlight).toHaveCount(1);expect(await highlight.evaluate(el=>getComputedStyle(el).pointerEvents)).toBe('none');await expect(popup).not.toHaveAttribute('data-menu-highlight-moving','true');await expect(popup.locator('[data-highlighted]')).toHaveCount(1);
 await page.keyboard.press('Escape');await expect(popup).toHaveCount(0);
 const row=page.locator('[data-row-id=a]'),r=await bounds(row);await row.click({button:'right',position:{x:20,y:15}});
 const context=page.locator('.task-action-menu[data-state=open]');await expect(context).toHaveAttribute('data-popup-moving','true');const f=await frame(context,0);expect(Math.abs(f.x+f.w/2-r.x-20)).toBeLessThan(15);expect(Math.abs(f.y+f.h/2-r.y-15)).toBeLessThan(15);
 await resume(context);await page.keyboard.press('Escape');await expect(context).toHaveCount(0);
});
test('减弱动态仅淡入，嵌套提醒逐层取消',async({page})=>{
 await seed(page);await gallery(page);await page.emulateMedia({reducedMotion:'reduce'});
 const trigger=page.getByRole('button',{name:'演示提醒',exact:true});await trigger.click();const reminder=page.getByRole('dialog',{name:'演示提醒编辑'});await expect(reminder).toHaveAttribute('data-popup-moving','true');
 const f=await frame(reminder,0);expect(f.duration).toBe(150);expect(f.frames.every(k=>!k.transform)).toBe(true);await resume(reminder);
 await reminder.getByRole('button',{name:'演示提醒日期',exact:true}).click();const date=page.getByRole('dialog',{name:'演示提醒日期选择器'});await expect(date).toBeVisible();
 await page.evaluate(()=>window.dispatchEvent(new Event('todo-close-transient',{cancelable:true})));await expect(date).toHaveCount(0);await expect(reminder).toBeVisible();
 await page.evaluate(()=>window.dispatchEvent(new Event('todo-close-transient',{cancelable:true})));await expect(reminder).toHaveCount(0);
});

test('320/390触摸尺寸：浮层形变保持最终真实点击矩形，条目不锁输入',async({browser})=>{
 const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,baseURL:'http://127.0.0.1:4178'});
 try{
  const page=await ctx.newPage();await seed(page,390,'dark');await gallery(page);
  const trigger=page.getByRole('button',{name:'演示颜色',exact:true});await trigger.scrollIntoViewIfNeeded();await trigger.tap();
  const popup=page.locator('.color-picker-popover[data-state=open]');await expect(popup).toHaveAttribute('data-popup-moving','true');
  const start=await frame(popup,0);expect(start.duration).toBe(390);const hit=await bounds(popup);const middle=await frame(popup,195);compare(await bounds(popup),hit);expect(middle.h).toBeGreaterThan(start.h);
  await page.screenshot({path:'test-results/popover-motion-mobile-mid.png'});await resume(popup);await expect(popup).not.toHaveAttribute('data-popup-moving','true');
  await popup.getByRole('button',{name:'#4d9a79',exact:true}).tap();await expect(trigger).toContainText('#4d9a79');await expect(popup).toHaveCount(0);
  await page.setViewportSize({width:320,height:750});await trigger.tap();await expect(popup).toBeVisible();const box=await bounds(popup);expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.w).toBeLessThanOrEqual(321);await page.keyboard.press('Escape');await expect(popup).toHaveCount(0);
 }finally{await ctx.close()}
});

test('WAAPI缺失时原有浮层直接落位且可取消',async({page})=>{
 await page.addInitScript(()=>{Element.prototype.animate=undefined});await seed(page);await gallery(page);
 const trigger=page.getByRole('button',{name:'演示日期',exact:true});await trigger.click();const popup=page.getByRole('dialog',{name:'演示日期选择器'});await expect(popup).toBeVisible();await expect(popup).not.toHaveAttribute('data-popup-moving','true');
 await page.keyboard.press('Escape');await expect(popup).toHaveCount(0);await expect(trigger).toBeFocused();
});
