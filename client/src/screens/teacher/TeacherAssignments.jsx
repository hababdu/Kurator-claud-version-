import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useNav } from '../../nav.js';
import { Cell, Empty, Section, Spinner, MainAction } from '../../components/ui.jsx';
import { formatDateTime } from '../../format.js';

export default function TeacherAssignments({groupId,canManage}) {
 const nav=useNav();const [items,setItems]=useState(null);const [error,setError]=useState('');
 const load=useCallback(()=>api('GET',`/api/groups/${groupId}/assignments`).then(setItems).catch(e=>setError(e.message)),[groupId]);
 useEffect(()=>{load()},[load]);
 if(error)return <Empty title="Vazifalar ochilmadi">{error}</Empty>;
 if(!items)return <Spinner/>;
 return <Section header="Vazifalar" footer="Topshiriqlar va tekshirish natijalari shu bo‘limda.">
  {items.length?items.map(a=><Cell key={a.id} title={a.title}
   subtitle={[`${a.submissions}/${a.students} topshirgan`,a.due_at?`Muddat: ${formatDateTime(a.due_at)}`:'Muddat belgilanmagan'].join(' · ')}
   right={<span className="badge">{a.graded} tekshirilgan</span>} chevron
   onClick={()=>nav.push('assignmentReview',{assignment:a,onSaved:load})}/>)
   :<Empty title="Hali vazifa yo‘q">Guruh uchun birinchi topshiriqni yarating.</Empty>}
  {canManage&&<MainAction text="Vazifa yaratish" onClick={()=>nav.push('assignmentForm',{groupId,onSaved:load})}/>}
 </Section>;
}
