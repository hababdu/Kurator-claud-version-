import {useCallback,useEffect,useState} from 'react';
import {api} from '../../api.js';
import {alertMessage,choose,haptic} from '../../tg.js';
import {Cell,Empty,Field,Section,Spinner} from '../../components/ui.jsx';
import {fullName,formatDateTime} from '../../format.js';
export default function AssignmentReview({assignment,onSaved}){
 const [items,setItems]=useState(null);const [error,setError]=useState('');
 const [selected,setSelected]=useState(null);const [grade,setGrade]=useState('');const [feedback,setFeedback]=useState('');
 const load=useCallback(()=>api('GET',`/api/assignments/${assignment.id}/submissions`).then(setItems).catch(e=>setError(e.message)),[assignment.id]);
 useEffect(()=>{load()},[load]);
 async function mark(s){
  const g=window.prompt(` ${fullName(s)} uchun 0–100 oralig‘ida baho kiriting`,String(s.grade??''));
  if(g===null)return;
  const n=Number(g);if(!Number.isInteger(n)||n<0||n>100){alertMessage('Baho 0 dan 100 gacha bo‘lishi kerak');return;}
  const note=window.prompt('Izoh (ixtiyoriy)',s.feedback||'')??'';
  try{await api('PUT',`/api/assignments/${assignment.id}/submissions/${s.user_id}/grade`,{grade:n,feedback:note});haptic.ok();load();onSaved?.()}
  catch(e){alertMessage(e.message)}
 }
 if(error)return <div className="page"><Empty title="Topshiriqlar yuklanmadi">{error}</Empty></div>;
 if(!items)return <div className="page"><Spinner/></div>;
 return <div className="page"><h1 className="title">{assignment.title}</h1>
  {assignment.description&&<Section header="Topshiriq sharti"><p>{assignment.description}</p></Section>}
  <Section header={`Yuborilgan ishlar · ${items.length}`}>
   {items.length?items.map(s=><Cell key={s.id} title={fullName(s)} subtitle={formatDateTime(s.submitted_at)}
    right={<span className="badge">{s.grade===null?'Tekshirilmagan':s.grade+'/100'}</span>} chevron onClick={()=>mark(s)}/>)
    :<Empty title="Hali topshiriq yuborilmagan"/>}
  </Section>
  {selected&&<Section header="Javob"><p>{selected.answer}</p><Field label="Baho" value={grade} onChange={e=>setGrade(e.target.value)}/><Field label="Izoh" rows={3} value={feedback} onChange={e=>setFeedback(e.target.value)}/></Section>}
 </div>;
}
