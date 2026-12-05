import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {inspectCoreImports,checkAgentContracts} from '../scripts/check-agent-contracts.mjs';
const path=fileURLToPath(new URL('../src/core/fixture.js',import.meta.url));
test('domain core has no dependencies on UI, native, or external adapters',()=>assert.deepEqual(checkAgentContracts(),[]));
test('import policy parses syntax, not comments, and guards reexports and dynamic imports',()=>{
 assert.deepEqual(inspectCoreImports("// import x from 'react'\nimport './domain.js'; export {digest} from '../services/cloud-core.js';",path),[]);
 for(const source of ["import 'react'","import {invoke} from '@tauri-apps/api/core'","export * from '../components/TaskDetail.jsx'","import('../ui.jsx')","import(path)","require('../native.js')"])assert.equal(inspectCoreImports(source,path).length,1,source);
});
