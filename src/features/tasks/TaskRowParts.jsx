// Presentation shared by the V2 and V3 task adapters. No domain or store.
export function TaskCompletionButton({priority,status,taskTitle,disabled,title,onClick}){
 return <button type="button" data-detail-shared="check" className={'task-check p'+priority} disabled={disabled} title={title} aria-label={(status==='completed'?'取消完成 ':'完成 ')+taskTitle} aria-pressed={status==='completed'} onClick={onClick}>{status==='completed'?'✓':status==='skipped'?'–':''}</button>
}
export function TaskRowTitle({title,editable=false}){
 return <span data-detail-shared="title" className="task-title-text" data-editable={editable||undefined}>{title||'未命名任务'}</span>
}
