import assert from 'node:assert/strict';

// Parse the displayed InsetsState for the focused app on the QA emulator.
// An input-method service can still report "shown" after its surface is hidden.
export function readFocusedIme(windows, packageName){
  const displays=windows.split(/^\s*Display: mDisplayId=\d+[^\r\n]*$/m).slice(1);
  const relevant=displays.filter(display=>{
    const focus=display.match(/^[ \t]*mCurrentFocus=(.*)$/m)?.[1];
    return focus?.includes(' '+packageName+'/');
  });
  assert.equal(relevant.length,1,'expected one Android display focused on '+packageName);
  const display=relevant[0];
  const sources=[...display.matchAll(/^[ \t]*InsetsSource id=\S+ type=ime\b[^\r\n]*?\bvisible=(true|false)\b[^\r\n]*$/gm)];
  assert.equal(sources.length,1,'expected one displayed IME inset on the focused display');
  return {visible:sources[0][1]==='true',source:sources[0][0].trim()};
}
