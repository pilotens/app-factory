// Owner approval of work start (NEXUS-017) in Chromium, against a synthetic decision service. No real approvals.
import assert from 'node:assert/strict';
import {scenarios,mockApi,approval,rev,TOKEN} from './harness.mjs';
import {approvalService} from './approval-service.mjs';
const {scenario,finish}=await scenarios(),OWNER='synthetic_approval_token';
const withService=(opt,over)=>{const api=mockApi(over);api.approvals=approvalService(api,opt);return {api,init:'addEventListener("DOMContentLoaded",()=>{DECISION.poll=40;DECISION.wait=1500})'}};
const b=(p,name)=>p.getByRole('button',{name,exact:true}),detail=p=>p.locator('#detail'),text=p=>detail(p).innerText();
const open=async(p,name)=>{await p.locator('#content').getByRole('button',{name:new RegExp(name)}).click();await detail(p).getByText('Vad som ingår').waitFor()};
const heading=(p,name)=>detail(p).getByRole('heading',{name});
const confirm=async(p,token=OWNER)=>{await b(p,'Godkänn uppdrag').click();await p.getByLabel('Token för godkännanden').fill(token);await b(p,'Bekräfta godkännande').click()};
const before=api=>JSON.stringify([...api.approvals.notion]);

await scenario('Home → read → approve → Notion changed → correct after reload',async(p,api)=>{
 const row=p.locator('section',{hasText:'Väntar på ditt godkännande'}).getByRole('button',{name:/Bygg CSV-export/}),box=await row.boundingBox();assert.ok(box.y+box.height<844-70,'visible without scrolling');
 await row.click();const t=await text(p);for(const s of ['Gäller arbetsstart','Agent A','Bygg en export av testdata','En draft PR med tester','Ingen kostnad'])assert.ok(t.includes(s),s);
 assert.match(await detail(p).getByRole('link',{name:/Läs hela uppdraget/}).getAttribute('href'),/^https:\/\/app\.notion\.com\/p\//);
 await confirm(p);await heading(p,'Väntar på svar från Notion…').waitFor();assert.doesNotMatch(await text(p),/Godkänt/);
 await heading(p,'Godkänt i Notion').waitFor();const s=await text(p);assert.match(s,/I kö, inte startat\. Agent A kan plocka upp uppdraget/);assert.match(s,/Redo \(var Backlog\)/);assert.match(s,/example/);
 assert.equal(await p.evaluate(()=>document.activeElement.textContent),'Godkänt i Notion');const r=await heading(p,'Godkänt i Notion').boundingBox();assert.ok(r.y>0&&r.y<200,'outcome is at the top');assert.doesNotMatch(s,/Status\s+Backlog/);
 const n=api.approvals.notion.get('T-005');assert.ok(n.approved&&n.status==='Redo'&&n.approvedRevision===rev('a'));
 assert.deepEqual([...api.approvals.notion].filter(([,v])=>v.approved).map(([k])=>k).sort(),['T-001','T-002','T-003','T-005','T-007'],'only this row changed');
 await b(p,'Stäng').click();await p.locator('#content').getByRole('button',{name:/Bygg CSV-export/}).waitFor({state:'detached'});
 await p.reload();await p.waitForFunction(()=>!state.restoring&&!state.busy);assert.equal(await p.locator('#content').getByRole('button',{name:/Bygg CSV-export/}).count(),0);
 await b(p,'Öppna arbetskön').click();assert.match(await p.getByRole('button',{name:/Bygg CSV-export/}).innerText(),/Godkänt/)},withService({delay:250}));
await scenario('Not now leaves everything as it was',async(p,api)=>{
 const was=before(api);await open(p,'Bygg CSV-export');await b(p,'Inte nu').click();assert.ok(!await detail(p).evaluate(d=>d.open));assert.match(await p.locator('#notice').textContent(),/Inget har ändrats/);
 await open(p,'Bygg CSV-export');await b(p,'Godkänn uppdrag').click();await b(p,'Inte nu').click();assert.equal(before(api),was);assert.equal(api.approvals.requests.length,0);assert.ok(await p.getByRole('button',{name:/Bygg CSV-export/}).isVisible())},withService());
await scenario('double tap sends one request; a repeat from another tab gives no second decision',async(p,api)=>{
 await open(p,'Bygg CSV-export');await b(p,'Godkänn uppdrag').click();await p.getByLabel('Token för godkännanden').fill(OWNER);
 await p.evaluate(()=>{const f=document.querySelector('#detail form'),v=approvalView;f.requestSubmit();f.requestSubmit();sendDecision(v,'again')});
 await heading(p,'Godkänt i Notion').waitFor();assert.equal(api.approvals.requests.length,1);assert.equal(api.approvals.log.length,1);
 const {id}=await p.evaluate(()=>({id:state.decisions.get('T-005').id}));await api.approvals.dispatch('example',{inputs:{decision_id:'other-tab',task_id:'T-005',revision:rev('a')}});await p.waitForTimeout(250);
 assert.equal(api.approvals.results.get('other-tab').outcome,'already');assert.equal(api.approvals.log.length,1);assert.notEqual(id,'other-tab')},withService({delay:100}));
await scenario('already approved in another tab is reported as that, not as a new decision',async(p,api)=>{
 await open(p,'Bygg CSV-export');api.approvals.run('example',{decision_id:'x',task_id:'T-005',revision:rev('a')});await confirm(p);await heading(p,'Redan godkänt i Notion').waitFor();assert.equal(api.approvals.log.length,1)},withService());
await scenario('task changed in Notion: nothing approved, new version must be read',async(p,api)=>{
 await open(p,'Bygg CSV-export');api.approvals.notion.get('T-005').content=rev('b');await confirm(p);await heading(p,'Inte godkänt: uppdraget har ändrats').waitFor();assert.ok(!api.approvals.notion.get('T-005').approved);
 api.overview.tasks.find(t=>t.id==='T-005').approval.scope='Ny omfattning efter ändring.';await b(p,'Hämta den nya versionen').click();await detail(p).getByText('Ny omfattning efter ändring.').waitFor();
 await confirm(p);await heading(p,'Godkänt i Notion').waitFor();assert.equal(api.approvals.notion.get('T-005').approvedRevision,rev('b'))},withService());
await scenario('task changed in a newer overview while the old text is on screen: not sent',async(p,api)=>{
 await open(p,'Bygg CSV-export');api.overview.tasks.find(t=>t.id==='T-005').approval.revision=rev('c');await p.evaluate(()=>refreshExecutive());await confirm(p);await heading(p,'Inte godkänt: uppdraget har ändrats').waitFor();assert.equal(api.approvals.requests.length,0)},withService());
await scenario('change after approval asks again',async(p)=>{
 const r=p.locator('#content').getByRole('button',{name:/Bygg testmodul/});assert.match(await r.innerText(),/Ändrat sedan du godkände/);await r.click();assert.match(await text(p),/behöver ett nytt godkännande/);await confirm(p);await heading(p,'Godkänt i Notion').waitFor()},
 (()=>{const a=mockApi();a.overview.tasks.find(t=>t.id==='T-003').approval.revision=rev('d');a.approvals=approvalService(a);return {api:a,init:withService().init}})());
await scenario('missing dependency: approved but not queued',async(p,api)=>{
 await open(p,'Importera testdata');assert.match(await text(p),/T-002, Anslut testkällan/);await confirm(p);await heading(p,'Godkänt i Notion').waitFor();const t=await text(p);assert.match(t,/Startar inte ännu\. Uppdraget väntar på T-002/);assert.match(t,/Backlog \(oförändrad\)/);assert.equal(api.approvals.notion.get('T-006').status,'Backlog')},withService());
await scenario('wrong account, rejected token and broad classic token send nothing',async(p,api)=>{
 const was=before(api);api.logins={other:'someone-else',bad:null};await open(p,'Bygg CSV-export');
 for(const [token,why] of [['other',/annat GitHub-konto/],['bad',/godtog inte tokenen/]]){await confirm(p,token);await heading(p,'Inte godkänt').waitFor();assert.match(await text(p),why);assert.match(await text(p),/Inget är sparat/);await b(p,'Försök igen').click()}
 api.scopes='repo, workflow';await confirm(p);await heading(p,'Inte godkänt').waitFor();assert.match(await text(p),/klassisk token/);assert.equal(api.approvals.requests.length,0);assert.equal(before(api),was);assert.ok(await p.evaluate(()=>state.connected&&state.remembered),'the read session is untouched')},withService());
await scenario('server refuses a caller who is not the owner, whatever the app thinks',async(p,api)=>{
 const was=before(api);await p.evaluate(()=>{state.owner='example'});await open(p,'Bygg CSV-export');const real=api.approvals.dispatch;api.approvals.dispatch=(_,body)=>real('someone-else',body);await confirm(p);await heading(p,'Inte godkänt').waitFor();assert.match(await text(p),/inte bekräfta dig som ägare/);assert.equal(before(api),was)},withService());
await scenario('server refuses a task that has started meanwhile',async(p,api)=>{
 await open(p,'Bygg CSV-export');api.approvals.notion.get('T-005').status='Pågår';await confirm(p);await heading(p,'Inte godkänt').waitFor();assert.match(await text(p),/nuvarande läge/)},withService());
await scenario('token without permission to start approvals',async(p,api)=>{
 await open(p,'Bygg CSV-export');api.approvals.dispatch=async()=>403;await confirm(p);await heading(p,'Inte godkänt').waitFor();assert.match(await text(p),/GitHub 403/)},withService());
await scenario('Notion write error is shown with a way to Notion, then retry works',async(p,api)=>{
 await open(p,'Bygg CSV-export');await confirm(p);await heading(p,'Inte godkänt').waitFor();assert.match(await text(p),/Notion kunde inte spara/);assert.ok(await detail(p).getByRole('link',{name:/Öppna i Notion/}).isVisible());assert.ok(!api.approvals.notion.get('T-005').approved);
 api.approvals.failWrite=false;await b(p,'Försök igen').click();await confirm(p);await heading(p,'Godkänt i Notion').waitFor()},withService({failWrite:true}));
await scenario('no answer: never "approved", and a late answer is found',async(p,api)=>{
 await open(p,'Bygg CSV-export');await confirm(p);await heading(p,'Inget svar ännu').waitFor();assert.match(await text(p),/kan ha sparats ändå/);await b(p,'Stäng').click();await p.getByRole('button',{name:/Bygg CSV-export.*Svar saknas/}).waitFor();
 const {login:l,body}=api.approvals.requests[0];api.approvals.run(l,body.inputs);await open(p,'Bygg CSV-export');await b(p,'Kontrollera igen').click();await heading(p,'Godkänt i Notion').waitFor();assert.equal(api.approvals.requests.length,1)},withService({respond:false}));
await scenario('connection lost while sending: looks for the answer instead of guessing',async(p,api)=>{await open(p,'Bygg CSV-export');await confirm(p);await heading(p,'Godkänt i Notion').waitFor();assert.equal(api.approvals.log.length,1)},withService({lose:'after'}));
await scenario('malformed or mismatched answers never count as approved',async(p,api)=>{
 await open(p,'Bygg CSV-export');api.approvals.run=(_,i)=>api.approvals.results.set(i.decision_id,{schema:'nexus.decision.v1',decision_id:i.decision_id,task_id:'T-006',revision:i.revision,outcome:'approved',notion_confirmed:true,status:'Redo',by:'example',decided_at:new Date().toISOString()});
 await confirm(p);await heading(p,'Inget svar ännu').waitFor();assert.doesNotMatch(await text(p),/Godkänt i Notion/)},withService());
await scenario('answer arrives while another task is being read: that dialog is left alone',async(p)=>{
 await open(p,'Bygg CSV-export');await confirm(p);await b(p,'Stäng').click();await open(p,'Importera testdata');await b(p,'Godkänn uppdrag').click();await p.getByLabel('Token för godkännanden').fill('half typed');
 await p.waitForFunction(()=>state.decisions.get('T-005').phase==='saved');assert.equal(await p.getByLabel('Token för godkännanden').inputValue(),'half typed');await b(p,'Stäng').click();await p.locator('#content').getByRole('button',{name:/Bygg CSV-export/}).waitFor({state:'detached'})},withService({delay:400}));
await scenario('running, approved, blocked and review have no approve button',async p=>{
 await b(p,'Öppna arbetskön').click();for(const [name,expect] of [['Pågående testuppdrag',/Arbetet pågår/],['Bygg testmodul',/Godkänt för arbetsstart/],['Anslut testkällan',/Blockerat/],['Godkänn testrapporten',/granskning av ett resultat, inte arbetsstart/]]){
  await open(p,name);assert.match(await text(p),expect);assert.equal(await detail(p).getByRole('button',{name:/Godkänn|Inte nu/}).count(),0,name);assert.equal(await detail(p).locator('.next').count(),0,name);await b(p,'Stäng').click()}},withService());
await scenario('without a decision service: Notion shortcut, no approve button',async(p,api)=>{
 await open(p,'Bygg CSV-export');await heading(p,'Godkänn i Notion').waitFor();assert.match(await text(p),/kan inte spara godkännanden ännu/);const a=detail(p).getByRole('link',{name:/Godkänn i Notion/});assert.match(await a.getAttribute('href'),/^https:\/\/app\.notion\.com\/p\//);assert.equal(await b(p,'Godkänn uppdrag').count(),0);assert.equal(api.writes.length,0)});
await scenario('overview without approval details says so and never guesses',async p=>{
 assert.match(await p.locator('#content').innerText(),/3 uppdrag utan uppgift om godkännande/);await p.getByRole('button',{name:/utan uppgift om godkännande/}).click();assert.ok(await p.getByText('Godkännande okänt').isVisible());assert.equal(await p.getByText(/Väntar på ditt godkännande/).count(),0);
 await p.locator('summary',{hasText:'Backlog (2)'}).click();assert.ok(await p.getByRole('link',{name:/Öppna Bygg CSV-export/}).isVisible())},{api:(()=>{const a=mockApi();for(const t of a.overview.tasks)delete t.approval;return a})()});
const revisions=info=>{const a=mockApi(),url=c=>'https://app.notion.com/p/'+c.repeat(32),x=info?{approval:approval()}:{};a.overview.tasks=[{id:'X-D-R1',title:'Rapport ett',status:'Redo',owner:'Agent A',priority:'P1',url:url('1'),...x},{id:'X-D-R2',title:'Rapport två',status:'Redo',owner:'Agent A',priority:'P1',url:url('2'),...x}];return a};
await scenario('a replaced revision never waits for approval',async p=>{
 for(const view of ['home','queue']){await p.evaluate(v=>go(v),view);const s=p.locator('section',{hasText:'Väntar på ditt godkännande'});await s.getByRole('button',{name:/Rapport två/}).waitFor();assert.equal(await s.getByRole('button').count(),1,view)}
 assert.match(await p.locator('summary',{hasText:'Historik, ersatta revisioner'}).textContent(),/\(1\)/)},{api:revisions(true)});
await scenario('a replaced revision is not counted as unknown either',async p=>{
 assert.match(await p.locator('#content').innerText(),/1 uppdrag utan uppgift om godkännande/);await p.evaluate(()=>go('queue'));assert.match(await p.locator('#content').innerText(),/Ett uppdrag i Redo eller Backlog/)},{api:revisions(false)});
await scenario('calm state is not shown while something waits for approval',async p=>{assert.equal(await p.getByText('Inget väntar på dig').count(),0);assert.ok(await p.getByRole('button',{name:/Bygg CSV-export/}).isVisible())},{api:(()=>{const a=mockApi({conclusions:{}});a.overview.decisions=[];a.overview.tasks=a.overview.tasks.filter(t=>t.id==='T-005');return a})()});
await scenario('approval token is never stored, logged or kept; read session still cannot write',async(p,api)=>{
 const logs=[];p.on('console',m=>logs.push(m.text()));await open(p,'Bygg CSV-export');await confirm(p);await heading(p,'Godkänt i Notion').waitFor();
 const seen=await p.evaluate(async()=>JSON.stringify([{...localStorage},{...sessionStorage},document.documentElement.outerHTML,history.state,location.href,[...document.querySelectorAll('input')].map(i=>i.value),[...state.decisions.values()],await sessionTransaction('readonly',s=>s.getAll())]));assert.ok(!seen.includes(OWNER)&&!logs.join().includes(OWNER));
 assert.equal(await p.evaluate(()=>token),TOKEN);await assert.rejects(p.evaluate(()=>gh('/repos/example/demo-app/issues',{title:'x'})),/endast läsning/);assert.equal(api.writes.length,0);assert.deepEqual(Object.keys(api.approvals.requests[0].body.inputs).sort(),['decision_id','revision','task_id'])},withService());
await scenario('logout forgets decisions and stops waiting',async(p,api)=>{
 await open(p,'Bygg CSV-export');await confirm(p);await heading(p,'Väntar på svar från Notion…').waitFor();await p.evaluate(()=>logout(true));const n=api.calls.length;await p.waitForTimeout(200);assert.ok(api.calls.length<=n+1);assert.equal(await p.evaluate(()=>state.decisions.size),0)},withService({respond:false}));
await scenario('whole flow at 320 px and 200 % text: no sideways scroll, targets at least 44 px',async p=>{
 const check=async label=>assert.deepEqual(await p.evaluate(()=>{const d=document.querySelector('#detail'),out=d.scrollWidth>d.clientWidth?['overflow']:[];for(const n of d.querySelectorAll('button,a,input')){const r=n.getBoundingClientRect();if(r.width&&(r.height<43.5||r.width<43.5))out.push(n.textContent)}return out}),[],label);
 for(const font of ['','32px']){await p.evaluate(f=>{document.documentElement.style.fontSize=f},font);await open(p,font?'Importera testdata':'Bygg CSV-export');await check('read');await b(p,'Godkänn uppdrag').click();await check('confirm');await p.getByLabel('Token för godkännanden').fill(OWNER);await b(p,'Bekräfta godkännande').click();await heading(p,'Godkänt i Notion').waitFor();await check('saved');await b(p,'Stäng').click()}},{...withService(),viewport:{width:320,height:568}});
await finish();
