import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
test.use({serviceWorkers:'block'});
async function seed(page,{theme='light',material='glisse',count=1}={}){
 const state=initialState();state.theme=theme;
 state.tasks=Array.from({length:count},(_,i)=>newTask('光学任务 '+i,'inbox',dayKey()));
 await page.addInitScript(({state,material})=>{if(!localStorage.getItem('todo-workbench-v1')){
  localStorage.setItem('todo-workbench-v1',JSON.stringify(state));
  localStorage.setItem('todo-appearance-v1',JSON.stringify({material,accent:'violet',density:'regular',font:'normal'}));
 }},{state,material});
 await page.goto('/');
}
test('真实光学导航层、范围限制、浅深主题及降级',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await seed(page);
 const optic=page.locator('.todo-glisse-nav-optic.lg-glass');
 await expect(optic).toBeVisible();
 await expect(optic).toHaveAttribute('data-variant','clear');
 await expect(page.locator('.todo-glisse-nav-optic')).toHaveCount(1);
 await expect(page.locator('.toolbar .todo-glass-layer')).toHaveAttribute('data-glisse-refraction','off');
 await expect.poll(()=>optic.evaluate(el=>el.getAttribute('data-drawn')!==null||el.style.getPropertyValue('--lg-filter').includes('url('))).toBe(true);
 const state=await optic.evaluate(el=>({drawn:el.getAttribute('data-drawn'),filter:el.style.getPropertyValue('--lg-filter'),area:el.offsetWidth*el.offsetHeight}));
 console.log('GLISSE_OPTIC '+JSON.stringify(state));expect(state.area).toBeLessThan(10000);
 await page.screenshot({path:'test-results/glisse-v4-optic-light.png',animations:'disabled'});
 const nav=page.locator('.rail');
 await nav.getByRole('button',{name:'日历',exact:true}).click();
 await nav.getByRole('button',{name:'统计',exact:true}).click();
 await expect(page.locator('.stats')).toBeVisible();
 await expect.poll(()=>optic.evaluate(el=>{const a=el.getBoundingClientRect(),b=el.closest('.rail').querySelector('button.active').getBoundingClientRect();return Math.abs(a.y-b.y)})).toBeLessThan(1);
 await page.setViewportSize({width:390,height:844});
 await expect(optic).toBeVisible();
 await expect(page.locator('.todo-glisse-nav-optic')).toHaveCount(1);
 await page.screenshot({path:'test-results/glisse-v4-optic-mobile.png',animations:'disabled'});
 await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
 await expect(optic).toHaveCount(0);
 expect(errors).toEqual([]);
});
test('菜单由真实触发按钮展开、键盘退出恢复焦点、减少动效',async({page})=>{
 await seed(page,{theme:'dark'});await page.setViewportSize({width:390,height:844});
 const trigger=page.getByRole('button',{name:'工作台操作',exact:true});
 await expect(page.locator('.todo-glisse-nav-optic')).toBeVisible();
 await trigger.click();
 const menu=page.getByRole('menu');
 await expect(menu).toBeVisible();
 await expect(menu).toHaveAttribute('data-glisse-morph','true');
 const delta=await menu.evaluate(el=>{
  const p=el.closest('[data-radix-popper-content-wrapper]').getBoundingClientRect(),t=document.querySelector('button[aria-label="工作台操作"]').getBoundingClientRect();
  const x=parseFloat(el.style.getPropertyValue('--todo-morph-x')),y=parseFloat(el.style.getPropertyValue('--todo-morph-y'));
  return Math.hypot(x+p.x+p.width/2-t.x-t.width/2,y+p.y+p.height/2-t.y-t.height/2);
 });
 expect(delta).toBeLessThan(2);
 await expect.poll(()=>menu.evaluate(el=>el.getAnimations().every(a=>a.playState!=='running'))).toBe(true);
 await page.screenshot({path:'test-results/glisse-v4-menu-dark.png',animations:'disabled'});
 await page.keyboard.press('Escape');await expect(menu).toHaveCount(0);await expect(trigger).toBeFocused();
 await page.emulateMedia({reducedMotion:'reduce'});
 await trigger.press('Enter');await expect(menu).toBeVisible();
 await expect(menu).toHaveCSS('animation-name','none');
 await page.keyboard.press('Escape');await expect(menu).toHaveCount(0);
});

test('合成大列表经典与玻璃材质 JS 堆及帧间隔对照',async({browser,browserName},info)=>{
 test.skip(browserName!=='chromium','CDP heap usage is Chromium-only');
 const results=[];
 for(const material of ['classic','glisse']){
  const context=await browser.newContext({viewport:{width:1440,height:900},baseURL:'http://127.0.0.1:4178',serviceWorkers:'block'});
  try{
   const page=await context.newPage();await seed(page,{material,count:1500});
   await expect(page.locator('.task-row').first()).toBeVisible();
   if(material==='glisse')await expect(page.locator('.todo-glisse-nav-optic')).toBeVisible();
   const rail=page.locator('.rail');
   // Warm both lazy workspaces before taking the measurements.
   for(const [name,selector] of [['日历','.calendar-wrap'],['统计','.stats'],['任务','.task-row']]){
    await rail.getByRole('button',{name,exact:true}).click();await expect(page.locator(selector).first()).toBeVisible();
   }
   await page.waitForTimeout(400);
   const cdp=await context.newCDPSession(page);
   await cdp.send('HeapProfiler.collectGarbage');
   const before=await cdp.send('Runtime.getHeapUsage');
   const intervals=await page.evaluate(async()=>{
    const frames=[];let last=performance.now();
    const done=new Promise(resolve=>{const tick=now=>{frames.push(now-last);last=now;if(frames.length<120)requestAnimationFrame(tick);else resolve()};requestAnimationFrame(tick)});
    const buttons=['日历','统计','任务'].map(name=>document.querySelector('.rail button[aria-label="'+name+'"]'));
    for(let i=0;i<12;i++){buttons[i%3].click();await new Promise(r=>setTimeout(r,100))}
    await done;return frames.slice(1);
   });
   await expect(page.locator('.task-row').first()).toBeVisible();
   await page.waitForTimeout(500);await cdp.send('HeapProfiler.collectGarbage');
   const after=await cdp.send('Runtime.getHeapUsage');
   const sorted=intervals.sort((a,b)=>a-b);
   results.push({material,samples:sorted.length,p50:sorted[Math.floor(sorted.length*.5)],p95:sorted[Math.floor(sorted.length*.95)],max:sorted.at(-1),heapBefore:before.usedSize,heapAfter:after.usedSize,opticCount:await page.locator('.todo-glisse-nav-optic').count()});
   expect(results.at(-1).opticCount).toBe(material==='glisse'?1:0);
  }finally{await context.close()}
 }
 console.log('GLISSE_COMPARE '+JSON.stringify(results));
 await info.attach('glisse-compare',{body:JSON.stringify(results),contentType:'application/json'});
});
