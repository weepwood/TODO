export async function openQuickCapture(page){
 // Do not send the fallback keystroke before the workspace has mounted.
 await page.locator('.workspace .toolbar').waitFor({state:'visible'});
 const toolbar=page.locator('.toolbar-add');
 if(await toolbar.isVisible()){await toolbar.click();return}
 const menu=page.getByRole('button',{name:'工作台操作',exact:true});
 if(await menu.isVisible()){await menu.click();await page.getByRole('menuitem',{name:'快速新建任务',exact:true}).click();return}
 await page.keyboard.press('Control+n');
}
