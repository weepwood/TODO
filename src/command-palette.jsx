import {SearchField,Segmented} from "./design-system/Controls.jsx";
import React,{useEffect,useLayoutEffect,useId,useMemo,useRef,useState} from 'react';
import {ChevronRight,Command,ListTodo,Layers} from "lucide-react";
import {Modal} from './ui.jsx';
import {rankCommands,readRecentCommands,rememberCommand,commandKind,scopeCommands} from './command-search.js';
export function CommandPalette({open,onClose,onExited,entries,storage,onSearchAll,initialQuery=""}){
 const [query,setQuery]=useState(initialQuery),[scope,setScope]=useState('all'),[active,setActive]=useState(0),[recent,setRecent]=useState(()=>readRecentCommands(storage));const list=useId(),ref=useRef(null),pointer=useRef(null);
 const lastResults=useRef([]),computed=useMemo(()=>open?rankCommands(scopeCommands(entries,scope),query,60,recent):null,[open,entries,query,recent,scope]);
 useLayoutEffect(()=>{if(open)lastResults.current=computed},[open,computed]);
 const results=computed??lastResults.current,index=Math.min(active,Math.max(0,results.length-1)),selected=results[index];
 useEffect(()=>{if(open){setQuery(initialQuery);setActive(0);setScope('all')}},[open,initialQuery]);
 useEffect(()=>{ref.current?.querySelector('[data-active="true"]')?.scrollIntoView({block:'nearest'})},[index,query,scope]);
 function run(entry){if(entry){setRecent(rememberCommand(storage,entry,recent));onClose();entry.run()}}
 return <Modal open={open} onExited={onExited} onClose={onClose} title="命令面板" className="command-palette" description="统一搜索任务、备注、标签、清单与操作，支持非连续字符；最近使用优先。">
 <SearchField className="palette-search" clearLabel="清空命令搜索" autoFocus role="combobox" aria-label="搜索命令与任务" aria-expanded="true" aria-controls={list} aria-autocomplete="list" aria-activedescendant={selected?list+'-'+index:undefined} value={query} placeholder="搜索任务、备注、清单或命令…" onValueChange={value=>{setQuery(value);setActive(0)}} onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();setActive(e.key==='Home'?0:e.key==='End'?Math.max(0,results.length-1):Math.max(0,Math.min(results.length-1,index+(e.key==='ArrowDown'?1:-1))))}else if(e.key==='Enter'){e.preventDefault();run(selected)}}}/>
 <Segmented as="nav" className="palette-scopes" label="命令搜索范围" options={ [['all','全部'],['task','任务'],['list','清单'],['command','操作']].map(([value,label])=>({value,label})) } value={scope} onValueChange={value=>{setScope(value);setActive(0)}}/>
 <div className="palette-results" role="listbox" id={list} ref={ref}>{results.map((entry,i)=><div id={list+'-'+i} key={entry.id||entry.name} role="option" aria-selected={i===index} data-active={i===index} className="palette-option" onPointerMove={e=>{const prev=pointer.current;pointer.current=[e.clientX,e.clientY];if(!prev||prev[0]!==e.clientX||prev[1]!==e.clientY)setActive(i)}} onMouseDown={e=>e.preventDefault()} onClick={()=>run(entry)}>{commandKind(entry)==='task'?<ListTodo size={16}/>:commandKind(entry)==='list'?<Layers size={16}/>:<Command size={16}/>}<span><strong>{entry.name}</strong>{(entry.detail||(!query&&recent.includes(entry.id||entry.name)))&&<small>{entry.detail}{!query&&recent.includes(entry.id||entry.name)?' · 最近使用':''}</small>}</span><ChevronRight size={14}/></div>)}</div>{!results.length&&<p className="muted palette-empty" role="status"><strong>没有匹配结果</strong><span>试试其他关键词或搜索范围。</span></p>}
 <div className="palette-footer"><span>{results.length} 项结果（最多 60 项）</span>{query.trim()&&(scope==='all'||scope==='task')&&onSearchAll&&<button type="button" className="secondary compact palette-search-all" onClick={()=>{onClose();onSearchAll(query.trim())}}>查看全部任务结果 <ChevronRight size={14}/></button>}</div></Modal>
}
