// The main WebView has one process transition at a time. Participants
// report queued React actions and snapshots not yet staged in storage.
let owner=null;const guards=new Set(),listeners=new Set();
const events=["pointerdown","click","keydown","beforeinput","submit","dragstart","drop"];
const fence=e=>{if(owner){e.preventDefault();e.stopImmediatePropagation()}};
function notify(){for(const listener of listeners)listener()}
export function subscribeNativeTransition(fn){listeners.add(fn);return()=>listeners.delete(fn)}
export function nativeTransitionActive(){return owner!==null}
export function registerNativeTransitionGuard(guard){guards.add(guard);return()=>guards.delete(guard)}
export function assertNativeTransitionReady(){if([...guards].some(guard=>!guard()))throw Error('当前修改尚未保存，已取消退出或安装，请重试')}
export function acquireNativeTransition(){
 if(owner)throw Error('正在安全退出或安装更新');
 const token={};owner=token;
 const release=()=>{if(owner===token){owner=null;if(typeof window!=='undefined')for(const event of events)window.removeEventListener(event,fence,true);notify()}};
 try{
  assertNativeTransitionReady();
  if(typeof window!=='undefined')for(const event of events)window.addEventListener(event,fence,true);
  notify();return release
 }catch(e){release();throw e}
}
