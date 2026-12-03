import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
async function seed(page,{width=1440,theme='light',reduced=false,unsupported=false}={}){
 await page.setViewportSize({width,height:900});if(reduced)await page.emulateMedia({reducedMotion:'reduce'});
 const s=initialState();s.theme=theme;s.tasks=[newTask('展开验收任务','inbox',dayKey(),'a'),newTask('展开第二任务','inbox',dayKey(),'b')];s.habits=[{id:'habit',name:'阅读验收',days:[],weeklyGoal:5}];
 await page.addInitScript(({s,unsupported})=>{localStorage.setItem('todo-workbench-v1',JSON.stringify(s));localStorage.setItem('todo-detail-density-v1',JSON.stringify({version:2,plan:'full',organization:'full',notes:'full',checklist:'full'}));if(unsupported){Element.prototype.animate=undefined;return}window.disclosureAnimations=[];const animate=Element.prototype.animate;Element.prototype.animate=function(frames,options){const a=animate.call(this,frames,options);if(this.dataset.disclosureMoving&&frames[0]?.height){window.disclosureAnimations.push({a,node:this,frames,options});if(window.pauseDisclosure){a.pause();a.currentTime=0}}return a}},{s,unsupported});await page.goto('/');await expect(page.locator('.task-body').filter({hasText:'展开验收任务'})).toBeVisible();
}
async function detail(page){await page.locator('.task-body').filter({hasText:'展开验收任务'}).click();await expect(page.getByRole('textbox',{name:'任务标题'})).toHaveValue('展开验收任务');await expect.poll(()=>page.locator('.details').evaluate(e=>e.getAnimations().every(a=>a.playState!=='running'))).toBe(true);await expect(page.locator('.detail-shared-layer')).toHaveCount(0)}
async function settle(page){await page.evaluate(()=>window.disclosureAnimations?.forEach(({a})=>{if(a.playState==='paused'||a.playState==='running')a.finish()}));await expect(page.locator('[data-disclosure-moving]')).toHaveCount(0)}
const section=(p,id)=>p.locator('[data-detail-section='+id+']');
test('详情高度真实中间帧与相邻分区同步，反向接管及惰性正文',async({page})=>{
 await seed(page);await detail(page);const plan=section(page,'plan'),next=section(page,'organization');
 const before=await plan.boundingBox(),below=await next.boundingBox();await page.evaluate(()=>window.pauseDisclosure=true);
 await plan.getByRole('button',{name:'折叠时间、提醒与计划'}).click();await expect(plan).toHaveAttribute('data-disclosure-moving','close');await expect(plan.locator('.detail-section-body')).toHaveAttribute('inert','');await expect(plan.getByRole('spinbutton',{name:'预计分钟'})).toHaveCount(0);
 const initial=await plan.boundingBox();expect(Math.abs(initial.height-before.height)).toBeLessThan(2);
 await page.evaluate(async()=>{const a=window.disclosureAnimations.at(-1).a;await a.ready;a.currentTime=80});
 const middle=await plan.boundingBox(),moved=await next.boundingBox();expect(middle.height).toBeLessThan(before.height-5);expect(Math.abs((moved.y-below.y)-(middle.height-before.height))).toBeLessThan(2);
 await plan.getByRole('button',{name:'展开时间、提醒与计划'}).click();await expect(plan).toHaveAttribute('data-disclosure-moving','open');const resumed=await plan.boundingBox();expect(Math.abs(resumed.height-middle.height)).toBeLessThan(2);
 await settle(page);await expect(plan.locator('.detail-section-body')).toBeVisible();await expect(plan.locator('.detail-section-body')).not.toHaveAttribute('inert','');expect(Math.abs((await plan.boundingBox()).height-before.height)).toBeLessThan(2);
});
test('原生高级属性保留open与键盘操作，快速反向不中断编辑状态',async({page})=>{
 await seed(page);await detail(page);const d=page.locator('.detail-advanced-plan'),summary=d.locator(':scope > summary');if(await d.evaluate(e=>e.open))await summary.click();await settle(page);
 await page.evaluate(()=>window.pauseDisclosure=true);await summary.focus();await summary.press('Enter');await expect(d).toHaveAttribute('open','');await expect(d).toHaveAttribute('data-disclosure-moving','open');await page.evaluate(async()=>{const a=window.disclosureAnimations.at(-1).a;await a.ready;a.currentTime=90});const middle=await d.boundingBox();
 await summary.press('Space');await expect(d).not.toHaveAttribute('open','');await expect(d).toHaveAttribute('data-disclosure-moving','close');expect(Math.abs((await d.boundingBox()).height-middle.height)).toBeLessThan(2);await expect(summary).toBeFocused();await settle(page);await expect(d.locator('.property-grid')).toBeHidden();
});
test('今日执行清单布局变化和规划设置保留真实数据',async({page})=>{
 await seed(page,{width:390,theme:'dark'});const execution=page.getByRole('region',{name:'今日执行'});await execution.getByRole('button',{name:'展开执行清单'}).click();await expect.poll(()=>page.evaluate(()=>window.disclosureAnimations.some(e=>e.node.matches('.today-execution')&&e.options.duration===330))).toBe(true);await expect(execution).toContainText('展开验收任务');await execution.getByRole('button',{name:'收起执行清单'}).click();await expect(execution).not.toContainText('展开验收任务');
 await page.getByRole('button',{name:'每日规划',exact:true}).click();await page.getByRole('button',{name:/^规划设置/}).click();await expect.poll(()=>page.evaluate(()=>window.disclosureAnimations.some(e=>e.node.matches('.planner-settings-region')))).toBe(true);const input=page.getByLabel('工作开始时间',{exact:true});await input.fill('09:30');await page.getByRole('button',{name:/^收起规划设置/}).click();await expect(input).toBeHidden();await page.getByRole('button',{name:/^规划设置/}).click();await expect(input).toHaveValue('09:30');await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test('专注队列和习惯仍为原生details，关闭后不丢业务数据',async({page})=>{
 await seed(page);await page.locator('.rail').getByRole('button',{name:'专注',exact:true}).click();const q=page.locator('.focus-queue-disclosure');await q.locator(':scope > summary').click();await expect(q).toHaveAttribute('open','');await expect.poll(()=>page.evaluate(()=>window.disclosureAnimations.some(e=>e.node.matches('.focus-queue-disclosure')))).toBe(true);await q.getByRole('button',{name:'加入今日与积压'}).click();await expect(q).toContainText('展开验收任务');await q.locator(':scope > summary').click();await expect(q).not.toHaveAttribute('open','');await q.locator(':scope > summary').click();await expect(q).toContainText('展开验收任务');
 await page.locator('.rail').getByRole('button',{name:'习惯',exact:true}).click();const h=page.locator('.habit-management');await h.locator(':scope > summary').click();await expect(h).toHaveAttribute('open','');await expect.poll(()=>page.evaluate(()=>window.disclosureAnimations.some(e=>e.node.matches('.habit-management')))).toBe(true);await h.locator(':scope > summary').click();await expect(h).not.toHaveAttribute('open','');
});
for(const mode of ['reduced','unsupported'])test('降级 '+mode+' 不影响详情与原生展开语义',async({page})=>{
 await seed(page,{[mode]:true});await detail(page);const plan=section(page,'plan');await plan.getByRole('button',{name:'折叠时间、提醒与计划'}).click();await expect(plan.locator('.detail-section-body')).toBeHidden();await expect(page.locator('[data-disclosure-moving]')).toHaveCount(0);await plan.getByRole('button',{name:'展开时间、提醒与计划'}).click();await expect(plan.locator('.detail-section-body')).toBeVisible();await expect(page.locator('[data-disclosure-moving]')).toHaveCount(0);
});


test('嵌套展开释放父级、内容尺寸变化释放固定高度，检查项草稿不丢失',async({page})=>{
 await seed(page);await detail(page);const plan=section(page,'plan'),nested=plan.locator('.detail-advanced-plan'),summary=nested.locator(':scope > summary');
 if(await nested.evaluate(e=>e.open))await summary.click();await settle(page);
 await plan.getByRole('button',{name:'折叠时间、提醒与计划'}).click();await settle(page);await page.evaluate(()=>window.pauseDisclosure=true);
 await plan.getByRole('button',{name:'展开时间、提醒与计划'}).click();await expect(plan).toHaveAttribute('data-disclosure-moving','open');
 await page.evaluate(async()=>{const a=window.disclosureAnimations.at(-1).a;await a.ready;a.currentTime=100;document.querySelector('.detail-advanced-plan > summary').click()});
 await expect(plan).not.toHaveAttribute('data-disclosure-moving','open');await expect(nested).toHaveAttribute('open','');await expect(nested).toHaveAttribute('data-disclosure-moving','open');await settle(page);
 const check=section(page,'checklist'),draft=check.getByRole('textbox',{name:'新检查项'});await draft.fill('尚未提交的检查项');await check.getByRole('button',{name:'折叠检查清单'}).click();await settle(page);await check.getByRole('button',{name:'展开检查清单'}).click();await expect(check).toHaveAttribute('data-disclosure-moving','open');
 // An intrinsic size change (no child-list mutation) releases the temporary height.
 await check.locator('.detail-section-body').evaluate(e=>e.style.paddingBottom='60px');await expect(check).not.toHaveAttribute('data-disclosure-moving','open');await expect(draft).toHaveValue('尚未提交的检查项');await check.locator('.detail-section-body').evaluate(e=>e.style.removeProperty('padding-bottom'));
 await draft.focus();await check.getByRole('button',{name:'折叠检查清单'}).evaluate(e=>e.click());await expect(check.getByRole('button',{name:'展开检查清单'})).toBeFocused();await settle(page);await check.getByRole('button',{name:'展开检查清单'}).click();await settle(page);await expect(draft).toHaveValue('尚未提交的检查项');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).tasks.find(t=>t.id==='a').checklist)).toEqual([]);
});

test('连续会话运行期间折叠队列不会重置计时或会话快照',async({page})=>{
 await seed(page);await page.locator('.rail').getByRole('button',{name:'专注',exact:true}).click();const q=page.locator('.focus-queue-disclosure'),summary=q.locator(':scope > summary');await summary.click();await q.getByRole('button',{name:'加入今日与积压'}).click();await q.getByRole('button',{name:'启动连续会话'}).click();
 const timer=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')).timer);await expect.poll(async()=>(await timer())?.queueRun?.goal).toBe(5400);const before=await timer();await summary.click();await expect(q).not.toHaveAttribute('open','');await summary.click();await expect(q).toHaveAttribute('open','');const after=await timer();expect(after.queueRun).toEqual(before.queueRun);expect(after.startedAt).toBe(before.startedAt);await expect(page.getByRole('button',{name:'暂停',exact:true})).toBeVisible();
});
