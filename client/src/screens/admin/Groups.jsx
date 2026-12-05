import {useCallback,useEffect,useState} from 'react';
import {api} from '../../api.js';
import {useNav} from '../../nav.js';
import {Avatar,Cell,Empty,Section,Segmented,SwipeTabs,Spinner} from '../../components/ui.jsx';
import {alertMessage,choose,confirmAction,haptic} from '../../tg.js';
import {prefetch,useGet} from '../../hooks.js';

const FILTERS=[['pending','Kutilmoqda'],['active','Faol'],['archived','Arxiv']];
export default function AdminGroups(){
 const nav=useNav();const [status,setStatus]=useState('pending');
 const {data:rows,error,reload:load}=useGet(`/api/admin/groups?status=${status}`);
 useEffect(()=>{FILTERS.forEach(f=>f[0]!==status&&prefetch(`/api/admin/groups?status=${f[0]}`))},[rows]);
 async function manage(g){
  const archived=g.status==='archived';
  const action=await choose(g.title,'Guruh boshqaruvi',[
   {id:'open',text:'Guruhni ochish'},
   {id:'toggle',text:archived?'Qayta faollashtirish':'Arxivga olish'}
  ]);
  if(action==='open')return nav.push('group',{id:g.id});
  if(action!=='toggle')return;
  const next=archived?'active':'archived';
  if(!(await confirmAction(archived?'Guruh qayta faollashtirilsinmi?':'Guruh arxivga olinsinmi?')))return;
  try{await api('PATCH',`/api/groups/${g.id}`,{status:next});haptic.ok();load();}
  catch(e){alertMessage(e.message)}
 }
 return <SwipeTabs ids={FILTERS.map(f=>f[0])} value={status} onChange={setStatus} header={<><h1 className="title">Guruhlar</h1>
  <Segmented value={status} onChange={s=>{haptic.tap();setStatus(s)}} options={FILTERS}/></>}>
  {!rows?<Spinner/>:error?<Empty title="Guruhlarni yuklab bo‘lmadi">{error}</Empty>:rows.length===0
   ?<Empty title="Guruh topilmadi">{status==='pending'?'Telegram bot guruhga qo‘shilgach, yangi guruh shu yerda paydo bo‘ladi.':'Bu holatda guruh yo‘q.'}</Empty>
   :<Section>{rows.map(g=><Cell key={g.id} title={g.title}
      subtitle={`${g.students} talaba · ${g.teachers} ustoz`}
      left={<Avatar name={g.title} id={g.id}/>}
      right={<span className={'badge '+(g.status==='pending'?'warn':g.status==='archived'?'muted':'ok')}>{g.status==='pending'?'Kutilmoqda':g.status==='archived'?'Arxiv':'Faol'}</span>}
      chevron onClick={()=>manage(g)}/>)}</Section>}
 </SwipeTabs>;
}
