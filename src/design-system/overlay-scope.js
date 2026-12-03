import React,{createContext,useContext} from 'react';
const Scope=createContext(true);
export function useOverlayParentOpen(){return useContext(Scope)}
// React context follows portals. Closing an ancestor also disables its
// descendant portals, without delaying the owner's business state.
export function OverlayScope({open,children}){
 const parent=useOverlayParentOpen();return React.createElement(Scope.Provider,{value:parent&&open},children);
}
