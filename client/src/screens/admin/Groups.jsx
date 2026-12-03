import {useCallback,useEffect,useState} from 'react';
import {api} from '../../api.js';
import {useNav} from '../../nav.js';
import {Avatar,Cell,Empty,Section,Segmented,Spinner} from '../../components/ui.jsx';

const FILTERS=[['pending','Kutilmoqda'],['active','Faol'],['archived','Arxiv']];
export default function AdminGroups(){
 const nav=useNav();const [status,setStatus]=useState('pending');const [rows,setRows]=useState(null);const [error,setError]=useState('');
 const load=useCallback(()=>{setRows(null);setError('');api('GET',`/api/admin/groups?status=${status}`).then(setRows).catch(e=>setError(e.message))},[status]);
 useEffect(()=>{load()},[load]);
 return <>
  <h1 className="title">Guruhlar</h1>
  <Segmented value={status} onChange={setStatus} options={FILTERS}/>
  {!rows?<Spinner/>:error?<Empty title="Guruhlarni yuklab bo‘lmadi">{error}</Empty>:rows.length===0
   ?<Empty title="Guruh topilmadi">{status==='pending'?'Telegram bot guruhga qo‘shilgach, yangi guruh shu yerda paydo bo‘ladi.':'Bu holatda guruh yo‘q.'}</Empty>
   :<Section>{rows.map(g=><Cell key={g.id} title={g.title}
      subtitle={`${g.students} talaba · ${g.teachers} ustoz`}
      left={<Avatar name={g.title} id={g.id}/>}
      right={<span className={'badge '+(g.status==='pending'?'warn':g.status==='archived'?'muted':'ok')}>{g.status==='pending'?'Kutilmoqda':g.status==='archived'?'Arxiv':'Faol'}</span>}
      chevron onClick={()=>nav.push('group',{id:g.id})}/>)}</Section>}
 </>;
}
