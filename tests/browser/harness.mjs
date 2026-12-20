// Shared helpers for browser tests. Synthetic data and a mocked GitHub API only; nothing leaves the machine.
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
export const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const root=path.resolve(import.meta.dirname,process.env.APP_ROOT||'../..');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json'};
// `files` replaces or edits served files for one test, e.g. {'sso.json':'{...}','index.html':t=>t.replace(...)}.
export async function serve(files={}){
 const server=http.createServer((req,res)=>{const name=new URL(req.url,'http://x').pathname.replace(/^\/$/,'/index.html').slice(1);
  if(!/^[\w.-]+$/.test(name)||!fs.existsSync(path.join(root,name))&&!(name in files)){res.writeHead(404);return res.end()}
  const f=files[name],raw=typeof f==='string'?f:fs.existsSync(path.join(root,name))?fs.readFileSync(path.join(root,name)):'';
  res.writeHead(200,{'content-type':types[path.extname(name)]||'application/octet-stream','cache-control':'no-store'});res.end(typeof f==='function'?f(String(raw)):raw)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 return {url:'http://127.0.0.1:'+server.address().port+'/',close:()=>server.close()};
}
export const day=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10);
const b64=x=>{const t=JSON.stringify(x);return {encoding:'base64',size:t.length,content:Buffer.from(t).toString('base64')}};
const repo=(id,name,extra={})=>({id,name,private:true,archived:false,default_branch:'main',size:10,description:'Syntetiskt testprojekt',owner:{login:'example'},pushed_at:new Date(Date.now()-36e5).toISOString(),html_url:'https://github.com/example/'+name,...extra});
const page='https://app.notion.com/p/'+'a'.repeat(32);
export const report=(kind,period)=>({kind,period,title:(kind==='monthly'?'Månadsrapport ':kind==='radar'?'Produktradar ':'Daglig CTI-rapport ')+period,summary:'Syntetisk sammanfattning. Två sårbarheter i exempelprodukten bör prioriteras och en källa saknar data.',url:page,limitations:'Endast testdata.',metrics:[{label:'IOC-kandidater',value:12},{label:'ATT&CK-referenser',value:7},{label:'Extraherade dokument',value:'40/50'},{label:'Källor OK',value:'16/23'}],bars:[{label:'Dokument',entries:[['Extraherade',40],['Ej extraherade',10]],caption:'Testdata'}],findings:[{title:'Uppdatera exempelprodukten',assessment:'Kontrollera berörda versioner.',confidence:'Medel'}],...(kind==='daily'?{source_generated_at:period+'T20:00:00Z'}:{})});
// Synthetic versions and approval details. `rev` stands in for the SHA-256 that identifies a task's content.
export const rev=c=>c.repeat(64);
export const approval=(over={})=>({approved:false,revision:rev('a'),scope:'Bygg en export av testdata till CSV.\nIngår inte: ändringar i databasen.',result:'En draft PR med tester och en exempelfil.',consequences:'Ingen kostnad. Ny kod i ett testrepo.',depends:[],...over});
const done=approval({approved:true,approved_revision:rev('a')});
export const overview=()=>({schema:'appfactory.ceo.v1',generated_at:new Date(Date.now()-36e5).toISOString(),
 projects:[{name:'CTI',domains:['Cyber'],state:'Operational',github:'https://github.com/example/CTI',notion:page},{name:'demo-app',domains:['Products'],state:'Registered',github:'https://github.com/example/demo-app',notion:page}],
 tasks:[{id:'T-001',title:'Godkänn testrapporten',status:'Granskning',owner:'Ägare',priority:'P0',url:page,approval:done},{id:'T-002',title:'Anslut testkällan',status:'Blockerad',owner:'Agent A',priority:'P1',url:page,approval:done},{id:'T-003',title:'Bygg testmodul',status:'Redo',owner:'Agent A',priority:'P1',url:page,approval:done},{id:'T-004',title:'Avslutad uppgift',status:'Klar',owner:'Agent A',priority:'P2',url:page},
  {id:'T-005',title:'Bygg CSV-export',status:'Backlog',owner:'Agent A',priority:'P1',url:page,approval:approval()},{id:'T-006',title:'Importera testdata',status:'Backlog',owner:'Agent A',priority:'P2',url:page,approval:approval({depends:[{id:'T-002',title:'Anslut testkällan',met:false}]})},{id:'T-007',title:'Pågående testuppdrag',status:'Pågår',owner:'Agent A',priority:'P2',url:page,approval:done}],
 agents:[{name:'Agent A',status:'Operational',heartbeat:new Date().toISOString(),next:'i morgon',blockers:'',notion:'Verified',github:'Not tested',url:page}],
 reports:[report('daily',day(1)),report('daily',day(3)),report('monthly',day(1).slice(0,7)),report('radar',day(1))],
 decisions:[{title:'Välj testleverantör',description:'Två alternativ är jämförda.',url:page}],sources:[{name:'Testkälla',status:'OK',url:page}]});
const run=(name,conclusion)=>({id:1,name:'CI',status:'completed',conclusion,head_branch:'main',updated_at:new Date(Date.now()-18e5).toISOString(),html_url:'https://github.com/example/'+name+'/actions/runs/1'});
// `api` is mutable so that a test can change behaviour between steps.
export function mockApi(over={}){return {status:200,offline:false,scopes:null,writes:[],calls:[],approvals:null,logins:{},delay:{},fail:{},repos:[repo(1,'CTI'),repo(2,'demo-app'),repo(3,'verktyg',{private:false}),repo(4,'nexus-ops')],overview:overview(),conclusions:{'demo-app':'failure'},collected:[day(0),day(1),day(2),day(3)],...over}}
export async function attach(context,api){
 await context.route('https://api.github.com/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname;api.calls.push(p);
  const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-expose-headers':'Link, X-OAuth-Scopes'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
  if(api.offline)return route.abort('internetdisconnected');
  for(const [k,ms] of Object.entries(api.delay))if(p.includes(k))await new Promise(r=>setTimeout(r,ms));
  const send=(status,body)=>route.fulfill({status,headers:{...cors,...(api.scopes===null?{}:{'X-OAuth-Scopes':api.scopes})},contentType:'application/json',body:JSON.stringify(body)}).catch(()=>{});
  const secret=(await req.headerValue('authorization'))?.replace('Bearer ',''),login=Object.hasOwn(api.logins,secret)?api.logins[secret]:'example';
  if(req.method()==='POST'&&p.endsWith('/actions/workflows/nexus-approve.yml/dispatches')&&api.approvals){const x=await api.approvals.dispatch(login,req.postDataJSON());return x==='lost'?route.abort('connectionreset'):route.fulfill({status:x,headers:cors})}
  if(req.method()!=='GET'){api.writes.push(p);return send(201,{number:1,html_url:'https://github.com/example/demo-app/issues/1'})}
  if(api.status!==200)return send(api.status,{});
  for(const [k,code] of Object.entries(api.fail))if(p.includes(k))return send(code,{});
  if(p==='/user')return login===null?send(401,{}):send(200,{login});
  if(p==='/user/repos')return send(200,api.repos);
  let m=/^\/repos\/example\/([^/]+)(\/.*)?$/.exec(p);if(!m)return send(404,{});
  const r=api.repos.find(x=>x.name===m[1]);if(!r)return send(404,{});const rest=m[2]||'';
  if(!rest)return send(200,r);
  if(rest==='/actions/runs')return send(200,{workflow_runs:[run(r.name,api.conclusions[r.name]||'success')]});
  if(rest==='/actions/workflows')return send(200,{total_count:1,workflows:[{id:9,name:'CTI collect',path:'.github/workflows/cti-collect.yml',state:'active',html_url:r.html_url+'/actions'}]});
  if(rest==='/actions/workflows/nexus-approve.yml')return api.approvals?send(200,{state:'active'}):send(404,{});
  const decision=/^\/contents\/dashboard\/decisions\/([\w-]+)\.json$/.exec(rest);if(decision){const x=api.approvals?.results.get(decision[1]);return x?send(200,b64(x)):send(404,{})}
  if(rest==='/contents/dashboard/overview.json')return api.overview?send(200,b64(api.overview)):send(404,{});
  if(rest==='/contents/reports/archive-index.json'){const latest=api.collected.slice().sort().at(-1);return latest?send(200,b64({schema:'cti.archive.v1',retention_policy:'calendar_month',days_in_month:31,latest_day:latest,daily:Object.fromEntries(api.collected.map(d=>[d,{generated_at:d+'T20:00:00Z',ioc_candidates:9,techniques:4,actors:2,history_documents:50,extracted:40,documents:50}])),monthly:{[latest.slice(0,7)]:{status:'in_progress'}}})):send(404,{})}
  if(/alerts|rulesets|issues/.test(rest))return send(200,[]);
  return send(404,{});
 });
}
// One mobile context per scenario; page errors and CSP violations fail it.
export async function scenarios(){
 const site=await serve(),browser=await chromium.launch();let passed=0;
 const scenario=async(name,fn,{api=mockApi(),signIn=true,init,...ctxOpt}={})=>{
  const errors=[],ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'sv-SE',timezoneId:'Europe/Stockholm',...ctxOpt});
  try{await attach(ctx,api);if(init)await ctx.addInitScript(init);const p=await ctx.newPage();p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>/Content Security|Refused/.test(m.text())&&errors.push(m.text()));p.on('dialog',d=>d.accept());await p.goto(site.url);await p.waitForFunction(()=>!state.restoring&&!state.busy);if(signIn)await login(p);await fn(p,api,ctx);assert.deepEqual(errors,[]);passed++;console.log('ok   '+name)}
  catch(e){process.exitCode=1;console.log('FAIL '+name+'\n     '+(e.stack||e))}finally{await ctx.close()}
 };
 return {site,scenario,finish:async()=>{await browser.close();site.close();console.log(passed+' passed')}}
}
export const profileDir=()=>fs.mkdtempSync(path.join(os.tmpdir(),'af-'));
export const TOKEN='synthetic_read_only_token_for_tests';
export async function login(page,{write=false,token=TOKEN}={}){
 const input=page.getByPlaceholder('Fine-grained GitHub token');
 if(!await input.isVisible())await page.evaluate(()=>go('settings'));
 await input.fill(token);if(write){const more=page.locator('summary',{hasText:'Fler inloggningsval'});if(await more.count())await more.click();await page.getByLabel(/Skrivläge/).check()}
 await page.getByRole('button',{name:/Anslut och synkronisera|^Logga in$/}).click();
 await page.waitForFunction(()=>!state.busy);
}
