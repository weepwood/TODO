import {test,expect,devices} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
async function seed(page,{width=1440,theme='light',reduced=false,unsupported=false}={}){
 await page.setViewportSize({width,height:900});if(reduced)await page.emulateMedia({reducedMotion:'reduce'});const d=initialState();d.theme=theme;d.tasks=[newTask('弹窗验收任务','inbox',dayKey(),'a')];
 await page.addInitScript(({d,unsupported})=>{localStorage.setItem('todo-workbench-v1',JSON.stringify(d));if(unsupported){Element.prototype.animate=undefined;return}window.dialogAnimations=[];const animate=Element.prototype.animate;Element.prototype.animate=function(frames,options){const a=animate.call(this,frames,options);if(this.matches('[data-dialog-motion=true]')){window.dialogAnimations.push({a,node:this,frames,options});if(window.pauseDialog&&this.matches('.dialog')){a.pause();a.currentTime=0}}return a}},{d,unsupported});await page.goto('/');await expect(page.getByRole('button',{name:'新建任务',exact:true})).toBeVisible();
}
const capture=p=>p.getByRole('dialog',{name:'快速新建任务'});
const add=p=>p.getByRole('button',{name:'新建任务',exact:true});
async function settled(p){await expect.poll(()=>capture(p).evaluate(e=>e.getAnimations().every(a=>a.playState!=='running'))).toBe(true)}
async function pauseAt(p,t){await p.evaluate(async t=>{const a=window.dialogAnimations.filter(e=>e.node.matches('.dialog')).at(-1).a;a.pause();await a.ready;a.currentTime=t},t)}
test('桌面锚点入场、遮罩、焦点陷阱及草稿恢复',async({page})=>{
 await seed(page);await add(page).click();await expect(capture(page)).toHaveAttribute('data-dialog-origin','anchor');await expect.poll(()=>page.evaluate(()=>window.dialogAnimations.some(e=>e.node.matches('.overlay')&&e.options.duration===180))).toBe(true);await settled(page);const input=capture(page).getByRole('textbox',{name:'快速任务名称'});await input.fill('未提交草稿');await input.focus();await page.keyboard.press('Shift+Tab');await expect.poll(()=>capture(page).evaluate(e=>e.contains(document.activeElement))).toBe(true);await page.keyboard.press('Escape');await expect(capture(page)).toHaveCount(0);await expect(add(page)).toBeFocused();await add(page).press('Enter');await expect(capture(page)).toHaveAttribute('data-dialog-origin','center');await expect(input).toHaveValue('未提交草稿');
});
test('未完成入场直接关闭，退出从实际矩形接管且不可交互',async({page})=>{
 await seed(page);await page.evaluate(()=>window.pauseDialog=true);await add(page).click();await expect(capture(page)).toBeVisible();await pauseAt(page,70);const before=await capture(page).boundingBox();await page.keyboard.press('Escape');const closed=page.locator('.dialog[data-state=closed]');await expect(closed).toHaveCount(1);await expect(closed).toHaveAttribute('inert','');await expect(closed).toHaveAttribute('aria-hidden','true');await pauseAt(page,0);const after=await closed.boundingBox();for(const k of ['x','y','width','height'])expect(Math.abs(before[k]-after[k]),k).toBeLessThan(2);expect(await closed.evaluate(e=>getComputedStyle(e).pointerEvents)).toBe('none');await expect(closed).toHaveCount(0);
 await add(page).click();await expect(capture(page)).toBeVisible();await expect(page.locator('.dialog[data-state=open]')).toHaveCount(1);
});
for(const mode of ['reduced','unsupported'])test('降级 '+mode+' 保留关闭和草稿',async({page})=>{
 await seed(page,{[mode]:true});await add(page).click();const input=capture(page).getByRole('textbox',{name:'快速任务名称'});await input.fill('降级草稿');await page.keyboard.press('Escape');await expect(capture(page)).toHaveCount(0);await add(page).click();await expect(input).toHaveValue('降级草稿');await expect(capture(page)).not.toHaveAttribute('data-dialog-motion','true');
});
test('移动抽屉入场中途抓取、跟手、短拖回弹、长拖退出保留草稿',async({browser})=>{
 const ctx=await browser.newContext({...devices['Pixel 7'],baseURL:'http://127.0.0.1:4178'});try{const page=await ctx.newPage();await seed(page,{width:390,theme:'dark'});await page.evaluate(()=>window.pauseDialog=true);await add(page).tap();const dialog=capture(page);await expect(dialog).toHaveAttribute('data-dialog-origin','sheet');await pauseAt(page,200);const handle=dialog.locator('.sheet-grabber'),cdp=await ctx.newCDPSession(page);const b=await handle.boundingBox();const x=b.x+b.width/2,y=b.y+b.height/2;const before=await dialog.boundingBox();await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+25}]});await expect(dialog).toHaveAttribute('data-sheet-dragging','true');const dragged=await dialog.boundingBox();expect(Math.abs(dragged.y-before.y-25)).toBeLessThan(3);await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await expect.poll(()=>dialog.evaluate(e=>parseFloat(getComputedStyle(e).translate.split(' ')[1])||0)).toBe(0);
 await page.evaluate(()=>window.pauseDialog=false);const input=dialog.getByRole('textbox',{name:'快速任务名称'});await input.fill('抽屉草稿');await input.blur();const c=await handle.boundingBox(),xx=c.x+c.width/2,yy=c.y+c.height/2;await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:xx,y:yy}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:xx,y:yy+100}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await expect(dialog).toHaveCount(0);await add(page).tap();await expect(input).toHaveValue('抽屉草稿');
 }finally{await ctx.close()}
});


test('尚未卸载时重开同一弹窗继承退出矩形与不透明度',async({page})=>{
 await seed(page);await add(page).evaluate(e=>{window.openAgain=e});await add(page).click();await settled(page);await page.evaluate(()=>window.pauseDialog=true);
 const result=await page.evaluate(async()=>{
 const frame=()=>new Promise(r=>requestAnimationFrame(r)),geometry=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,opacity:Number(getComputedStyle(e).opacity)}};
 const node=document.querySelector('.dialog[data-state=open]');node.querySelector('button[aria-label="关闭"]').click();await frame();if(node.dataset.state!=='closed')throw Error('close not committed');const exit=window.dialogAnimations.filter(e=>e.node===node).at(-1).a;exit.pause();await exit.ready;exit.currentTime=85;const before=geometry(node);
 // Programmatic reopen while the same Presence instance still owns exit.
 window.openAgain.click();await frame();const next=document.querySelector('.dialog[data-state=open]');if(next!==node)throw Error('dialog remounted before reversal');const enter=window.dialogAnimations.filter(e=>e.node===next).at(-1).a;enter.pause();await enter.ready;enter.currentTime=0;const after=geometry(next);enter.play();return {before,after};
 });for(const k of ['x','y','w','h'])expect(Math.abs(result.before[k]-result.after[k]),k).toBeLessThan(2);expect(Math.abs(result.before.opacity-result.after.opacity)).toBeLessThan(.03);await expect(capture(page)).toBeVisible();await expect(capture(page).getByRole('textbox',{name:'快速任务名称'})).toBeEditable();
});

test('工作空间抽屉交接到命令面板，旧遮罩不拦截、焦点不被抢走',async({page})=>{
 await seed(page,{width:390,theme:'dark'});await page.locator('.rail').getByRole('button',{name:'更多',exact:true}).click();const more=page.getByRole('dialog',{name:'工作空间'});await more.getByRole('button',{name:'命令面板',exact:true}).click();const command=page.getByRole('dialog',{name:'命令面板'}),input=command.getByRole('combobox',{name:'搜索命令与任务'});await expect(input).toBeVisible();await expect(page.locator('.dialog[data-state=closed]')).toHaveCount(0);await expect(page.locator('.overlay[data-state=closed]')).toHaveCount(0);await expect(input).toBeFocused();await input.fill('弹窗验收任务');await expect(command.getByRole('option').filter({hasText:'弹窗验收任务'})).toBeVisible();await page.keyboard.press('Escape');await expect(command).toHaveCount(0);await add(page).click();await expect(capture(page)).toBeVisible();
});

test('外部点击关闭普通弹窗但不能关闭受保护配置，嵌套选择器保留焦点',async({page})=>{
 await seed(page);await add(page).click();await settled(page);await page.mouse.click(10,10);await expect(capture(page)).toHaveCount(0);
 await page.locator('.rail').getByRole('button',{name:'日历',exact:true}).click();const trigger=page.getByRole('button',{name:'显示配置',exact:true}),dialog=page.getByRole('dialog',{name:'日历显示配置'});await trigger.click();await expect(dialog).toBeVisible();await page.mouse.click(10,10);await expect(dialog).toBeVisible();const select=dialog.getByRole('combobox',{name:'每日日程显示上限'});await select.click();await expect(page.getByRole('listbox')).toBeVisible();await page.keyboard.press('Escape');await expect(page.getByRole('listbox')).toHaveCount(0);await expect(dialog).toBeVisible();await expect(select).toBeFocused();await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(trigger).toBeFocused();
});
