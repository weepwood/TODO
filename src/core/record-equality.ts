// Validated workspace JSON: compare structurally without allocating canonical strings.
// Object key order is irrelevant; array order, null and missing values are not.
export function sameRecord(a:unknown,b:unknown):boolean{
 if(a===b)return true;
 if(a===null||b===null||typeof a!=='object'||typeof b!=='object')return false;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v:unknown,i)=>sameRecord(v,b[i]));
 const left=a as Record<string,unknown>,right=b as Record<string,unknown>;
 const ak=Object.keys(left).filter(k=>left[k]!==undefined),bk=Object.keys(right).filter(k=>right[k]!==undefined);
 return ak.length===bk.length&&ak.every(k=>Object.hasOwn(right,k)&&sameRecord(left[k],right[k]));
}
