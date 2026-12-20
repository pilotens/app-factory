// NEXUS-024: read times, analysis state and a tidy decision view. Synthetic data shaped like the 18 December overview.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('operations.js','utf8');
const state={executive:null,executiveError:'',executiveKind:'',executiveCti:null,collectionKind:'',repos:[]};
const ctx=vm.createContext({URL,state,when:v=>Number.isFinite(Date.parse(v))?new Date(v).toISOString():'okänd tid',localStorage:{getItem:()=>null}});
vm.runInContext(source+';globalThis.h={attention,reportState,reportSource,replacedRevisions,validCeo,ceoFreshness,sourceText}',ctx);
const {h}=ctx;
const page=n=>'https://app.notion.com/p/'+String(n).padStart(32,'0');
const task=(id,status,owner,n)=>({id,title:'Syntetisk uppgift '+id,status,owner,priority:'P0',url:page(n)});
const report=(period,extra={})=>({kind:'daily',period,title:'CTI '+period,summary:'Syntetisk.',url:page(900),limitations:'',metrics:[],bars:[],findings:[],...extra});
// Same shape as the older overview: four decisions, two blocked tasks, one human review. The first decision and
// task 008 share a page, and the blocked CTI R1 has been replaced by R2.
function olderOverview(){return {schema:'appfactory.ceo.v1',generated_at:'2026-12-18T09:18:15Z',projects:[],agents:[{name:'Claude',status:'',heartbeat:'',next:'',blockers:'',notion:'',github:'',url:''},{name:'ChatGPT',status:'',heartbeat:'',next:'',blockers:'',notion:'',github:'',url:''}],
 tasks:[task('CTI-17-R1','Blockerad','Claude',1),task('CTI-17-R2','Redo','Claude',2),task('NEXUS-008','Blockerad','Claude',8),task('NEXUS-006','Granskning','Ägare',6),task('NEXUS-018','Granskning','Claude',18),task('NEXUS-019','Granskning','ChatGPT',19)],
 decisions:[{title:'Oberoende verifiering',description:'Granskad text om 008.',url:page(8)},{title:'Stoppa merge',description:'Granskad text.',url:page(18)},{title:'Publiceringsspärr',description:'Granskad text om R2.',url:page(2)},{title:'Driftbyte',description:'Granskad text.',url:page(19)}],
 reports:[report('2026-12-16',{bars:[{label:'Dokument',entries:[],caption:'Sparad rapportversion 2026-12-16T00:21:31Z.'}]})],sources:[{name:'Granskningspaket',status:'Elva underlag',url:page(500)}]}}
const reset=x=>Object.assign(state,{executive:x,executiveError:'',executiveKind:'',executiveCti:null,collectionKind:'',repos:[]});

test('the older file is reproduced: seven prompts over six pages',()=>{
 const x=olderOverview(),agents=new Set(x.agents.map(a=>a.name));
 // The rule before NEXUS-024: every decision, every blocked task and every human review became its own prompt.
 const before=[...x.decisions,...x.tasks.filter(t=>t.status==='Blockerad'),...x.tasks.filter(t=>t.status==='Granskning'&&!agents.has(t.owner))];
 assert.equal(before.length,7);assert.equal(new Set(before.map(a=>a.url)).size,6);assert.ok(h.validCeo(x));
});
test('008 is shown once, the replaced R1 is not a prompt, and the active revision is R2',()=>{
 reset(olderOverview());const list=h.attention();
 assert.equal(list.length,5);assert.equal(new Set(list.map(a=>a.url)).size,5);
 assert.equal(list.filter(a=>a.url===page(8)).length,1);assert.equal(list.filter(a=>JSON.stringify(a).includes('NEXUS-008')).length,1);
 assert.ok(!list.some(a=>a.url===page(1)||JSON.stringify(a).includes('CTI-17-R1')));
 assert.deepEqual(JSON.parse(JSON.stringify([...h.replacedRevisions(state.executive.tasks)])),[['CTI-17-R1','CTI-17-R2']]);
 assert.equal(list.find(a=>a.url===page(2)).task,'CTI-17-R2 · Redo · Claude');
 assert.match(list.find(a=>a.url===page(6)).why,/granskning av ett resultat, inte arbetsstart/);
});
test('newer task data cannot overwrite reviewed decision text',()=>{
 const x=olderOverview();x.tasks.find(t=>t.id==='NEXUS-008').title='Nyare titel som inte får synas';reset(x);
 const a=h.attention().find(a=>a.url===page(8));
 assert.equal(a.title,'Oberoende verifiering');assert.equal(a.why,'Beslut. Granskad text om 008.');assert.equal(a.task,'NEXUS-008 · Blockerad · Claude');
 assert.ok(!JSON.stringify(h.attention()).includes('Nyare titel'));
});
test('a revision number higher in another task family does not replace unrelated tasks',()=>{
 const m=h.replacedRevisions([{id:'A-R1'},{id:'A-R3'},{id:'B-R1'},{id:'A-R2'},{id:'NEXUS-021'}]);
 assert.deepEqual(JSON.parse(JSON.stringify([...m].sort())),[['A-R1','A-R3'],['A-R2','A-R3']]);
});
test('report source time: explicit field, stamped caption, or unknown',()=>{
 assert.equal(h.reportSource(report('2026-12-16',{source_generated_at:'2026-12-16T00:21:31Z'})),'2026-12-16T00:21:31Z');
 assert.equal(h.reportSource(report('2026-12-13',{bars:[{label:'x',entries:[],caption:'Mätvärden från arkiverad insamlingsversion: 2026-12-13T22:23:03.570379+00:00'}]})),'2026-12-13T22:23:03.570379+00:00');
 assert.equal(h.reportSource(report('2026-12-17',{summary:'Ingen tid 2026-12-17T08:00:00Z utan versionsord.'})),'');
 assert.ok(h.validCeo({...olderOverview(),reports:[report('2026-12-16',{source_generated_at:'2026-12-16T00:21:31Z'})]}));
 assert.ok(!h.validCeo({...olderOverview(),reports:[report('2026-12-16',{source_generated_at:'inte ett datum'})]}));
});
test('an older collection that was analysed is shown when newer data exists; counts are never summed',()=>{
 reset(olderOverview());state.executiveCti={daily:{'2026-12-16':{generated_at:'2026-12-16T15:23:00Z',extracted:139,documents:150}},monthly:{}};
 const q=h.reportState('daily','2026-12-16');assert.equal(q.status,'older');assert.match(q.label,/Äldre insamling analyserad/);
 assert.match(h.sourceText(q.analysis,q.collected),/2026-12-16T00:21:31.*senaste insamling 2026-12-16T15:23/);
 state.executiveCti.daily['2026-12-16'].generated_at='2026-12-16T00:21:40Z';assert.equal(h.reportState('daily','2026-12-16').label,'Analys klar');
});
test('an analysis without a known source version is not presented as matching the latest collection',()=>{
 const x=olderOverview();x.reports=[report('2026-12-18')];reset(x);state.executiveCti={daily:{'2026-12-18':{generated_at:'2026-12-18T10:32:00Z'}},monthly:{}};
 assert.equal(h.reportState('daily','2026-12-18').label,'Analys finns, källversion okänd');
});
test('two reports for one date are both kept; the later one does not replace the reviewed one',()=>{
 const x=olderOverview(),reviewed=x.reports[0],later={...report('2026-12-16'),title:'Senare sammanfattning',summary:'Ny text.'};x.reports=[later,reviewed];reset(x);
 const q=h.reportState('daily','2026-12-16');assert.equal(q.analyses.length,2);assert.equal(q.analysis.title,'CTI 2026-12-16');assert.equal(reviewed.summary,'Syntetisk.');
});
test('if the overview cannot be read, the analysis state stays unknown',()=>{
 reset(null);Object.assign(state,{executiveKind:'offline',executiveError:'Offline.',executiveCti:{daily:{'2026-12-18':{generated_at:'2026-12-18T10:32:00Z'}},monthly:{}}});
 const q=h.reportState('daily','2026-12-18');assert.equal(q.unknown,true);assert.match(q.label,/analysläge okänt/);assert.doesNotMatch(q.label,/ej analyserat/);
 reset(olderOverview());Object.assign(state,{executiveError:'Offline.',executiveKind:'offline',executiveCti:{daily:{'2026-12-18':{generated_at:'2026-12-18T10:32:00Z'}},monthly:{}}});
 assert.match(h.reportState('daily','2026-12-18').label,/analysläge okänt/,'a failed refresh leaves later dates unknown');
});
test('36 hours of file age is not proof of current task status',()=>{
 assert.equal(h.ceoFreshness('2026-12-18T09:18:15Z',Date.parse('2026-12-18T10:00:00Z')),'recent');assert.notEqual(h.ceoFreshness('2026-12-18T09:18:15Z',Date.parse('2026-12-18T10:00:00Z')),'current');
 assert.match(source,/'Status bekräftas i Notion'/);assert.match(source,/', läst '\+when\(state\.executiveReadAt\)/);
});
