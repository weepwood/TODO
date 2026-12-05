import {createRoot} from 'react-dom/client';
import {openV3WebSession} from '../../src/services/v3/web-session.ts';
import {createV3Transport} from '../../src/services/v3/transport.ts';
import type {Scope} from '../../src/services/v3/transport.ts';
import {V3TaskWorkspace} from '../../src/features/tasks/v3/TaskWorkspace.tsx';
import '../../src/styles.css';
import '../../src/design-system/tokens.css';
import '../../src/design-system/controls.css';
// Only test harness imports this entry. No production session or credentials.
export async function mount(owner:string,scope:Scope,token:string){
 if(!['127.0.0.1','localhost'].includes(location.hostname))throw Error('isolated UI fixture required');
 const session=await openV3WebSession(owner,scope,createV3Transport(new URL(location.origin+'/v3/sync'),scope,async()=>token));
 const node=document.getElementById('root');if(!node){await session.close();throw Error('missing root')}
 const root=createRoot(node);
 root.render(<V3TaskWorkspace app={session.app}/>);
 return {app:session.app,async close(){root.unmount();await session.close()}};
}
