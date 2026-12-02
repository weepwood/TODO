import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey,shiftDay} from '../src/domain.js';
const snapshot=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));
async function setup(page,width=1440,theme='light'){
 const fixed=new Date();fixed.setHours(10,0,0,0);await page.clock.install({time:fixed});await page.setViewportSize({width,height:900});
 const s=initialState(),today=dayKey(fixed);s.theme=theme;s.tasks=[{...newTask('专注验收','work',today,'a'),duration:80}];s.habits=[{id:'h',name:'每日阅读',days:[],weeklyGoal:5,includeInPlan:true}];
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},s);await page.goto('/');return today;
}
async function open(page,name,width){if(width<861){await page.locator('.rail').getByRole('button',{name:'更多',exact:true}).click();await page.getByRole('dialog',{name:'工作空间'}).getByRole('button',{name,exact:true}).click()}else await page.locator('.rail').getByRole('button',{name,exact:true}).click()}
for(const [width,theme] of [[1440,'light'],[390,'dark']])test('常用时长、计时保存、习惯今日直接打卡与配置收纳 '+width,async({page})=>{
 const today=await setup(page,width,theme);await open(page,'专注',width);
 const card=page.locator('.focus-card'),queue=page.getByRole('region',{name:'今日专注队列'});
 await expect(card.getByRole('button',{name:'25 分钟',exact:true})).toHaveAttribute('aria-pressed','true');await expect(card.getByRole('spinbutton',{name:'专注分钟'})).toHaveCount(0);
 await expect(queue.locator('details').first()).not.toHaveAttribute('open','');
 await card.getByRole('button',{name:'45 分钟',exact:true}).click();await expect(card.locator('.timer-ring strong')).toHaveText('00:45:00');
 await card.getByRole('button',{name:'自定义',exact:true}).click();const minutes=card.getByRole('spinbutton',{name:'专注分钟'});await minutes.fill('35');await minutes.press('Enter');await expect(card.locator('.timer-ring strong')).toHaveText('00:35:00');
 await card.getByRole('button',{name:'15 分钟',exact:true}).click();
 await page.screenshot({path:'test-results/focus-convergence-'+width+'.png',animations:'disabled'});
 await card.getByRole('button',{name:'开始',exact:true}).click();await expect.poll(async()=>(await snapshot(page)).timer?.target).toBe(900);
 await page.clock.fastForward(65000);await card.getByRole('button',{name:'暂停',exact:true}).click();await expect.poll(async()=>(await snapshot(page)).timer?.startedAt).toBeNull();
 await card.getByRole('button',{name:'保存结束',exact:true}).click();await expect.poll(async()=>(await snapshot(page)).sessions.length).toBe(1);
 await expect(page.locator('.focus-record')).toBeVisible();
 await queue.locator('summary').first().click();await expect(queue.getByRole('button',{name:'加入今日与积压'})).toBeVisible();await queue.getByRole('button',{name:'加入今日与积压'}).click();await expect(queue).toContainText('专注验收');
 await queue.locator('summary').first().click();await expect(queue.getByRole('button',{name:'加入今日与积压'})).toBeHidden();
 await open(page,'习惯',width);const habit=page.locator('.habit-row'),todayButton=habit.getByRole('button',{name:today+' 每日阅读',exact:true});
 await expect(todayButton).toHaveText('今日打卡');await expect(habit.getByRole('combobox',{name:'每日阅读 每周目标'})).toBeHidden();
 await todayButton.click();await expect(todayButton).toHaveText('今日已打卡');await expect(todayButton).toHaveAttribute('aria-pressed','true');await expect.poll(async()=>(await snapshot(page)).habits[0].days).toEqual([today]);
 await page.screenshot({path:'test-results/habit-convergence-'+width+'.png',animations:'disabled'});
 await todayButton.click();await expect.poll(async()=>(await snapshot(page)).habits[0].days).toEqual([]);
 await habit.locator('.habit-management summary').click();await expect(habit.getByRole('combobox',{name:'每日阅读 每周目标'})).toBeVisible();
 const yesterday=shiftDay(today,-1);await habit.getByRole('button',{name:yesterday+' 每日阅读',exact:true}).click();await expect.poll(async()=>(await snapshot(page)).habits[0].days).toEqual([yesterday]);
 await habit.locator('.habit-management summary').click();await habit.getByRole('button',{name:'月度记录'}).click();await expect(page.getByRole('dialog',{name:'每日阅读 · 月度记录'})).toBeVisible();await page.keyboard.press('Escape');
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
