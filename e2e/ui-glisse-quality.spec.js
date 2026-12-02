import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
async function seed(page,{theme='dark',material='glisse'}={}){
 const state=initialState();state.theme=theme;state.tasks=[newTask('隔离验收任务','inbox',dayKey())];
 await page.addInitScript(({state,material})=>{if(!localStorage.getItem('todo-workbench-v1')){
  localStorage.setItem('todo-workbench-v1',JSON.stringify(state));
  localStorage.setItem('todo-appearance-v1',JSON.stringify({material,accent:'violet',density:'regular',font:'normal'}));
 }},{state,material});
 await page.goto('/');
}
async function appearance(page){
 await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'外观与布局'}).click();
 return page.getByRole('dialog',{name:'设置与数据管理'});
}
test('深色及系统暗色无障碍表面确实恢复不透明语义颜色',async({page})=>{
 await page.emulateMedia({colorScheme:'dark'});
 await seed(page,{theme:'system'});
 await expect(page.locator('.todo-glisse-nav-optic')).toBeVisible();
 await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
 await expect(page.locator('.todo-glisse-nav-optic')).toHaveCount(0);
 const vars=await page.locator('html').evaluate(el=>{
  const s=getComputedStyle(el);return ['--todo-glass-panel','--panel','--todo-glass-content','--bg','--todo-glass-border','--line'].map(k=>s.getPropertyValue(k).trim());
 });
 expect(vars[0]).toBe(vars[1]);expect(vars[2]).toBe(vars[3]);expect(vars[4]).toBe(vars[5]);
 await page.emulateMedia({forcedColors:'none',reducedMotion:'no-preference'});
 await expect(page.locator('.todo-glisse-nav-optic')).toBeVisible();
});
test('按需模块请求失败时，原控件、任务和经典主题恢复正常',async({browser})=>{
 const context=await browser.newContext({baseURL:'http://127.0.0.1:4178',serviceWorkers:'block'});
 try{
  await context.route('**/assets/glisse-*.js',route=>route.abort());
  const page=await context.newPage(),warnings=[];
  page.on('console',msg=>{if(msg.type()==='warning')warnings.push(msg.text())});
  await seed(page);
  await expect.poll(()=>warnings.some(v=>v.includes('Glisse material unavailable'))).toBe(true);
  await expect(page.locator('html')).toHaveAttribute('data-material','glisse');
  await expect(page.locator('.toolbar .lg-button')).toHaveCount(0);
  const input=page.getByRole('textbox',{name:'新任务名称'});
  await input.fill('模块失败仍可添加');await input.press('Enter');
  await expect(page.locator('.task-body').filter({hasText:'模块失败仍可添加'})).toBeVisible();
  const settings=await appearance(page);await settings.getByRole('button',{name:'恢复默认外观'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-material','classic');
  await settings.getByRole('button',{name:'关闭',exact:true}).click();
  await expect(page.locator('.todo-glisse-backdrop')).toHaveCount(0);
 }finally{await context.close()}
});
test('经典与玻璃反复切换，不遗留材质节点或改变任务数据',async({page})=>{
 await seed(page,{material:'classic'});
 const snapshot=()=>page.locator('html').evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks);
 const before=await snapshot();
 const baseline=await page.locator('.toolbar').evaluate(el=>({bg:getComputedStyle(el).backgroundColor, radius:getComputedStyle(el).borderRadius}));
 for(let i=0;i<4;i++){
  const settings=await appearance(page);
  await settings.getByRole('button',{name:/液态玻璃 Glisse/}).click();
  await settings.getByRole('button',{name:'关闭',exact:true}).click();
  await expect(page.locator('.todo-glisse-nav-optic')).toHaveCount(1);
  await expect(page.locator('[data-glisse-backdrop]')).toHaveCount(1);
  const again=await appearance(page);await again.getByRole('button',{name:'恢复默认外观'}).click();
  await again.getByRole('button',{name:'关闭',exact:true}).click();
  await expect(page.locator('.todo-glisse-nav-optic,.todo-glisse-nav-lens,.todo-glass-layer,.todo-glisse-backdrop')).toHaveCount(0);
 }
 expect(await snapshot()).toEqual(before);
 expect(await page.locator('.toolbar').evaluate(el=>({bg:getComputedStyle(el).backgroundColor,radius:getComputedStyle(el).borderRadius}))).toEqual(baseline);
});
test('PWA 首次离线启用 Glisse，保留已有任务',async({page,context,browserName})=>{
 test.skip(browserName!=='chromium','PWA integration is verified on Chromium');
 await seed(page,{material:'classic'});
 await page.evaluate(()=>navigator.serviceWorker.ready);
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
 await context.setOffline(true);
 await page.reload();
 const settings=await appearance(page);
 await settings.getByRole('button',{name:/液态玻璃 Glisse/}).click();
 await settings.getByRole('button',{name:'关闭',exact:true}).click();
 await expect(page.locator('.todo-glisse-nav-optic')).toBeVisible();
 await expect(page.locator('.task-body').filter({hasText:'隔离验收任务'})).toBeVisible();
 await context.setOffline(false);
});
for(const width of [320,390,861,1150,1440])test('玻璃主题宽度 '+width+' 不溢出并支持任务操作',async({page})=>{
 await page.setViewportSize({width,height:850});await seed(page);
 await expect(page.locator('.task-body').filter({hasText:'隔离验收任务'})).toBeVisible();
 await expect(page.locator('.todo-glisse-nav-optic')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.getByRole('button',{name:'新建任务',exact:true}).click();
 await expect(page.getByRole('dialog')).toBeVisible();
 await page.keyboard.press('Escape');
 await page.screenshot({path:'test-results/glisse-v5-'+width+'.png',animations:'disabled'});
});
