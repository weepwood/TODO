export const isRecord=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
export function exact(v:unknown,fields:readonly string[]):v is Record<string,unknown>{
 return isRecord(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
}
export const instant=(v:unknown):v is string=>typeof v==='string'&&v.length===24&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
