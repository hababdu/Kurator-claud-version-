import {useCallback,useEffect,useState} from 'react';
import {api} from '../../api.js';
import {useNav} from '../../nav.js';
import {Cell,Empty,Section,Spinner} from '../../components/ui.jsx';
import {formatDateTime} from '../../format.js';
export default function StudentAssignments({groupId}){
 const nav=useNav();const [items,setItems]=useState(null);const [error,setError]=useState('');
 const load=useCallback(()=>api('GET',`/api/groups/${groupId}/assignments`).then(async rows=>{
  const withMine=await Promise.all(rows.filter(a=>a.status==='active').map(async a=>({...a,mine:await api('GET',`/api/assignments/${a.id}/my-submission`)})));
  setItems(withMine);
 }).catch(e=>setError(e.message)),[groupId]);
 useEffect(()=>{load()},[load]);
 if(error)return <Empty title="Vazifalar yuklanmadi">{error}</Empty>;
 if(!items)return <Spinner/>;
 const active=items.filter(a=>a.status==='active');
 return <Section header="Vazifalar">
  {active.length?active.map(a=><Cell key={a.id} title={a.title}
   subtitle={a.due_at?`Muddat: ${formatDateTime(a.due_at)}`:'Muddat belgilanmagan'}
   right={<span className={'badge '+(a.mine?'ok':'warn')}>{a.mine?(a.mine.grade===null?'Yuborilgan':a.mine.grade+'/100'):'Bajarilmagan'}</span>}
   chevron onClick={()=>nav.push('studentAssignment',{assignment:a,mine:a.mine,onSaved:load})}/>)
   :<Empty title="Faol vazifa yo‘q"/>}
 </Section>;
}
