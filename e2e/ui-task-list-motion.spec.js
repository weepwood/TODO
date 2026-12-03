import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
async function seed(page,{reduced=false,count=5,width=1440,theme='light'}={}){
 await page.setViewportSize({width,height:900});const d=initialState();d.theme=theme;d.tasks=Array.from({length:count},(_,i)=>newTask('连续任务'+(i+1),'inbox',dayKey()));
 await page.addInitScript(d=>{localStorage.setItem('todo-workbench-v1',JSON.stringify(d));const original=Element.prototype.animate;window.listFrames=[];Element.prototype.animate=function(frames,options){if(this.matches('.task-row[data-row-id],.task-list-exit-visual')&&frames[0]?.translate)window.listFrames.push({id:this.dataset.rowId||'exit',frames,options});return original.call(this,frames,options)}},d);
 if(reduced)await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/');if(width<861)await page.getByRole('button',{name:'打开导航'}).click();await page.locator('[data-view-key=inbox]').click();await expect(page.locator('.task-row')).toHaveCount(count);
}
test('新增、完成及撤销即时更新任务树，退出视觉层不可交互',async({page})=>{
 await seed(page);const rows=page.locator('.task-row');
 await page.getByRole('textbox',{name:'新任务名称'}).fill('新任务');await page.getByRole('textbox',{name:'新任务名称'}).press('Enter');await expect(rows).toHaveCount(6);
 await expect.poll(()=>page.evaluate(()=>window.listFrames.some(f=>f.id!=='exit'&&f.frames[0].opacity===.25))).toBe(true);
 await page.evaluate(()=>{window.listFrames=[]});await page.getByRole('button',{name:'完成 连续任务1',exact:true}).click();await expect(rows).toHaveCount(5);
 await expect.poll(()=>page.evaluate(()=>window.listFrames.some(f=>f.id==='exit'))).toBe(true);
 expect(await page.evaluate(()=>[...document.querySelectorAll('.task-list-exit-layer')].every(e=>e.inert&&e.getAttribute('aria-hidden')==='true'&&getComputedStyle(e).pointerEvents==='none'&&!e.querySelector('button,[data-row-id]')))).toBe(true);
 await page.getByRole('button',{name:'撤销',exact:true}).first().click();await expect(rows).toHaveCount(6);await expect(page.getByRole('button',{name:'完成 连续任务1',exact:true})).toHaveCount(1);
 await expect(page.locator('.task-list-exit-layer')).toHaveCount(0);
 await expect.poll(()=>rows.evaluateAll(els=>els.every(e=>e.getAnimations().every(a=>a.playState!=='running')))).toBe(true);
});
test('减少动效保持操作结果，不建立列表移动或退出层',async({page})=>{
 await seed(page,{reduced:true});await page.getByRole('button',{name:'完成 连续任务1',exact:true}).click();await expect(page.locator('.task-row')).toHaveCount(4);expect(await page.evaluate(()=>window.listFrames)).toEqual([]);await expect(page.locator('.task-list-exit-layer')).toHaveCount(0);
});
test('超过80项列表安全降级，不创建列表动画',async({page})=>{
 await seed(page,{count:82});await page.getByRole('button',{name:'完成 连续任务1',exact:true}).click();await expect(page.locator('.task-row')).toHaveCount(81);expect(await page.evaluate(()=>window.listFrames)).toEqual([]);
});
test('WAAPI 缺失时任务仍可正常完成',async({page})=>{
 await seed(page);await page.evaluate(()=>{Element.prototype.animate=undefined});await page.getByRole('button',{name:'完成 连续任务1',exact:true}).click();await expect(page.locator('.task-row')).toHaveCount(4);await expect(page.locator('.task-list-exit-layer')).toHaveCount(0);
});

test('在真实动画中途撤销，剩余行及恢复行从当前可见位置接管',async({page})=>{
 await seed(page);
 const result=await page.evaluate(async()=>{
  const find=title=>[...document.querySelectorAll('.task-row')].find(e=>e.querySelector('.task-title-text')?.textContent===title);
  const complete=[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='完成 连续任务1');
  complete.click();
  const frame=()=>new Promise(r=>requestAnimationFrame(r));
  await frame();await frame();
  const ghost=document.querySelector('.task-list-exit-visual'),neighbor=find('连续任务2');
  if(!ghost||!neighbor)throw Error('退出层或相邻行未创建');
  const ghostMotion=ghost.getAnimations().find(a=>a.effect.getKeyframes()[0].translate),moving=neighbor.getAnimations().find(a=>a.effect.getKeyframes()[0].translate);
  if(!ghostMotion||!moving)throw Error('动画未创建');
  ghostMotion.pause();moving.pause();await Promise.all([ghostMotion.ready,moving.ready]);
  ghostMotion.currentTime=60;moving.currentTime=65;
  const before={ghost:ghost.getBoundingClientRect().top,neighbor:neighbor.getBoundingClientRect().top,opacity:Number(getComputedStyle(ghost).opacity)};
  document.querySelector('button[aria-label="撤销"]').click();await frame();
  const restored=find('连续任务1'),next=find('连续任务2');
  if(!restored||!next)throw Error('撤销未恢复任务');
  for(const row of [restored,next]){const a=row.getAnimations().find(a=>a.effect.getKeyframes()[0].translate);if(!a)throw Error('未接管当前动画');a.pause();await a.ready;a.currentTime=0}
  return {before,after:{ghost:restored.getBoundingClientRect().top,neighbor:next.getBoundingClientRect().top,opacity:Number(getComputedStyle(restored).opacity)},exits:document.querySelectorAll('.task-list-exit-layer').length};
 });
 expect(Math.abs(result.before.ghost-result.after.ghost)).toBeLessThan(2);
 expect(Math.abs(result.before.neighbor-result.after.neighbor)).toBeLessThan(2);
 expect(Math.abs(result.before.opacity-result.after.opacity)).toBeLessThan(.05);
 expect(result.exits).toBe(0);
});

test('分组折叠不是任务删除，展开不重复渐入',async({page})=>{
 await seed(page);const collapse=page.getByRole('button',{name:/^折叠分组 /}).first();await expect(collapse).toBeVisible();
 await collapse.click();await expect(page.locator('.task-row')).toHaveCount(0);expect(await page.evaluate(()=>window.listFrames.filter(f=>f.id==='exit'))).toEqual([]);
 await page.getByRole('button',{name:/^展开分组 /}).first().click();await expect(page.locator('.task-row')).toHaveCount(5);expect(await page.evaluate(()=>window.listFrames)).toEqual([]);
});

for(const [width,theme] of [[1440,'dark'],[390,'light']])test('删除与退出层几何、清单切换清理 '+width+' '+theme,async({page})=>{
 await seed(page,{width,theme});
 const row=page.locator('.task-row').filter({hasText:'连续任务1'});await expect(row).toBeVisible();
 await row.getByRole('button',{name:'任务操作 连续任务1',exact:true}).click();
 // Pause the actual exit animation to inspect the intermediate frame without
 // relying on screenshot timing or a fixed sleep.
 await page.evaluate(()=>{const original=Element.prototype.animate;Element.prototype.animate=function(...args){const a=original.apply(this,args);if(this.matches('.task-list-exit-visual')){a.pause();a.currentTime=60}return a}});
 await page.getByRole('menuitem',{name:'移入回收站'}).click();await expect(page.locator('.task-row')).toHaveCount(4);
 const ghost=page.locator('.task-list-exit-visual');await expect(ghost).toHaveCount(1);
 const g=await ghost.evaluate(e=>{const r=e.getBoundingClientRect(),h=e.parentElement.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,left:h.left,right:h.right,top:h.top,bottom:h.bottom,opacity:Number(getComputedStyle(e).opacity)}});
 expect(g.w).toBeGreaterThan(100);expect(g.x).toBeGreaterThanOrEqual(g.left-1);expect(g.x+g.w).toBeLessThanOrEqual(g.right+1);expect(g.y+g.h).toBeGreaterThan(g.top);expect(g.y).toBeLessThan(g.bottom);expect(g.opacity).toBeGreaterThan(0);expect(g.opacity).toBeLessThan(1);
 await page.screenshot({path:'test-results/list-exit-'+width+'-'+theme+'.png'});
 if(width<861)await page.getByRole('button',{name:'打开导航'}).click();await page.locator('[data-view-key=today]').click();await expect(page.locator('.task-list-exit-layer')).toHaveCount(0);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks.some(t=>t.title==='连续任务1'&&!!t.deletedAt))).toBe(true);
});
