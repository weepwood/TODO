// Exact critically damped spring for a fixed target. Preserve velocity when
// the target changes, unlike restarting a keyframe or easing transition.
export function advanceSpring(position,velocity,target,seconds,frequency=22){
 const offset=position-target,term=velocity+frequency*offset,decay=Math.exp(-frequency*seconds);
 const value=target+(offset+term*seconds)*decay;
 const speed=(velocity-frequency*term*seconds)*decay;
 return Math.abs(value-target)<.08&&Math.abs(speed)<.8?[target,0]:[value,speed];
}
