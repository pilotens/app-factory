// Mobile-first flows in Chromium with synthetic data.
import assert from 'node:assert/strict';
import {chromium,serve,attach,mockApi,login,day,report} from './harness.mjs';
const site=await serve(),browser=await chromium.launch();let passed=0;
async function scenario(name,fn,{api=mockApi(),signIn=true,init,...ctxOpt}={}){
 const errors=[],ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'sv-SE',timezoneId:'Europe/Stockholm',...ctxOpt});
 try{await attach(ctx,api);if(init)await ctx.addInitScript(init);const p=await ctx.newPage();p.setDefaultTimeout(6000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>/Content Security|Refused/.test(m.text())&&errors.push(m.text()));p.on('dialog',d=>d.accept());await p.goto(site.url);await p.waitForFunction(()=>!state.restoring&&!state.busy);if(signIn)await login(p);await fn(p,api,ctx);assert.deepEqual(errors,[]);passed++;console.log('ok   '+name)}
 catch(e){process.exitCode=1;console.log('FAIL '+name+'\n     '+(e.stack||e))}finally{await ctx.close()}
}
const b=(p,name,exact=true)=>p.getByRole('button',{name,exact}),nav=(p,n)=>p.locator('nav').getByRole('button',{name:n}).click(),title=p=>p.locator('#heading').textContent();
const pickDay=(p,d)=>p.getByLabel('Datum',{exact:true}).evaluate((n,d)=>{n.value=d;n.dispatchEvent(new Event('change'))},d);
const ADDRESS='https://app.notion.com/p/'+'b'.repeat(32),withNotion=`localStorage.setItem('app-factory:cti-notion-url-v1','${ADDRESS}')`;

await scenario('home answers within the first screen: decision, queue, latest CTI',async p=>{
 for(const l of [p.getByText('Välj testleverantör'),b(p,'Öppna arbetskön'),b(p,'Öppna senaste CTI'),p.getByRole('heading',{name:'Senaste CTI'})]){const x=await l.first().boundingBox();assert.ok(x.y+x.height<844-70)}
 assert.equal(await p.locator('#content .primary').count(),1)});
await scenario('latest CTI opens with one tap; older/newer and back keep the place',async p=>{
 await p.evaluate(()=>scrollTo(0,150));const y=await p.evaluate(()=>scrollY);await b(p,'Öppna senaste CTI').click();assert.ok(await p.locator('#detail').evaluate(d=>d.open&&d.getBoundingClientRect().height>=innerHeight));
 await p.getByRole('button',{name:'Äldre'}).click();await p.getByRole('button',{name:'Nyare'}).click();await p.goBack();assert.ok(!await p.locator('#detail').evaluate(d=>d.open));assert.equal(await title(p),'Hem');assert.equal(await p.evaluate(()=>scrollY),y);
 await b(p,'Öppna senaste CTI').click();await b(p,'Stäng').click();await p.waitForTimeout(100);assert.equal(await title(p),'Hem');assert.ok(!await p.evaluate(()=>history.state.dialog))});
await scenario('queue from home and back; nav and back button agree',async p=>{
 await b(p,'Öppna arbetskön').click();assert.equal(await title(p),'Arbetskö');assert.ok(await p.getByText('Blockerad (1)').isVisible());assert.equal(await p.locator('nav [aria-current]').textContent(),'Drift');await p.goBack();assert.equal(await title(p),'Hem');
 await b(p,'Öppna arbetskön').click();await b(p,'Tillbaka').click();assert.equal(await title(p),'Drift')});
await scenario('find a failed run and return without losing position',async p=>{
 await nav(p,'Drift');await p.getByRole('button',{name:/^Körningar/}).click();assert.match(await p.locator('#content .nav-row').first().textContent(),/demo-app.*Misslyckad/);
 await p.locator('#content .nav-row').first().click();await p.getByText('Senaste körningar').waitFor();await p.goBack();assert.equal(await title(p),'Körningar');await p.goBack();assert.equal(await title(p),'Drift')});
await scenario('each date has one clear state; month works',async p=>{
 await nav(p,'Rapporter');const s=()=>p.locator('#content .state').first().textContent();
 assert.equal(await s(),'Analys klar');await pickDay(p,day(0));assert.equal(await s(),'Insamlat men ej analyserat');await pickDay(p,day(9));assert.equal(await s(),'Ingen rapport för valt datum');
 await b(p,'Nästa dag').click();assert.equal(await p.getByLabel('Datum',{exact:true}).inputValue(),day(8));await b(p,'Månad').click();assert.equal(await s(),'Analys klar');await b(p,'Läs rapporten').click();assert.match(await p.locator('#detailtitle').textContent(),/CTI/)});
await scenario('no access and offline are told apart from empty',async(p,api)=>{
 await nav(p,'Rapporter');assert.equal(await p.locator('#content .state').first().textContent(),'Saknar behörighet');await nav(p,'Drift');const t=await p.locator('#content').textContent();assert.match(t,/GitHubUppdaterad/);assert.match(t,/NEXUSSaknar behörighet/);
 await nav(p,'Hem');assert.doesNotMatch(await p.locator('#content').textContent(),/Inget väntar/)},{api:mockApi({fail:{'/contents/':403}})});
await scenario('offline after login keeps the data and says it is old',async(p,api)=>{
 api.offline=true;await p.evaluate(()=>refreshExecutive());assert.match(await p.locator('.age').textContent(),/Ny hämtning misslyckades: offline/);assert.ok(await p.getByText('Välj testleverantör').isVisible());assert.ok(await p.getByRole('heading',{name:'Senaste CTI'}).isVisible())});
await scenario('cold start offline never claims that something is empty',async(p,api)=>{
 api.offline=true;await p.reload();await p.waitForFunction(()=>!state.restoring&&!state.busy);assert.ok(await p.evaluate(()=>state.connected));
 for(const v of ['home','reports','queue','operations','apps']){const t=await p.evaluate(v=>(go(v),document.querySelector('#content').innerText),v);assert.doesNotMatch(t,/Ingen rapport för|Inget nytt|Inget väntar|Inga appar matchar|Token behöver/,v);assert.match(t,/Offline|kunde inte hämtas/,v)}
 api.offline=false;await p.evaluate(()=>dispatchEvent(new Event('online')));await p.waitForFunction(()=>state.updated&&!state.busy);await nav(p,'Hem');assert.ok(await p.getByText('Välj testleverantör').isVisible())});
await scenario('empty account',async p=>{for(const v of ['home','apps','reports','operations','queue','pipeline','security','issues','sources','settings'])await p.evaluate(v=>go(v),v);await nav(p,'Appar');assert.ok(await p.getByText('Inga appar matchar').isVisible())},{api:mockApi({repos:[],overview:null,collected:[]})});
await scenario('stale snapshot is marked',async p=>assert.match(await p.locator('.age').textContent(),/gamla/),{api:(()=>{const a=mockApi();a.overview.generated_at=new Date(Date.now()-3*864e5).toISOString();return a})()});
await scenario('calm state only when everything was read',async p=>assert.ok(await p.getByText('Inget väntar på dig').isVisible()),{api:(()=>{const a=mockApi({conclusions:{}});a.overview.decisions=[];a.overview.tasks=[];return a})()});
await scenario('reports and tasks appear before slow workflow calls',async(p,api)=>{
 await p.evaluate(()=>go('settings'));await p.getByPlaceholder('Fine-grained GitHub token').fill('synthetic');const t=Date.now();await b(p,'Logga in').click();await p.getByText('Välj testleverantör').waitFor();assert.ok(Date.now()-t<1200);assert.ok(await p.evaluate(()=>state.ciBusy));await p.waitForFunction(()=>!state.busy)},{signIn:false,api:mockApi({delay:{'/actions/runs':2500}})});
await scenario('background update keeps view, focus, scroll and open sections',async p=>{
 await nav(p,'Appar');await p.locator('summary',{hasText:'Fler val för verktyg'}).click();await p.evaluate(()=>scrollTo(0,200));const y=await p.evaluate(()=>scrollY);await p.evaluate(()=>refresh());
 assert.equal(await title(p),'Appar');assert.equal(await p.evaluate(()=>scrollY),y);assert.ok(await p.locator('details',{hasText:'Fler val för verktyg'}).evaluate(d=>d.open));assert.match(await p.evaluate(()=>document.activeElement.textContent),/Fler val för verktyg/)});
await scenario('typing is not interrupted by an update',async p=>{
 await nav(p,'Rapporter');await p.locator('summary',{hasText:'Förbered analys'}).click();await p.getByLabel('Skriv CTI-prompt').fill('Min fråga');await p.evaluate(()=>refresh());assert.equal(await p.evaluate(()=>document.activeElement.value),'Min fråga');await p.getByRole('button',{name:'Hotbild'}).click();assert.match(await p.getByLabel('Skriv CTI-prompt').inputValue(),/hotbilden/)});
await scenario('Notion opens without GitHub login, and is configured in one place',async p=>{
 const a=p.getByRole('link',{name:/Öppna senaste CTI/});assert.equal(await a.getAttribute('href'),ADDRESS);assert.equal(await a.getAttribute('target'),'_blank');
 for(const v of ['home','reports','operations','sources'])assert.equal((await p.evaluate(v=>(go(v),document.querySelectorAll('input[type=url]').length),v)),0,v);await p.evaluate(()=>go('settings'));assert.equal(await p.locator('input[type=url]').count(),1)},{signIn:false,init:withNotion});
await scenario('setup link stores the address and is removed from the URL',async p=>{await p.goto('about:blank');await p.goto(site.url+'#cti-notion='+'c'.repeat(32));assert.equal(await title(p),'Rapporter');assert.ok(!p.url().includes('#'));assert.equal(await p.getByRole('link',{name:/Alla rapporter i Notion/}).getAttribute('href'),'https://app.notion.com/p/'+'c'.repeat(32))},{signIn:false});
await scenario('guest mode: every view opens and offers login',async p=>{for(const v of ['home','apps','reports','operations','queue','pipeline','security','issues','sources']){await p.evaluate(v=>go(v),v);assert.ok(await b(p,'Logga in med GitHub').isVisible(),v)}},{signIn:false});
await scenario('favourites, launch address and hiding still work',async p=>{
 await nav(p,'Appar');await p.locator('summary',{hasText:'Fler val för demo-app'}).click();await p.locator('.app',{hasText:'demo-app'}).getByRole('button',{name:'Konfigurera'}).click();await p.getByLabel(/Favorit/).check();await p.getByLabel('Appens adress').fill('https://example.com/app/');await b(p,'Spara inställningar').click();
 await nav(p,'Hem');assert.equal(await p.getByRole('link',{name:/Starta app/}).getAttribute('href'),'https://example.com/app/');
 await nav(p,'Appar');const d=p.locator('details',{hasText:'Fler val för demo-app'});if(!await d.evaluate(x=>x.open))await d.locator('summary').click();await p.locator('.app',{hasText:'demo-app'}).getByRole('button',{name:'Konfigurera'}).click();await p.getByLabel(/Dölj från översikten/).check();await b(p,'Spara inställningar').click();await p.getByText(/dold från översikten/).waitFor();await nav(p,'Hem');assert.equal(await p.getByRole('link',{name:/Starta app/}).count(),0)});
await scenario('old preference format is respected',async p=>{await nav(p,'Appar');assert.ok(await p.getByText(/dold från översikten/).isVisible())},{init:`localStorage.setItem('app-factory:registry-v2:example','{"2":{"domains":["games"],"enabled":false}}')`});
await scenario('every previous entry point is reachable',async p=>{
 await nav(p,'Appar');for(const [app,btn,expect] of [['demo-app','Detaljer','Säkerhetskontroller'],['CTI','Detaljer','Säkerhetskontroller'],['CTI','Körningar','CTI-resultat']]){const d=p.locator('details',{hasText:'Fler val för '+app});const item=p.locator('.app').filter({has:p.getByRole('heading',{name:app,exact:true})});if(!await d.evaluate(x=>x.open))await d.locator('summary').click();await item.getByRole('button',{name:btn,exact:true}).first().click();await p.locator('#detail').getByText(expect).first().waitFor();await b(p,'Stäng').click()}
 await nav(p,'Drift');for(const n of ['Säkerhet','Utvecklingsuppdrag']){await p.getByRole('button',{name:new RegExp('^'+n)}).click();await p.locator('#content .nav-row',{hasText:'demo-app'}).click();await p.locator('#detail').getByText('Öppna ärenden och pull requests').waitFor();await b(p,'Stäng').click();await b(p,'Tillbaka').click()}
 await p.getByRole('button',{name:/^Datakällor/}).click();await p.getByRole('button',{name:/^Insamling och historik/}).click();await p.locator('#detail').getByText('Välj rapport').waitFor();await b(p,'Stäng').click();await p.getByRole('button',{name:/^Analys i ChatGPT/}).click();await p.getByLabel('Skriv CTI-prompt').waitFor()});
await scenario('write actions look different and need write mode',async(p,api)=>{
 await nav(p,'Drift');assert.equal(await p.locator('#content button.write').count(),0);await p.evaluate(()=>logout(false));await login(p,{write:true});await nav(p,'Drift');await p.locator('#content button.write').click();await p.locator('#detail button.write').click();await p.waitForFunction(()=>!document.querySelector('#detail').open);assert.equal(api.writes.length,1);assert.match(api.writes[0],/dispatches$/)});
await scenario('since last visit shows only newer things',async p=>{const t=await p.locator('section',{hasText:'Sedan i går'}).last().textContent();assert.match(t,/CTI-insamling/);assert.match(t,/nya körningar/)},{init:`if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('app-factory:last-visit-v1',String(Date.now()-864e5))}`});
await scenario('update banner for a newer published version',async(p)=>{await p.route('**/version.json*',r=>r.fulfill({json:{version:'99.0'}}));await p.evaluate(()=>checkAppVersion());assert.ok(await p.getByText('Ny appversion 99.0').isVisible())});
await scenario('nothing private is stored',async p=>{await p.evaluate(()=>rememberVisit());const s=await p.evaluate(()=>JSON.stringify(localStorage));assert.doesNotMatch(s,/testleverantör|Syntetisk|demo-app|synthetic/)});

// NEXUS-024: read times, analysis state and the decision view.
const pageN=n=>'https://app.notion.com/p/'+String(n).padStart(32,'0');
const tidyApi=()=>{const a=mockApi({conclusions:{}}),t=(id,status,owner,n)=>({id,title:'Uppgift '+id,status,owner,priority:'P0',url:pageN(n)});
 a.overview.agents=[{...a.overview.agents[0],name:'Claude'}];
 a.overview.tasks=[t('CTI-17-R1','Blockerad','Claude',1),t('CTI-17-R2','Redo','Claude',2),t('NEXUS-008','Blockerad','Claude',8),t('NEXUS-006','Granskning','Ägare',6)];
 a.overview.decisions=[{title:'Oberoende verifiering',description:'Granskad beslutstext.',url:pageN(8)},{title:'Publiceringsspärr',description:'Gäller R2.',url:pageN(2)}];
 a.overview.sources=[{name:'Granskningspaket 18 december',status:'Elva underlag',url:pageN(500)}];return a};
await scenario('home shows when the queue was compiled and read, and when CTI was collected',async p=>{
 const t=await p.locator('.age').first().textContent();assert.match(t,/Arbetskö sammanställd i dag .*, läst i dag/);assert.match(t,/Status bekräftas i Notion/);assert.match(t,/CTI-insamling i dag/);
 assert.match(await p.locator('section',{hasText:'Senaste CTI'}).textContent(),/Bygger på insamling/)});
await scenario('decision view: 008 once, replaced R1 only in history, review package via sources',async p=>{
 const home=await p.locator('#content').textContent();assert.equal((home.match(/NEXUS-008/g)||[]).length,1);assert.doesNotMatch(home,/CTI-17-R1/);assert.match(home,/Granskad beslutstext/);
 await b(p,'Öppna arbetskön').click();const q=p.locator('#content');assert.match(await q.textContent(),/Gäller NEXUS-008 · Blockerad · Claude/);assert.match(await q.textContent(),/Gäller CTI-17-R2 · Redo/);
 assert.ok(!await p.getByText('Uppgift CTI-17-R1').isVisible());await p.locator('summary',{hasText:'Historik, ersatta revisioner (1)'}).click();assert.ok(await p.getByText(/CTI-17-R1, ersatt av CTI-17-R2\. Ingen åtgärd\./).isVisible());
 await p.locator('summary',{hasText:'Underlag och granskningspaket (1)'}).click();assert.equal(await p.getByRole('link',{name:'Öppna Granskningspaket 18 december i ny flik'}).getAttribute('href'),pageN(500))},{api:tidyApi()});
await scenario('an older collection analysed is named, newer data shown separately',async(p,api)=>{
 await nav(p,'Rapporter');await pickDay(p,day(1));assert.equal(await p.locator('#content .state').first().textContent(),'Äldre insamling analyserad, nyare data finns');assert.match(await p.locator('#content').textContent(),/Bygger på insamling .* senaste insamling/)},
 {api:(()=>{const a=mockApi();a.overview.reports[0].source_generated_at=day(1)+'T08:00:00Z';return a})()});
await scenario('overview unreadable, collection readable: analysis state stays unknown everywhere',async p=>{
 const home=await p.locator('#content').textContent();assert.match(home,/analysläge okänt/);assert.doesNotMatch(home,/ej analyserat/);
 await nav(p,'Rapporter');assert.equal(await p.locator('#content .state').first().textContent(),'Insamlat, analysläge okänt');assert.match(await p.locator('#content').textContent(),/okänt om en analys finns/)},
 {api:mockApi({fail:{'dashboard/overview.json':403}})});

for(const [w,h,font] of [[320,568,''],[375,667,''],[430,932,''],[768,1024,''],[1280,800,''],[390,844,'200%']])await scenario(`layout ${w}×${h} ${font}: no overflow, 44 px targets, contrast`,async p=>{
 if(font)await p.evaluate(()=>{document.documentElement.style.fontSize='32px'});
 const check=async label=>{const bad=await p.evaluate(()=>{const out=[],d=document.querySelector('#detail'),root=d.open?d:document,lum=c=>{const [r,g,b]=c.match(/[\d.]+/g).map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b};
  if(document.documentElement.scrollWidth>innerWidth||d.open&&d.scrollWidth>d.clientWidth)out.push('overflow');
  for(const n of root.querySelectorAll('button,a,select,input:not([type=checkbox]),summary,.check')){const r=n.getBoundingClientRect();if(r.width&&(r.height<43.5||r.width<43.5)&&n.checkVisibility())out.push('small '+n.textContent.slice(0,30)+Math.round(r.width)+'x'+Math.round(r.height));if(r.width&&r.right>innerWidth+1)out.push('outside '+n.textContent.slice(0,30))}
  for(const n of root.querySelectorAll('*')){if(![...n.childNodes].some(c=>c.nodeType===3&&c.data.trim())||!n.checkVisibility()||n.closest('.sr,:disabled,option'))continue;let q=n,bg='rgba(0, 0, 0, 0)';while(q&&/, 0\)$/.test(bg=getComputedStyle(q).backgroundColor))q=q.parentElement;const a=lum(getComputedStyle(n).color),b=lum(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);if(ratio<4.5)out.push('contrast '+ratio.toFixed(1)+' '+n.textContent.slice(0,30))}
  return [...new Set(out)]});assert.deepEqual(bad,[],label)};
 for(const v of ['home','apps','reports','operations','queue','pipeline','security','issues','sources','settings']){await p.evaluate(v=>{go(v);document.querySelectorAll('#content details').forEach(d=>d.open=true)},v);await check(v)}
 await p.evaluate(()=>openReader(reportList('daily')[0]));await check('reader');await p.evaluate(()=>{const r=state.repos[1];return inspect(r)});await check('inspect');
},{viewport:{width:w,height:h},api:(()=>{const a=mockApi(),t=a.overview.tasks[1];a.overview.tasks.push({...t,id:'T-005-R1',url:pageN(51)},{...t,id:'T-005-R2',status:'Redo',url:pageN(52)});a.overview.decisions.push({title:'Gäller R2',description:'Text.',url:pageN(52)});return a})()});
await scenario('keyboard: tab reaches header, content and nav; Escape closes the reader',async p=>{
 await p.evaluate(()=>document.activeElement.blur());const seen=[];for(let i=0;i<40;i++){await p.keyboard.press('Tab');seen.push(await p.evaluate(()=>{const a=document.activeElement;return (a.getAttribute('aria-label')||a.textContent)+(a===document.body||getComputedStyle(a).outlineStyle!=='none'?'':' NOFOCUS')}))}
 assert.ok(!seen.some(s=>s.endsWith('NOFOCUS')),seen.join('|'));assert.ok(seen.indexOf('Uppdatera')<seen.indexOf('Öppna arbetskön')&&seen.indexOf('Öppna arbetskön')<seen.indexOf('Appar'));
 await b(p,'Öppna senaste CTI').focus();await p.keyboard.press('Enter');await p.keyboard.press('Escape');await p.waitForTimeout(100);assert.ok(!await p.locator('#detail').evaluate(d=>d.open));assert.equal(await p.evaluate(()=>document.activeElement.textContent),'Öppna senaste CTI')},{isMobile:false,hasTouch:false,viewport:{width:1280,height:800}});
await browser.close();site.close();console.log(passed+' passed');
