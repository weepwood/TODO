// Local presentation only; never mutate list/folder ownership or task ordering.
export type SidebarOrder = Record<string,string[]>;
export function normalizeSidebarOrder(value:unknown):SidebarOrder{
 return Object.fromEntries(Object.entries(value&&typeof value==='object'&&!Array.isArray(value)?value:{}).filter(([key,ids])=>key.length<=512&&!['__proto__','constructor','prototype'].includes(key)&&Array.isArray(ids)).slice(-300).map(([key,ids])=>[key,[...new Set((ids as unknown[]).filter((id):id is string=>typeof id==='string'&&id.length<=512))].slice(0,1000)]));
}
export function orderSidebarItems<T extends {id:string}>(items:readonly T[],order:readonly string[]=[]):T[]{
 const byId=new Map(items.map(item=>[item.id,item]));
 return [...new Set([...order,...byId.keys()])].flatMap(id=>{const item=byId.get(id);return item===undefined?[]:[item]});
}
export function moveSidebarItem(ids:readonly string[],from:string,to:string):readonly string[]{
 const a=ids.indexOf(from),b=ids.indexOf(to);
 if(a<0||b<0||a===b)return ids;
 const next=ids.slice();next.splice(a,1);next.splice(b,0,from);return next;
}
