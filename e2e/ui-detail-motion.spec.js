import {test,expect,devices} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
async function seed(page,{width=1440,theme='light',reduced=false,unsupported=false,count=3,longTitle=false}={}){
 await page.setViewportSize({width,height:844});if(reduced)await page.emulateMedia({reducedMotion:'reduce'});
 const s=initialState();s.theme=theme;s.tasks=Array.from({length:count},(_,i)=>newTask('共享任务'+(i+1),'inbox',dayKey(),'task-'+i));
 if(longTitle)s.tasks[0].title='超长标题'.repeat(60);
 await page.addInitScript(({s,unsupported})=>{localStorage.setItem('todo-workbench-v1',JSON.stringify(s));if(unsupported){Element.prototype.animate=undefined;return}const animate=Element.prototype.animate;window.detailFrames=[];Element.prototype.animate=function(frames,options){if(this.matches('.detail-shared-part,.details,.detail-section-stack'))window.detailFrames.push({kind:this.dataset.sharedPart||this.className,text:this.textContent?.slice(0,35),frames,options});return animate.call(this,frames,options)}},{s,unsupported});
 await page.goto('/');if(width<861)await page.getByRole('button',{name:'打开导航'}).click();await page.locator('[data-view-key=inbox]').click();await expect(page.locator('[data-row-id="task-0"]')).toBeVisible();
}
const row=(p,i)=>p.locator(`[data-row-id="task-${i}"] .task-body`);
const title=p=>p.getByRole('textbox',{name:'任务标题',exact:true});
const shared=p=>p.locator('.detail-shared-layer');
async function open(p,i){await row(p,i).press('Enter');await expect(title(p)).toHaveValue('共享任务'+(i+1))}
async function settled(p){await expect.poll(()=>p.locator('.details').evaluate(e=>e.getAnimations().every(a=>a.playState!=='running'))).toBe(true);await expect(shared(p)).toHaveCount(0)}

test('桌面标题与完成标记真实来源、非交互视觉层及返回焦点',async({page})=>{
 await seed(page);if(await page.getByRole('button',{name:'关闭详情'}).isVisible()){await page.getByRole('button',{name:'关闭详情'}).click();await expect(page.locator('.details')).toHaveCount(0)}
 await page.evaluate(()=>{const a=Element.prototype.animate;Element.prototype.animate=function(...args){const anim=a.apply(this,args);if(this.matches('.detail-shared-part')){anim.pause();anim.currentTime=0}return anim}});
 const source=await row(page,0).locator('[data-detail-shared=title]').evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {x:r.x+(parseFloat(s.paddingLeft)||0),y:r.y+(parseFloat(s.paddingTop)||0)}});await open(page,0);await expect(shared(page)).toHaveCount(1);
 const ghost=shared(page).locator('[data-shared-part=title]');await expect(ghost).toHaveText('共享任务1');const start=await ghost.boundingBox();expect(Math.abs(start.x-source.x)).toBeLessThan(2);expect(Math.abs(start.y-source.y)).toBeLessThan(2);
 expect(await shared(page).evaluate(e=>e.inert&&e.getAttribute('aria-hidden')==='true'&&getComputedStyle(e).pointerEvents==='none'&&!e.querySelector('input,textarea,button'))).toBe(true);
 await expect(shared(page).locator('[data-shared-part=check]')).toHaveCount(1);await expect(title(page)).toBeEditable();
 await page.evaluate(()=>document.querySelectorAll('.detail-shared-part').forEach(e=>e.getAnimations().forEach(a=>a.play())));await settled(page);
 await page.getByRole('button',{name:'关闭详情'}).click();await expect(shared(page)).toHaveCount(1);await expect(page.locator('.details')).toHaveAttribute('inert','');await expect(page.locator('.details')).toHaveCount(0);await expect(shared(page)).toHaveCount(0);await expect(row(page,0)).toBeFocused();
});

test('关闭反转继承同任务视觉位置，切换任务不保留旧标题',async({page})=>{
 await seed(page);await open(page,0);await settled(page);
 const result=await page.evaluate(async()=>{
  const frame=()=>new Promise(r=>requestAnimationFrame(r));const visual=()=>document.querySelector('.detail-shared-part[data-shared-part=title]');const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};
  document.querySelector('button[aria-label="关闭详情"]').click();await frame();
  const g=visual(),panel=document.querySelector('.details');if(!g)throw Error('missing close visual');
  const pa=panel.getAnimations().find(a=>a.effect.getKeyframes()[0]?.transform),ga=g.getAnimations()[0];for(const a of [pa,ga]){a.pause();await a.ready;a.currentTime=85}const before={ghost:box(g),panel:box(panel)};
  document.querySelector('[data-row-id="task-0"] .task-body').click();await frame();const next=visual();if(!next)throw Error('missing reverse visual');
  const newPanel=document.querySelector('.details').getAnimations().find(a=>a.effect.getKeyframes()[0]?.transform),newGhost=next.getAnimations()[0];for(const a of [newPanel,newGhost].filter(Boolean)){a.pause();await a.ready;a.currentTime=0}const after={ghost:box(next),panel:box(panel)};
  document.querySelector('[data-row-id="task-1"] .task-body').click();await frame();return {before,after,ghost:visual()?.textContent||null,old:document.querySelector('[data-detail-task-id="task-0"]')!==null};
 });
 for(const kind of ['ghost','panel'])for(const key of ['x','y','w','h'])expect(Math.abs(result.before[kind][key]-result.after[kind][key]),kind+' '+key).toBeLessThan(2);
 expect(result.old).toBe(false);expect(result.ghost).not.toBe('共享任务1');await expect(title(page)).toHaveValue('共享任务2');await settled(page);await expect(title(page)).toHaveValue('共享任务2');
 await title(page).fill('已修改任务');await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks.find(t=>t.id==='task-1').title)).toBe('已修改任务');
});

for(const mode of ['reduced','unsupported'])test('安全降级 '+mode,async({page})=>{
 await seed(page,{[mode]:true});await open(page,0);await expect(shared(page)).toHaveCount(0);await page.getByRole('button',{name:'关闭详情'}).click();await expect(page.locator('.details')).toHaveCount(0);await expect(shared(page)).toHaveCount(0);await expect(row(page,0)).toBeFocused();
});

test('移动端共享标题、实际侧滑跟手及回弹',async({browser})=>{
 const ctx=await browser.newContext({...devices['Pixel 7'],baseURL:'http://127.0.0.1:4178'});try{
  const page=await ctx.newPage();await seed(page,{width:390,theme:'dark'});await row(page,0).tap();await expect(title(page)).toHaveValue('共享任务1');
  await expect.poll(()=>page.evaluate(()=>window.detailFrames.some(f=>f.kind==='title'&&f.options.duration===380))).toBe(true);await settled(page);
  const header=page.locator('.detail-header'),cdp=await ctx.newCDPSession(page);const b=await header.boundingBox(),x=b.x+50,y=b.y+b.height/2;
  const touch=async(type,dx=0)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchStart'||type==='touchMove'?[{x:x+dx,y}]:[]});
  await touch('touchStart');await touch('touchMove',35);await expect(page.locator('.details')).toHaveAttribute('data-detail-dragging','true');await expect.poll(()=>page.locator('.details').evaluate(e=>parseFloat(getComputedStyle(e).translate))).toBe(35);await touch('touchCancel');await expect.poll(()=>page.locator('.details').evaluate(e=>parseFloat(getComputedStyle(e).translate)||0)).toBe(0);
  await touch('touchStart');await touch('touchMove',95);await touch('touchEnd');await expect(page.locator('.details')).toHaveCount(0);await expect(shared(page)).toHaveCount(0);
 }finally{await ctx.close()}
});


test('超长标题保持编辑值、几何有界且不产生横向溢出',async({page})=>{
 await seed(page,{longTitle:true});await row(page,0).press('Enter');await expect(title(page)).toHaveValue('超长标题'.repeat(60));await settled(page);
 const geometry=await title(page).evaluate(e=>({w:e.clientWidth,h:e.clientHeight,overflow:e.closest('.details').scrollWidth-e.closest('.details').clientWidth}));
 expect(geometry.w).toBeGreaterThan(100);expect(geometry.h).toBeLessThanOrEqual(180);expect(geometry.overflow).toBeLessThanOrEqual(1);
 const frames=await page.evaluate(()=>window.detailFrames.filter(f=>f.kind==='title').flatMap(f=>f.frames));expect(frames.length).toBeGreaterThan(0);expect(frames.every(f=>!(/Infinity|NaN/.test(f.transform)))).toBe(true);
 await page.getByRole('button',{name:'关闭详情'}).click();await expect(page.locator('.details')).toHaveCount(0);await expect(shared(page)).toHaveCount(0);
});

test('未挂载虚拟行的键盘跳转不伪造来源，离屏关闭清除视觉层',async({page})=>{
 await seed(page,{count:400});await row(page,0).focus();await page.evaluate(()=>window.detailFrames=[]);await page.keyboard.press('End');await expect(row(page,399)).toBeFocused();await expect(title(page)).toHaveValue('共享任务400');
 expect(await page.evaluate(()=>window.detailFrames.some(f=>f.kind==='title'||f.kind==='check'))).toBe(false);await settled(page);
 await page.keyboard.press('Home');await expect(row(page,0)).toBeFocused();await expect(title(page)).toHaveValue('共享任务1');await settled(page);
 await page.evaluate(()=>{const host=document.querySelector('.virtual-task-list');host.scrollTop=host.scrollHeight;window.detailFrames=[]});await expect(row(page,0)).toHaveCount(0);
 await page.getByRole('button',{name:'关闭详情'}).click();await expect(page.locator('.details')).toHaveCount(0);await expect(shared(page)).toHaveCount(0);expect(await page.evaluate(()=>window.detailFrames.some(f=>f.kind==='title'||f.kind==='check'))).toBe(false);
});

test('切换清单和系统减少动效立即清除共享视觉',async({page})=>{
 await seed(page,{theme:'dark'});await page.evaluate(()=>{const a=Element.prototype.animate;Element.prototype.animate=function(...args){const anim=a.apply(this,args);if(this.matches('.detail-shared-part')){anim.pause();anim.currentTime=0}return anim}});
 await open(page,0);await expect(shared(page)).toHaveCount(1);await page.emulateMedia({reducedMotion:'reduce'});await expect(shared(page)).toHaveCount(0);await expect(title(page)).toHaveValue('共享任务1');
 await page.emulateMedia({reducedMotion:'no-preference'});await open(page,1);await expect(shared(page)).toHaveCount(1);await page.locator('[data-view-key=today]').click();await expect(shared(page)).toHaveCount(0);await expect(page.locator('[data-detail-task-id]')).toHaveCount(0);
});
