'use strict';
// Single sign-on with GitHub: the device flow of a read-only GitHub App. The owner taps "Logga in med GitHub",
// enters the short code on github.com and approves there (GitHub Mobile asks if a sign-in is needed).
// github.com's OAuth endpoints cannot be called from this page, so a relay (worker/sso-relay.js) forwards them.
// The relay address is public configuration in sso.json and must also be listed in the page's CSP connect-src.
let ssoConfig=null,ssoGrant=null,ssoFlow=0,ssoRefreshing=null;
const SSO_PREFIX='sso:';
function validSsoConfig(x){try{if(!x||typeof x!=='object'||typeof x.relay!=='string'||!x.relay)return null;const u=new URL(x.relay);if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||u.pathname!=='/')return null;return {relay:u.origin}}catch{return null}}
async function loadSsoConfig(){
 try{const r=await fetch('sso.json',{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});ssoConfig=r.ok?validSsoConfig(await r.json()):null}catch{ssoConfig=null}
 if(ssoConfig&&state.view==='settings'&&!state.connected)render()
}
const TOKEN_RE=/^ghu_[A-Za-z0-9_]{20,300}$/,REFRESH_RE=/^ghr_[A-Za-z0-9_]{20,300}$/;
// A user token from the GitHub App, with its expiry. Without expiry (expiring tokens switched off) x and rx are 0.
function grantFrom(x,now=Date.now()){
 if(!x||typeof x!=='object'||!TOKEN_RE.test(x.access_token))return null;
 const secs=v=>Number.isSafeInteger(v)&&v>0&&v<=4e7?v*1000:0,g={t:x.access_token,r:'',x:0,rx:0};
 if(secs(x.expires_in)){g.x=now+secs(x.expires_in);if(!REFRESH_RE.test(x.refresh_token))return null;g.r=x.refresh_token;g.rx=secs(x.refresh_token_expires_in)?now+secs(x.refresh_token_expires_in):0}
 return g
}
const grantSecret=g=>SSO_PREFIX+JSON.stringify(g);
function grantFromSecret(s){
 if(typeof s!=='string'||!s.startsWith(SSO_PREFIX))return null;
 try{const g=JSON.parse(s.slice(SSO_PREFIX.length));return g&&TOKEN_RE.test(g.t)&&(g.r===''||REFRESH_RE.test(g.r))&&Number.isSafeInteger(g.x)&&Number.isSafeInteger(g.rx)?{t:g.t,r:g.r,x:g.x,rx:g.rx}:null}catch{return null}
}
async function ssoRelay(path,body){
 if(!ssoConfig)throw Error('Inloggning med GitHub är inte inställd.');
 let r;try{r=await fetch(ssoConfig.relay+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{}),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'})}
 catch{throw Object.assign(Error(navigator.onLine===false?'Enheten är offline':'Ingen kontakt med inloggningstjänsten'),{offline:true})}
 let x=null;try{x=await r.json()}catch{}
 if(!x||typeof x!=='object')throw Error('Inloggningstjänsten svarade inte som väntat ('+r.status+').');
 return x
}
const SSO_ERRORS={access_denied:'Inloggningen avbröts i GitHub.',expired_token:'Koden hann gå ut. Försök igen.',incorrect_device_code:'Koden godtogs inte. Försök igen.',device_flow_disabled:'Enhetsinloggning är avstängd i GitHub-appen. Slå på "Enable Device Flow".',unsupported_grant_type:'Inloggningstjänsten är felinställd.',incorrect_client_credentials:'Inloggningstjänsten har fel client ID.'};
const ssoWait=ms=>new Promise(r=>setTimeout(r,ms));
// Starts a sign-in. The code is shown in Konto until GitHub answers, the code expires or the owner cancels.
async function startSso(){
 const flow=++ssoFlow,fail=msg=>{if(flow===ssoFlow){state.ssoPending=null;state.ssoError=msg;render()}};
 state.ssoError='';state.ssoPending={code:'',uri:''};render();
 let d;try{d=await ssoRelay('/device/code')}catch(e){return fail(e.message)}
 if(flow!==ssoFlow)return;
 if(d.error)return fail(SSO_ERRORS[d.error]||'GitHub svarade: '+d.error);
 if(typeof d.device_code!=='string'||!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(d.user_code)||d.verification_uri!=='https://github.com/login/device')return fail('GitHub svarade inte som väntat.');
 const end=Date.now()+Math.min(Number(d.expires_in)||900,900)*1000;let wait=Math.max(Number(d.interval)||5,5)*1000;
 state.ssoPending={code:d.user_code,uri:d.verification_uri};render();
 while(flow===ssoFlow){
  await ssoWait(wait);if(flow!==ssoFlow)return;
  if(Date.now()>end)return fail(SSO_ERRORS.expired_token);
  let x;try{x=await ssoRelay('/token',{device_code:d.device_code})}catch(e){if(e.offline)continue;return fail(e.message)}
  if(flow!==ssoFlow)return;
  if(x.error==='authorization_pending')continue;
  if(x.error==='slow_down'){wait=Math.max(wait+5000,(Number(x.interval)||0)*1000);continue}
  if(x.error)return fail(SSO_ERRORS[x.error]||'GitHub svarade: '+x.error);
  const g=grantFrom(x);if(!g)return fail('GitHub gav ingen giltig användartoken. Kontrollera att det är en GitHub App.');
  return finishSso(g)
 }
}
function cancelSso(){ssoFlow++;state.ssoPending=null;state.ssoError='';render()}
async function finishSso(g){
 logout(false);ssoGrant=g;token=g.t;state.connected=true;state.write=false;state.sso=true;state.loginAt=Date.now();go('home');await refresh()
}
// Renews the access token shortly before it expires. Another tab may already have renewed it: the stored
// session is read first, because GitHub accepts each refresh token only once.
function ssoFresh(gen=state.generation,force=false){
 if(!state.sso||!ssoGrant)return Promise.resolve();
 if(!force&&(!ssoGrant.x||Date.now()<ssoGrant.x-120000))return Promise.resolve();
 return ssoRefreshing||(ssoRefreshing=(async()=>{
  try{
   if(state.faceId){const g=await faceStoredGrant();if(gen!==state.generation)return;if(g&&g.t!==ssoGrant.t&&(!g.x||Date.now()<g.x-120000)){ssoGrant=g;token=g.t;return}}
   if(state.remembered){const c=await sessionOp(async()=>{const s=await sessionTransaction('readonly',x=>x.get(SESSION_RECORD));return s?openSession(s):null}).catch(()=>null);const g=grantFromSecret(c?.secret);if(gen!==state.generation)return;if(g&&g.t!==ssoGrant.t&&(!g.x||Date.now()<g.x-120000)){ssoGrant=g;token=g.t;return}}
   if(!ssoGrant.r||(ssoGrant.rx&&Date.now()>=ssoGrant.rx))return ssoEnded();
   const x=await ssoRelay('/refresh',{refresh_token:ssoGrant.r});if(gen!==state.generation)return;
   const g=grantFrom(x);if(!g)return ssoEnded();
   ssoGrant=g;token=g.t;
   if(state.faceId)await resealFace(gen).catch(()=>{});
   if(state.remembered){const record=await sealSession(grantSecret(g),state.rememberedExpires-SESSION_DURATION);if(gen===state.generation&&state.remembered)await sessionOp(()=>sessionTransaction('readwrite',s=>s.put(record,SESSION_RECORD)))}
  }finally{ssoRefreshing=null}
 })())
}
function ssoEnded(){logout(true);notice('Inloggningen med GitHub har gått ut. Logga in igen.');throw Error('Inloggningen har gått ut')}
function ssoPanel(){
 const p=state.ssoPending,box=section('Logga in med GitHub');
 if(p&&!p.code)box.append(el('p','','Hämtar en kod från GitHub…'),btn('Avbryt',cancelSso));
 else if(p){
  const code=el('p','sso-code',p.code);code.setAttribute('aria-label','Kod '+p.code.split('').join(' '));
  const open=btn('Kopiera koden och öppna GitHub',()=>{window.open(p.uri,'_blank','noopener,noreferrer');navigator.clipboard?.writeText(p.code).catch(()=>{})},'primary');
  box.append(el('p','','1. Tryck på knappen. Koden kopieras och GitHub öppnas.'),code,open,el('p','','2. Klistra in koden och godkänn. Om GitHub vill att du loggar in får du frågan i GitHub Mobile.'),el('p','muted','3. Kom tillbaka hit. Appen loggar in av sig själv.'),add(el('p','status-line'),el('span','warn','Väntar på godkännande i GitHub…')),btn('Avbryt',cancelSso));
 }else box.append(el('p','','Godkänn inloggningen i GitHub, med GitHub Mobile på telefonen. Ingen token behöver skrivas in. Inloggningen kan bara läsa och gäller i sju dagar på den här enheten.'),btn('Logga in med GitHub',startSso,'primary'),...(state.ssoError?[el('p','warn',state.ssoError)]:[]));
 return box
}
