import {useEffect,useState} from 'react';
import lightBackdrop from './glisse-light.svg';
import darkBackdrop from './glisse-dark.svg';

// Local decorative asset only: never sample task content or remote media.
export function GlisseBackdrop({theme}){
 const [systemDark,setSystemDark]=useState(()=>window.matchMedia('(prefers-color-scheme: dark)').matches);
 useEffect(()=>{
  const media=window.matchMedia('(prefers-color-scheme: dark)');
  const update=()=>setSystemDark(media.matches);
  update();media.addEventListener('change',update);
  return()=>media.removeEventListener('change',update);
 },[]);
 return <img className="todo-glisse-backdrop" data-glisse-backdrop="" src={theme==='dark'||(theme==='system'&&systemDark)?darkBackdrop:lightBackdrop} alt="" aria-hidden="true" draggable={false}/>;
}
