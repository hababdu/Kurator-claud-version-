const { query } = require('../db/pool');
const { badRequest, notFound } = require('../lib/errors');
const groups = require('./groups');

function fields(body, partial=false) {
  const out={};
  if(!partial || body.title!==undefined){
    const title=String(body.title||'').trim().slice(0,120);
    if(!title) throw badRequest('Vazifa nomi kerak');
    out.title=title;
  }
  if(body.description!==undefined) out.description=String(body.description||'').trim().slice(0,3000)||null;
  if(body.dueAt!==undefined){
    if(!body.dueAt) out.due_at=null;
    else {const d=new Date(body.dueAt);if(Number.isNaN(d.getTime()))throw badRequest('Muddat noto‘g‘ri');out.due_at=d.toISOString();}
  }
  if(body.lessonId!==undefined) out.lesson_id=body.lessonId?Number(body.lessonId):null;
  if(body.status!==undefined){if(!['active','closed'].includes(body.status))throw badRequest('Vazifa holati noto‘g‘ri');out.status=body.status;}
  return out;
}
async function list(user, groupId){
  await groups.requireRole(user,groupId);
  const {rows}=await query(
    `SELECT a.id,a.group_id,a.lesson_id,a.title,a.description,a.due_at,a.status,a.created_at,
      count(DISTINCT s.id)::int AS submissions,
      count(DISTINCT s.id) FILTER (WHERE s.grade IS NOT NULL)::int AS graded,
      count(DISTINCT m.user_id) FILTER (WHERE m.role='student' AND m.status='active')::int AS students
     FROM assignments a
     LEFT JOIN assignment_submissions s ON s.assignment_id=a.id
     LEFT JOIN group_members m ON m.group_id=a.group_id AND m.role='student' AND m.status='active'
     WHERE a.group_id=$1
     GROUP BY a.id ORDER BY a.created_at DESC LIMIT 100`,[groupId]);
  return rows;
}
async function create(user,groupId,body){
  await groups.requireRole(user,groupId,['admin','teacher']);
  const f=fields(body);
  if(f.lesson_id){
    const l=await query('SELECT id FROM lessons WHERE id=$1 AND group_id=$2',[f.lesson_id,groupId]);
    if(!l.rowCount)throw badRequest('Dars ushbu guruhga tegishli emas');
  }
  const {rows}=await query(
    `INSERT INTO assignments(group_id,lesson_id,title,description,due_at,created_by)
     VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
    [groupId,f.lesson_id||null,f.title,f.description||null,f.due_at||null,user.id]);
  return rows[0];
}
async function update(user,id,body){
  const a=(await query('SELECT id,group_id FROM assignments WHERE id=$1',[id])).rows[0];
  if(!a)throw notFound('Vazifa topilmadi');
  await groups.requireRole(user,a.group_id,['admin','teacher']);
  const f=fields(body,true);const keys=Object.keys(f);
  if(!keys.length)throw badRequest('O‘zgartirish yo‘q');
  if(f.lesson_id){
    const l=await query('SELECT id FROM lessons WHERE id=$1 AND group_id=$2',[f.lesson_id,a.group_id]);
    if(!l.rowCount)throw badRequest('Dars ushbu guruhga tegishli emas');
  }
  const vals=keys.map(k=>f[k]);vals.push(id);
  await query(`UPDATE assignments SET ${keys.map((k,i)=>`${k}=$${i+1}`).join(',')} WHERE id=$${vals.length}`,vals);
}
async function remove(user,id){
 const a=(await query('SELECT group_id FROM assignments WHERE id=$1',[id])).rows[0];
 if(!a)throw notFound('Vazifa topilmadi');
 await groups.requireRole(user,a.group_id,['admin','teacher']);
 await query('DELETE FROM assignments WHERE id=$1',[id]);
}
async function mySubmission(user,id){
 const a=(await query("SELECT id,group_id FROM assignments WHERE id=$1 AND status='active'",[id])).rows[0];
 if(!a)throw notFound('Faol vazifa topilmadi');
 await groups.requireRole(user,a.group_id,['student']);
 const r=await query(
  `SELECT id,answer,submitted_at,grade,feedback,graded_at FROM assignment_submissions
   WHERE assignment_id=$1 AND user_id=$2`,[id,user.id]);
 return r.rows[0]||null;
}
async function submit(user,id,body){
 const a=(await query("SELECT id,group_id,due_at,status FROM assignments WHERE id=$1",[id])).rows[0];
 if(!a)throw notFound('Vazifa topilmadi');
 await groups.requireRole(user,a.group_id,['student']);
 if(a.status!=='active')throw badRequest('Vazifa yopilgan');
 if(a.due_at && new Date(a.due_at)<new Date())throw badRequest('Topshirish muddati tugagan');
 const answer=String(body.answer||'').trim().slice(0,10000);
 if(!answer)throw badRequest('Javob matnini kiriting');
 await query(
  `INSERT INTO assignment_submissions(assignment_id,user_id,answer)
   VALUES($1,$2,$3)
   ON CONFLICT(assignment_id,user_id) DO UPDATE SET answer=EXCLUDED.answer,submitted_at=now(),grade=NULL,feedback=NULL,graded_by=NULL,graded_at=NULL`,
  [id,user.id,answer]);
 return {ok:true};
}
async function submissions(user,id){
 const a=(await query('SELECT id,group_id FROM assignments WHERE id=$1',[id])).rows[0];
 if(!a)throw notFound('Vazifa topilmadi');
 await groups.requireRole(user,a.group_id,['admin','teacher']);
 return (await query(
  `SELECT s.id,s.user_id,u.first_name,u.last_name,u.username,s.answer,s.submitted_at,s.grade,s.feedback,s.graded_at
   FROM assignment_submissions s JOIN users u ON u.id=s.user_id
   WHERE s.assignment_id=$1 ORDER BY s.submitted_at`,[id])).rows;
}
async function grade(user,id,userId,body){
 const a=(await query('SELECT group_id FROM assignments WHERE id=$1',[id])).rows[0];
 if(!a)throw notFound('Vazifa topilmadi');
 await groups.requireRole(user,a.group_id,['admin','teacher']);
 const grade=Number(body.grade);
 if(!Number.isInteger(grade)||grade<0||grade>100)throw badRequest('Baho 0 dan 100 gacha bo‘lishi kerak');
 const feedback=String(body.feedback||'').trim().slice(0,1000)||null;
 const r=await query(
  `UPDATE assignment_submissions s SET grade=$3,feedback=$4,graded_by=$5,graded_at=now()
   FROM group_members m WHERE s.assignment_id=$1 AND s.user_id=$2 AND m.group_id=$6
   AND m.user_id=s.user_id AND m.role='student' AND m.status='active' RETURNING s.id`,
  [id,userId,grade,feedback,user.id,a.group_id]);
 if(!r.rowCount)throw notFound('Talaba topshirig‘i topilmadi');
}
module.exports={list,create,update,remove,submissions,mySubmission,submit,grade};
