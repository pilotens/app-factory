'use strict';
// Domain taxonomy and local, non-content preferences. All API results stay in memory.
const DOMAIN_LIST=[
 ['cyber','Cyber Intelligence','Hotbild, sårbarheter och underrättelser','CY'],
 ['products','Product Studio','Produkter, roadmap och kommersiell utveckling','PS'],
 ['development','App Factory','Kod, kvalitet, CI och utvecklingsuppdrag','AF'],
 ['health','Hälsa & träning','Träningsappar och mätverktyg','HT'],
 ['finance','Ekonomi','Budget, portföljer och analys','EK'],
 ['career','Karriär','Uppdrag, kompetenser och certifieringar','KA'],
 ['games','Game Studio','Spelprojekt och prototyper','GS'],
 ['research','Research Lab','Experiment och teknikspaning','RL'],
 ['unclassified','Oklassificerat','Projekt som ännu inte har kategoriserats','–']
];
const DOMAIN_IDS=new Set(DOMAIN_LIST.map(d=>d[0]));
const DEFAULT_DOMAINS={cti:['cyber'],traceless:['cyber','products'],custombuild:['products'],training:['health'],scanit:['health'],'app-factory':['development']};
const PREF_KEY='app-factory:registry-v2:';
function defaultDomains(name){const key=String(name).toLowerCase();return Object.hasOwn(DEFAULT_DOMAINS,key)?DEFAULT_DOMAINS[key].slice():['unclassified']}
function safeLaunch(value){try{const u=new URL(String(value));if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.href.length>500)return '';return u.href}catch{return ''}}
function launchLink(url){const a=el('a','launch-link','Starta app ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a}
function normalizePrefs(x){if(!x||typeof x!=='object')return {};const out={};for(const [id,p] of Object.entries(x)){if(!/^\d+$/.test(id)||!p||typeof p!=='object')continue;out[id]={domains:[...new Set(Array.isArray(p.domains)?p.domains.filter(d=>DOMAIN_IDS.has(d)):[])],enabled:p.enabled!==false};if(!out[id].domains.length)out[id].domains=['unclassified'];if(p.favorite===true)out[id].favorite=true;const launch=safeLaunch(p.launch);if(launch)out[id].launch=launch}return out}
function readPrefs(owner){try{return normalizePrefs(JSON.parse(localStorage.getItem(PREF_KEY+owner)||'{}'))}catch{return {}}}
function getPrefs(r){return readPrefs(state.owner)[String(r.id)]||{domains:defaultDomains(r.name),enabled:true}}
function persistPrefs(r,p){let all=readPrefs(state.owner);all[String(r.id)]=p;localStorage.setItem(PREF_KEY+state.owner,JSON.stringify(normalizePrefs(all)))}
let selectedDomain='all';
function domainRepos(id){return state.repos.filter(r=>id==='all'||getPrefs(r).domains.includes(id))}
function domainStats(rs){const active=rs.filter(r=>getPrefs(r).enabled);return {active:active.length,failed:active.filter(r=>status(r)[0]==='bad').length,unknown:active.filter(r=>status(r)[0]==='muted').length,running:active.filter(r=>status(r)[0]==='warn').length}}
function home(root){
  if(!state.connected){root.append(promptConnect());return}
  const totals=domainStats(state.repos);root.append(add(el('div','metrics'),metric('Aktiva appar',totals.active),metric('Att följa upp',totals.failed,'bad'),metric('Pågående',totals.running,'warn'),metric('Okänd driftstatus',totals.unknown)));
  const favorites=state.repos.filter(r=>getPrefs(r).favorite&&getPrefs(r).enabled);
  if(favorites.length){let p=panel('Favoriter');for(const r of favorites){let pref=getPrefs(r);p.append(row(r.name,status(r)[1],pref.launch?launchLink(pref.launch):btn('Öppna',()=>inspect(r))))}root.append(p)}
  const cti=state.repos.find(r=>r.private&&r.name.toLowerCase()==='cti'&&getPrefs(r).enabled);
  if(cti)root.append(panel('Senaste underrättelser',el('p','','Hämta den senaste privata CTI-rapporten med aktuell käll- och integrationsstatus.'),btn('Visa rapport',()=>reportDialog(cti),'primary')));
  root.append(el('h2','section','Dina områden'));
  let cards=el('div','domain-grid');
  for(const [id,name,desc,mark] of DOMAIN_LIST){let rs=domainRepos(id),b=btn('',()=>{selectedDomain=id;go('domains')},'domain-card');b.append(add(el('div','row'),el('span','domain-mark',mark),el('span','tag',rs.length+' appar')),el('h3','',name),el('p','',desc),el('small',domainStats(rs).failed?'bad':'muted',domainStats(rs).active+' aktiva · '+domainStats(rs).failed+' avvikelse(r)'));cards.append(b)}
  root.append(cards);
  let p=panel('Att följa upp');let failures=state.repos.filter(r=>status(r)[0]==='bad');for(let r of failures)p.append(row(r.name,'Senaste observerade workflow: '+status(r)[1],btn('Öppna',()=>inspect(r))));if(!failures.length)p.append(el('p','','Inga misslyckade senaste körningar bland verifierade resultat. Okänd status är inte godkänd.'));root.append(p);
}
function domains(root){
  if(!state.connected){root.append(promptConnect());return}
  const select=el('select');select.setAttribute('aria-label','Verksamhetsområde');for(const [id,name] of [['all','Alla appar'],...DOMAIN_LIST]){let o=el('option','',name);o.value=id;select.append(o)}select.value=selectedDomain;select.addEventListener('change',()=>{selectedDomain=select.value;render()});
  root.append(select);const domain=DOMAIN_LIST.find(d=>d[0]===selectedDomain);if(domain)root.append(panel(domain[1],el('p','',domain[2])));
  const rs=domainRepos(selectedDomain).slice().sort((a,b)=>Number(!!getPrefs(b).favorite)-Number(!!getPrefs(a).favorite)||a.name.localeCompare(b.name));let cards=el('div','cards');for(const r of rs){const pref=getPrefs(r),[cls,t]=status(r);let tags=el('div','tag-list');for(const id of pref.domains)tags.append(el('span','tag',DOMAIN_LIST.find(d=>d[0]===id)?.[1]||id));cards.append(add(el('article','repo'),add(el('div','row'),el('h3','',r.name),el('span','tag',pref.enabled?'Aktiv i översikten':'Pausad')),tags,el('p','',r.description||'Ingen beskrivning'),el('span',cls,t),add(el('div','buttons'),...(pref.launch?[launchLink(pref.launch)]:[]),btn('Detaljer',()=>inspect(r),'primary'),btn('Konfigurera',()=>registryDialog(r)),btn('Drift',()=>operationDialog(r)))))}if(!rs.length)cards.append(el('p','empty','Inga registrerade GitHub-appar i detta område.'));root.append(cards,el('p','section','Kategorier och pausning är lokala inställningar för översikten. Pausning stoppar inte schemalagda GitHub-jobb.'))
}
function registryDialog(r){
  const d=$('#detail'),body=$('#detailbody'),pref=getPrefs(r);state.detail++;$('#detailtitle').textContent='Konfigurera '+r.name;body.replaceChildren();let form=el('form'),checks=[];
  for(const [id,name] of DOMAIN_LIST){let c=el('input');c.type='checkbox';c.checked=pref.domains.includes(id);checks.push([id,c]);form.append(add(el('label','check'),c,el('span','',name)))}
  let favorite=el('input');favorite.type='checkbox';favorite.checked=!!pref.favorite;let launch=el('input');launch.type='url';launch.placeholder='https://…';launch.value=pref.launch||'';launch.autocomplete='off';launch.setAttribute('aria-label','Appens adress');let enabled=el('input');enabled.type='checkbox';enabled.checked=pref.enabled;let submit=el('button','primary','Spara inställningar');submit.type='submit';let msg=el('p');form.append(add(el('label','check'),enabled,el('span','','Aktiv i driftöversikten')),add(el('label','check'),favorite,el('span','','Favorit på startsidan')),add(el('label'),el('span','','Appens HTTPS-adress (valfri)'),launch),el('p','','Ange en vanlig appadress utan nycklar, query-parametrar eller annan känslig information.'),submit,msg);
  form.addEventListener('submit',e=>{e.preventDefault();try{if(launch.value.trim()&&!safeLaunch(launch.value.trim())){msg.textContent='Ange en HTTPS-adress utan lösenord, parametrar eller fragment.';return}persistPrefs(r,{domains:checks.filter(x=>x[1].checked).map(x=>x[0]),enabled:enabled.checked,favorite:favorite.checked,launch:launch.value.trim()});d.close();render();notice('Appregistret uppdaterat på denna enhet.')}catch{msg.textContent='Kunde inte spara lokala inställningar.'}});
  body.append(panel('Verksamhetsområden',el('p','','En app kan ingå i flera områden. Repository-ID, kategorier, favoriter, appadress och aktiv/pausad-status sparas lokalt.'),form));if(!d.open)d.showModal();
}
function operations(root){
 if(!state.connected){root.append(promptConnect());return}
 root.append(panel('Drift & automation',el('p','','Övervaka riktiga GitHub-körningar. Manuella körningar kräver ett särskilt godkänt workflow och Actions: write. Inga jobb startas automatiskt av denna app.')));
 let p=panel('Aktiva appar');for(const r of state.repos.filter(r=>getPrefs(r).enabled)){let [c,t]=status(r);p.append(row(r.name,t,btn('Drift',()=>operationDialog(r))))}root.append(p);
 root.append(panel('Utvecklingsverktyg',add(el('div','buttons'),btn('CI-status',()=>go('pipeline')),btn('Säkerhet',()=>go('security')),btn('Uppdrag',()=>go('issues')))))
}
function approvedJob(r,w){return !r.archived&&r.private===true&&String(r.name).toLowerCase()==='cti'&&w.path==='.github/workflows/cti-collect.yml'&&w.state==='active'}
async function operationDialog(r){
 const d=$('#detail'),body=$('#detailbody'),gen=state.generation,id=++state.detail,base=ep(state.owner,r.name);$('#detailtitle').textContent='Drift · '+r.name;body.replaceChildren(panel('GitHub Actions',link('Öppna Actions ↗',r.html_url+'/actions'),el('p','','Hämtar workflows och körningar…')));if(!d.open)d.showModal();
 const [flows,runs]=await Promise.all([attempt(async()=>(await gh(base+'/actions/workflows?per_page=100',undefined,gen)).data),attempt(async()=>(await gh(base+'/actions/runs?per_page=20',undefined,gen)).data)]);
 if(gen!==state.generation||id!==state.detail||!d.open)return;body.replaceChildren();
 let f=panel('Workflows');if(flows.ok){for(const w of flows.data.workflows||[]){const controls=el('div','buttons');controls.append(link('GitHub ↗',w.html_url));if(approvedJob(r,w)&&getPrefs(r).enabled){let b=btn('Kör CTI nu',async()=>{if(!confirm('Starta offentlig CTI-insamling? Inga Notion- eller OpenAI-anrop görs i denna körning.'))return;b.disabled=true;try{await gh(base+'/actions/workflows/'+encodeURIComponent(w.id)+'/dispatches',{ref:r.default_branch,inputs:{mode:'public'}},gen);notice('GitHub har accepterat körningsbegäran. Öppna driftvyn igen för aktuell status.');if(d.open)d.close()}catch(e){b.disabled=false;body.append(el('p','warn',e.message+' – kontrollera Actions: write.'))}},'primary');controls.append(b)}f.append(row(w.name,w.state,controls))}if(!flows.data.workflows?.length)f.append(el('p','','Inga workflows hittades.'));if(flows.data.total_count>100)f.append(el('p','warn','Visar första 100 workflows.'))}else f.append(el('p','warn',flows.error));body.append(f);
 let p=panel('Senaste körningar');if(runs.ok){for(const run of runs.data.workflow_runs||[])p.append(row(run.name||'Workflow',(run.head_branch||'–')+' · '+status({ci:{ok:true,data:run}})[1],link('Visa ↗',run.html_url)));if(!runs.data.workflow_runs?.length)p.append(el('p','','Inga körningar hittades.'))}else p.append(el('p','warn',runs.error));body.append(p);
 if(r.private&&r.name.toLowerCase()==='cti')body.append(panel('CTI-resultat',el('p','','Läs senaste strukturerade rapport från det privata CTI-repositoryt. Kräver Contents: read.'),btn('Hämta rapport',()=>loadCtiReport(r,gen,id,body))));
}
async function reportDialog(r){const d=$('#detail'),body=$('#detailbody'),gen=state.generation,id=++state.detail;$('#detailtitle').textContent='CTI · Underrättelser';body.replaceChildren(el('p','','Hämtar rapport…'));if(!d.open)d.showModal();await loadCtiReport(r,gen,id,body,true)}
function notionReportLink(value,label){
 try{const u=new URL(String(value));if(u.protocol!=='https:'||u.hostname!=='app.notion.com'||u.username||u.password||u.port||u.search||u.hash||!/^\/p\/[a-f0-9]{32}$/i.test(u.pathname))return null;let a=el('a','launch-link',label+' ↗');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return a}catch{return null}
}
function validCtiReport(x){return !!x&&x.schema==='cti.report.v1'&&Array.isArray(x.items)&&x.items.length<=1000&&x.items.every(i=>i&&typeof i==='object')&&typeof x.generated_at==='string'&&Number.isFinite(Date.parse(x.generated_at))}
async function readCtiReport(r,gen,manual){
 let path=manual?'/contents/reports/chatgpt-latest.json?ref=main':'/contents/reports/latest.json?ref=cti-results';
 let x=(await gh(ep(state.owner,r.name)+path,undefined,gen)).data;if(x.encoding!=='base64'||x.size>500000)throw Error('Rapporten har oväntat format');let v=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(x.content.replace(/\s/g,'')),c=>c.charCodeAt(0))));if(!validCtiReport(v))throw Error('Rapportformat stöds inte');return v
}
async function loadCtiReport(r,gen,id,body,replace=false){
 if(!r.private||r.name.toLowerCase()!=='cti')return;
 const [manual,worker]=await Promise.all([attempt(()=>readCtiReport(r,gen,true)),attempt(()=>readCtiReport(r,gen,false))]);
 if(gen!==state.generation||id!==state.detail||!$('#detail').open)return;
 if(replace)body.replaceChildren();
 const hub=manual.ok?manual.data.links||{}:{};
 const links=el('div','buttons');for(const [k,l] of [['notion_hub','Notion-nav'],['notion_feed','CTI-databas'],['notion_analysis','AI-analys']]){let a=notionReportLink(hub[k],l);if(a)links.append(a)}if(links.childElementCount)body.append(panel('Notion',el('p','','Privata länkar hämtas autentiserat från CTI. Notion kräver egen inloggning.'),links));
 const candidates=[{result:manual,label:'ChatGPT · manuell import'},{result:worker,label:'GitHub · automatisk rapport'}];
 if(!manual.ok&&!worker.ok){body.append(panel('Rapport inte tillgänglig',el('p','warn','Manuell rapport: '+manual.error+' · GitHub-rapport: '+worker.error+' · kontrollera Contents: read.')));return}
 for(const {result,label} of candidates){if(!result.ok){body.append(panel(label,el('p','muted','Ingen läsbar rapport: '+result.error)));continue}
 let x=result.data;let p=panel(label,el('p','',x.generated_at),el('p','',x.mode==='public_collection'?'Grundinsamling · externa API:er avstängda':x.mode==='enriched_collection'?'Berikad körning':x.mode==='chatgpt_manual_import'?'Manuell ChatGPT-import':'Körningsläge ej angivet'),add(el('div','metrics'),metric('Visade poster',x.items.length),metric('Totalt',Number.isFinite(x.total)?x.total:x.items.length),metric('Känd ransomware',x.items.filter(i=>i.ransomware===true).length)),el('p','',String(x.summary||'Ingen sammanfattning')));
 const stats=x.integrations&&typeof x.integrations==='object'?x.integrations:{};for(const [key,value] of Object.entries(stats)){if(typeof value==='string'||typeof value==='boolean')p.append(row(key,'Rapportens integrationsstatus',el('span','tag',String(value))))}
 if(x.vendor_counts&&typeof x.vendor_counts==='object'){let bars=el('div','report-bars');const entries=Object.entries(x.vendor_counts).filter(([k,v])=>Number.isFinite(v)&&v>0).sort((a,b)=>b[1]-a[1]).slice(0,8);for(const [vendor,count] of entries){let meter=el('meter');meter.min=0;meter.max=Math.max(...entries.map(e=>e[1]));meter.value=count;meter.setAttribute('aria-label',vendor);bars.append(row(vendor,String(count),meter))}p.append(bars)}
 p.append(el('p','','KEV-tillägg är inte incidentdatum. Kontrollera rapportdatum och egen exponering.'));
 const details=el('details');details.append(el('summary','','Visa samtliga '+x.items.length+' observationer'));
 for(const item of x.items.slice(0,100)){let a=el('a','','Källa ↗');try{let u=new URL(item.url);if(u.protocol==='https:'&&u.hostname==='nvd.nist.gov'){a.href=u.href;a.target='_blank';a.rel='noopener noreferrer'}}catch{}details.append(row(String(item.title||item.id),String(item.description||'').slice(0,300),a))}p.append(details);body.append(p);
 }
}
// Provider checks are read-only jobs in the existing private CTI repository.
const CHECK_WORKFLOW='cti-integration-check.yml';
function eligibleIntegrationRepo(r){return r&&r.private===true&&!r.archived&&String(r.name).toLowerCase()==='cti'&&r.default_branch==='main'}
function providerCheckLabel(job){if(!job)return ['muted','Ej verifierad'];if(job.status!=='completed')return ['warn','Pågår'];if(job.conclusion==='success')return ['good','Läsåtkomst verifierad'];if(job.conclusion==='skipped'||job.conclusion==='cancelled')return ['muted','Ej slutförd'];return ['warn','Kontrollera konfiguration']}
async function integrationDialog(r){
 if(!eligibleIntegrationRepo(r)||!state.connected)return;
 const d=$('#detail'),body=$('#detailbody'),gen=state.generation,id=++state.detail,base=ep(state.owner,r.name);
 $('#detailtitle').textContent='CTI · Anslutningskontroll';body.replaceChildren(el('p','','Hämtar senaste kontroll…'));if(!d.open)d.showModal();
 const result=await attempt(async()=>{let x=(await gh(base+'/actions/workflows/'+CHECK_WORKFLOW+'/runs?branch=main&per_page=1',undefined,gen)).data;let run=x.workflow_runs?.[0]||null;if(!run)return {run:null,jobs:[]};let jobs=(await gh(base+'/actions/runs/'+encodeURIComponent(run.id)+'/jobs?per_page=50',undefined,gen)).data.jobs||[];return {run,jobs}});
 if(gen!==state.generation||id!==state.detail||!d.open)return;
 body.replaceChildren();
 let p=panel('Anslutningsstatus',el('p','','Kontrollen verifierar läsbehörighet och rätt Notion-schema respektive åtkomst till vald OpenAI-modell. Den skriver inte till Notion och genererar ingen AI-text.'));
 if(result.ok){const {run,jobs}=result.data;for(const [name,label] of [['Notion read access and schema','Notion'],['OpenAI model access','OpenAI']]){const job=jobs.find(j=>j.name===name);const [cls,txt]=providerCheckLabel(job);p.append(row(label,txt,el('span',cls,job?.conclusion||job?.status||'–')))}if(run){p.append(el('p','','Senaste kontroll: '+new Date(run.created_at).toLocaleString('sv-SE')),link('Körningslogg och felorsak ↗',run.html_url))}else p.append(el('p','','Ingen anslutningskontroll har körts ännu.'))}else p.append(el('p','warn',result.error+' · kontrollera Actions: read eller om workflow har publicerats.'));
 const b=btn('Testa anslutningar',async()=>{if(!confirm('Starta en läsande kontroll av konfigurerade Notion- och OpenAI-anslutningar i privata CTI?'))return;b.disabled=true;try{await gh(base+'/actions/workflows/'+CHECK_WORKFLOW+'/dispatches',{ref:'main'},gen);if(gen!==state.generation||id!==state.detail||!d.open)return;body.append(panel('Begäran skickad',el('p','','GitHub accepterade kontrollen. Tryck Uppdatera status för att se resultatet.')))}catch(e){if(gen===state.generation&&id===state.detail&&d.open)body.append(el('p','warn',e.message+' · Actions: write krävs för att starta kontrollen.'))}finally{b.disabled=false}},'primary');
 p.append(add(el('div','buttons'),b,btn('Uppdatera status',()=>integrationDialog(r))));body.append(p);
 body.append(panel('Konfigurera i privata CTI',el('p','','Anslutning i ChatGPT och GitHubs serverbaserade körningar har separata behörigheter. Ange inga nycklar här.'),row('Notion','Secret NOTION_TOKEN · Variable NOTION_DATA_SOURCE_ID'),row('OpenAI','Secret OPENAI_API_KEY · Variable OPENAI_MODEL'),row('Grundinsamling','Offentliga källor och privat rapportlagring utan externa nycklar.'),row('Extern berikning','CTI_ENABLED=true först efter credential-sanering, därefter separat CTI_NOTION_ENABLED eller CTI_OPENAI_ENABLED.'),add(el('div','buttons'),link('Secrets ↗',r.html_url+'/settings/secrets/actions'),link('Variables ↗',r.html_url+'/settings/variables/actions'),link('Säkerhetsärende ↗',r.html_url+'/issues/2'),link('Guide ↗',r.html_url+'/blob/main/CTI-OPERATIONS.md'))));
}
function integrations(root){
 root.append(panel('Data & AI',el('p','','Varje område har egna dataflöden. Inga Notion- eller OpenAI-nycklar ska anges i denna publika webbapp.')));
 if(!state.connected){root.append(promptConnect());return}
 const cti=state.repos.find(eligibleIntegrationRepo);
 if(cti){root.append(panel('Cyber Intelligence · CTI',el('p','','Öppna verifierad ChatGPT-import, privat GitHub-rapport och Notion-länkar. Anslutningskontroll för automatisk drift hanteras separat.'),add(el('div','buttons'),btn('Anslutningskontroll',()=>integrationDialog(cti),'primary'),btn('Visa rapport',()=>reportDialog(cti)),btn('Drift',()=>operationDialog(cti)))))}
 root.append(panel('Övriga integrationsprofiler',...DOMAIN_LIST.filter(d=>d[0]!=='unclassified'&&d[0]!=='cyber').map(d=>row(d[1],domainRepos(d[0]).length+' registrerade appar · inga automatiska dataöverföringar',el('span','tag','Ej ansluten')))));
}
