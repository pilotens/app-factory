'use strict';
const $=s=>document.querySelector(s);
const el=(tag,cls='',txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=String(txt);return n};
const add=(n,...children)=>{n.append(...children);return n};
const btn=(txt,fn,cls='')=>{let b=el('button',cls,txt);b.type='button';b.addEventListener('click',fn);return b};
const link=(txt,url)=>{let a=el('a','',txt);try{const u=new URL(url);if(u.protocol==='https:'&&u.hostname==='github.com'){a.href=u.href;a.target='_blank';a.rel='noopener noreferrer'}}catch{}return a};
const panel=(title,...nodes)=>add(el('section','panel'),el('h3','',title),...nodes);
const row=(title,desc,action)=>add(el('div','row line'),add(el('div'),el('strong','',title),el('p','',desc)),action||el('span'));
const announce=txt=>{$('#live').textContent=txt};
const notice=txt=>{$('#notice').hidden=!txt;$('#notice').textContent=txt||''};
const write=(txt,fn)=>btn(txt,fn,'write');
// Full-width row that opens another view or dialog.
const navRow=(title,desc,fn,value='',cls='')=>{const b=btn('',fn,'nav-row');b.append(add(el('span','nav-text'),el('strong','',title),el('small','',desc)),el('span','nav-value '+cls,value),Object.assign(el('span','chevron','›'),{ariaHidden:'true'}));return b};
const section=(title,...nodes)=>add(el('section','block'),el('h2','',title),...nodes);
const fold=(title,...nodes)=>add(el('details','fold'),el('summary','',title),...nodes);
const localDay=(d=new Date())=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
function when(value){const d=new Date(value);if(!Number.isFinite(d.getTime()))return 'okänd tid';const t=d.toLocaleTimeString('sv-SE',{hour:'2-digit',minute:'2-digit'}),y=new Date();if(localDay(d)===localDay(y))return 'i dag '+t;y.setDate(y.getDate()-1);if(localDay(d)===localDay(y))return 'i går '+t;return d.toLocaleDateString('sv-SE',{day:'numeric',month:'short',...(d.getFullYear()===y.getFullYear()?{}:{year:'numeric'})})+' '+t}
function dayName(p){const d=new Date(p.length===7?p+'-01T12:00:00':p+'T12:00:00');return Number.isFinite(d.getTime())?d.toLocaleDateString('sv-SE',p.length===7?{month:'long',year:'numeric'}:{weekday:'long',day:'numeric',month:'long'}):p}
// Why a read failed, in words the owner can act on. 404 is also what GitHub answers when access is missing.
function failure(e){if(e.offline)return ['offline',e.message+'.'];if(e.status===403||e.status===404)return ['denied','Inloggningen saknar läsbehörighet, eller så finns filen inte (GitHub '+e.status+').'];return ['error',String(e.message||'Läsfel')]}
const state={view:'home',owner:'',repos:[],connected:false,write:false,busy:false,query:'',filter:'all',partial:false,updated:'',generation:0,detail:0,executive:null,executiveError:'',executiveBusy:false,executiveCheckedAt:0,executiveReadAt:0,executiveCti:null,executiveKind:'',collectionKind:'',ciBusy:false,reportTab:'cti',reportKind:'daily',reportPeriod:'',since:0,decisions:new Map(),sso:false,ssoPending:null,ssoError:'',faceId:false,faceExpires:0,faceError:''};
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
function vaultAccount(name='app-factory-vault'){const input=el('input');input.type='text';input.name='username';input.autocomplete='username';input.value=name;input.autocapitalize='none';input.spellcheck=false;input.setAttribute('aria-label','Konto för Lösenord');return add(el('label'),el('span','','Konto för iPhone Lösenord'),input)}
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
function checkTrustedExpiry(){if(faceExpired()){logout(true);notice('Face ID-perioden på 30 dagar har gått ut. Logga in igen.');return true}if(!sessionExpired())return false;logout(true);notice('Sjudagarssessionen har upphört. Logga in igen.');return true}
// Classic PATs report their scopes; fine-grained PATs do not, so an empty result means "unknown", not "read-only".
function writeScopes(header){return String(header||'').split(',').map(x=>x.trim()).filter(x=>x&&!/^(read:[a-z_]+|user:email)$/.test(x))}
async function enableTrustedSession(){
 if(!state.connected||!token||state.write)throw Error('Endast läsinloggning kan sparas.');
 const gen=state.generation,current=token,changed=()=>gen!==state.generation||current!==token||state.write;
 // A GitHub sign-in is stored with its refresh token so that the seven days are not cut short after eight hours.
 const record=await sealSession(state.sso&&ssoGrant?grantSecret(ssoGrant):current,state.loginAt||Date.now());
 if(changed())throw Error('Sessionen ändrades.');
 await sessionOp(async()=>{if(changed())throw Error('Sessionen ändrades.');await sessionTransaction('readwrite',s=>s.put(record,SESSION_RECORD))});
 if(changed())return;
 try{localStorage.setItem(SESSION_MARKER,String(record.created))}catch{await removeTrustedSession();throw Error('Webbplatsdata är blockerad.')}
 state.remembered=true;state.rememberedExpires=record.expires;
}
// Runs after GitHub has accepted the token. An existing session keeps its original expiry.
async function persistLogin(gen,scopes){
 if(state.remembered||state.faceId)return;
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
  const g=grantFromSecret(c.secret);if(g){ssoGrant=g;token=g.t;state.sso=true}else token=c.secret;state.connected=true;state.write=false;state.remembered=true;state.rememberedExpires=c.expires;state.sessionNote='';
  if(state.view==='settings')state.view='home';
  await refresh();
 }catch{if(gen===state.generation&&!state.connected){state.restoring=false;if(expected)notice('Den sparade sessionen kunde inte läsas just nu. Stäng och öppna appen igen, eller logga in.');go('settings')}}
 finally{if(state.restoring){state.restoring=false;render()}}
}
function trustedSessionPanel(){
 const p=section('Inloggad på den här enheten');
 if(state.remembered)p.append(el('p','good','Till '+new Date(state.rememberedExpires).toLocaleString('sv-SE',{dateStyle:'medium',timeStyle:'short'})),el('p','','Appen loggar in automatiskt tills dess, även efter att den stängts. Tiden förlängs inte. Sparad session kan bara läsa. Lås appen om du lämnar ifrån dig enheten.'));
 else p.append(el('p','warn',state.sessionNote||'Sessionen är inte sparad på enheten.'));
 return p
}

function lockApp(){logout(false,true,true);notice('Appen är låst.');go('settings')}
function forgetAndLogout(){try{forgetCredential();logout(true)}catch{logout(false);notice('Kunde inte radera sparad anslutning. Rensa webbplatsdata i Safari.');go('settings')}}
function unlockPanel(){
  const form=el('form'),pass=passInput('Lösenfras','current-password'),submit=el('button','primary','Lås upp'),msg=el('p');
  submit.type='submit';form.append(vaultAccount(),pass,submit,msg);
  form.addEventListener('submit',async e=>{e.preventDefault();if(submit.disabled||state.busy)return;submit.disabled=true;const gen=state.generation;try{
    const c=await openCredential(savedCredential(),pass.value);pass.value='';
    if(gen!==state.generation)return;
    logout(false);token=c.token;state.connected=true;state.write=c.write;state.loginAt=Date.now();go('home');await refresh();
  }catch(e){if(gen===state.generation)msg.textContent=e.message}finally{submit.disabled=false}});
  return section('Lås upp',el('p','','Välj posten app-factory-vault i iPhone Lösenord, eller skriv din lösenfras. Efter upplåsning är du inloggad i sju dagar om inloggningen bara kan läsa.'),form,btn('Glöm sparad anslutning',()=>{if(confirm('Radera den sparade anslutningen från enheten?'))forgetAndLogout()}));
}
function rememberPanel(){
  const form=el('form'),pass=passInput('Ny lösenfras (minst 12 tecken)','new-password'),again=passInput('Upprepa lösenfras','new-password'),submit=el('button','primary','Spara krypterad anslutning'),msg=el('p');
  pass.minLength=again.minLength=12;submit.type='submit';again.name='confirm-password';form.append(vaultAccount(),pass,again,submit,msg);
  form.addEventListener('submit',async e=>{e.preventDefault();if(submit.disabled||state.busy)return;submit.disabled=true;const gen=state.generation;try{await storeCredential(pass.value,again.value,token,state.write,gen);pass.value=again.value='';notice('Anslutningen har sparats krypterad på enheten.');render()}catch(e){msg.textContent=e.message}finally{submit.disabled=false}});
  return add(el('div','stack'),el('p','','Spara din token med en stark, unik lösenfras. Spara sedan lösenfrasen i iPhone Lösenord under pilotens.github.io, användarnamn app-factory-vault. Om iOS inte erbjuder att spara automatiskt kan du lägga till posten manuellt.'),form);
}

const VIEWS={home:'Hem',apps:'Appar',reports:'Rapporter',operations:'Drift',queue:'Arbetskö',pipeline:'Körningar',security:'Säkerhet',issues:'Utvecklingsuppdrag',sources:'Datakällor och AI',settings:'Konto och anslutning'};
const PARENT={queue:'operations',pipeline:'operations',security:'operations',issues:'operations',sources:'operations'};
function status(r){let x=r.ci;if(!x&&state.ciBusy)return ['muted','Hämtar…'];if(!x||!x.ok)return ['muted',x?'Ej åtkomligt':'Ej verifierat'];if(!x.data)return ['muted','Inga körningar'];if(x.data.status!=='completed')return ['warn','Pågående'];return x.data.conclusion==='success'?['good','Godkänd']:['bad',{failure:'Misslyckad',cancelled:'Avbruten',timed_out:'Tidsgräns nådd',action_required:'Kräver åtgärd',skipped:'Överhoppad'}[x.data.conclusion]||x.data.conclusion||'Okänt resultat']}
function metric(name,num,cls=''){return add(el('div','metric'),el('small','',name),el('strong',cls,num))}
function promptConnect(){
 if(state.restoring)return section('Återansluter…',el('p','','Läser den sparade sessionen på enheten.'));
 if(hasFace())return faceUnlockPanel();
 if(savedCredential())return unlockPanel();
 return add(el('section','next'),el('h2','','Logga in för att se läget'),el('p','','Appen läser dina privata rapporter och körningar från GitHub. Du förblir inloggad i sju dagar.'),btn('Logga in med GitHub',()=>go('settings'),'primary'))
}
function pipeline(root){
 if(!state.connected){root.append(promptConnect());return}
 const shown=state.repos.filter(r=>getPrefs(r).enabled),hidden=state.repos.length-shown.length,rank={bad:0,warn:1,muted:2,good:3};
 shown.sort((a,b)=>rank[status(a)[0]]-rank[status(b)[0]]||a.name.localeCompare(b.name));
 const list=section('Senaste körning per app');
 for(const r of shown){const [c,t]=status(r),x=r.ci?.data;list.append(navRow(r.name,x?(x.name||'Workflow')+', '+when(x.updated_at||x.created_at):r.ci&&!r.ci.ok?r.ci.error:'Ingen känd körning',()=>operationDialog(r),t,c))}
 if(!shown.length)list.append(el('p','','Inga appar att visa.'));
 if(hidden)list.append(el('p','',hidden+' dolda appar visas inte här.'));root.append(list)
}
function security(root){
 if(!state.connected){root.append(promptConnect());return}
 const p=section('Välj app',el('p','','Larm hämtas när du öppnar en app. Nekad åtkomst betyder inte noll larm, och noll larm bekräftar inte att en skanner är aktiverad.'));
 for(const r of state.repos)p.append(navRow(r.name,r.private?'Privat':'Publik',()=>inspect(r,true)));root.append(p)
}
function issues(root){
 if(!state.connected){root.append(promptConnect());return}
 const p=section('Välj app',el('p','',state.write?'Öppna en app för att läsa ärenden eller skapa ett GitHub Issue med mål, acceptanskriterier och testkrav.':'Öppna en app för att läsa ärenden och pull requests. För att skapa ärenden loggar du in med skrivläge.'));
 for(const r of state.repos)p.append(navRow(r.name,r.archived?'Arkiverad':'Ärenden och pull requests',()=>inspect(r,true)));root.append(p)
}
function settings(root){
  if(!state.connected&&hasFace())root.append(faceUnlockPanel());
  if(!state.connected&&savedCredential())root.append(unlockPanel());
  if(state.connected){
    root.append(section('GitHub',el('p','','Inloggad som '+(state.owner||'GitHub-användare')+(state.sso?' via GitHub-inloggning. Endast läsning.':state.write?' med skrivläge.':'. Endast läsning.')),add(el('div','buttons'),btn(savedCredential()||state.faceId?'Lås appen':'Logga ut',()=>savedCredential()||state.faceId?lockApp():logout(true)),...(savedCredential()||state.faceId?[btn('Logga ut och glöm',()=>{if(confirm('Logga ut och radera den sparade inloggningen från enheten?'))forgetAndLogout()})]:[]))),...(state.faceId?[]:[trustedSessionPanel()]),facePanel());
  }else{
    const form=el('form'),input=passInput('Fine-grained GitHub token'),canWriteBox=el('input'),remember=el('input'),pass=passInput('Ny lösenfras (minst 12 tecken)','new-password'),again=passInput('Upprepa lösenfras','new-password'),fields=el('div','stack'),msg=el('p','warn'),submit=el('button','primary','Logga in');
    canWriteBox.type=remember.type='checkbox';pass.minLength=again.minLength=12;pass.disabled=again.disabled=true;fields.hidden=true;again.name='confirm-password';fields.append(pass,again);submit.type='submit';submit.disabled=state.busy;msg.setAttribute('role','status');
    remember.addEventListener('change',()=>{fields.hidden=!remember.checked;pass.disabled=again.disabled=!remember.checked});
    form.append(add(el('label'),el('span','','GitHub-token'),input),submit,msg,fold('Fler inloggningsval',add(el('label','check'),canWriteBox,el('span','','Skrivläge: skapa issues och starta CTI-insamling. Inloggningen sparas då inte i sju dagar.')),add(el('label','check'),remember,el('span','','Spara även med egen lösenfras')),fields));
    form.addEventListener('submit',async e=>{e.preventDefault();if(state.busy||submit.disabled||!input.value.trim())return;
      if(remember.checked&&(pass.value.length<12||pass.value!==again.value)){msg.textContent='Ange en matchande lösenfras på minst 12 tecken.';return}
      submit.disabled=true;const secret=input.value.trim(),save=remember.checked,p=pass.value,p2=again.value,canWrite=canWriteBox.checked;input.value=pass.value=again.value='';
      logout(false);const gen=state.generation;token=secret;state.connected=true;state.write=canWrite;state.loginAt=Date.now();go('home');await refresh();
      if(gen===state.generation&&state.connected&&save){try{await storeCredential(p,p2,secret,canWrite,gen);notice('Inloggad. Token är sparad krypterad. Spara lösenfrasen i iPhone Lösenord under pilotens.github.io (app-factory-vault).')}catch(e){if(gen===state.generation)notice('Inloggad, men kunde inte spara med lösenfras: '+e.message)}}
    });
    if(ssoConfig)root.append(ssoPanel());
    root.append(section(ssoConfig?'Logga in med token':savedCredential()?'Logga in med ny token':'Logga in med GitHub',el('p','','Efter inloggningen är du inloggad i sju dagar på den här enheten. Använd bara din egen, skärmlåsta enhet.'),form,fold('Vilken token behövs?',el('p','','Skapa en fine-grained token som bara når dina egna appar. Contents: read för rapporter och Actions: read för körningar räcker för daglig användning. Issues: write och Actions: write behövs bara för skrivläge.'),link('Skapa token på GitHub ↗','https://github.com/settings/personal-access-tokens/new'))));
  }
  root.append(notionSettings());
  if(state.connected)root.append(fold(savedCredential()?'Byt lösenfras':'Spara även med lösenfras',rememberPanel()));
  root.append(section('Appen',el('p','','Version '+APP_VERSION+'. Uppdateringar kommer på samma adress, så behåll ikonen på hemskärmen.'),add(el('div','buttons'),btn('Sök uppdatering',()=>checkAppVersion(true)),btn('Ladda om appen',reloadLatest)),
   fold('Så skyddas inloggningen',el('p','','Rapporter och API-svar hålls bara i minnet. Efter en läsinloggning sparas token krypterad på enheten i sju dagar (AES-256-GCM). Nyckeln ligger i samma webbläsare och kan inte exporteras, men den är inte skyddad av någon lösenfras: skadlig kod på samma webbadress (pilotens.github.io) kan använda den.'),el('p','','Appen kan inte kontrollera behörigheterna i en fine-grained token, så begränsa den till läsning i GitHub och ge den kort livslängd. Om du även sparar med egen lösenfras lagras token krypterad med den (PBKDF2). Lösenfrasen sparas aldrig.')),
   fold('Lägg till på hemskärmen',el('p','','Öppna adressen i Safari och välj Dela, sedan Lägg till på hemskärmen. Om Safari rensar webbplatsdata behöver du logga in igen.'))));
}
const RENDER={home:root=>home(root),apps:root=>apps(root),reports:root=>reports(root),operations:root=>operations(root),queue:root=>queue(root),pipeline,security,issues,sources:root=>sources(root),settings};
let drawnView='',dirty=false;
const nodeKey=n=>n.tagName+'|'+(n.getAttribute('aria-label')||n.textContent.replace(/\d+/g,'#').slice(0,120));
function header(){
 const view=state.view,top=PARENT[view]||view;$('#heading').textContent=VIEWS[view];$('#back').hidden=!PARENT[view];
 document.querySelectorAll('nav button').forEach(b=>{const on=b.dataset.view===top;b.classList.toggle('active',on);if(on)b.setAttribute('aria-current',top===view?'page':'true');else b.removeAttribute('aria-current')});
 $('#account').classList.toggle('active',view==='settings');$('#account').setAttribute('aria-label','Konto och anslutning'+(state.connected?', inloggad':', ej inloggad'));
 $('#refresh').disabled=state.busy;$('#refresh').classList.toggle('busy',state.busy);$('#refresh').hidden=!state.connected;
}
// Rebuild the view. When the same view is redrawn, keep scroll position, focus and opened sections.
function render(){
 header();dirty=false;const root=$('#content'),same=drawnView===state.view,y=window.scrollY;let opened=[],focus=null;
 if(same){opened=[...root.querySelectorAll('details')].map(d=>[nodeKey(d.firstElementChild),d.open]);const a=document.activeElement;if(root.contains(a)&&a!==root){const k=nodeKey(a);focus=[k,[...root.querySelectorAll(a.tagName)].filter(n=>nodeKey(n)===k).indexOf(a)]}}
 root.replaceChildren();RENDER[state.view](root);drawnView=state.view;
 if(!same)return;
 const all=[...root.querySelectorAll('details')];for(const [k,open] of opened){const i=all.findIndex(d=>nodeKey(d.firstElementChild)===k);if(i>=0){all[i].open=open;all.splice(i,1)}}
 if(focus)[...root.querySelectorAll(focus[0].split('|')[0])].filter(n=>nodeKey(n)===focus[0])[focus[1]]?.focus({preventScroll:true});
 window.scrollTo(0,y);
}
// Background updates wait while a dialog is open or something is being typed.
function paint(){
 header();const a=document.activeElement,root=$('#content');
 const typing=root.contains(a)&&a.matches('textarea,select,input:not([type=checkbox])')||[...root.querySelectorAll('input[type=password]')].some(i=>i.value);
 if($('#detail').open||typing){dirty=true;return}
 render()
}
const scrolls={};
history.scrollRestoration='manual';
function show(view,y=0){if(!VIEWS[view])view='home';state.view=view;drawnView='';render();window.scrollTo(0,y)}
function go(view){
 if(view!==state.view){scrolls[state.view]=window.scrollY;history.pushState({view},'')}
 show(view);$('#heading').focus({preventScroll:true})
}
// Back (swipe, button or browser) closes an open dialog first, then returns to the previous view and position.
function openDialog(full=false){const d=$('#detail');d.classList.toggle('full',full);if(!d.open){d.showModal();history.pushState({view:state.view,dialog:true},'')}d.scrollTop=0}
window.addEventListener('popstate',e=>{const d=$('#detail');if(d.open)d.close();const view=e.state?.view||'home';if(view!==state.view)show(view,scrolls[view]||0)});
function logout(show=true,revoke=true,keepFace=false){if(revoke)clearTrustedSession();else{state.remembered=false;state.rememberedExpires=0;}if(!keepFace&&(state.faceId||hasFace()))removeFace().catch(()=>notice('Kunde inte radera Face ID-inloggningen. Rensa webbplatsdata i Safari.'));faceKey=null;selectedDomain='all';cyberDraft='';cyberSave=false;$('#detailbody').replaceChildren();state.generation++;state.detail++;token='';Object.assign(state,{owner:'',repos:[],connected:false,write:false,busy:false,partial:false,updated:'',query:'',filter:'all',executive:null,executiveError:'',executiveKind:'',collectionKind:'',ciBusy:false,reportPeriod:'',executiveBusy:false,executiveCheckedAt:0,executiveReadAt:0,executiveCti:null,decisions:new Map(),loginAt:0,sessionNote:'',restoring:false,sso:false,ssoPending:null,faceId:false,faceExpires:0,faceError:''});ssoGrant=null;ssoFlow++;if($('#detail').open)$('#detail').close();if(show){notice('Utloggad. Token och hämtade uppgifter är borttagna.');go('settings')}}
async function githubFetch(secret,path,body){if(!path.startsWith('/')||path.startsWith('//'))throw Error('Ogiltig API-sökväg');let headers={Accept:'application/vnd.github+json',Authorization:'Bearer '+secret};if(body!==undefined)headers['Content-Type']='application/json';try{return await fetch('https://api.github.com'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})}catch{throw Object.assign(Error(navigator.onLine===false?'Enheten är offline':'Ingen kontakt med GitHub'),{offline:true})}}
async function gh(path,body,gen=state.generation,retry=true){if(checkTrustedExpiry())throw Error('Sessionen har upphört');if((state.remembered||!state.write)&&body!==undefined)throw Error('Inloggningen tillåter endast läsning. Logga in med skrivläge');if(gen!==state.generation||!token)throw Error('Anslut GitHub först');if(state.sso)await ssoFresh(gen);if(gen!==state.generation)throw Error('Session avslutad');const response=await githubFetch(token,path,body);if(gen!==state.generation)throw Error('Session avslutad');if(!response.ok){if(response.status===401&&state.sso&&retry){await ssoFresh(gen,true);return gh(path,body,gen,false)}if(response.status===401&&(state.remembered||state.faceId)){logout(true);notice('GitHub-inloggningen är inte längre giltig. Logga in igen.')}throw Object.assign(Error('GitHub HTTP '+response.status),{status:response.status})}return {data:response.status===204?null:await response.json(),next:(response.headers.get('Link')||'').includes('rel="next"'),scopes:response.headers.get('X-OAuth-Scopes')}}
async function pages(path,max,gen){let items=[],next=false;for(let i=1;i<=max;i++){let x=await gh(path+(path.includes('?')?'&':'?')+'per_page=100&page='+i,undefined,gen);if(!Array.isArray(x.data))throw Error('Oväntat API-svar');items.push(...x.data);next=x.next;if(!next)break}return {items,partial:next}}
const attempt=async f=>{try{return {ok:true,data:await f()}}catch(e){const [kind]=failure(e);return {ok:false,error:e.message,kind}}};
const ep=(owner,name)=>'/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(name);
async function loadRepos(login,gen){
 const list=await pages('/user/repos?affiliation=owner&sort=updated',10,gen),repos=list.items.filter(r=>r.owner?.login===login);
 if(login.toLowerCase()==='pilotens'&&!repos.some(r=>r.name.toLowerCase()==='cti')){const probe=await attempt(async()=>(await gh('/repos/pilotens/CTI',undefined,gen)).data);if(probe.ok&&probe.data?.private===true&&probe.data.owner?.login===login&&probe.data.name.toLowerCase()==='cti')repos.push(probe.data)}
 return {repos,partial:list.partial}
}
async function loadRuns(gen){
 const repos=state.repos;let cursor=0;state.ciBusy=true;
 await Promise.all(Array.from({length:Math.min(4,repos.length)},async()=>{while(cursor<repos.length&&gen===state.generation){const r=repos[cursor++];r.ci=await attempt(async()=>(await gh(ep(state.owner,r.name)+'/actions/runs?per_page=1',undefined,gen)).data.workflow_runs[0]||null)}}));
 if(gen===state.generation){state.ciBusy=false;paint()}
}
// Reports and tasks are shown as soon as they arrive; workflow runs are filled in afterwards.
async function refresh(){
 if(state.busy)return;if(!token){notice('Logga in med GitHub först.');go('settings');return}
 const gen=state.generation;let saving=Promise.resolve();state.busy=true;notice('');paint();
 try{
  const me=await gh('/user',undefined,gen);state.owner=me.data.login;saving=persistLogin(gen,me.scopes);
  const snapshot=readSnapshot(gen).then(()=>{if(gen===state.generation)paint()});
  const {repos,partial}=await loadRepos(state.owner,gen);if(gen!==state.generation)return;
  const before=new Map(state.repos.map(r=>[r.id,r.ci]));for(const r of repos)r.ci=before.get(r.id);
  Object.assign(state,{repos,partial,updated:new Date().toISOString()});
  const runs=loadRuns(gen);paint();
  await Promise.all([snapshot,runs,readCollection(gen).then(()=>{if(gen===state.generation)paint()})]);await saving;
  if(gen===state.generation){state.executiveCheckedAt=Date.now();if(state.sessionNote)notice(state.sessionNote);announce('Uppdaterad')}
 }catch(e){
  await saving;if(gen!==state.generation)return;
  // Nothing was read, so nothing may be reported as empty.
  const [kind,text]=failure(e);if(!state.executive)[state.executiveKind,state.executiveError]=[kind,text];if(!state.executiveCti)state.collectionKind=kind;
  if(state.remembered||state.faceId||(state.owner&&e.status!==401))notice('Kunde inte synka: '+e.message+'. Du är fortfarande inloggad. Tryck på uppdatera för att försöka igen.');
  else{logout(false);notice('Inloggningen misslyckades: '+e.message);go('settings')}
 }finally{if(gen===state.generation){state.busy=false;paint()}}
}
function showCount(name,r){return row(name,r.ok?(r.data.partial?'Minst ':'')+r.data.count:'Ej verifierat',el('span',r.ok?'muted':'warn',r.ok?'API-resultat':r.error))}
async function inspect(r,repositoryOnly=false){if(!state.connected)return;if(!repositoryOnly&&eligibleIntegrationRepo(r))return archiveDialog(r);let id=++state.detail,gen=state.generation,base=ep(state.owner,r.name),d=$('#detail'),body=$('#detailbody');$('#detailtitle').textContent=r.name;body.replaceChildren(panel('Repository',el('p','',(r.private?'Privat':'Publik')+' · '+r.default_branch+' · '+r.size+' KiB'),link('Öppna på GitHub ↗',r.html_url)));openDialog();let loading=el('p','','Hämtar detaljer…');body.append(loading);let count=async path=>{let v=await pages(base+path,3,gen);return {count:v.items.length,partial:v.partial}};let tasks={dependabot:()=>count('/dependabot/alerts?state=open'),code:()=>count('/code-scanning/alerts?state=open'),secret:()=>count('/secret-scanning/alerts?state=open'),rules:()=>count('/rulesets?includes_parents=true'),items:()=>pages(base+'/issues?state=open&sort=updated',3,gen),runs:async()=>(await gh(base+'/actions/runs?per_page=15',undefined,gen)).data.workflow_runs};let entries=await Promise.all(Object.entries(tasks).map(async([k,f])=>[k,await attempt(f)]));if(id!==state.detail||gen!==state.generation||!d.open)return;loading.remove();let x=Object.fromEntries(entries);body.append(panel('Säkerhetskontroller',showCount('Dependabot',x.dependabot),showCount('Code scanning',x.code),showCount('Secret scanning',x.secret),showCount('Synliga rulesets',x.rules),el('p','','Antal rulesets verifierar inte faktisk branch protection.')));let p=panel('Actions-körningar');if(x.runs.ok){for(let run of x.runs.data){let [c,t]=status({ci:{ok:true,data:run}});p.append(row(run.name||'Workflow',(run.head_branch||'–')+' · '+t,link('Visa ↗',run.html_url)))}if(!x.runs.data.length)p.append(el('p','','Inga körningar hittades.'))}else p.append(el('p','warn',x.runs.error));body.append(p);let i=panel('Öppna ärenden och pull requests');if(x.items.ok){for(let item of x.items.data.items)i.append(row('#'+item.number+' '+item.title,item.pull_request?'Pull request':'Issue',link('Visa ↗',item.html_url)));if(!x.items.data.items.length)i.append(el('p','','Inga öppna ärenden.'));if(x.items.data.partial)i.append(el('p','warn','Listan begränsad till 300 poster.'))}else i.append(el('p','warn',x.items.error));body.append(i);if(state.write&&!r.archived)body.append(issueForm(r,base,gen))}
function issueForm(r,base,gen){let f=el('form'),title=el('input'),body=el('textarea'),b=el('button','write','Skapa GitHub Issue'),result=el('p');title.required=true;title.maxLength=200;title.placeholder='Rubrik';title.setAttribute('aria-label','Rubrik');body.value='## Mål\n\n## Acceptanskriterier\n- [ ] \n\n## Testkrav\n';body.setAttribute('aria-label','Beskrivning');b.type='submit';f.append(title,body,b,result);f.addEventListener('submit',async e=>{e.preventDefault();if(!title.value.trim()||gen!==state.generation||!state.write||!confirm('Skapa ett GitHub Issue i '+state.owner+'/'+r.name+'?'))return;b.disabled=true;try{let x=(await gh(base+'/issues',{title:title.value.trim(),body:body.value},gen)).data;result.replaceChildren(el('span','good','Skapat: '),link('#'+x.number,x.html_url));title.value=''}catch(e){result.textContent=e.message}finally{b.disabled=false}});return panel('Skapa utvecklingsuppdrag',f)}
document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>go(b.dataset.view)));
$('#refresh').addEventListener('click',refresh);$('#account').addEventListener('click',()=>go('settings'));$('#back').addEventListener('click',()=>go(PARENT[state.view]||'home'));
$('#close').addEventListener('click',()=>$('#detail').close());
$('#detail').addEventListener('close',()=>{state.detail++;$('#detailbody').replaceChildren();if(history.state?.dialog)history.back();if(dirty)paint()});
$('#content').addEventListener('focusout',()=>setTimeout(()=>{if(dirty)paint()},0));
// Only the time of the last visit is stored, never what was shown.
const SEEN_KEY='app-factory:last-visit-v1';let leftAt=0;
try{state.since=Number(localStorage.getItem(SEEN_KEY))||0}catch{}
function rememberVisit(){if(!state.connected||!state.updated)return;leftAt=Date.now();try{localStorage.setItem(SEEN_KEY,String(leftAt))}catch{}}
window.addEventListener('pagehide',rememberVisit);
state.restoring=hasSessionMarker();if(savedCredential()&&!state.restoring&&!hasFace())state.view='settings';if(configureCtiNotionFromHash())state.view='reports';
history.replaceState({view:state.view},'');

// Check the public deployment independently of GitHub data synchronization.
const APP_VERSION='5.3';
function reloadLatest(){if(confirm('Ladda om appen? En sparad sjudagarssession återansluts automatiskt.')){const u=new URL(location.href);u.searchParams.set('refresh',String(Date.now()));location.replace(u.href)}}
function newerVersion(a,b){const p=String(a).split('.').map(Number),q=String(b).split('.').map(Number);if(!/^\d+\.\d+(?:\.\d+)?$/.test(String(a)))return false;for(let i=0;i<Math.max(p.length,q.length);i++){const d=(p[i]||0)-(q[i]||0);if(d!==0)return d>0}return false}
let versionChecking=false;
async function checkAppVersion(manual=false){if(versionChecking)return;versionChecking=true;try{const u=new URL('version.json',location.href);u.searchParams.set('_',String(Date.now()));const response=await fetch(u,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});if(!response.ok)throw Error();const v=await response.json();if(!/^\d+\.\d+(?:\.\d+)?$/.test(String(v.version)))throw Error();const banner=$('#app-update');banner.hidden=!newerVersion(v.version,APP_VERSION);if(!banner.hidden){$('#app-update-text').textContent='Ny appversion '+v.version+' finns publicerad.'}else if(manual)notice('Installerad version '+APP_VERSION+' · publicerad '+v.version+'.')}catch{if(manual)notice('Kunde inte kontrollera publicerad appversion.')}finally{versionChecking=false}}
$('#app-update-button').addEventListener('click',reloadLatest);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')rememberVisit();if(document.visibilityState==='visible'){if(leftAt&&Date.now()-leftAt>18e5){state.since=leftAt;paint()}checkAppVersion();if(checkTrustedExpiry())return;if(state.connected&&!state.busy&&Date.now()-state.executiveCheckedAt>60000)refreshExecutive()}});checkAppVersion();

// Refresh the private read model only while the unlocked app is visible.
window.addEventListener('online',()=>{if(state.connected&&!state.busy)refresh()});
setInterval(()=>{if(checkTrustedExpiry())return;if(document.visibilityState==='visible'&&state.connected&&!state.busy&&!$('#detail').open)refreshExecutive()},300000);

window.addEventListener('storage',e=>{if(e.key===FACE_MARKER&&state.faceId&&e.newValue!==String(state.faceExpires-FACE_DURATION)){logout(false,false,true);notice('Face ID-inloggningen har ändrats i en annan flik.');go('settings');return}if(e.key===SESSION_MARKER&&state.remembered){logout(false,false,true);notice('Enhetssessionen har ändrats eller låsts i en annan flik.');go('settings')}});
render();loadSsoConfig();restoreTrustedSession();checkFaceAvailable().then(()=>{if(state.view==='settings')render()});autoUnlockFace();
