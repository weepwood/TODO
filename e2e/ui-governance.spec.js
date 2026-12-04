import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
async function seed(page){
 const d=initialState(),today=dayKey(),inbox=d.lists.find(l=>l.id==='inbox');inbox.sections=[{id:'g1',name:'技术学习',color:'#5276d6'},{id:'g2',name:'日常',color:'#5276d6'}];
 d.tasks=Array.from({length:56},(_,i)=>({...newTask('验收任务 '+String(i).padStart(2,'0'),'inbox',today),sectionId:i<28?'g1':'g2'}));
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},d);
 await page.goto('/');await page.locator('[data-view-key=inbox]').click();
}
test('分组折叠、隐藏任务不参与批量操作、独立视图滚动恢复',async({page})=>{
 await seed(page);
 const fold=page.getByRole('button',{name:'折叠分组 技术学习'});
 await fold.click();await expect(page.getByRole('button',{name:'展开分组 技术学习'})).toBeVisible();await expect(page.locator('.task-row')).toHaveCount(28);
 // Select visible rows, then all visible tasks. Folded rows must never be included.
 await page.locator('.task-body').first().click({modifiers:['ControlOrMeta']});
 await page.getByRole('button',{name:'全选',exact:true}).click();
 await expect(page.locator('.bulk-bar')).toContainText('已选 28 项');
 await page.getByRole('spinbutton',{name:'批量任务积分'}).fill('7');
 await page.getByRole('button',{name:'设置积分',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>{const tasks=JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks;return [tasks.filter(t=>t.sectionId==='g1'&&Number(t.points||0)!==0).length,tasks.filter(t=>t.sectionId==='g2'&&Number(t.points)===7).length]})).toEqual([0,28]);
 await page.keyboard.press('Escape');
 const host=page.locator('.task-content');await host.evaluate(el=>el.scrollTop=500);
 await expect.poll(()=>host.evaluate(el=>el.scrollTop)).toBeGreaterThan(200);
 const before=await host.evaluate(el=>el.scrollTop);await expect.poll(()=>page.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('todo-scroll-memory-v1')||'{}')).some(v=>v>=200))).toBe(true);
 await page.locator('[data-view-key=today]').click();await expect(page.locator('.task-row')).toHaveCount(56);
 await page.locator('[data-view-key=inbox]').click();await expect(page.locator('.task-row')).toHaveCount(28);
 await expect.poll(()=>host.evaluate((el,previous)=>Math.abs(el.scrollTop-previous),before)).toBeLessThan(3);
 await page.reload();await page.locator('[data-view-key=inbox]').click();await expect(page.locator('.task-row')).toHaveCount(28);
 await expect.poll(()=>host.evaluate((el,previous)=>Math.abs(el.scrollTop-previous),before)).toBeLessThan(3);
 await page.getByRole('button',{name:'展开分组 技术学习'}).click();await expect(page.locator('.task-row')).toHaveCount(56);
});
test('模块面板宽度独立保存与恢复',async({page})=>{
 await seed(page);
 const handle=page.getByRole('separator',{name:'调整清单栏宽度'});const original=await handle.getAttribute('aria-valuenow');
 await page.locator('.rail').getByRole('button',{name:'看板',exact:true}).click();await handle.focus();await page.keyboard.press('ArrowRight');
 const wider=String(Number(original)+16);await expect(handle).toHaveAttribute('aria-valuenow',wider);
 await page.locator('.rail').getByRole('button',{name:'任务',exact:true}).click();await expect(handle).toHaveAttribute('aria-valuenow',original);
 await page.locator('.rail').getByRole('button',{name:'看板',exact:true}).click();await expect(handle).toHaveAttribute('aria-valuenow',wider);
 await page.reload();await page.locator('.rail').getByRole('button',{name:'看板',exact:true}).click();await expect(handle).toHaveAttribute('aria-valuenow',wider);
});
test('展厅实际表单反馈、关联描述、深浅主题及重置',async({page})=>{
 await seed(page);
 await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();
 const nav=page.getByRole('navigation',{name:'设置分类'});
 for(const [theme,label] of [['light','浅色'],['dark','深色']]){
  await nav.getByRole('button',{name:'外观与布局'}).click();await page.getByRole('button',{name:label,exact:true}).click();
  await nav.getByRole('button',{name:'组件展厅'}).click();const gallery=page.locator('.component-gallery');
  await expect(gallery.getByRole('alert')).toHaveCount(0);
  const name=gallery.getByRole('textbox',{name:'演示必填名称'});await name.fill('');await name.blur();
  await expect(name).toHaveAttribute('aria-invalid','true');await expect(name).toHaveAccessibleDescription('名称不能为空');
  await name.fill('示例');await expect(name).toHaveAccessibleDescription('名称有效');
  const immediate=gallery.getByRole('spinbutton',{name:'演示即时数值'});await expect(immediate).toHaveValue('30');expect((await immediate.boundingBox()).width).toBeGreaterThan(32);
  const draft=gallery.getByRole('spinbutton',{name:'演示数值草稿'});await draft.fill('181');await expect(draft).toHaveAttribute('aria-invalid','true');await expect(draft).toHaveAccessibleDescription('请输入 0 至 180 之间的整数');
  await page.screenshot({path:'test-results/gallery-feedback-'+theme+'.png',animations:'disabled'});
  await gallery.getByRole('button',{name:'重置演示'}).click();await expect(draft).toHaveValue('');await nav.getByRole('button',{name:'组件展厅'}).click();
  await page.screenshot({path:'test-results/gallery-governance-'+theme+'.png',animations:'disabled'});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

test('展厅密度和字号预览隔离、弹层关联说明与移动触控尺寸',async({page})=>{
 await seed(page);
 await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();
 const nav=page.getByRole('navigation',{name:'设置分类'});
 await nav.getByRole('button',{name:'组件展厅'}).click();
 const gallery=page.locator('.component-gallery'),density=gallery.getByRole('group',{name:'展厅密度'}),font=gallery.getByRole('group',{name:'展厅文字大小'});
 const before=await page.evaluate(()=>({appearance:localStorage.getItem('todo-appearance-v1'),density:document.documentElement.dataset.density,font:document.documentElement.dataset.font}));
 const numeric=gallery.getByRole('spinbutton',{name:'演示即时数值'}),control=numeric.locator('xpath=../..');
 await density.getByRole('button',{name:'紧凑',exact:true}).click();await expect(control).toHaveCSS('height','32px');
 await density.getByRole('button',{name:'舒展',exact:true}).click();await expect(control).toHaveCSS('height','40px');
 await font.getByRole('button',{name:'较大',exact:true}).click();await expect(numeric).toHaveCSS('font-size','16px');
 expect(await page.evaluate(()=>({appearance:localStorage.getItem('todo-appearance-v1'),density:document.documentElement.dataset.density,font:document.documentElement.dataset.font}))).toEqual(before);
 await expect(gallery.getByRole('combobox',{name:'演示下拉'})).toHaveAccessibleDescription('可通过方向键选择');
 await expect(gallery.getByRole('button',{name:'演示日期',exact:true})).toHaveAccessibleDescription('可直接输入日期或使用日历选择');
 await expect(gallery.getByRole('textbox',{name:'演示时间',exact:true})).toHaveAccessibleDescription('格式：HH:mm');
 const reminder=gallery.getByRole('button',{name:'演示提醒',exact:true});
 await expect(reminder).toHaveAccessibleDescription('应用后才提交提醒');await reminder.click();
 const editor=page.getByRole('dialog',{name:'演示提醒编辑'});
 await expect(editor).toBeVisible();
 const id=await reminder.getAttribute('id');expect(id).toBeTruthy();
 expect(await page.evaluate(id=>[...document.querySelectorAll('[id]')].filter(el=>el.id===id).length,id)).toBe(1);
 await editor.getByRole('button',{name:'取消',exact:true}).click();
 await expect(editor).toBeHidden();
 await page.screenshot({path:'test-results/gallery-density-relaxed.png',animations:'disabled'});
 await page.setViewportSize({width:390,height:844});
 await expect(control).toHaveCSS('height','50px');
 expect((await gallery.getByRole('button',{name:'演示日期',exact:true}).boundingBox()).height).toBeGreaterThanOrEqual(44);
 await gallery.getByRole('button',{name:'重置演示'}).click();
 await expect(gallery).toHaveAttribute('data-preview-density','inherit');
 await expect(gallery).toHaveAttribute('data-preview-font','inherit');
});

test('手机折叠全部分组后禁用全选，展开不会自动恢复选择',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const d=initialState(),inbox=d.lists.find(l=>l.id==='inbox');
 inbox.sections=[{id:'g',name:'待整理',color:'#5276d6'}];d.tasks=[{...newTask('待整理任务','inbox',dayKey()),sectionId:'g'}];
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},d);
 await page.goto('/');await page.getByRole('button',{name:'打开导航',exact:true}).click();await page.locator('[data-view-key=inbox]').click();
 await page.getByRole('button',{name:'选择任务',exact:true}).click();await page.getByRole('button',{name:'全选',exact:true}).click();
 await expect(page.locator('.bulk-bar')).toContainText('已选 1 项');
 await page.getByRole('button',{name:'折叠分组 待整理'}).click();
 await expect(page.getByRole('button',{name:'全选',exact:true})).toBeDisabled();
 await expect(page.locator('.bulk-selection-scope')).toContainText('展开分组后可选择任务');
 await page.getByRole('button',{name:'展开分组 待整理'}).click();
 await expect(page.getByRole('button',{name:'选择 待整理任务'})).toHaveAttribute('aria-pressed','false');
});
