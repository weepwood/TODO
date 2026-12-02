import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';

test.use({serviceWorkers:'block'});
async function seed(page,material='glisse',theme='light'){
 const state=initialState();state.theme=theme;state.tasks=[newTask('材质控件验收','inbox',dayKey())];
 await page.addInitScript(({state,material})=>{
  if(!localStorage.getItem('todo-workbench-v1')){
   localStorage.setItem('todo-workbench-v1',JSON.stringify(state));
   localStorage.setItem('todo-appearance-v1',JSON.stringify({material,accent:'violet',density:'regular',font:'normal'}));
  }
 },{state,material});
 await page.goto('/');
}
async function gallery(page){
 await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'组件展厅',exact:true}).click();
 return page.locator('.component-gallery');
}
test('真实控件支持键盘、禁用状态和多选回退，浮层保留 Radix 交互',async({page})=>{
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await seed(page);
 await expect(page.getByRole('button',{name:'新建任务',exact:true}).and(page.locator('.todo-glass-action'))).toBeVisible();
 const g=await gallery(page);
 const sw=g.getByRole('switch',{name:'演示开关'});
 await expect(sw).toHaveClass(/lg-switch/);await sw.focus();await page.keyboard.press('Space');
 await expect(sw).toHaveAttribute('aria-checked','true');
 await sw.click();await expect(sw).toHaveAttribute('aria-checked','false');
 const disabled=g.getByRole('switch',{name:'禁用开关'});
 await expect(disabled).toBeDisabled();await expect(disabled).toHaveAttribute('aria-checked','true');
 const segment=g.getByRole('radiogroup',{name:'展厅密度'});
 await expect(segment).toBeVisible();const options=segment.getByRole('radio');
 await expect(options).toHaveCount(4);await options.first().focus();await page.keyboard.press('ArrowRight');
 await expect(options.nth(1)).toHaveAttribute('aria-checked','true');
 await options.last().click();await expect(options.last()).toHaveAttribute('aria-checked','true');
 const legacy=g.getByRole('group',{name:'演示分段'});await expect(legacy.getByRole('button',{name:'禁用'})).toBeDisabled();
 const multi=g.getByRole('group',{name:'演示多选'});await expect(multi.getByRole('button')).toHaveCount(3);
 const multiButton=multi.getByRole('button',{name:'选项二'}),before=await multiButton.getAttribute('aria-pressed');
 await multiButton.click();await expect(multiButton).toHaveAttribute('aria-pressed',before==='true'?'false':'true');
 await expect(g.getByRole('button',{name:'主要操作',exact:true})).toHaveClass(/lg-button/);
 await expect(g.getByRole('button',{name:'主要操作',exact:true})).toHaveAttribute('data-size','lg');
 const secondary=g.getByRole('button',{name:'次要操作',exact:true});await expect(secondary).toBeVisible();
 await secondary.click();await expect(g.getByText('次要操作已执行',{exact:true})).toBeVisible();
 await g.getByRole('button',{name:'主要操作',exact:true}).click();
 await expect(g.getByText('主要操作已执行',{exact:true})).toBeVisible();
 await page.screenshot({path:'test-results/glisse-v2-gallery.png',animations:'disabled'});
 await g.getByRole('button',{name:'演示提醒',exact:true}).click();
 const reminder=page.getByRole('dialog',{name:'演示提醒编辑'});
 await reminder.getByRole('button',{name:'演示提醒日期',exact:true}).click();
 const date=page.getByRole('dialog',{name:'演示提醒日期选择器'});
 await expect(date).toBeVisible();await page.screenshot({path:'test-results/glisse-v2-date.png',animations:'disabled'});
 await page.evaluate(()=>window.dispatchEvent(new Event('todo-close-transient',{cancelable:true})));await expect(date).toBeHidden();await expect(reminder).toBeVisible();
 await page.evaluate(()=>window.dispatchEvent(new Event('todo-close-transient',{cancelable:true})));await expect(reminder).toBeHidden();
 expect(errors).toEqual([]);
});
test('经典模式不加载玻璃模块，切换时按需加载并可恢复原语',async({page})=>{
 const loaded=[];page.on('request',r=>{if(/\/assets\/glisse-[\w-]+\.js$/.test(new URL(r.url()).pathname))loaded.push(r.url())});
 await seed(page,'classic');
 await expect(page.locator('.toolbar .toolbar-add')).toBeVisible();expect(loaded).toHaveLength(0);
 await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'外观与布局'}).click();
 await page.getByRole('button',{name:/液态玻璃 Glisse/}).click();
 await expect(page.getByRole('switch',{name:'增强焦点描边'})).toHaveClass(/lg-switch/);
 expect(loaded.length).toBeGreaterThan(0);
 await page.getByRole('button',{name:'恢复默认外观'}).click();
 await expect(page.getByRole('switch',{name:'增强焦点描边'})).toHaveClass(/shared-switch/);
 await expect(page.locator('.toolbar .lg-button')).toHaveCount(0);
});
test('深色跨工作视图与减少透明度降级',async({page})=>{
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await seed(page,'glisse','dark');
 await expect(page.getByRole('button',{name:'新建任务',exact:true}).and(page.locator('.todo-glass-action'))).toBeVisible();
 for(const [label,mod,content] of [['日历','calendar','.calendar-wrap'],['看板','board','.board-grid'],['四象限','matrix','.board-grid.matrix'],['每日规划','planner','.planner'],['专注','focus','.focus-view'],['统计','stats','.stats']]){
  await page.locator('.rail').getByRole('button',{name:label,exact:true}).click();
  const section=page.locator('[data-workspace-module="'+mod+'"]');
  await expect(section).toBeVisible();
  await expect(section.locator('h1')).toBeVisible();
  await expect(section.locator(content)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/glisse-v2-'+mod+'-dark.png',animations:'disabled'});
 }
 await page.screenshot({path:'test-results/glisse-v2-stats-dark.png',animations:'disabled'});
 await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
 await expect(page.getByRole('button',{name:'新建任务',exact:true})).not.toHaveClass(/lg-button/);
 await expect(page.locator('.todo-glass-backdrop')).toBeHidden();
 expect(errors).toEqual([]);
});
