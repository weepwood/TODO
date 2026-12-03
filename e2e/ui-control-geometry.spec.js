import {test,expect} from '@playwright/test';
import {initialState} from '../src/domain.js';
for(const width of [1440,390,320])for(const theme of ['light','dark'])test(`公共控件几何与表面 ${width} ${theme}`,async({page})=>{
 await page.setViewportSize({width,height:900});await page.emulateMedia({reducedMotion:'reduce'});const d=initialState();d.theme=theme;await page.addInitScript(d=>localStorage.setItem('todo-workbench-v1',JSON.stringify(d)),d);await page.goto('/');
 if(width<861){await page.getByRole('button',{name:'更多',exact:true}).click();await page.getByRole('dialog',{name:'工作空间'}).getByRole('button',{name:'设置',exact:true}).click()}else await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();
 await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'组件展厅'}).click();const gallery=page.locator('.component-gallery');await expect(gallery).toBeVisible();
 const controls=['.smart-select-trigger','.date-trigger','.datetime-trigger','.color-picker-trigger'];
 for(const [density,height] of [['紧凑',32],['标准',36],['舒展',40]]){
  await gallery.getByRole('group',{name:'展厅密度'}).getByRole('button',{name:density,exact:true}).click();await page.mouse.move(0,0);
  const data=await gallery.evaluate((e,selectors)=>Object.fromEntries(selectors.map(sel=>{const n=e.querySelector(sel),s=getComputedStyle(n);return [sel,{height:n.getBoundingClientRect().height,bg:s.backgroundColor,radius:s.borderRadius,padding:s.paddingInlineStart,font:s.fontSize,overflow:n.scrollWidth-n.clientWidth}]})),controls);
  for(const v of Object.values(data)){expect(v.height).toBe(width<861?44:height);expect(v.radius).toBe('8px');expect(v.padding).toBe('10px');expect(v.font).toBe(width<861?'14px':'12px');expect(v.overflow).toBeLessThanOrEqual(1);expect(v.bg).toBe(data[controls[0]].bg)}
  const search=gallery.locator('.shared-search').first();expect((await search.boundingBox()).height).toBe(width<861?44:height);
 }
 await gallery.getByRole('button',{name:'演示日期',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:`test-results/geometry-${width}-${theme}.png`,animations:'disabled'});
 await gallery.getByRole('button',{name:'演示日期',exact:true}).click();const popup=page.getByRole('dialog',{name:'演示日期选择器'});await expect(popup).toBeVisible();const r=await popup.boundingBox();expect(r.x).toBeGreaterThanOrEqual(0);expect(r.x+r.width).toBeLessThanOrEqual(width+1);await page.keyboard.press('Escape');await expect(popup).toHaveCount(0);
});
