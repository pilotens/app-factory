// Synthetic stand-in for the approval workflow in nexus-ops and for the Notion queue behind it. It follows the checks
// in docs/nexus-approval.md so that the app can be tested against them. It is NOT the real workflow and proves nothing
// about GitHub Actions or Notion.
export function approvalService(api,{delay=0,failWrite=false,lose='',respond=true}={}){
 const task=id=>api.overview.tasks.find(t=>t.id===id);
 // Godkänd and status as Notion would hold them. `content` is the version of the text in Notion right now.
 const notion=new Map(api.overview.tasks.filter(t=>t.approval).map(t=>[t.id,{status:t.status,approved:t.approval.approved,approvedRevision:t.approval.approved_revision,content:t.approval.revision,depends:t.approval.depends||[]}]));
 const service={notion,log:[],results:new Map(),requests:[],failWrite,lose,respond,
  async dispatch(login,body){
   service.requests.push({login,body});
   if(service.lose==='before')return 'lost';
   if(service.respond)setTimeout(()=>service.run(login,body.inputs),delay);
   return service.lose==='after'?'lost':204;
  },
  // Runs one request at a time, like a workflow with a concurrency group.
  run(login,{decision_id,task_id,revision}){
   const row=notion.get(task_id),answer=x=>service.results.set(decision_id,{schema:'nexus.decision.v1',decision_id,task_id,revision,...x});
   if(login!=='example')return answer({outcome:'denied'});
   if(!row)return answer({outcome:'not_allowed'});
   const confirm=(outcome,e)=>answer({outcome,notion_confirmed:row.approved===true,status:row.status,by:e.by,decided_at:e.at});
   const earlier=service.log.find(e=>e.task_id===task_id&&e.revision===revision);
   if(row.content!==revision){Object.assign(task(task_id).approval,{revision:row.content});return answer({outcome:'changed'})}
   if(earlier&&row.approved)return confirm('already',earlier);
   if(!['Redo','Backlog'].includes(row.status))return answer({outcome:'not_allowed'});
   if(service.failWrite)return answer({outcome:'write_failed'});
   row.approved=true;row.approvedRevision=revision;if(row.status==='Backlog'&&row.depends.every(d=>d.met))row.status='Redo';
   const entry={task_id,revision,by:login,at:new Date().toISOString()};service.log.push(entry);
   Object.assign(task(task_id),{status:row.status});Object.assign(task(task_id).approval,{approved:true,approved_revision:revision});
   confirm('approved',entry);
  }};
 return service;
}
