export const motion={fast:120,popup:180,selection:200,reorder:200,panel:240,exit:140,ease:'cubic-bezier(.2,.75,.25,1)'};

// Shared selection only; do not lengthen other interaction tokens.
export const selectionMotion={desktop:280,mobile:420,keyboard:180,reduced:150,lag:.15,compression:.15,keyboardCompression:.10,ease:'cubic-bezier(.32,.72,0,1)'};
const clamp=t=>Math.min(1,Math.max(0,t));
const lerp=(a,b,t)=>a+(b-a)*t;
export function selectionEase(t){
 t=clamp(t);if(t===0||t===1)return t;
 const bez=(u,a,b)=>3*(1-u)**2*u*a+3*(1-u)*u*u*b+u**3;
 let lo=0,hi=1;for(let i=0;i<22;i++){const mid=(lo+hi)/2;if(bez(mid,.32,0)<t)lo=mid;else hi=mid}
 return bez((lo+hi)/2,.72,1);
}
export function selectionFrame(from,to,t,{axis='x',compression=selectionMotion.compression}={}){
 t=clamp(t);if(t===0)return {...from};if(t===1)return {...to};
 const vertical=axis==='y',pos=vertical?'y':'x',size=vertical?'h':'w',cross=vertical?'x':'y',crossSize=vertical?'w':'h';
 const forward=to[pos]+to[size]/2>=from[pos]+from[size]/2;
 const lead=selectionEase(t/(1-selectionMotion.lag)),trail=selectionEase((t-selectionMotion.lag)/(1-selectionMotion.lag)),p=selectionEase(t);
 const a=lerp(from[pos],to[pos],forward?trail:lead),b=lerp(from[pos]+from[size],to[pos]+to[size],forward?lead:trail);
 const width=Math.max(1,b-a),crossFull=lerp(from[crossSize],to[crossSize],p),crossActual=Math.max(1,crossFull*(1-compression*Math.sin(Math.PI*t)));
 return {[pos]:a,[size]:width,[cross]:lerp(from[cross],to[cross],p)+(crossFull-crossActual)/2,[crossSize]:crossActual};
}
export function selectionKeyframes(from,to,options){
 return Array.from({length:33},(_,i)=>{const offset=i/32,r=selectionFrame(from,to,offset,options);return {offset,transform:'translate('+ (r.x-to.x)+'px, '+(r.y-to.y)+'px) scale('+r.w/to.w+', '+r.h/to.h+')'}});
}

// Anchored popup parameters are independent from dialog and selection motion.
export const popoverMotion=Object.freeze({desktop:260,mobile:390,keyboard:160,exitDesktop:233,exitMobile:350,reduced:150,highlight:150,highlightMobile:180,highlightKeyboard:100,stagger:25,ease:'cubic-bezier(.32,.72,0,1)'});
export function popupOrigin(anchor,target,side='bottom'){
 if(!anchor||!target||![anchor.x,anchor.y,anchor.w,anchor.h,target.x,target.y,target.w,target.h].every(Number.isFinite)||target.w<=0||target.h<=0||anchor.w<=0||anchor.h<=0)return null;
 const w=Math.min(target.w,Math.max(8,anchor.w)),h=Math.min(target.h,Math.max(8,anchor.h));
 // Keep the moving hitbox entirely inside the final surface. In particular
 // an opening pointerdown must never move a menu item over its trigger.
 const x=Math.max(target.x,Math.min(target.x+target.w-w,anchor.x+(anchor.w-w)/2));
 const y=Math.max(target.y,Math.min(target.y+target.h-h,anchor.y+(anchor.h-h)/2));
 return {x:side==='left'?target.x+target.w-w:side==='right'?target.x:x,y:side==='top'?target.y+target.h-h:side==='bottom'?target.y:y,w,h,side};
}
export function popupTransform(rect,target){
 return 'translate('+(rect.x-target.x)+'px, '+(rect.y-target.y)+'px) scale('+rect.w/target.w+', '+rect.h/target.h+')';
}
export function popupStagger(count,duration,keyboard=false){
 if(keyboard||count<=0)return [];
 const start=Math.round(duration*.5),fade=Math.min(75,Math.round(duration*.35));
 const capacity=Math.max(1,Math.floor((duration-start-fade)/popoverMotion.stagger)+1);
 return Array.from({length:Math.min(count,capacity,8)},(_,i)=>({delay:start+i*popoverMotion.stagger,duration:fade}));
}

// List-only bounded paths. Samples are linear WAAPI segments; carrying the
// current segment's velocity preserves the direction of an interrupted move.
export const taskListMotion=Object.freeze({limit:80,maxDistance:480,maxExits:4,enter:180,exit:150,min:200,max:340,samples:32});
export function taskListPath(delta,velocity=0){
 const {min,max,samples}=taskListMotion;
 if(!Number.isFinite(delta)||!Number.isFinite(velocity)||Math.abs(delta)>taskListMotion.maxDistance)return null;
 const duration=Math.round(Math.min(max,Math.max(min,200+Math.abs(delta)*.35)));
 // Cubic Hermite displacement: x(0)=delta, x(1)=0, x'(1)=0.
 // Initial speed is limited to bound overshoot on immediate reversals.
 const bound=Math.max(24,Math.abs(delta)*3),slope=Math.max(-bound,Math.min(bound,velocity*duration));
 const positions=Array.from({length:samples+1},(_,i)=>{if(i===samples)return 0;if(i===0)return delta;const t=i/samples;return delta*(2*t**3-3*t*t+1)+slope*(t**3-2*t*t+t)});
 return {duration,positions};
}
export function sampleTaskListPath(path,time){
 const {positions,duration}=path,n=positions.length-1,t=Math.min(n,Math.max(0,(Number.isFinite(time)?time:0)/duration*n));
 if(t===n)return {offset:0,velocity:0};
 const i=Math.floor(t),fraction=t-i,a=positions[i],b=positions[i+1];
 return {offset:a+(b-a)*fraction,velocity:(b-a)*n/duration};
}

// Detail transitions do not change list, popup or general dialog timing.
export const detailMotion=Object.freeze({open:280,openMobile:380,close:220,closeMobile:300,switch:200,switchMobile:240,properties:120,propertiesMobile:160,ease:'cubic-bezier(.2,.8,.2,1)'});
export function detailMotionDuration(kind,compact=false){return kind==='close'?(compact?detailMotion.closeMobile:detailMotion.close):kind==='switch'?(compact?detailMotion.switchMobile:detailMotion.switch):(compact?detailMotion.openMobile:detailMotion.open)}
export function detailSharedFrames(from,to,opacity=1){
 if(!from||!to||![from.x,from.y,from.w,from.h,to.x,to.y,to.w,to.h,opacity].every(Number.isFinite)||Math.min(from.w,from.h,to.w,to.h)<=0)return null;
 const dx=to.x-from.x,dy=to.y-from.y,sx=to.w/from.w,sy=to.h/from.h;
 if(Math.abs(dx)>2400||Math.abs(dy)>1800||sx>12||sy>12||sx<.08||sy<.08)return null;
 return [{offset:0,transform:'translate(0px, 0px) scale(1, 1)',opacity},{offset:.72,transform:`translate(${dx*.95}px, ${dy*.95}px) scale(${1+(sx-1)*.95}, ${1+(sy-1)*.95})`,opacity:opacity*.7},{offset:1,transform:`translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,opacity:0}];
}

// Disclosure height changes own layout, not the list FLIP or detail surface.
export const disclosureMotion=Object.freeze({open:220,close:180,openMobile:330,closeMobile:260,fade:120,fadeMobile:160,maxHeight:2400,ease:'cubic-bezier(.2,.75,.25,1)'});
export function disclosureFrames(from,to,chrome=0){
 if(![from,to,chrome].every(Number.isFinite)||Math.min(from,to,chrome)<0||Math.max(from,to)>disclosureMotion.maxHeight||Math.abs(from-to)<1)return null;
 return [{height:Math.max(0,from-chrome)+'px'},{height:Math.max(0,to-chrome)+'px'}];
}
export function disclosureDuration(open,compact){return open?(compact?disclosureMotion.openMobile:disclosureMotion.open):(compact?disclosureMotion.closeMobile:disclosureMotion.close)}

// Dialog tokens are isolated from popovers, detail and disclosure motion.
export const dialogMotion=Object.freeze({open:300,close:220,sheetOpen:380,sheetClose:280,overlay:180,sheetOverlay:220,return:260,sheetReturn:320,ease:'cubic-bezier(.2,.8,.2,1)'});
export function dialogAnchorOffset(anchor,target){
 if(!anchor||!target||![anchor.x,anchor.y,anchor.w,anchor.h,target.x,target.y,target.w,target.h].every(Number.isFinite)||Math.min(anchor.w,anchor.h,target.w,target.h)<=0)return null;
 const bound=(n,max)=>Math.max(-max,Math.min(max,n));
 return {x:bound(anchor.x+anchor.w/2-target.x-target.w/2,96),y:bound(anchor.y+anchor.h/2-target.y-target.h/2,96),scale:Math.max(.94,Math.min(.985,Math.max(anchor.w/target.w,anchor.h/target.h)))};
}
