import {useCallback,useEffect,useState} from 'react';
import {api} from '../../api.js';
import {alertMessage,haptic} from '../../tg.js';
import {Cell,Empty,Field,MainAction,Section,Spinner} from '../../components/ui.jsx';
import {fullName,formatDateTime} from '../../format.js';
export default function AssignmentReview({assignment,onSaved}){
 const [items,setItems]=useState(null);const [error,setError]=useState('');
 const [selected,setSelected]=useState(null);const [grade,setGrade]=useState('');const [feedback,setFeedback]=useState('');const [busy,setBusy]=useState(false);
 const load=useCallback(()=>api('GET',`/api/assignments/${assignment.id}/submissions`).then(setItems).catch(e=>setError(e.message)),[assignment.id]);
 useEffect(()=>{load()},[load]);
 function open(s){setSelected(s);setGrade(s.grade===null?'':String(s.grade));setFeedback(s.feedback||'');}
 async function save(){
  const n=Number(grade);
  if(grade.trim()===''||!Number.isInteger(n)||n<0||n>100){alertMessage('Baho 0 dan 100 gacha bo‘lishi kerak');return;}
  setBusy(true);
  try{await api('PUT',`/api/assignments/${assignment.id}/submissions/${selected.user_id}/grade`,{grade:n,feedback});haptic.ok();setSelected(null);await load();onSaved?.();}
  catch(e){alertMessage(e.message)}finally{setBusy(false)}
 }
 if(error)return <div className="page"><Empty title="Topshiriqlar yuklanmadi">{error}</Empty></div>;
 if(!items)return <div className="page"><Spinner/></div>;
 return <div className="page">
  <h1 className="title">{assignment.title}</h1>
  {assignment.description&&<Section header="Topshiriq sharti"><p>{assignment.description}</p></Section>}
  {selected ? <>
   <Section header={fullName(selected)}>
    <p className="muted-text">{formatDateTime(selected.submitted_at)}</p>
    <p style={{whiteSpace:'pre-wrap'}}>{selected.answer}</p>
    <Field label="Baho (0–100)" type="number" min="0" max="100" value={grade} onChange={e=>setGrade(e.target.value)}/>
    <Field label="Ustoz izohi" rows={3} value={feedback} onChange={e=>setFeedback(e.target.value)}/>
   </Section>
   <MainAction text="Bahoni saqlash" onClick={save} loading={busy} disabled={!grade.trim()}/>
   <Section><Cell title="Ro‘yxatga qaytish" onClick={()=>setSelected(null)}/></Section>
  </> : <Section header={`Yuborilgan ishlar · ${items.length}`}>
   {items.length?items.map(s=><Cell key={s.id} title={fullName(s)} subtitle={formatDateTime(s.submitted_at)}
    right={<span className="badge">{s.grade===null?'Tekshirilmagan':s.grade+'/100'}</span>} chevron onClick={()=>open(s)}/>)
    :<Empty title="Hali topshiriq yuborilmagan"/>}
  </Section>}
 </div>;
}
