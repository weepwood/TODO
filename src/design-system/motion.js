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
