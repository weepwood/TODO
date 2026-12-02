import {test,expect} from '@playwright/test';
import {initialState,newTask,dayKey} from '../src/domain.js';
import {chooseOption} from './select-helper.js';
function seed(theme='light'){
 const s=initialState(),today=dayKey();s.theme=theme;
 s.tasks=Array.from({length:7},(_,i)=>newTask('全天任务 '+i+' · 一段较长的任务标题用于检查省略和换行','work',today,'t'+i));
 s.tasks.push({...newTask('定时任务','personal',today,'timed'),time:'09:00',duration:60});
 s.habits=[{id:'h',name:'阅读',days:[today],weeklyGoal:7}];return s;
}
async function setup(page,theme='light',mobile=false){
 if(mobile)await page.setViewportSize({width:390,height:844});
 await page.addInitScript(d=>{if(!localStorage.getItem('todo-workbench-v1'))localStorage.setItem('todo-workbench-v1',JSON.stringify(d))},seed(theme));
 await page.goto('/');await page.getByRole('button',{name:'日历',exact:true}).click();await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
}
test('显示设置取消、应用、实际颜色与溢出入口、刷新恢复、默认恢复',async({page})=>{
 await setup(page);const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));
 const main=page.locator('.calendar-main'),trigger=page.getByRole('button',{name:'显示配置',exact:true}),dialog=page.getByRole('dialog',{name:'日历显示配置'}),legend=page.getByRole('group',{name:'日历图层图例'});
 await expect(main).toHaveAttribute('data-calendar-density','standard');await expect(legend).toHaveCount(0);
 await trigger.click();await dialog.getByRole('button',{name:'宽松',exact:true}).click();await dialog.getByLabel('任务安排颜色',{exact:true}).fill('#c06080');await dialog.getByRole('button',{name:'取消',exact:true}).click();await expect(trigger).toBeFocused();await expect(main).toHaveAttribute('data-calendar-density','standard');
 await trigger.click();await dialog.getByRole('button',{name:'紧凑',exact:true}).click();await chooseOption(dialog.getByRole('combobox',{name:'每日日程显示上限'}),'2');
 await dialog.getByRole('button',{name:'最多两行',exact:true}).click();await dialog.getByRole('checkbox',{name:'显示图层图例'}).check();await dialog.getByLabel('任务安排颜色',{exact:true}).fill('#c06080');
 await dialog.getByRole('button',{name:'保存显示配置'}).click();
 await expect(main).toHaveAttribute('data-calendar-density','compact');await expect(main).toHaveAttribute('data-calendar-title','wrap');await expect(main).toHaveAttribute('data-calendar-max-events','2');
 await expect(legend.locator('[data-legend-layer=task] i')).toHaveCSS('background-color','rgb(192, 96, 128)');
 const title=main.locator('.calendar-all-day-title:visible').first();await expect(title).toHaveCSS('white-space','normal');await expect(title).toHaveAttribute('title',/全天任务/);
 const event=main.locator('.workspace-event-task:visible').first();await expect.poll(()=>event.evaluate(el=>getComputedStyle(el).getPropertyValue('--fc-event-color').trim())).toMatch(/#c06080|rgb\(192, 96, 128\)/);
 // FullCalendar retains access to hidden events through the built-in more popover.
 const more=main.getByRole('button',{name:'另外 6 个',exact:true});await expect(more).toBeVisible();await more.click();const overflow=page.getByRole('dialog').filter({has:page.getByRole('button',{name:/全天任务 6 ·/})});await expect(overflow.getByRole('button',{name:/全天任务 6 ·/})).toBeVisible();await expect(overflow).toHaveClass(/calendar-event-popover/);await expect(overflow.locator('.calendar-all-day-title').first()).toHaveCSS('white-space','normal');await expect(overflow.locator('.workspace-event-task').first()).not.toHaveCSS('background-color','rgb(192, 96, 128)');await page.screenshot({path:'test-results/calendar-display-desktop.png',animations:'disabled'});await page.keyboard.press('Escape');
 await page.reload();await page.getByRole('button',{name:'日历',exact:true}).click();await expect(main).toHaveAttribute('data-calendar-density','compact');await expect(legend).toBeVisible();
 await trigger.click();await dialog.getByRole('button',{name:'恢复任务安排默认颜色'}).click();await dialog.getByRole('button',{name:'保存显示配置'}).click();await expect(legend.locator('[data-legend-layer=task] i')).toHaveAttribute('data-follows-list','true');
 await trigger.click();await dialog.getByRole('button',{name:'恢复全部默认'}).click();await dialog.getByRole('button',{name:'保存显示配置'}).click();await expect(main).toHaveAttribute('data-calendar-max-events','4');await expect(main).toHaveAttribute('data-calendar-title','single');await expect(legend).toHaveCount(0);
 const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('todo-workbench-v1')));for(const k of ['tasks','habits','sessions','calendarEvents','lists'])expect(after[k]).toEqual(before[k]);
});
test('深色窄屏配置、预览及定时事件保持原时间布局',async({page})=>{
 await setup(page,'dark',true);const trigger=page.getByRole('button',{name:'显示配置',exact:true}),dialog=page.getByRole('dialog',{name:'日历显示配置'}),main=page.locator('.calendar-main');
 await trigger.click();await expect(dialog).toHaveAttribute('data-sheet','true');await dialog.getByRole('button',{name:'宽松',exact:true}).click();await dialog.getByRole('checkbox',{name:'显示图层图例'}).check();
 await dialog.getByLabel('任务安排颜色',{exact:true}).fill('#ffff00');await dialog.getByRole('button',{name:'最多两行',exact:true}).click();
 await dialog.locator('.calendar-display-preview').scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/calendar-display-mobile-dark.png',animations:'disabled'});
 await dialog.getByRole('button',{name:'保存显示配置'}).click();await expect(main).toHaveAttribute('data-calendar-density','comfortable');await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await main.getByRole('tab',{name:'日',exact:true}).click();
 await expect(main.locator('.workspace-event-task').filter({hasText:'定时任务'})).toBeVisible();
 await expect(main.locator('.workspace-event-task').filter({hasText:'定时任务'}).locator('.calendar-all-day-title')).toHaveCount(0);
 await page.screenshot({path:'test-results/calendar-display-day-dark.png',animations:'disabled'});
 await main.getByRole('button',{name:'另外 3 个',exact:true}).click();const popover=page.locator('.calendar-event-popover');await expect(popover).toBeVisible();await expect(popover.locator('.calendar-all-day-title').first()).toHaveCSS('white-space','normal');await page.screenshot({path:'test-results/calendar-display-overflow-dark.png',animations:'disabled'});
});
