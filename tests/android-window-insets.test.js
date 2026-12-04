import test from 'node:test';
import assert from 'node:assert/strict';
import {readFocusedIme} from '../scripts/android-window-insets.mjs';

const pkg='com.weepwood.todo.qa.runtime';
const focused='Window{abc u0 '+pkg+'/'+pkg+'.MainActivity}';
const display=(id,focus,visible)=>`
  Display: mDisplayId=${id} (organized)
    mCurrentFocus=${focus}
  WindowInsetsStateController
    InsetsState
        InsetsSource id=3 type=ime frame=[0,0][0,0] visibleFrame=[0,2274][1080,2400] visible=${visible} flags=
      ImeInsetsSourceProvider
        mSource=InsetsSource id=3 type=ime visible=true
`;

test('uses displayed IME state on the focused display, not provider state or another display',()=>{
  const dump=display(0,focused,false)+display(1,'null',true);
  assert.equal(readFocusedIme(dump,pkg).visible,false);
  assert.equal(readFocusedIme(display(0,focused,true),pkg).visible,true);
});

test('fails closed on missing focus, missing IME evidence, and ambiguous display state',()=>{
  assert.throws(()=>readFocusedIme(display(0,'null',false),pkg),/focused on/);
  assert.throws(()=>readFocusedIme(display(0,focused,false).replace(/^[ \t]*InsetsSource.*$/m,''),pkg),/one displayed IME/);
  assert.throws(()=>readFocusedIme(display(0,focused,false)+display(1,focused,true),pkg),/focused on/);
});
