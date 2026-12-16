'use strict';
const $=s=>document.querySelector(s);
const el=(tag,cls='',txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=String(txt);return n};
const add=(n,...children)=>{n.append(...children);return n};
const btn=(txt,fn,cls='')=>{let b=el('button',cls,txt);b.type='button';b.addEventListener('click',fn);return b};
const link=(txt,url)=>{let a=el('a','',txt);try{const u=new URL(url);if(u.protocol==='https:'&&u.hostname==='github.com'){a.href=u.href;a.target='_blank';a.rel='noopener noreferrer'}}catch{}return a};
const panel=(title,...nodes)=>add(el('section','panel'),el('h3','',title),...nodes);
const row=(title,desc,action)=>add(el('div','row line'),add(el('div'),el('strong','',title),el('p','',desc)),action||el('span'));
const notice=txt=>{$('#notice').hidden=!txt;$('#notice').textContent=txt||''};
const state={view:'home',owner:'',repos:[],connected:false,write:false,busy:false,query:'',filter:'all',partial:false,updated:'',generation:0,detail:0,executive:null,executiveError:'',executiveBusy:false,executiveCheckedAt:0,executiveCti:null};
let token='';
state.remembered=false;state.rememberedExpires=0;
state.loginAt=0;state.sessionNote='';state.restoring=false;

// Encrypted opt-in credential vault; private API responses are never persisted.
const VAULT_ID='app-factory:credential-v1', VAULT_ROUNDS=600000;
const utf8=new TextEncoder(), decoder=new TextDecoder();
function b64(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes)))}
function unb64(value){return Uint8Array.from(atob(value),c=>c.charCodeAt(0))}
async function vaultKey(passphrase,salt){
  const material=await crypto.subtle.importKey('raw',utf8.encode(passphrase),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:VAULT_ROUNDS},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function sealCredential(secret,write,passphrase){
  if(typeof passphrase!=='string'||passphrase.length<12)throw Error('Använd minst 12 tecken i lösenfrasen.');
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await vaultKey(passphrase,salt);
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8.encode(VAULT_ID)},key,utf8.encode(JSON.stringify({token:secret,write:!!write})));
  return JSON.stringify({v:1,salt:b64(salt),iv:b64(iv),ciphertext:b64(ciphertext)});
}
async function openCredential(record,passphrase){
  try{
    if(typeof record!=='string'||record.length>16000)throw Error();
    const x=JSON.parse(record);
    if(x.v!==1)throw Error();
    const salt=unb64(x.salt),iv=unb64(x.iv),ciphertext=unb64(x.ciphertext);
    if(salt.length!==16||iv.length!==12||ciphertext.length<16)throw Error();
    const key=await vaultKey(passphrase,salt);
    const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:utf8.encode(VAULT_ID)},key,ciphertext);
    const credential=JSON.parse(decoder.decode(clear));
    if(typeof credential.token!=='string'||!credential.token.trim()||typeof credential.write!=='boolean')throw Error();
    return credential;
  }catch{throw Error('Fel lösenfras eller skadad sparad anslutning.')}
}
function savedCredential(){try{return localStorage.getItem(VAULT_ID)}catch{return null}}
function forgetCredential(){localStorage.removeItem(VAULT_ID)}
function passInput(label,auto='off'){let p=el('input');p.type='password';p.required=true;p.autocomplete=auto;p.name=auto==='off'?'github-token':'password';p.autocapitalize='none';p.spellcheck=false;p.placeholder=label;p.setAttribute('aria-label',label);return p}
function vaultAccount(){const input=el('input');input.type='text';input.name='username';input.autocomplete='username';input.value='app-factory-vault';input.autocapitalize='none';input.spellcheck=false;input.setAttribute('aria-label','Konto för Lösenord');return add(el('label'),el('span','','Konto för iPhone Lösenord'),input)}
async function storeCredential(passphrase,confirmation,secret,write,gen){
  if(passphrase!==confirmation)throw Error('Lösenfraserna matchar inte.');
  if(!secret)throw Error('Anslut GitHub först.');
  const sealed=await sealCredential(secret,write,passphrase);
  if(gen!==state.generation)throw Error('Sessionen avslutades.');
  localStorage.setItem(VAULT_ID,sealed);
}
// Seven-day device session, started by every successful read-only login. NOT a password vault or hardware key.
// Same-origin scripts can use the persisted non-extractable key, so write-mode logins are never persisted.
const SESSION_DB='app-factory:trusted-session-v1', SESSION_STORE='session', SESSION_RECORD='current', SESSION_MARKER='app-factory:trusted-session-enabled-v1';
const SESSION_DURATION=7*24*60*60*1000;
let sessionQueue=Promise.resolve();
function sessionOp(fn){const next=sessionQueue.then(fn,fn);sessionQueue=next.catch(()=>{});return next}
const SESSION_OPEN_TIMEOUT=5000;
function sessionDatabase(){return new Promise((resolve,reject)=>{
  // iOS can leave an open request pending forever; never let that hang login or restore.
  let late=false;const timer=setTimeout(()=>{late=true;reject(Error('Enhetens sessionslagring svarar inte.'))},SESSION_OPEN_TIMEOUT);
  const req=indexedDB.open(SESSION_DB,1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(SESSION_STORE))req.result.createObjectStore(SESSION_STORE)};
  req.onsuccess=()=>{clearTimeout(timer);if(late)req.result.close();else resolve(req.result)};
  req.onerror=()=>{clearTimeout(timer);reject(Error('Enhetens sessionslagring är inte tillgänglig.'))};
})}
async function sessionTransaction(mode,action){
 const db=await sessionDatabase();try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(SESSION_STORE,mode),request=action(tx.objectStore(SESSION_STORE));let value;
  request.onsuccess=()=>{value=request.result};tx.oncomplete=()=>resolve(value);tx.onabort=tx.onerror=()=>reject(Error('Sessionslagringen misslyckades.'));
 })}finally{db.close()}
}
function validSessionTime(created,expires,now=Date.now()){return Number.isSafeInteger(created)&&Number.isSafeInteger(expires)&&expires-created===SESSION_DURATION&&created<=now&&now<expires}
function sessionAAD(created,expires){return utf8.encode(SESSION_DB+'|'+created+'|'+expires)}
async function sealSession(secret,now=Date.now()){
 if(typeof secret!=='string'||!secret.trim()||secret.length>4096)throw Error('Ogiltig token.');
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12)),expires=now+SESSION_DURATION;
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:sessionAAD(now,expires)},key,utf8.encode(secret));
 return {v:1,created:now,expires,key,iv,ciphertext};
}
async function openSession(record,now=Date.now()){
 if(!record||record.v!==1||!validSessionTime(record.created,record.expires,now)||record.key?.extractable!==false||record.key?.algorithm?.name!=='AES-GCM'||record.iv?.byteLength!==12||record.ciphertext?.byteLength<16||record.ciphertext?.byteLength>16384)throw Error('Sessionen har upphört eller är ogiltig.');
 const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:sessionAAD(record.created,record.expires)},record.key,record.ciphertext);
 const secret=decoder.decode(clear);if(!secret.trim()||secret.length>4096)throw Error('Ogiltig session.');
 return {secret,expires:record.expires};
}
function removeTrustedSession(){return sessionOp(()=>sessionTransaction('readwrite',s=>s.delete(SESSION_RECORD)))}
function clearTrustedSession(){
 const hadSession=!!state.remembered||!!state.rememberedExpires;
 state.remembered=false;state.rememberedExpires=0;
 try{localStorage.removeItem(SESSION_MARKER)}catch{}
 const removal=removeTrustedSession();
 removal.catch(()=>{if(hadSession)notice('Kunde inte radera enhetssessionen. Rensa webbplatsdata i Safari innan du lämnar enheten.')});
 return removal
}
function sessionExpired(now=Date.now()){return state.remembered&&(!state.rememberedExpires||now>=state.rememberedExpires)}
function checkTrustedExpiry(){if(!sessionExpired())return false;logout(true);notice('Sjudagarssessionen har upphört. Logga in igen.');return true}
// Classic PATs report their scopes; fine-grained PATs do not, so an empty result means "unknown", not "read-only".
function writeScopes(header){return String(header||'').split(',').map(x=>x.trim()).filter(x=>x&&!/^(read:[a-z_]+|user:email)$/.test(x))}
async function enableTrustedSession(){
 if(!state.connected||!token||state.write)throw Error('Endast läsinloggning kan sparas.');
 const gen=state.generation,secret=token,changed=()=>gen!==state.generation||secret!==token||state.write;
 const record=await sealSession(secret,state.loginAt||Date.now());
 if(changed())throw Error('Sessionen ändrades.');
 await sessionOp(async()=>{if(changed())throw Error('Sessionen ändrades.');await sessionTransaction('readwrite',s=>s.put(record,SESSION_RECORD))});
 if(changed())return;
 try{localStorage.setItem(SESSION_MARKER,String(record.created))}catch{await removeTrustedSession();throw Error('Webbplatsdata är blockerad.')}
 state.remembered=true;state.rememberedExpires=record.expires;
}
// Runs after GitHub has accepted the token. An existing session keeps its original expiry.
async function persistLogin(gen,scopes){
 if(state.remembered)return;
 let note='';
 if(state.write)note='Skrivläge: inloggningen sparas inte. Logga in utan skrivläge för att vara inloggad i sju dagar.';
 else if(writeScopes(scopes).length)note='Tokenen har skrivbehörighet och sparas därför inte. Använd en fine-grained token med enbart läsbehörighet för att vara inloggad i sju dagar.';
 else try{await enableTrustedSession()}catch(e){note='Inloggad, men sessionen kunde inte sparas på enheten: '+e.message+' Du behöver logga in igen nästa gång.'}
 if(gen===state.generation)state.sessionNote=note;
}
function hasSessionMarker(){try{return !!localStorage.getItem(SESSION_MARKER)}catch{return false}}
async function restoreTrustedSession(){
 const gen=state.generation,expected=hasSessionMarker();
 try{
  const c=await sessionOp(async()=>{
   const stored=await sessionTransaction('readonly',s=>s.get(SESSION_RECORD));if(!stored)return null;
   try{if(localStorage.getItem(SESSION_MARKER)!==String(stored.created))throw Error('Sessionen är avslutad.');return await openSession(stored)}catch{await sessionTransaction('readwrite',s=>s.delete(SESSION_RECORD));return null}
  });
  if(gen!==state.generation||state.connected)return;
  state.restoring=false;
  if(!c){if(expected){try{localStorage.removeItem(SESSION_MARKER)}catch{}notice('Sjudagarssessionen har upphört. Logga in igen.');go('settings')}return}
  token=c.secret;state.connected=true;state.write=false;state.remembered=true;state.rememberedExpires=c.expires;state.sessionNote='';
  if(state.view==='settings')state.view='home';
  await refresh();
 }catch{if(gen===state.generation&&!state.connected){state.restoring=false;if(expected)notice('Den sparade sessionen kunde inte läsas just nu. Stäng och öppna appen igen, eller logga in.');go('settings')}}
 finally{if(state.restoring){state.restoring=false;render()}}
}
function trustedSessionPanel(){
 const p=panel('Inloggad på den här enheten');
 if(state.remembered)p.append(el('p','good','Till '+new Date(state.rememberedExpires).toLocaleString('sv-SE',{dateStyle:'medium',timeStyle:'short'})),el('p','','Appen loggar in automatiskt tills dess, även efter att den stängts. Tiden förlängs inte. Sparad session kan bara läsa. Lås appen om du lämnar ifrån dig enheten.'));
 else p.append(el('p','warn',state.sessionNote||'Sessionen är inte sparad på enheten.'));
 return p
}

function lockApp(){logout(false);notice('Appen är låst. Lås upp eller anslut igen.');go('settings')}
function forgetAndLogout(){try{forgetCredential();logout(true)}catch{logout(false);notice('Kunde inte radera sparad anslutning. Rensa webbplatsdata i Safari.');go('settings')}}
function unlockPanel(){
  const form=el('form'),pass=passInput('Lösenfras','current-password'),submit=el('button','primary','Lås upp'),msg=el('p');
  submit.type='submit';form.append(vaultAccount(),pass,submit,msg);
  form.addEventListener('submit',async e=>{e.preventDefault();if(submit.disabled||state.busy)return;submit.disabled=true;const gen=state.generation;try{
    const c=await openCredential(savedCredential(),pass.value);pass.value='';
    if(gen!==state.generation)return;
    logout(false);token=c.token;state.connected=true;state.write=c.write;state.loginAt=Date.now();go('home');await refresh();
  }catch(e){if(gen===state.generation)msg.textContent=e.message}finally{submit.disabled=false}});
  return panel('Lås upp sparad anslutning',el('p','','Din token är krypterad. Tryck i lösenordsfältet och välj Lösenord/Autofyll på iPhone. Välj posten app-factory-vault och bekräfta med Face ID om iOS begär det.'),form,btn('Glöm sparad anslutning',()=>{if(confirm('Radera den sparade anslutningen från enheten?'))forgetAndLogout()}));
}
function rememberPanel(){
  const form=el('form'),pass=passInput('Ny lösenfras (minst 12 tecken)','new-password'),again=passInput('Upprepa lösenfras','new-password'),submit=el('button','primary','Spara krypterad anslutning'),msg=el('p');
  pass.minLength=again.minLength=12;submit.type='submit';again.name='confirm-password';form.append(vaultAccount(),pass,again,submit,msg);
  form.addEventListener('submit',async e=>{e.preventDefault();if(submit.disabled||state.busy)return;submit.disabled=true;const gen=state.generation;try{await storeCredential(pass.value,again.value,token,state.write,gen);pass.value=again.value='';notice('Anslutningen har sparats krypterad på enheten.');render()}catch(e){msg.textContent=e.message}finally{submit.disabled=false}});
  return panel(savedCredential()?'Byt lösenfras / sparad anslutning':'Kom ihåg anslutningen',el('p','','Spara din token med en stark, unik lösenfras. Spara sedan lösenfrasen i iPhone Lösenord under pilotens.github.io, användarnamn app-factory-vault. Om iOS inte erbjuder att spara automatiskt kan du lägga till posten manuellt.'),form);
}

const labels={home:['Executive Control Center','Portföljstatus, NEXUS, underrättelser och beslut.'],domains:['Verksamhetsområden','Rapporter, projekt och prioriteringar per område.'],operations:['Drift','Körningar, automationer och appresultat.'],integrations:['Integrationer','Datakällor och AI per område.'],overview:['Produktöversikt','Alla dina appar på ett ställe.'],pipeline:['Pipeline','Byggen, tester och senaste Actions-resultat.'],security:['Säkerhetscenter','Säkerhetslarm och synliga kontroller.'],issues:['Utvecklingsuppdrag','Backlog, pull requests och AI-uppdrag.'],settings:['GitHub-anslutning','Anslut din portfölj med begränsad behörighet.']};
function status(r){let x=r.ci;if(!x||!x.ok)return ['muted',x?'Ej åtkomligt':'Ej verifierat'];if(!x.data)return ['muted','Inga körningar'];if(x.data.status!=='completed')return ['warn','Pågående'];return x.data.conclusion==='success'?['good','Godkänd']:['bad',x.data.conclusion||'Okänt resultat']}
function metric(name,num,cls=''){return add(el('div','metric'),el('small','',name),el('strong',cls,num))}
function counts(){let rs=state.repos;return add(el('div','metrics'),metric('Repositories',rs.length),metric('Privata',rs.filter(r=>r.private).length),metric('Senaste CI godkänd',rs.filter(r=>status(r)[0]==='good').length,'good'),metric('Senaste CI ej godkänd',rs.filter(r=>status(r)[0]==='bad').length,'bad'))}
function promptConnect(){if(state.restoring)return panel('Återansluter…',el('p','','Läser den sparade sessionen på enheten.'));if(savedCredential())return unlockPanel();return panel('Anslut för live-data',el('p','','Inga privata uppgifter är förinlagda. Du behöver en GitHub-token med åtkomst till dina egna repositories.'),add(el('div','buttons'),btn('Anslut GitHub',()=>go('settings'),'primary')))}
function repoCards(target){target.replaceChildren();let filtered=state.repos.filter(r=>(r.name+' '+(r.description||'')).toLowerCase().includes(state.query.toLowerCase())&&(state.filter==='all'||(state.filter==='private'&&r.private)||(state.filter==='public'&&!r.private)||status(r)[0]===state.filter));for(let r of filtered){let [c,t]=status(r);target.append(add(el('article','repo'),add(el('div','row'),el('h3','',r.name),el('span','tag',r.private?'Privat':'Publik')),el('p','',r.description||'Ingen beskrivning'),add(el('div','row'),el('span',c,t),el('small','',r.default_branch||'–')),add(el('div','row'),link('GitHub ↗',r.html_url),btn('Öppna',()=>inspect(r)))))}if(!filtered.length)target.append(el('p','empty','Inga matchande repositories.'))}
function overview(root){if(!state.connected){root.append(promptConnect());return}root.append(counts(),el('h2','section','Produktportfölj'));let query=el('input');query.type='search';query.placeholder='Sök appar';query.value=state.query;query.setAttribute('aria-label','Sök appar');let filter=el('select');filter.setAttribute('aria-label','Filtrera appar');for(let [v,t] of [['all','Alla'],['private','Privata'],['public','Publika'],['good','Godkänd CI'],['bad','Ej godkänd CI'],['warn','Pågående'],['muted','Okänd CI']]){let o=el('option','',t);o.value=v;filter.append(o)}filter.value=state.filter;let cards=el('div','cards');query.addEventListener('input',()=>{state.query=query.value;repoCards(cards)});filter.addEventListener('change',()=>{state.filter=filter.value;repoCards(cards)});root.append(add(el('div','toolbar'),query,filter),cards);repoCards(cards)}
function pipeline(root){if(!state.connected){root.append(promptConnect());return}root.append(counts());let p=panel('Senaste observerade körningar');for(let r of state.repos){let [c,t]=status(r),x=r.ci?.data;p.append(row(r.name,x?((x.name||'Workflow')+' · '+(x.head_branch||'–')):'Ingen verifierad körning',add(el('div'),el('div',c,t),x?.html_url?link('Körning ↗',x.html_url):btn('Öppna',()=>inspect(r)))))}root.append(p)}
function security(root){root.append(panel('Säkerhetsöversikt',el('p','','Detaljer hämtas per repository. Nekad API-åtkomst är inte samma sak som noll larm. Noll larm verifierar inte att en skanner är aktiverad.')));if(!state.connected){root.append(promptConnect());return}let p=panel('Inspektera säkerhet');for(let r of state.repos)p.append(row(r.name,r.private?'Privat':'Publik',btn('Inspektera',()=>inspect(r))));root.append(p)}
function issues(root){root.append(panel('AI-utveckling',el('p','','Skapa ett GitHub Issue med mål, acceptanskriterier och testkrav. Tilldela sedan uppdraget i Codex eller Copilot. Appen startar inte en AI-agent automatiskt.')));if(!state.connected){root.append(promptConnect());return}let p=panel('Välj repository');for(let r of state.repos)p.append(row(r.name,r.archived?'Arkiverat':'Ärenden och pull requests',btn('Öppna',()=>inspect(r))));root.append(p)}
function settings(root){
  if(!state.connected&&savedCredential())root.append(unlockPanel());
  if(!state.connected)root.append(el('p','muted','Efter lyckad läsinloggning är du inloggad i sju dagar på den här enheten. Logga bara in på din egen, skärmlåsta enhet.'));
  if(state.connected){
    root.append(panel('GitHub-konto',el('p','','Ansluten som '+(state.owner||'GitHub-användare')+'.'),add(el('div','buttons'),btn(savedCredential()||state.remembered?'Lås appen':'Koppla från',()=>savedCredential()||state.remembered?lockApp():logout(true)),btn('Glöm anslutningen',()=>{if(confirm('Koppla från och radera eventuell sparad token?'))forgetAndLogout()}))),trustedSessionPanel(),rememberPanel());
  }else{
    const form=el('form'),input=passInput('Fine-grained GitHub token'),write=el('input'),remember=el('input'),pass=passInput('Ny lösenfras (minst 12 tecken)','new-password'),again=passInput('Upprepa lösenfras','new-password'),fields=el('div'),msg=el('p'),submit=el('button','primary','Anslut och synkronisera');
    write.type=remember.type='checkbox';pass.minLength=again.minLength=12;pass.disabled=again.disabled=true;fields.hidden=true;again.name='confirm-password';fields.append(pass,again);submit.type='submit';submit.disabled=state.busy;
    remember.addEventListener('change',()=>{fields.hidden=!remember.checked;pass.disabled=again.disabled=!remember.checked});
    form.append(add(el('label'),el('span','','GitHub token'),input),add(el('label','check'),write,el('span','','Skrivläge: skapa issues och starta CTI-insamling. Inloggningen sparas då inte i sju dagar.')),add(el('label','check'),remember,el('span','','Spara även med egen lösenfras (valfritt)')),fields,submit,msg);
    form.addEventListener('submit',async e=>{e.preventDefault();if(state.busy||submit.disabled||!input.value.trim())return;
      if(remember.checked&&(pass.value.length<12||pass.value!==again.value)){msg.textContent='Ange en matchande lösenfras på minst 12 tecken.';return}
      submit.disabled=true;const secret=input.value.trim(),save=remember.checked,p=pass.value,p2=again.value,canWrite=write.checked;input.value=pass.value=again.value='';
      logout(false);const gen=state.generation;token=secret;state.connected=true;state.write=canWrite;state.loginAt=Date.now();go('home');await refresh();
      if(gen===state.generation&&state.connected&&save){try{await storeCredential(p,p2,secret,canWrite,gen);notice('Ansluten. Token sparad krypterad. Spara lösenfrasen i iPhone Lösenord under pilotens.github.io (app-factory-vault).')}catch(e){if(gen===state.generation)notice('Ansluten, men kunde inte spara med lösenfras: '+e.message)}render()}
    });
    root.append(panel(savedCredential()?'Anslut med ny token':'GitHub-konto',el('p','','Anslut direkt till GitHub utan en mellanserver.'),form,add(el('div','buttons'),link('Skapa fine-grained token ↗','https://github.com/settings/personal-access-tokens/new')),el('p','','Actions: read för övervakning; Actions: write endast för godkända manuella körningar. Contents: read för privata rapporter. Issues: write endast vid behov.')));
  }
  root.append(panel('Appversion 4.2',el('p','','Uppdateringar publiceras på samma appadress. Behåll ikonen på hemskärmen. Sparad krypterad anslutning och lokala inställningar bevaras normalt.'),btn('Hämta senaste appversion',reloadLatest),btn('Kontrollera publicerad version',()=>checkAppVersion(true))));
  root.append(panel('Säkerhet',el('p','','Privata API-svar hålls i minnet. Efter en läsinloggning sparas token krypterad på enheten i sju dagar (AES-256-GCM). Nyckeln ligger i samma webbläsare och kan inte exporteras, men den är inte skyddad av någon lösenfras: skadlig kod på samma webbadress (pilotens.github.io) kan använda den. Appen kan inte kontrollera behörigheterna i en fine-grained token, så begränsa den till läsning i GitHub. Om du även sparar med egen lösenfras lagras endast krypterad token och skrivval i webbplatsdata (AES-256-GCM, lösenfrasbaserad PBKDF2). Ingen lösenfras sparas. Webbplatskod som komprometteras kan ändå komma åt en upplåst session. GitHub Pages-projekt på samma värd delar webbursprung; använd en stark, unik lösenfras, kort tokenlivslängd och begränsade behörigheter.')),panel('Installera på iPhone',el('p','','Öppna adressen i Safari. Välj Dela → Lägg till på hemskärmen. Live-data kräver internet. Safari kan rensa webbplatsdata; då behövs token igen.')));
}
function render(){const [title,sub]=labels[state.view];$('#heading').textContent=title;$('#subtitle').textContent=sub;$('#account').textContent=state.owner?'GITHUB / '+state.owner.toUpperCase():'GITHUB CONTROL CENTER';document.querySelectorAll('nav button').forEach(b=>{b.classList.toggle('active',b.dataset.view===state.view);if(b.dataset.view===state.view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});$('#refresh').disabled=state.busy;let root=$('#content');root.replaceChildren();({home,domains,operations,integrations,overview,pipeline,security,issues,settings})[state.view](root);if(state.connected&&state.updated)root.append(el('p','section','Synkroniserad '+new Date(state.updated).toLocaleString('sv-SE')+(state.partial?' · Begränsad lista':'')))}
function go(view){state.view=view;render();window.scrollTo(0,0)}
function logout(show=true,revoke=true){if(revoke)clearTrustedSession();else{state.remembered=false;state.rememberedExpires=0;}selectedDomain='all';cyberDraft='';cyberSave=false;$('#detailbody').replaceChildren();state.generation++;state.detail++;token='';Object.assign(state,{owner:'',repos:[],connected:false,write:false,busy:false,partial:false,updated:'',query:'',filter:'all',executive:null,executiveError:'',executiveBusy:false,executiveCheckedAt:0,executiveCti:null,loginAt:0,sessionNote:'',restoring:false});if($('#detail').open)$('#detail').close();if(show){notice('Frånkopplad. Aktiv token och live-data rensade.');go('settings')}}
async function gh(path,body,gen=state.generation){if(checkTrustedExpiry())throw Error('Sessionen har upphört');if((state.remembered||!state.write)&&body!==undefined)throw Error('Inloggningen tillåter endast läsning. Logga in med skrivläge');if(gen!==state.generation||!token)throw Error('Anslut GitHub först');if(!path.startsWith('/')||path.startsWith('//'))throw Error('Ogiltig API-sökväg');let headers={Accept:'application/vnd.github+json',Authorization:'Bearer '+token};if(body!==undefined)headers['Content-Type']='application/json';let response;try{response=await fetch('https://api.github.com'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})}catch{throw Object.assign(Error(navigator.onLine===false?'Enheten är offline':'Ingen kontakt med GitHub'),{offline:true})}if(gen!==state.generation)throw Error('Session avslutad');if(!response.ok){if(response.status===401&&state.remembered){logout(true);notice('GitHub-tokenen är inte längre giltig. Logga in igen.')}throw Object.assign(Error('GitHub HTTP '+response.status),{status:response.status})}return {data:response.status===204?null:await response.json(),next:(response.headers.get('Link')||'').includes('rel="next"'),scopes:response.headers.get('X-OAuth-Scopes')}}
async function pages(path,max,gen){let items=[],next=false;for(let i=1;i<=max;i++){let x=await gh(path+(path.includes('?')?'&':'?')+'per_page=100&page='+i,undefined,gen);if(!Array.isArray(x.data))throw Error('Oväntat API-svar');items.push(...x.data);next=x.next;if(!next)break}return {items,partial:next}}
const attempt=async f=>{try{return {ok:true,data:await f()}}catch(e){return {ok:false,error:e.message}}};
const ep=(owner,name)=>'/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(name);
async function refresh(){if(state.busy)return;if(!token){go('settings');notice('Anslut GitHub först.');return}const gen=state.generation;let saving=Promise.resolve();state.busy=true;notice('Synkroniserar GitHub…');render();try{const me=await gh('/user',undefined,gen);let user=me.data;state.owner=user.login;saving=persistLogin(gen,me.scopes);let list=await pages('/user/repos?affiliation=owner&sort=updated',10,gen);let repos=list.items.filter(r=>r.owner?.login===user.login);if(user.login.toLowerCase()==='pilotens'&&!repos.some(r=>r.name.toLowerCase()==='cti')){const probe=await attempt(async()=>(await gh('/repos/pilotens/CTI',undefined,gen)).data);if(probe.ok&&probe.data?.private===true&&probe.data.owner?.login===user.login&&probe.data.name.toLowerCase()==='cti')repos.push(probe.data)}let cursor=0;await Promise.all(Array.from({length:Math.min(4,repos.length)},async()=>{while(cursor<repos.length&&gen===state.generation){let r=repos[cursor++];r.ci=await attempt(async()=>{let x=(await gh(ep(user.login,r.name)+'/actions/runs?per_page=1',undefined,gen)).data;return x.workflow_runs[0]||null})}}));if(gen!==state.generation)return;Object.assign(state,{owner:user.login,repos,partial:list.partial,updated:new Date().toISOString()});notice(list.partial?'Synkroniserat, men listan är begränsad.':'Synkronisering klar.');await refreshExecutive(gen,false);await saving;if(gen===state.generation&&state.sessionNote)notice(state.sessionNote)}catch(e){await saving;if(gen!==state.generation)return;if(state.remembered||(state.owner&&e.status!==401)){notice('Kunde inte synka: '+e.message+'. Du är fortfarande inloggad. Tryck på ↻ för att försöka igen.')}else{logout(false);state.view='settings';notice('Anslutningen misslyckades: '+e.message)}}finally{if(gen===state.generation)state.busy=false;render()}}
function showCount(name,r){return row(name,r.ok?(r.data.partial?'Minst ':'')+r.data.count:'Ej verifierat',el('span',r.ok?'muted':'warn',r.ok?'API-resultat':r.error))}
async function inspect(r,repositoryOnly=false){if(!state.connected)return;if(!repositoryOnly&&eligibleIntegrationRepo(r))return archiveDialog(r);let id=++state.detail,gen=state.generation,base=ep(state.owner,r.name),d=$('#detail'),body=$('#detailbody');$('#detailtitle').textContent=r.name;body.replaceChildren(panel('Repository',el('p','',(r.private?'Privat':'Publik')+' · '+r.default_branch+' · '+r.size+' KiB'),link('Öppna på GitHub ↗',r.html_url)));if(!d.open)d.showModal();let loading=el('p','','Hämtar detaljer…');body.append(loading);let count=async path=>{let v=await pages(base+path,3,gen);return {count:v.items.length,partial:v.partial}};let tasks={dependabot:()=>count('/dependabot/alerts?state=open'),code:()=>count('/code-scanning/alerts?state=open'),secret:()=>count('/secret-scanning/alerts?state=open'),rules:()=>count('/rulesets?includes_parents=true'),items:()=>pages(base+'/issues?state=open&sort=updated',3,gen),runs:async()=>(await gh(base+'/actions/runs?per_page=15',undefined,gen)).data.workflow_runs};let entries=await Promise.all(Object.entries(tasks).map(async([k,f])=>[k,await attempt(f)]));if(id!==state.detail||gen!==state.generation||!d.open)return;loading.remove();let x=Object.fromEntries(entries);body.append(panel('Säkerhetskontroller',showCount('Dependabot',x.dependabot),showCount('Code scanning',x.code),showCount('Secret scanning',x.secret),showCount('Synliga rulesets',x.rules),el('p','','Antal rulesets verifierar inte faktisk branch protection.')));let p=panel('Actions-körningar');if(x.runs.ok){for(let run of x.runs.data){let [c,t]=status({ci:{ok:true,data:run}});p.append(row(run.name||'Workflow',(run.head_branch||'–')+' · '+t,link('Visa ↗',run.html_url)))}if(!x.runs.data.length)p.append(el('p','','Inga körningar hittades.'))}else p.append(el('p','warn',x.runs.error));body.append(p);let i=panel('Öppna ärenden och pull requests');if(x.items.ok){for(let item of x.items.data.items)i.append(row('#'+item.number+' '+item.title,item.pull_request?'Pull request':'Issue',link('Visa ↗',item.html_url)));if(!x.items.data.items.length)i.append(el('p','','Inga öppna ärenden.'));if(x.items.data.partial)i.append(el('p','warn','Listan begränsad till 300 poster.'))}else i.append(el('p','warn',x.items.error));body.append(i);if(state.write&&!r.archived)body.append(issueForm(r,base,gen))}
function issueForm(r,base,gen){let f=el('form'),title=el('input'),body=el('textarea'),b=el('button','primary','Skapa GitHub Issue'),result=el('p');title.required=true;title.maxLength=200;title.placeholder='Rubrik';title.setAttribute('aria-label','Rubrik');body.value='## Mål\n\n## Acceptanskriterier\n- [ ] \n\n## Testkrav\n';body.setAttribute('aria-label','Beskrivning');b.type='submit';f.append(title,body,b,result);f.addEventListener('submit',async e=>{e.preventDefault();if(!title.value.trim()||gen!==state.generation||!state.write||!confirm('Skapa ett GitHub Issue i '+state.owner+'/'+r.name+'?'))return;b.disabled=true;try{let x=(await gh(base+'/issues',{title:title.value.trim(),body:body.value},gen)).data;result.replaceChildren(el('span','good','Skapat: '),link('#'+x.number,x.html_url));title.value=''}catch(e){result.textContent=e.message}finally{b.disabled=false}});return panel('Skapa utvecklingsuppdrag',f)}
document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>go(b.dataset.view)));
$('#refresh').addEventListener('click',refresh);$('#close').addEventListener('click',()=>$('#detail').close());$('#detail').addEventListener('close',()=>{state.detail++;$('#detailbody').replaceChildren()});state.restoring=hasSessionMarker();if(savedCredential()&&!state.restoring)state.view='settings';if(configureCtiNotionFromHash()){selectedDomain='cyber';state.view='domains'}render();restoreTrustedSession();

// Check the public deployment independently of GitHub data synchronization.
const APP_VERSION='4.2';
function reloadLatest(){if(confirm('Ladda om appen? En sparad sjudagarssession återansluts automatiskt.')){const u=new URL(location.href);u.searchParams.set('refresh',String(Date.now()));location.replace(u.href)}}
function newerVersion(a,b){const p=String(a).split('.').map(Number),q=String(b).split('.').map(Number);if(!/^\d+\.\d+(?:\.\d+)?$/.test(String(a)))return false;for(let i=0;i<Math.max(p.length,q.length);i++){const d=(p[i]||0)-(q[i]||0);if(d!==0)return d>0}return false}
let versionChecking=false;
async function checkAppVersion(manual=false){if(versionChecking)return;versionChecking=true;try{const u=new URL('version.json',location.href);u.searchParams.set('_',String(Date.now()));const response=await fetch(u,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});if(!response.ok)throw Error();const v=await response.json();if(!/^\d+\.\d+(?:\.\d+)?$/.test(String(v.version)))throw Error();const banner=$('#app-update');banner.hidden=!newerVersion(v.version,APP_VERSION);if(!banner.hidden){$('#app-update-text').textContent='Ny appversion '+v.version+' finns publicerad.'}else if(manual)notice('Installerad version '+APP_VERSION+' · publicerad '+v.version+'.')}catch{if(manual)notice('Kunde inte kontrollera publicerad appversion.')}finally{versionChecking=false}}
$('#app-update-button').addEventListener('click',reloadLatest);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){checkAppVersion();if(checkTrustedExpiry())return;if(state.connected&&!state.busy&&Date.now()-state.executiveCheckedAt>60000)refreshExecutive()}});checkAppVersion();

// Refresh the private read model only while the unlocked app is visible.
window.addEventListener('online',()=>{if(state.connected&&!state.busy)refresh()});
setInterval(()=>{if(checkTrustedExpiry())return;if(document.visibilityState==='visible'&&state.connected&&!state.busy&&!$('#detail').open)refreshExecutive()},300000);

window.addEventListener('storage',e=>{if(e.key===SESSION_MARKER&&state.remembered){logout(false,false);notice('Enhetssessionen har ändrats eller låsts i en annan flik.');go('settings')}});
