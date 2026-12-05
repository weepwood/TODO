// Shared search semantics: normalize full-width text, case and whitespace.
const normalize=(value:unknown)=>String(value??'').normalize('NFKC').toLocaleLowerCase();
export function filterOptions<T extends {searchText?:unknown;label?:unknown}>(options:readonly T[],query:unknown):readonly T[]{
 const words=normalize(query).trim().split(/\s+/).filter(Boolean);
 return words.length?options.filter(option=>words.every(word=>normalize(option.searchText??option.label).includes(word))):options;
}

// Keep the selected option reachable when the initial list is capped.
export function visibleOptions<T extends {value:unknown}>(matches:readonly T[],value:unknown,limit=100):T[]{
 const visible=matches.slice(0,limit);
 const selected=matches.find(o=>o.value===value);
 return selected&&limit>0&&!visible.includes(selected)?[...visible.slice(0,-1),selected]:visible;
}
