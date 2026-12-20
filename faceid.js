'use strict';
// Face ID sign-in: a passkey on this device unlocks the stored read-only sign-in. The passkey's PRF output
// (WebAuthn "prf" extension, iOS 18+) is turned into an AES-256-GCM key with HKDF. Without Face ID the key
// does not exist anywhere, so the stored token cannot be decrypted by the page alone, unlike the plain
// seven-day session. Only the ciphertext, the credential ID and the random PRF salt are stored.
const FACE_RECORD='faceid',FACE_MARKER='app-factory:faceid-v1',FACE_DURATION=30*24*60*60*1000,FACE_INFO='app-factory face id v1';
let faceKey=null,faceBusy=false,faceAuto=true;
const faceBytes=n=>crypto.getRandomValues(new Uint8Array(n));
function faceAAD(id,created,expires){return utf8.encode(FACE_RECORD+'|'+b64(id)+'|'+created+'|'+expires)}
function validFaceTime(created,expires,now=Date.now()){return Number.isSafeInteger(created)&&Number.isSafeInteger(expires)&&expires-created===FACE_DURATION&&created<=now&&now<expires}
// HKDF turns the 32-byte PRF result into a non-extractable AES key that lives only in memory.
async function faceKeyFrom(prf){
 if(!prf||prf.byteLength!==32)throw Error('Enheten gav ingen nyckel för Face ID.');
 const material=await crypto.subtle.importKey('raw',prf,'HKDF',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(32),info:utf8.encode(FACE_INFO)},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function sealFace(secret,key,id,salt,created,now=Date.now()){
 if(typeof secret!=='string'||!secret.trim()||secret.length>4096)throw Error('Ogiltig token.');
 const expires=created+FACE_DURATION;if(!validFaceTime(created,expires,now))throw Error('Face ID-perioden har gått ut.');
 const iv=faceBytes(12),ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:faceAAD(id,created,expires)},key,utf8.encode(secret));
 return {v:1,id:new Uint8Array(id),salt:new Uint8Array(salt),created,expires,iv,ciphertext};
}
function validFaceRecord(r,now=Date.now()){return !!r&&r.v===1&&r.id?.byteLength>=16&&r.id.byteLength<=1024&&r.salt?.byteLength===32&&r.iv?.byteLength===12&&r.ciphertext?.byteLength>=16&&r.ciphertext.byteLength<=16384&&validFaceTime(r.created,r.expires,now)}
async function openFace(r,key,now=Date.now()){
 if(!validFaceRecord(r,now))throw Error('Face ID-inloggningen har upphört eller är ogiltig.');
 let clear;try{clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:r.iv,additionalData:faceAAD(r.id,r.created,r.expires)},key,r.ciphertext)}catch{throw Error('Face ID-nyckeln passar inte den sparade inloggningen.')}
 const secret=decoder.decode(clear);if(!secret.trim()||secret.length>4096)throw Error('Ogiltig sparad inloggning.');
 return secret
}
function faceMarker(){try{return localStorage.getItem(FACE_MARKER)||''}catch{return ''}}
const hasFace=()=>!!faceMarker();
function faceSupported(){return typeof window!=='undefined'&&!!window.PublicKeyCredential&&!!navigator.credentials&&window.isSecureContext}
let faceAvailable=null;
async function checkFaceAvailable(){
 if(!faceSupported())return faceAvailable=false;
 try{
  if(!await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())return faceAvailable=false;
  // Safari 18.4+ and Chrome can say up front whether the PRF extension exists; older versions find out at setup.
  if(PublicKeyCredential.getClientCapabilities){const c=await PublicKeyCredential.getClientCapabilities();if(c&&c['extension:prf']===false)return faceAvailable=false}
  return faceAvailable=true
 }catch{return faceAvailable=false}
}
// Plain-language reasons for WebAuthn errors. NotAllowedError also covers "cancelled" and "timed out".
function faceFailure(e){
 if(e?.name==='NotAllowedError')return 'Face ID avbröts eller tog för lång tid.';
 if(e?.name==='InvalidStateError')return 'Enheten har redan en nyckel för App Factory. Försök igen.';
 if(e?.name==='SecurityError')return 'Face ID kräver appens riktiga HTTPS-adress.';
 if(e?.name==='NotSupportedError')return 'Enheten stöder inte Face ID-inloggning här.';
 return e?.message||'Face ID misslyckades.'
}
async function facePrf(id,salt){
 const a=await navigator.credentials.get({publicKey:{challenge:faceBytes(32),rpId:location.hostname,allowCredentials:[{type:'public-key',id}],userVerification:'required',timeout:60000,extensions:{prf:{eval:{first:salt}}}}});
 const first=a?.getClientExtensionResults?.().prf?.results?.first;
 if(!first)throw Error('Enheten stöder inte Face ID-nycklar i webbappar (kräver iOS 18 eller senare).');
 return first
}
const faceSecret=()=>state.sso&&ssoGrant?grantSecret(ssoGrant):token;
async function storeFace(record){
 await sessionOp(()=>sessionTransaction('readwrite',s=>s.put(record,FACE_RECORD)));
 try{localStorage.setItem(FACE_MARKER,String(record.created))}catch{await removeFace();throw Error('Webbplatsdata är blockerad.')}
}
function removeFace(){faceKey=null;try{localStorage.removeItem(FACE_MARKER)}catch{}return sessionOp(()=>sessionTransaction('readwrite',s=>s.delete(FACE_RECORD)))}
// Creates the passkey (Face ID once or twice) and moves the stored sign-in behind it. The plain
// seven-day session is removed, so from now on opening the app needs Face ID.
async function enableFace(){
 if(faceBusy)return;
 if(!state.connected||!token||state.write){state.faceError='Face ID kan bara användas för en inloggning som endast läser.';return render()}
 const gen=state.generation,current=token;faceBusy=true;state.faceError='';render();
 try{
  const salt=faceBytes(32);
  const c=await navigator.credentials.create({publicKey:{rp:{name:'App Factory',id:location.hostname},user:{id:faceBytes(16),name:'app-factory',displayName:'App Factory'},challenge:faceBytes(32),
   pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'required',requireResidentKey:true,userVerification:'required'},attestation:'none',timeout:60000,extensions:{prf:{eval:{first:salt}}}}});
  const ext=c?.getClientExtensionResults?.().prf;
  if(!ext?.enabled)throw Error('Enheten stöder inte Face ID-nycklar i webbappar (kräver iOS 18 eller senare). Du är fortfarande inloggad i sju dagar.');
  const id=new Uint8Array(c.rawId);
  const prf=ext.results?.first||await facePrf(id,salt);
  if(gen!==state.generation||token!==current)throw Error('Sessionen ändrades.');
  const key=await faceKeyFrom(prf),created=Date.now(),record=await sealFace(faceSecret(),key,id,salt,created);
  if(gen!==state.generation||token!==current)throw Error('Sessionen ändrades.');
  await storeFace(record);
  await clearTrustedSession().catch(()=>{});
  faceKey=key;state.faceId=true;state.faceExpires=record.expires;state.sessionNote='';
  notice('Face ID är på. Nästa gång låser du upp appen med Face ID.')
 }catch(e){if(gen===state.generation)state.faceError=faceFailure(e)}
 finally{faceBusy=false;if(gen===state.generation)render()}
}
async function unlockFace(auto=false){
 if(faceBusy)return;faceBusy=true;state.faceError='';faceAuto=false;render();
 try{
  const r=await sessionOp(()=>sessionTransaction('readonly',s=>s.get(FACE_RECORD)));
  if(!r||String(r.created)!==faceMarker()||!validFaceRecord(r)){await removeFace().catch(()=>{});state.faceError='Face ID-inloggningen har upphört. Logga in igen.';return}
  const key=await faceKeyFrom(await facePrf(new Uint8Array(r.id),new Uint8Array(r.salt)));
  const secret=await openFace(r,key);
  logout(false,false,true);
  const g=grantFromSecret(secret);if(g){ssoGrant=g;token=g.t;state.sso=true}else token=secret;
  faceKey=key;Object.assign(state,{connected:true,write:false,faceId:true,faceExpires:r.expires,loginAt:r.created});
  if(state.view==='settings')state.view='home';
  faceBusy=false;await refresh();return
 }catch(e){if(!(auto&&e?.name==='NotAllowedError'))state.faceError=faceFailure(e)}
 finally{faceBusy=false;render()}
}
// The SSO access token is renewed every eight hours; the renewed grant is sealed again with the key in memory.
async function resealFace(gen){
 if(!state.faceId||!faceKey)return;
 const r=await sessionOp(()=>sessionTransaction('readonly',s=>s.get(FACE_RECORD)));if(!validFaceRecord(r)||gen!==state.generation)return;
 const next=await sealFace(faceSecret(),faceKey,r.id,r.salt,r.created);
 if(gen===state.generation&&state.faceId)await sessionOp(()=>sessionTransaction('readwrite',s=>s.put(next,FACE_RECORD)))
}
// Another tab may have renewed the grant already; GitHub accepts each refresh token only once.
async function faceStoredGrant(){
 if(!state.faceId||!faceKey)return null;
 try{const r=await sessionOp(()=>sessionTransaction('readonly',s=>s.get(FACE_RECORD)));return grantFromSecret(await openFace(r,faceKey))}catch{return null}
}
function disableFace(){removeFace().catch(()=>notice('Kunde inte radera Face ID-inloggningen. Rensa webbplatsdata i Safari.'));state.faceId=false;state.faceExpires=0;notice('Face ID är avstängt. Logga in igen nästa gång, eller slå på Face ID på nytt.');render()}
function faceExpired(now=Date.now()){return state.faceId&&(!state.faceExpires||now>=state.faceExpires)}
function facePanel(){
 const p=section('Face ID');
 if(state.faceId)p.append(el('p','good','På till '+new Date(state.faceExpires).toLocaleString('sv-SE',{dateStyle:'medium',timeStyle:'short'})),el('p','','Appen öppnas med Face ID. Inloggningen är krypterad med en nyckel som bara Face ID kan ta fram. Lås appen när du är klar, så krävs Face ID nästa gång.'),btn('Stäng av Face ID',()=>{if(confirm('Stäng av Face ID? Den sparade inloggningen raderas från enheten.'))disableFace()}));
 else if(state.write)p.append(el('p','muted','Face ID kan bara användas för en inloggning som endast läser. Logga in utan skrivläge för att slå på det.'));
 else if(faceAvailable===false)p.append(el('p','muted','Den här enheten eller webbläsaren erbjuder inte Face ID för webbappar. På iPhone krävs iOS 18 eller senare och appens riktiga adress.'));
 else p.append(el('p','','Lås upp App Factory med Face ID i stället för att logga in igen. Gäller i 30 dagar på den här enheten. Inloggningen kan bara läsa.'),btn(faceBusy?'Väntar på Face ID…':'Använd Face ID',enableFace,'primary'));
 if(state.faceError)p.append(el('p','warn',state.faceError));
 return p
}
function faceUnlockPanel(){
 return add(el('section','next'),el('h2','','Lås upp med Face ID'),el('p','','Din inloggning är sparad på enheten och skyddad med Face ID.'),btn(faceBusy?'Väntar på Face ID…':'Lås upp med Face ID',()=>unlockFace(),'primary'),...(state.faceError?[el('p','warn',state.faceError)]:[]),btn('Logga in på annat sätt',()=>{if(confirm('Radera Face ID-inloggningen och logga in på nytt?')){removeFace().finally(()=>{state.faceError='';go('settings')})}}))
}
// Safari may allow Face ID on page load; if it needs a tap first the button is shown instead.
function autoUnlockFace(){if(faceAuto&&hasFace()&&!state.connected&&document.visibilityState==='visible')unlockFace(true)}
