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
function defaultDomains(name){return DEFAULT_DOMAINS[String(name).toLowerCase()]?.slice()||['unclassified']}
function normalizePrefs(x){if(!x||typeof x!=='object')return {};const out={};for(const [id,p] of Object.entries(x)){if(!/^\d+$/.test(id)||!p||typeof p!=='object')continue;out[id]={domains:[...new Set(Array.isArray(p.domains)?p.domains.filter(d=>DOMAIN_IDS.has(d)):[])],enabled:p.enabled!==false};if(!out[id].domains.length)out[id].domains=['unclassified']}return out}
function readPrefs(owner){try{return normalizePrefs(JSON.parse(localStorage.getItem(PREF_KEY+owner)||'{}'))}catch{return {}}}
function getPrefs(r){return readPrefs(state.owner)[String(r.id)]||{domains:defaultDomains(r.name),enabled:true}}
function persistPrefs(r,p){let all=readPrefs(state.owner);all[String(r.id)]=p;localStorage.setItem(PREF_KEY+state.owner,JSON.stringify(normalizePrefs(all)))}
let selectedDomain='all';
function domainRepos(id){return state.repos.filter(r=>id==='all'||getPrefs(r).domains.includes(id))}
function home(root){
  if(!state.connected){root.append(promptConnect());return}
  root.append(counts(),el('h2','section','Dina områden'));
  let cards=el('div','domain-grid');
  for(const [id,name,desc,mark] of DOMAIN_LIST){let rs=domainRepos(id),b=btn('',()=>{selectedDomain=id;go('domains')},'domain-card');b.append(add(el('div','row'),el('span','domain-mark',mark),el('span','tag',rs.length+' appar')),el('h3','',name),el('p','',desc));cards.append(b)}
  root.append(cards);
  let p=panel('Att följa upp');let failures=state.repos.filter(r=>status(r)[0]==='bad');for(let r of failures)p.append(row(r.name,'Senaste observerade workflow: '+status(r)[1],btn('Öppna',()=>inspect(r))));if(!failures.length)p.append(el('p','','Inga misslyckade senaste körningar bland verifierade resultat. Okänd status är inte godkänd.'));root.append(p);
}
function domains(root){
  if(!state.connected){root.append(promptConnect());return}
  const select=el('select');select.setAttribute('aria-label','Verksamhetsområde');for(const [id,name] of [['all','Alla appar'],...DOMAIN_LIST]){let o=el('option','',name);o.value=id;select.append(o)}select.value=selectedDomain;select.addEventListener('change',()=>{selectedDomain=select.value;render()});
  root.append(select);const domain=DOMAIN_LIST.find(d=>d[0]===selectedDomain);if(domain)root.append(panel(domain[1],el('p','',domain[2])));
  const rs=domainRepos(selectedDomain);let cards=el('div','cards');for(const r of rs){const pref=getPrefs(r),[cls,t]=status(r);let tags=el('div','tag-list');for(const id of pref.domains)tags.append(el('span','tag',DOMAIN_LIST.find(d=>d[0]===id)?.[1]||id));cards.append(add(el('article','repo'),add(el('div','row'),el('h3','',r.name),el('span','tag',pref.enabled?'Aktiv i översikten':'Pausad')),tags,el('p','',r.description||'Ingen beskrivning'),el('span',cls,t),add(el('div','buttons'),btn('Öppna',()=>inspect(r),'primary'),btn('Konfigurera',()=>registryDialog(r)),btn('Drift',()=>operationDialog(r)))))}if(!rs.length)cards.append(el('p','empty','Inga registrerade GitHub-appar i detta område.'));root.append(cards,el('p','section','Kategorier och pausning är lokala inställningar för översikten. Pausning stoppar inte schemalagda GitHub-jobb.'))
}
function registryDialog(r){
  const d=$('#detail'),body=$('#detailbody'),pref=getPrefs(r);state.detail++;$('#detailtitle').textContent='Konfigurera '+r.name;body.replaceChildren();let form=el('form'),checks=[];
  for(const [id,name] of DOMAIN_LIST){let c=el('input');c.type='checkbox';c.checked=pref.domains.includes(id);checks.push([id,c]);form.append(add(el('label','check'),c,el('span','',name)))}
  let enabled=el('input');enabled.type='checkbox';enabled.checked=pref.enabled;let submit=el('button','primary','Spara inställningar');submit.type='submit';let msg=el('p');form.append(add(el('label','check'),enabled,el('span','','Aktiv i driftöversikten')),submit,msg);
  form.addEventListener('submit',e=>{e.preventDefault();try{persistPrefs(r,{domains:checks.filter(x=>x[1].checked).map(x=>x[0]),enabled:enabled.checked});d.close();render();notice('Appregistret uppdaterat på denna enhet.')}catch{msg.textContent='Kunde inte spara lokala inställningar.'}});
  body.append(panel('Verksamhetsområden',el('p','','En app kan ingå i flera områden. Endast repository-ID, kategorier och aktiv/pausad-status sparas lokalt.'),form));if(!d.open)d.showModal();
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
 let f=panel('Workflows');if(flows.ok){for(const w of flows.data.workflows||[]){const controls=el('div','buttons');controls.append(link('GitHub ↗',w.html_url));if(approvedJob(r,w)&&getPrefs(r).enabled){let b=btn('Kör nu',async()=>{if(!confirm('Starta CTI-insamling i GitHub Actions? Eventuella konfigurerade externa tjänster kan medföra kostnad.'))return;b.disabled=true;try{await gh(base+'/actions/workflows/'+encodeURIComponent(w.id)+'/dispatches',{ref:r.default_branch},gen);notice('GitHub har accepterat körningsbegäran. Öppna driftvyn igen för aktuell status.');if(d.open)d.close()}catch(e){b.disabled=false;body.append(el('p','warn',e.message+' – kontrollera Actions: write.'))}},'primary');controls.append(b)}f.append(row(w.name,w.state,controls))}if(!flows.data.workflows?.length)f.append(el('p','','Inga workflows hittades.'));if(flows.data.total_count>100)f.append(el('p','warn','Visar första 100 workflows.'))}else f.append(el('p','warn',flows.error));body.append(f);
 let p=panel('Senaste körningar');if(runs.ok){for(const run of runs.data.workflow_runs||[])p.append(row(run.name||'Workflow',(run.head_branch||'–')+' · '+status({ci:{ok:true,data:run}})[1],link('Visa ↗',run.html_url)));if(!runs.data.workflow_runs?.length)p.append(el('p','','Inga körningar hittades.'))}else p.append(el('p','warn',runs.error));body.append(p);
 if(r.private&&r.name.toLowerCase()==='cti')body.append(panel('CTI-resultat',el('p','','Läs senaste strukturerade rapport från det privata CTI-repositoryt. Kräver Contents: read.'),btn('Hämta rapport',()=>loadCtiReport(r,gen,id,body))));
}
async function loadCtiReport(r,gen,id,body){
 const result=await attempt(async()=>{let x=(await gh(ep(state.owner,r.name)+'/contents/reports/latest.json?ref=cti-results',undefined,gen)).data;if(x.encoding!=='base64'||x.size>500000)throw Error('Rapporten har oväntat format');return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(x.content.replace(/\s/g,'')),c=>c.charCodeAt(0))))});
 if(gen!==state.generation||id!==state.detail||!$('#detail').open)return;
 if(!result.ok){body.append(panel('Rapport inte tillgänglig',el('p','warn',result.error+' – kör CTI först och kontrollera Contents: read.')));return}
 let x=result.data;if(x.schema!=='cti.report.v1'||!Array.isArray(x.items)){body.append(panel('Rapportformat stöds inte'));return}
 let p=panel('Senaste CTI-rapport',el('p','',String(x.generated_at||'Okänt datum')),metric('Observationer',x.items.length),el('p','',String(x.summary||'Ingen sammanfattning')));
 for(const item of x.items.slice(0,40)){let a=el('a','','Källa ↗');try{let u=new URL(item.url);if(u.protocol==='https:'){a.href=u.href;a.target='_blank';a.rel='noopener noreferrer'}}catch{}p.append(row(String(item.title||item.id),String(item.description||'').slice(0,300),a))}body.append(p);
}
function integrations(root){
 root.append(panel('Notion & AI',el('p','','Separat datalager per område. Inga Notion- eller OpenAI-nycklar ska anges i denna publika webbapp.'),el('p','','CTI är första integrationsprofilen. Notion-synk och AI-analys kräver konfigurerade GitHub Secrets i det privata CTI-projektet.'),link('Notion ↗','https://github.com/'+(state.owner||'pilotens')+'/CTI')));
 root.append(panel('Analysområden',...DOMAIN_LIST.filter(d=>d[0]!=='unclassified').map(d=>row(d[1],'Separat profil · inga automatiska dataöverföringar',el('span','tag','Konfiguration krävs')))));
}
