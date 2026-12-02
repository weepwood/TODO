import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
import {chooseOption} from './select-helper.js';
const saved=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));
async function seed(page,width=1440){
 await page.setViewportSize({width,height:900});const s=initialState(),today=dayKey();
 s.tasks=[newTask('工作甲','work',today,'a'),{...newTask('工作乙','work',today,'b'),priority:3},newTask('个人任务','personal',today,'p'),{...newTask('已完成工作','work',today,'c'),status:'completed',completedAt:new Date().toISOString()}];
 await page.addInitScript(s=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(s))},s);await page.goto('/');
}
async function list(page,id,width){
 if(width<861)await page.getByRole('button',{name:'打开导航'}).click();
 await page.locator('[data-view-key='+id+']').click();
}
const switcher=p=>p.getByRole('group',{name:'清单视图',exact:true});
for(const width of [1440,390])test('清单内视图切换、实际编辑、录入及独立记忆 '+width,async({page})=>{
 await seed(page,width);await list(page,'work',width);const control=switcher(page);
 await expect(control.getByRole('button',{name:'列表',exact:true})).toHaveAttribute('aria-pressed','true');
 const input=page.getByRole('textbox',{name:'新任务名称'});await input.fill('未提交草稿');
 await control.getByRole('button',{name:'看板',exact:true}).click();
 await expect(page.locator('[data-workspace-module=tasks]')).toBeVisible();await expect(page.locator('.workspace-title h1')).toHaveText('工作');
 await expect(input).toHaveValue('未提交草稿');await expect(page.locator('[data-board-task=a]')).toBeVisible();await expect(page.locator('[data-board-task=p]')).toHaveCount(0);await expect(page.locator('[data-board-task=c]')).toHaveCount(0);
 await chooseOption(page.getByRole('combobox',{name:'状态 工作甲'}),'doing');
 await expect(page.locator('[data-lane-key=doing] [data-board-task=a]')).toBeVisible();
 await page.getByRole('button',{name:'显示已完成',exact:true}).click();await expect(page.locator('[data-board-task=c]')).toBeVisible();
 await input.fill('新建工作');await input.press('Enter');await expect(input).toHaveValue('');await expect(page.locator('.board-task-card').filter({hasText:'新建工作'})).toBeVisible();
 await control.getByRole('button',{name:'四象限',exact:true}).click();await expect(page.locator('[data-board-task=p]')).toHaveCount(0);await expect(page.locator('[data-lane-key=urgent] [data-board-task=b]')).toBeVisible();
 await chooseOption(page.getByRole('combobox',{name:'象限 工作甲'}),'urgent');await expect(page.locator('[data-lane-key=urgent] [data-board-task=a]')).toBeVisible();
 await page.locator('.task-content').evaluate(el=>el.scrollTop=0);await page.screenshot({path:'test-results/list-view-matrix-'+width+'.png',animations:'disabled'});
 await list(page,'personal',width);await expect(control.getByRole('button',{name:'列表',exact:true})).toHaveAttribute('aria-pressed','true');await expect(page.locator('.task-body').filter({hasText:'个人任务'})).toBeVisible();
 await list(page,'work',width);await expect(control.getByRole('button',{name:'四象限',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.reload();await list(page,'work',width);await expect(control.getByRole('button',{name:'四象限',exact:true})).toHaveAttribute('aria-pressed','true');
 await control.getByRole('button',{name:'列表',exact:true}).click();await expect(page.locator('.task-body').filter({hasText:'工作甲'})).toBeVisible();await expect(page.locator('.task-body').filter({hasText:'已完成工作'})).toBeVisible();
 const s=await saved(page);expect(s.tasks.find(t=>t.id==='a').stage).toBe('doing');expect(s.tasks.find(t=>t.id==='a').priority).toBe(2);expect(s.tasks.find(t=>t.title==='新建工作').listId).toBe('work');expect(s.tasks.find(t=>t.id==='p').priority).toBe(0);
});
test('全局看板配置不受清单视图影响，完成和撤销仍走原事务',async({page})=>{
 await seed(page);await list(page,'work',1440);await switcher(page).getByRole('button',{name:'看板',exact:true}).click();
 await expect(page.getByRole('combobox',{name:'看板分组'})).toBeVisible();
 await chooseOption(page.getByRole('combobox',{name:'看板分组'}),'priority');await expect(page.locator('[data-lane-key="priority:3"] [data-board-task=b]')).toBeVisible();
 await page.locator('.rail').getByRole('button',{name:'看板',exact:true}).click();await expect(page.locator('[data-workspace-module=board]')).toBeVisible();await expect(page.locator('[data-board-task=p]')).toBeVisible();await expect(page.locator('[data-lane-key=todo] [data-board-task=b]')).toBeVisible();
 await list(page,'work',1440);await expect(page.locator('[data-lane-key="priority:3"] [data-board-task=b]')).toBeVisible();await chooseOption(page.getByRole('combobox',{name:'看板分组'}),'status');
 await page.getByRole('button',{name:'显示已完成',exact:true}).click();await chooseOption(page.getByRole('combobox',{name:'状态 工作甲'}),'done');
 await expect(page.locator('[data-lane-key=done] [data-board-task=a]')).toBeVisible();await page.getByRole('button',{name:'撤销完成',exact:true}).click();await expect(page.locator('[data-lane-key=todo] [data-board-task=a]')).toBeVisible();
 await page.screenshot({path:'test-results/list-view-board-desktop.png',animations:'disabled'});
 await page.locator('.rail').getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('navigation',{name:'设置分类'}).getByRole('button',{name:'功能管理',exact:true}).click();await page.getByRole('switch',{name:'显示看板'}).click();await page.keyboard.press('Escape');await expect(switcher(page).getByRole('button',{name:'列表',exact:true})).toHaveAttribute('aria-pressed','true');await expect(switcher(page).getByRole('button',{name:'看板',exact:true})).toHaveCount(0);
});

test('真实拖拽及跨清单拖入拒绝，切换时保留任务详情',async({page})=>{
 await seed(page);await list(page,'work',1440);await switcher(page).getByRole('button',{name:'看板',exact:true}).click();
 const card=page.locator('[data-board-task=a]'),target=page.locator('[data-lane-key=doing]');
 await card.locator('.board-card-content').click();await expect(page.getByRole('textbox',{name:'任务标题'})).toHaveValue('工作甲');
 await card.dragTo(target);await expect(target.locator('[data-board-task=a]')).toBeVisible();
 const dt=await page.evaluateHandle(()=>{const d=new DataTransfer();d.setData('text/todo','p');return d});
 await target.dispatchEvent('drop',{dataTransfer:dt});await dt.dispose();
 expect((await saved(page)).tasks.find(t=>t.id==='p').stage).toBe('todo');
 await switcher(page).getByRole('button',{name:'四象限',exact:true}).click();await expect(page.getByRole('textbox',{name:'任务标题'})).toHaveValue('工作甲');
 await expect(page.locator('[data-board-task=p]')).toHaveCount(0);
 await switcher(page).getByRole('button',{name:'列表',exact:true}).click();await expect(page.getByRole('textbox',{name:'任务标题'})).toHaveValue('工作甲');
 expect((await saved(page)).tasks.find(t=>t.id==='a').stage).toBe('doing');
});
