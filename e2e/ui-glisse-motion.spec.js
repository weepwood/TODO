import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
test.use({serviceWorkers:'block'});
async function seed(page,{theme='light',count=1}={}){
 const state=initialState();state.theme=theme;
 state.tasks=Array.from({length:count},(_,i)=>newTask('玻璃任务 '+i,'inbox',dayKey()));
 await page.addInitScript(state=>{if(!localStorage.getItem('todo-workbench-v1')){localStorage.setItem('todo-workbench-v1',JSON.stringify(state));localStorage.setItem('todo-appearance-v1',JSON.stringify({material:'glisse',accent:'violet'}))}},state);
 await page.goto('/');
}
const alignment=page=>page.locator('.todo-glisse-nav-lens').evaluate(el=>{
 const a=el.getBoundingClientRect(),b=el.parentElement.querySelector(':scope > button.active').getBoundingClientRect();
 return Math.max(...['x','y','width','height'].map(k=>Math.abs(a[k]-b[k])));
});
test('桌面和移动导航连续切换、精确落位及减少动效',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await seed(page);
 const rail=page.locator('.rail');
 await expect(rail).toHaveAttribute('data-glisse-lens-ready','true');
 await expect.poll(()=>alignment(page)).toBeLessThan(1);
 await rail.getByRole('button',{name:'日历',exact:true}).click();
 await rail.getByRole('button',{name:'看板',exact:true}).click();
 await rail.getByRole('button',{name:'统计',exact:true}).click();
 await expect.poll(()=>alignment(page)).toBeLessThan(1);
 await expect(page.locator('.stats')).toBeVisible();
 await page.screenshot({path:'test-results/glisse-v3-desktop.png',animations:'disabled'});
 await page.setViewportSize({width:390,height:844});
 const nav=page.getByRole('navigation',{name:'移动端主导航'});
 await expect(nav).toHaveAttribute('data-glisse-lens-ready','true');
 const capture=page.getByRole('button',{name:'新建任务',exact:true});
 await expect(capture).toHaveCSS('font-size','0px');
 await expect(capture.locator(':scope > svg')).toHaveCSS('width','22px');
 expect((await capture.boundingBox()).height).toBeGreaterThanOrEqual(44);
 await nav.getByRole('button',{name:'日历',exact:true}).click();
 await nav.getByRole('button',{name:'更多',exact:true}).click();
 await page.getByRole('dialog',{name:'工作空间'}).getByRole('button',{name:'看板',exact:true}).click();
 await expect.poll(()=>alignment(page)).toBeLessThan(1);
 await nav.getByRole('button',{name:'任务',exact:true}).click();
 await expect.poll(()=>alignment(page)).toBeLessThan(1);
 await page.screenshot({path:'test-results/glisse-v3-mobile.png',animations:'disabled'});
 await page.emulateMedia({reducedMotion:'reduce'});
 await nav.getByRole('button',{name:'统计',exact:true}).click();
 await expect.poll(()=>alignment(page)).toBeLessThan(1);
 expect(errors).toEqual([]);
});
test('大任务列表交互测量、面板快速切换与强制颜色',async({page},info)=>{
 await seed(page,{theme:'dark',count:1500});
 await expect(page.locator('.task-row').first()).toBeVisible();
 const metrics=await page.evaluate(async()=>{
  const intervals=[];let last=performance.now();
  const sample=new Promise(resolve=>{const tick=now=>{intervals.push(now-last);last=now;if(intervals.length<60)requestAnimationFrame(tick);else resolve()};requestAnimationFrame(tick)});
  const toggle=document.querySelector('.sidebar-toggle');
  for(let i=0;i<8;i++){toggle.click();await new Promise(r=>setTimeout(r,35))}
  await sample;const sorted=intervals.slice(1).sort((a,b)=>a-b);
  return {samples:sorted.length,p50:sorted[Math.floor(sorted.length*.5)],p95:sorted[Math.floor(sorted.length*.95)],max:sorted.at(-1),renderedRows:document.querySelectorAll('.task-row').length};
 });
 console.log('GLISSE_FRAME_SAMPLE '+JSON.stringify(metrics));
 await info.attach('frame-sample',{body:JSON.stringify(metrics),contentType:'application/json'});
 await expect(page.locator('.sidebar')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'test-results/glisse-v3-large-dark.png',animations:'disabled'});
 await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
 await expect(page.locator('.todo-glisse-nav-lens')).toHaveCount(0);
 await expect(page.locator('.todo-glisse-backdrop')).toBeHidden();
});
