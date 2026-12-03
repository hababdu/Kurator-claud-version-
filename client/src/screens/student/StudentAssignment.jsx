import {useState} from 'react';
import {api} from '../../api.js';
import {useNav} from '../../nav.js';
import {alertMessage,haptic,confirmAction} from '../../tg.js';
import {Cell,Field,MainAction,Section} from '../../components/ui.jsx';
import {formatDateTime} from '../../format.js';
export default function StudentAssignment({assignment,mine,onSaved}){
 const nav=useNav();const [answer,setAnswer]=useState(mine?.answer||'');const [busy,setBusy]=useState(false);
 const closed=assignment.status!=='active'||(assignment.due_at&&new Date(assignment.due_at)<new Date());
 async function submit(){
  if(!answer.trim()){alertMessage('Javob matnini kiriting');return;}
  if(!(await confirmAction('Javobni yuborasizmi?')))return;
  setBusy(true);try{await api('POST',`/api/assignments/${assignment.id}/submissions`,{answer});haptic.ok();onSaved?.();nav.pop();}
  catch(e){alertMessage(e.message)}finally{setBusy(false)}
 }
 return <div className="page has-bar"><h1 className="title">{assignment.title}</h1>
  <Section header="Topshiriq sharti">
   <p style={{whiteSpace:'pre-wrap'}}>{assignment.description||'Topshiriq sharti kiritilmagan.'}</p>
   <Cell title="Topshirish muddati" subtitle={assignment.due_at?formatDateTime(assignment.due_at):'Cheklanmagan'}/>
  </Section>
  {mine?.grade!==null&&mine?.grade!==undefined&&<Section header="Ustoz bahosi"><Cell title={mine.grade+'/100'} subtitle={mine.feedback||'Izoh berilmagan'}/></Section>}
  <Section header={mine?'Javobingizni yangilash':'Javobingiz'}>
   <Field label="Javob matni" rows={8} value={answer} onChange={e=>setAnswer(e.target.value)} disabled={closed}/>
  </Section>
  {closed?<p className="muted-text pad">Topshirish muddati tugagan yoki vazifa yopilgan.</p>
   :<MainAction text={mine?'Javobni yangilash':'Vazifani yuborish'} onClick={submit} loading={busy} disabled={!answer.trim()}/>}
 </div>;
}
