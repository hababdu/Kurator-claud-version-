import {useState} from 'react';
import {api} from '../../api.js';
import {useNav} from '../../nav.js';
import {alertMessage,haptic} from '../../tg.js';
import {Field,MainAction,Section} from '../../components/ui.jsx';
export default function AssignmentForm({groupId,onSaved}){
 const nav=useNav();const [title,setTitle]=useState('');const [description,setDescription]=useState('');
 const [dueAt,setDueAt]=useState('');const [busy,setBusy]=useState(false);
 async function save(){setBusy(true);try{
  await api('POST',`/api/groups/${groupId}/assignments`,{title,description,dueAt:dueAt?new Date(dueAt).toISOString():null});
  haptic.ok();onSaved?.();nav.pop();
 }catch(e){alertMessage(e.message);setBusy(false)}}
 return <div className="page has-bar"><h1 className="title">Yangi vazifa</h1>
  <Section><Field label="Vazifa nomi" value={title} onChange={e=>setTitle(e.target.value)} maxLength={120}/>
   <Field label="Topshiriq sharti" rows={5} value={description} onChange={e=>setDescription(e.target.value)} />
   <Field label="Topshirish muddati (ixtiyoriy)" type="datetime-local" value={dueAt} onChange={e=>setDueAt(e.target.value)}/>
  </Section><MainAction text="Vazifani yaratish" onClick={save} loading={busy} disabled={!title.trim()}/>
 </div>;
}
