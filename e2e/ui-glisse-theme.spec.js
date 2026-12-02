import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
async function seed(page,{theme='light',material}={}){
 const state=initialState();state.theme=theme;state.tasks=[newTask('玻璃主题测试','inbox',dayKey())];
 await page.addInitScript(({state,material})=>{
  if(!localStorage.getItem('todo-workbench-v1')){
   localStorage.setItem('todo-workbench-v1',JSON.stringify(state));
   localStorage.setItem('todo-appearance-v1',JSON.stringify({accent:'violet',density:'regular',font:'normal',...(material?{material}:{})}));
  }
 },{state,material});
 await page.goto('/');
}
async function openSettings(page,mobile=false){
 if(mobile)await page.getByRole('navigation',{name:'移动端主导航'}).getByRole('button',{name:'更多',exact:true}).click();
 await page.getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'外观与布局'}).click();
}
async function closeSettings(page){await page.getByRole('dialog',{name:'设置与数据管理'}).getByRole('button',{name:'关闭',exact:true}).click()}
test('旧外观默认经典，启用真实玻璃材质，刷新保留并可恢复',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await seed(page);
 await expect(page.locator('html')).toHaveAttribute('data-material','classic');
 await expect(page.locator('.todo-glass-layer')).toHaveCount(0);
 await openSettings(page);
 const glass=page.getByRole('button',{name:/液态玻璃 Glisse/});
 await glass.click();
 await expect(glass).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('html')).toHaveAttribute('data-material','glisse');
 await closeSettings(page);
 await expect(page.locator('.toolbar .lg-glass.todo-glass-layer')).toBeVisible();
 await expect(page.getByRole('button',{name:'新建任务',exact:true}).and(page.locator('.todo-glass-action'))).toHaveAccessibleName('新建任务');
 await expect(page.locator('[data-glisse-backdrop]')).toBeVisible();
 await expect.poll(()=>page.locator('[data-glisse-backdrop]').evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
 await expect(page.getByRole('button',{name:'全局搜索',exact:true}).and(page.locator('.todo-glass-search.lg-button'))).toHaveAccessibleName('全局搜索');
 await page.screenshot({path:'test-results/glisse-light.png',animations:'disabled'});
 await page.getByRole('button',{name:'新建任务',exact:true}).click();
 await expect(page.getByRole('dialog')).toBeVisible();
 await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'全局搜索',exact:true}).click();
 const search=page.getByRole('combobox',{name:'搜索命令与任务'});
 await expect(search).toBeFocused();await search.fill('玻璃主题测试');
 await expect(page.getByRole('option').filter({hasText:'玻璃主题测试'})).toBeVisible();
 await page.keyboard.press('Escape');
 await page.reload();
 await expect(page.locator('html')).toHaveAttribute('data-material','glisse');
 await expect(page.locator('html')).toHaveAttribute('data-accent','violet');
 await openSettings(page);
 await expect(glass).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'恢复默认外观',exact:true}).click();
 await closeSettings(page);
 await expect(page.locator('html')).toHaveAttribute('data-material','classic');
 await expect(page.locator('.todo-glass-layer')).toHaveCount(0);
 expect(errors).toEqual([]);
});
test('深色玻璃保持任务操作，强制颜色时隐藏装饰层',async({page})=>{
 await seed(page,{theme:'dark',material:'glisse'});
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
 await expect(page.getByRole('button',{name:'新建任务',exact:true}).and(page.locator('.todo-glass-action'))).toBeVisible();
 const input=page.getByRole('textbox',{name:'新任务名称'});
 await input.fill('新增玻璃任务');await input.press('Enter');
 await expect(page.locator('.task-body').filter({hasText:'新增玻璃任务'})).toBeVisible();
 await expect(page.locator('.detail-loading')).toHaveCount(0);
 await page.screenshot({path:'test-results/glisse-dark.png',animations:'disabled'});
 await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
 await expect(page.locator('.todo-glass-layer')).toBeHidden();
 await expect(page.locator('.todo-glisse-backdrop')).toBeHidden();
 await expect(input).toBeVisible();
});
test('390px 移动端保持导航与更多面板',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await seed(page,{material:'glisse'});
 const nav=page.getByRole('navigation',{name:'移动端主导航'});
 await expect(nav.locator('.lg-glass.todo-glass-layer')).toBeVisible();
 await expect(nav.getByRole('button',{name:'更多',exact:true})).toBeVisible();
 await page.screenshot({path:'test-results/glisse-mobile.png',animations:'disabled'});
 await openSettings(page,true);
 await expect(page.getByRole('button',{name:/液态玻璃 Glisse/})).toHaveAttribute('aria-pressed','true');
 await closeSettings(page);
 await expect(nav).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('跟随系统切换背景，未知主题值安全回退',async({page})=>{
 await page.emulateMedia({colorScheme:'light'});
 await seed(page,{theme:'system',material:'glisse'});
 const backdrop=page.locator('[data-glisse-backdrop]');
 await expect(backdrop).toBeVisible();
 const light=await backdrop.getAttribute('src');
 await page.emulateMedia({colorScheme:'dark'});
 await expect(backdrop).not.toHaveAttribute('src',light);
 await page.evaluate(()=>{const value=JSON.parse(localStorage.getItem('todo-appearance-v1'));value.material='unknown';localStorage.setItem('todo-appearance-v1',JSON.stringify(value))});
 await page.reload();
 await expect(page.locator('html')).toHaveAttribute('data-material','classic');
 await expect(backdrop).toHaveCount(0);
});
