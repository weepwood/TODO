import React from 'react';
import {StatusValue} from '../../design-system/Controls.jsx';
export function CustomStatus({row}){
 return row?.color?<span className="custom-status-label"><i style={{background:row.color}}/>{row.name}</span>:<StatusValue status={row?.stage||'todo'}/>;
}
