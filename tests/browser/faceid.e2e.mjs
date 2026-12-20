// Face ID sign-in in Chromium with a virtual platform authenticator (user verification + PRF). Synthetic token,
// mocked GitHub API; nothing leaves the machine. Proves the flow, not Safari, iOS or a physical Face ID sensor.
import assert from 'node:assert/strict';
import {chromium,serve,attach,mockApi,login,TOKEN} from './harness.mjs';
const site=await serve(),url=site.url.replace('127.0.0.1','localhost'),browser=await chromium.launch();let passed=0;
async function scenario(name,fn,{prf=true}={}){
 const errors=[],api=mockApi(),ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'sv-SE'});
 try{
  await attach(ctx,api);const p=await ctx.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>/Content Security|Refused/.test(m.text())&&errors.push(m.text()));p.on('dialog',d=>d.accept());
  const cdp=await ctx.newCDPSession(p);await cdp.send('WebAuthn.enable');
  const {authenticatorId}=await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',ctap2Version:'ctap2_1',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,hasPrf:prf,automaticPresenceSimulation:true}});
  const verified=v=>cdp.send('WebAuthn.setUserVerified',{authenticatorId,isUserVerified:v});
  const ready=()=>p.waitForFunction(()=>!state.restoring&&!state.busy);
  await p.goto(url);await ready();await fn({p,api,verified,ready,cdp,authenticatorId});assert.deepEqual(errors,[]);passed++;console.log('ok   '+name)
 }catch(e){process.exitCode=1;console.log('FAIL '+name+'\n     '+(e.stack||e))}finally{await ctx.close()}
}
const st=p=>p.evaluate(()=>({connected:state.connected,faceId:state.faceId,remembered:state.remembered,write:state.write,token,view:state.view,error:state.faceError,notice:document.querySelector('#notice').textContent,marker:localStorage.getItem('app-factory:faceid-v1'),plain:localStorage.getItem('app-factory:trusted-session-enabled-v1')}));
const stored=p=>p.evaluate(async()=>({face:!!await sessionTransaction('readonly',s=>s.get('faceid')),plain:!!await sessionTransaction('readonly',s=>s.get('current'))}));
const enable=async p=>{await p.evaluate(()=>go('settings'));await p.getByRole('button',{name:'Använd Face ID'}).click();await p.waitForFunction(()=>state.faceId||state.faceError)};

await scenario('turn on Face ID, reopen the app and unlock with Face ID',async({p,ready})=>{
 await login(p);let s=await st(p);assert.ok(s.connected&&s.remembered,'starts with the plain seven-day session');
 await enable(p);s=await st(p);assert.equal(s.error,'');assert.ok(s.faceId&&!s.remembered&&s.marker&&!s.plain);
 assert.deepEqual(await stored(p),{face:true,plain:false},'the token at rest is only behind Face ID');
 assert.match(await p.locator('#content').textContent(),/Appen öppnas med Face ID/);
 await p.reload();await ready();await p.waitForFunction(()=>state.connected||document.querySelector('#content').textContent.includes('Lås upp med Face ID'));
 if(!(await st(p)).connected){await p.getByRole('button',{name:'Lås upp med Face ID'}).click()}
 await p.waitForFunction(()=>state.connected&&!state.busy);s=await st(p);
 assert.ok(s.faceId&&!s.write&&!s.remembered);assert.equal(s.token,TOKEN);assert.equal(s.view,'home');assert.equal((await stored(p)).plain,false,'refresh does not recreate a plain session');
});
await scenario('lock asks for Face ID again; a cancelled Face ID keeps the app locked',async({p})=>{
 await login(p);await enable(p);await p.evaluate(()=>lockApp());await p.evaluate(()=>sessionQueue);
 let s=await st(p);assert.ok(!s.connected&&s.marker,'lock keeps Face ID');assert.equal(await p.evaluate(()=>token),'');
 await p.evaluate(()=>{const real=navigator.credentials.get.bind(navigator.credentials);navigator.credentials.get=o=>{navigator.credentials.get=real;return Promise.reject(new DOMException('cancelled','NotAllowedError'))}});await p.evaluate(()=>go('home'));await p.getByRole('button',{name:'Lås upp med Face ID'}).click();await p.waitForFunction(()=>state.faceError);
 s=await st(p);assert.ok(!s.connected);assert.equal(s.error,'Face ID avbröts eller tog för lång tid.');
 await p.getByRole('button',{name:'Lås upp med Face ID'}).click();await p.waitForFunction(()=>state.connected&&!state.busy);assert.equal((await st(p)).token,TOKEN);
});
await scenario('sign out removes the Face ID sign-in from the device',async({p})=>{
 await login(p);await enable(p);await p.evaluate(()=>go('settings'));await p.getByRole('button',{name:'Logga ut och glöm'}).click();await p.evaluate(()=>sessionQueue);
 const s=await st(p);assert.ok(!s.connected&&!s.faceId&&!s.marker);assert.deepEqual(await stored(p),{face:false,plain:false});
 await p.reload();await p.waitForFunction(()=>!state.restoring);assert.doesNotMatch(await p.locator('#content').textContent(),/Face ID/);
});
await scenario('turn off Face ID: the sign-in goes back to the plain seven-day session',async({p})=>{
 await login(p);await enable(p);await p.getByRole('button',{name:'Stäng av Face ID'}).click();await p.evaluate(()=>sessionQueue);
 let s=await st(p);assert.ok(s.connected&&!s.faceId&&!s.marker);await p.evaluate(()=>refresh());s=await st(p);assert.ok(s.remembered,'seven-day session is restored on the next sync');
});
await scenario('a new sign-in replaces the Face ID sign-in',async({p})=>{
 await login(p);await enable(p);await p.evaluate(()=>lockApp());await p.evaluate(()=>go('settings'));
 await p.getByRole('button',{name:'Logga in på annat sätt'}).click();await p.evaluate(()=>sessionQueue);await login(p,{token:'another_synthetic_token_for_tests'});
 const s=await st(p);assert.ok(s.connected&&!s.faceId&&!s.marker&&s.remembered);assert.equal((await stored(p)).face,false);
});
await scenario('write mode cannot be stored behind Face ID',async({p})=>{
 await login(p,{write:true});await p.evaluate(()=>go('settings'));assert.match(await p.locator('#content').textContent(),/bara användas för en inloggning som endast läser/);
 assert.equal(await p.getByRole('button',{name:'Använd Face ID'}).count(),0);
});
await scenario('device without PRF: clear message, still signed in for seven days',async({p})=>{
 await login(p);await p.evaluate(()=>go('settings'));const b=p.getByRole('button',{name:'Använd Face ID'});
 if(await b.count()){await b.click();await p.waitForFunction(()=>state.faceError);const s=await st(p);assert.match(s.error,/stöder inte/);assert.ok(s.connected&&s.remembered&&!s.marker)}
 else assert.match(await p.locator('#content').textContent(),/erbjuder inte Face ID/);
},{prf:false});
await scenario('Face ID panels fit a small phone with 200 % text: no overflow, 44 px targets',async({p})=>{
 await login(p);await p.setViewportSize({width:320,height:568});await p.evaluate(()=>{document.documentElement.style.fontSize='32px';go('settings')});
 const check=async()=>{const r=await p.evaluate(()=>({over:document.documentElement.scrollWidth>innerWidth,small:[...document.querySelectorAll('#content button')].filter(b=>b.offsetParent&&b.getBoundingClientRect().height<44).map(b=>b.textContent)}));assert.equal(r.over,false);assert.deepEqual(r.small,[])};
 await check();await p.evaluate(()=>enableFace());assert.ok((await st(p)).faceId);await check();await p.evaluate(()=>lockApp());await p.evaluate(()=>go('home'));await p.getByRole('button',{name:'Lås upp med Face ID'}).waitFor();await check();
});
await browser.close();site.close();console.log(passed+' passed');
