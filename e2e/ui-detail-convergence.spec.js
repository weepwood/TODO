import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
test.use({storageState:{cookies:[],origins:[]}});
const snapshot=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));
async function setup(page,width=1440,legacy=false){
 await page.setViewportSize({width,height:900});const s=initialState(),today=dayKey();
 s.tasks=[newTask('普通任务','inbox',today,'plain'),{...newTask('专业任务','inbox',today,'rich'),deadline:today+'T23:59',reminderAt:today+'T23:58',points:5,duration:60,planMinutes:45,dependsOn:['plain'],links:[{id:'l',url:'https://example.com',name:'资料'}]},newTask('子任务','inbox',today,'child')];
 s.tasks[2].parentId='rich';
 await page.addInitScript(({s,legacy})=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(s));if(legacy&&!localStorage.getItem('todo-detail-density-v1'))localStorage.setItem('todo-detail-density-v1',JSON.stringify({notes:'title'}))},{s,legacy});
 await page.goto('/');
}
const card=(p,id)=>p.locator('[data-detail-section='+id+']');
const openTask=(p,id)=>p.locator('[data-row-id='+id+'] .task-body').click();
for(const width of [1440,390])test('普通任务轻量默认、已有配置摘要、折叠保留草稿 '+width,async({page})=>{
 await setup(page,width);await openTask(page,'plain');
 const plan=card(page,'plan'),advanced=plan.locator('.detail-advanced-plan'),check=card(page,'checklist');
 for(const id of ['plan','organization','notes','checklist','relations'])await expect(card(page,id)).toHaveAttribute('data-density','full'); // rich depends on plain, so its reverse dependency is meaningful
 for(const id of ['children','resources','activity'])await expect(card(page,id)).toHaveAttribute('data-density','title');
 await expect(advanced).not.toHaveAttribute('open','');await expect(plan.getByRole('button',{name:'计划日期',exact:true})).toBeVisible();await expect(plan.getByRole('button',{name:'提醒',exact:true})).toBeVisible();
 await expect(plan.getByRole('spinbutton',{name:'任务积分'})).toHaveCount(0);
 await expect(card(page,'resources').locator('.detail-folded-summary')).toContainText('0 个本机附件');
 await advanced.locator('summary').click();await expect(plan.getByRole('spinbutton',{name:'任务积分'})).toHaveValue('0');await advanced.locator('summary').click();
 await check.getByRole('textbox',{name:'新检查项'}).fill('草稿');await check.getByRole('button',{name:'折叠检查清单'}).click();await check.getByRole('button',{name:'展开检查清单'}).click();await expect(check.getByRole('textbox',{name:'新检查项'})).toHaveValue('草稿');
 await page.locator('.detail-content').evaluate(el=>el.scrollTop=0);
 await page.screenshot({path:'test-results/detail-convergence-'+width+'.png',animations:'disabled'});
 await card(page,'organization').scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/detail-convergence-properties-'+width+'.png',animations:'disabled'});
 await card(page,'children').getByRole('button',{name:'展开子任务'}).click();
 await page.reload();await openTask(page,'plain');await expect(card(page,'children')).toHaveAttribute('data-density','full');
 if(width===390)await page.getByRole('button',{name:'关闭详情'}).click();await openTask(page,'rich');
 await expect(card(page,'children')).toHaveAttribute('data-density','full');await expect(card(page,'relations')).toHaveAttribute('data-density','full');await expect(card(page,'resources')).toHaveAttribute('data-density','full');await expect(advanced).toHaveAttribute('open','');await expect(advanced).toContainText('占位 45 分钟');await expect(advanced).toContainText('积分 5 分');
 await plan.getByRole('button',{name:'折叠时间、提醒与计划'}).click();await expect(plan.locator('.detail-folded-summary')).toContainText('截止');await expect(plan.locator('.detail-folded-summary')).toContainText('1 项提醒');
 await card(page,'relations').getByRole('button',{name:'折叠关联任务'}).click();await expect(card(page,'relations').locator('.detail-folded-summary')).toContainText('前置任务未完成');
 await expect.poll(()=>page.locator('.detail-content').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 expect((await snapshot(page)).tasks.find(t=>t.id==='rich').points).toBe(5);
});
test('旧折叠偏好迁移保留已展开项目，未改任务快照',async({page})=>{
 await setup(page,1440,true);const before=(await snapshot(page)).tasks;await openTask(page,'plain');
 await expect(card(page,'notes')).toHaveAttribute('data-density','title');for(const id of ['children','relations','resources','activity'])await expect(card(page,id)).toHaveAttribute('data-density','full');
 await card(page,'notes').getByRole('button',{name:'展开备注与标签'}).click();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-detail-density-v1')));expect(saved.version).toBe(2);expect(saved.notes).toBe('full');
 expect((await snapshot(page)).tasks).toEqual(before);
});

test('资源折叠摘要复用本机附件读取结果并随增删更新',async({page})=>{
 await setup(page);await openTask(page,'plain');
 const resources=card(page,'resources'),summary=resources.locator('.detail-folded-summary');
 await expect(summary).toContainText('0 个本机附件');await resources.getByRole('button',{name:'展开链接与附件'}).click();
 await resources.locator('input[type=file]').setInputFiles({name:'synthetic.txt',mimeType:'text/plain',buffer:Buffer.from('synthetic QA')});
 await expect(resources.getByRole('button',{name:'下载附件 synthetic.txt'})).toBeVisible();
 await resources.getByRole('button',{name:'折叠链接与附件'}).click();await expect(summary).toContainText('1 个本机附件');
 await resources.getByRole('button',{name:'展开链接与附件'}).click();page.once('dialog',d=>d.accept());await resources.getByRole('button',{name:'删除附件 synthetic.txt'}).click();await expect(resources.getByRole('button',{name:'下载附件 synthetic.txt'})).toHaveCount(0);
 await resources.getByRole('button',{name:'折叠链接与附件'}).click();await expect(summary).toContainText('0 个本机附件');
});
