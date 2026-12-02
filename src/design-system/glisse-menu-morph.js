// Pure geometry; no pointer interception or changes to Radix positioning.
// Limit scaling to avoid excessive stretching of text on tiny triggers.
export function menuMorphGeometry(trigger,popup){
 if(![trigger,popup].every(r=>r&&[r.x,r.y,r.width,r.height].every(Number.isFinite)&&r.width>0&&r.height>0))return null;
 const clamp=v=>Math.max(.16,Math.min(1,v));
 return {x:trigger.x+trigger.width/2-popup.x-popup.width/2,y:trigger.y+trigger.height/2-popup.y-popup.height/2,sx:clamp(trigger.width/popup.width),sy:clamp(trigger.height/popup.height)};
}
export function prepareMenuMorph(content,trigger){
 // Radix places the wrapper asynchronously. Its final position is available
 // after layout; use a layout-frame only while this exact portal stays open.
 if(!trigger||typeof requestAnimationFrame!=='function')return;
 let frame=0,attempts=0;
 const measure=()=>{
  if(!content.isConnected||!trigger.isConnected||content.dataset.state!=='open')return;
  const wrapper=content.closest('[data-radix-popper-content-wrapper]');
  const rect=wrapper?.getBoundingClientRect();
  // Radix initially places an unmeasured wrapper off-screen. Don't animate
  // from that provisional rectangle; allow a small, bounded settling window.
  if(!rect||rect.bottom<=0||rect.right<=0||rect.top>=innerHeight||rect.left>=innerWidth){
   if(++attempts<4)frame=requestAnimationFrame(measure);
   return;
  }
  const geometry=menuMorphGeometry(trigger.getBoundingClientRect(),rect);
  if(!geometry)return;
  for(const [key,value] of Object.entries(geometry))content.style.setProperty('--todo-morph-'+key,key==='x'||key==='y'?value+'px':String(value));
  content.dataset.glisseMorph='true';
 };
 frame=requestAnimationFrame(measure);
 return ()=>{
  cancelAnimationFrame(frame);
  delete content.dataset.glisseMorph;
  for(const key of ['x','y','sx','sy'])content.style.removeProperty('--todo-morph-'+key);
 };
}
