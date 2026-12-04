const router=require('express').Router();
const {asyncHandler,parseId}=require('../lib/errors');
const groups=require('../services/groups');
const tasks=require('../services/tasks');
const rating=require('../services/rating');

router.get('/groups/:id/assignments',asyncHandler(async(req,res)=>{
 const id=parseId(req.params.id);
 res.json(await tasks.list(req.user,id));
}));
router.post('/groups/:id/assignments',asyncHandler(async(req,res)=>{
 const id=parseId(req.params.id);
 res.status(201).json(await tasks.create(req.user,id,req.body));
}));
router.patch('/assignments/:id',asyncHandler(async(req,res)=>{
 await tasks.update(req.user,parseId(req.params.id),req.body);
 res.json({ok:true});
}));
router.delete('/assignments/:id',asyncHandler(async(req,res)=>{
 await tasks.remove(req.user,parseId(req.params.id));
 res.json({ok:true});
}));
router.get('/assignments/:id/my-submission',asyncHandler(async(req,res)=>{
 res.json(await tasks.mySubmission(req.user,parseId(req.params.id)));
}));
router.post('/assignments/:id/submissions',asyncHandler(async(req,res)=>{
 await tasks.submit(req.user,parseId(req.params.id),req.body);
 res.json({ok:true});
}));
router.get('/assignments/:id/submissions',asyncHandler(async(req,res)=>{
 res.json(await tasks.submissions(req.user,parseId(req.params.id)));
}));
router.put('/assignments/:id/submissions/:uid/grade',asyncHandler(async(req,res)=>{
 res.json({ok:true,...await tasks.grade(req.user,parseId(req.params.id),parseId(req.params.uid),req.body)});
}));
router.post('/assignments/:id/joker',asyncHandler(async(req,res)=>{
 res.json(await tasks.useJoker(req.user,parseId(req.params.id)));
}));
router.post('/assignments/:id/send-files',asyncHandler(async(req,res)=>{
 res.json(await tasks.sendFiles(req.user,parseId(req.params.id)));
}));
router.post('/assignments/:id/submissions/:uid/send-files',asyncHandler(async(req,res)=>{
 res.json(await tasks.sendFiles(req.user,parseId(req.params.id),parseId(req.params.uid)));
}));
router.get('/groups/:id/leaderboard',asyncHandler(async(req,res)=>{
 res.json(await rating.groupBoard(req.user,parseId(req.params.id),req.query.period));
}));
router.post('/groups/:id/leaderboard/announce',asyncHandler(async(req,res)=>{
 res.json(await rating.announceAccess(req.user,parseId(req.params.id)));
}));
router.post('/groups/:id/points',asyncHandler(async(req,res)=>{
 res.json(await rating.bonus(req.user,parseId(req.params.id),req.body));
}));
router.get('/me/profile',asyncHandler(async(req,res)=>{
 res.json(await rating.myProfile(req.user));
}));
module.exports=router;
