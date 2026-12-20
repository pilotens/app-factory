// GitHub sign-in in Chromium: device code, approval, seven-day session, token renewal. Synthetic tokens,
// mocked relay and GitHub API; nothing leaves the machine.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {chromium,serve,attach,mockApi,profileDir} from './harness.mjs';
const RELAY='https://relay.example.test',DAY=864e5;
const site=await serve({'sso.json':JSON.stringify({relay:RELAY}),'index.html':t=>t.replace("connect-src 'self' https://api.github.com","connect-src 'self' https://api.github.com "+RELAY)});
let passed=0,n=0;const T=()=>'ghu_'+String(++n).padStart(36,'t'),R=()=>'ghr_'+String(n).padStart(76,'r');
function relay(over={}){return {pending:1,expires_in:28800,calls:[],answer:null,refreshes:0,deny:false,...over}}
async function attachRelay(ctx,r){
 await ctx.route(RELAY+'/**',async route=>{
  const req=route.request(),p=new URL(req.url()).pathname,cors={'access-control-allow-origin':'*','access-control-allow-headers':'content-type'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});r.calls.push(p);const body=req.postDataJSON()||{};
  const send=x=>route.fulfill({status:200,headers:cors,contentType:'application/json',body:JSON.stringify(x)});
  if(p==='/device/code')return send({device_code:'d'.repeat(40),user_code:'WDJB-MJHT',verification_uri:'https://github.com/login/device',expires_in:900,interval:5});
  if(p==='/token'){assert.equal(body.device_code,'d'.repeat(40));if(r.deny)return send({error:'access_denied'});if(r.pending-->0)return send({error:'authorization_pending'});r.answer={access_token:T(),expires_in:r.expires_in,refresh_token:R(),refresh_token_expires_in:15897600};return send(r.answer)}
  if(p==='/refresh'){r.refreshes++;assert.equal(body.refresh_token,r.answer.refresh_token,'uses the latest refresh token');r.answer={access_token:T(),expires_in:28800,refresh_token:R(),refresh_token_expires_in:15897600};return send(r.answer)}
  return route.fulfill({status:404,headers:cors});
 });
}
async function scenario(name,fn){
 const dir=profileDir(),api=mockApi(),r=relay(),errors=[],auth=[];let ctx,page,now=Date.now();
 const open=async()=>{ctx=await chromium.launchPersistentContext(dir,{viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'sv-SE'});await attach(ctx,api);await attachRelay(ctx,r);
  await ctx.route('https://github.com/**',x=>x.fulfill({status:200,contentType:'text/html',body:'<p>GitHub</p>'}));
  ctx.on('request',q=>{if(q.url().startsWith('https://api.github.com/user'))auth.push(q.headers().authorization)});
  const p=ctx.pages()[0];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>/Content Security|Refused/.test(m.text())&&errors.push(m.text()));page=p;await p.clock.install({time:now});await p.goto(site.url);await p.waitForFunction(()=>!state.restoring&&!state.busy);return p};
 try{await fn({open,close:async()=>{now=await page.evaluate(()=>Date.now())+1000;await ctx.close()},api,r,auth,dir});assert.deepEqual(errors,[]);passed++;console.log('ok   '+name)}
 catch(e){process.exitCode=1;console.log('FAIL '+name+'\n     '+(e.stack||e))}
 finally{await ctx?.close().catch(()=>{});fs.rmSync(dir,{recursive:true,force:true})}
}
const signIn=async(p,r)=>{await p.evaluate(()=>go('settings'));await p.getByRole('button',{name:'Logga in med GitHub',exact:true}).click();await p.getByText('WDJB-MJHT').waitFor();
 const [popup]=await Promise.all([p.context().waitForEvent('page'),p.getByRole('button',{name:'Kopiera koden och öppna GitHub'}).click()]);assert.equal(popup.url(),'https://github.com/login/device');await popup.close();
 for(let i=0;i<=r.pending;i++)await p.clock.runFor(5100);await p.waitForFunction(()=>state.connected&&!state.busy)};
const st=p=>p.evaluate(()=>({connected:state.connected,sso:state.sso,remembered:state.remembered,write:state.write,expires:state.rememberedExpires,owner:state.owner,view:state.view,notice:document.querySelector('#notice').textContent,token}));

await scenario('sign in with a code, approve in GitHub, stay signed in for seven days',async({open,close,r,auth})=>{
 let p=await open();await signIn(p,r);let s=await st(p);
 assert.ok(s.connected&&s.sso&&s.remembered&&!s.write);assert.equal(s.owner,'example');assert.equal(s.view,'home');assert.equal(s.token,r.answer.access_token);assert.ok(Math.abs(s.expires-Date.now()-7*DAY)<60000);
 assert.equal(auth.at(-1),'Bearer '+r.answer.access_token);assert.deepEqual(r.calls.filter(x=>x!=='/token'),['/device/code']);
 await close();p=await open();s=await st(p);assert.ok(s.connected&&s.sso&&s.remembered,'reopening restores the GitHub sign-in');assert.equal(s.token,r.answer.access_token);
 const t=await p.evaluate(()=>document.querySelector('#content').textContent);assert.doesNotMatch(t,/Logga in med GitHub/);await p.evaluate(()=>go('settings'));assert.match(await p.locator('#content').textContent(),/via GitHub-inloggning\. Endast läsning\./)});
await scenario('the access token is renewed before it expires and the renewal survives a restart',async({open,close,r,auth})=>{
 r.expires_in=60;let p=await open();await signIn(p,r);
 assert.equal(r.refreshes,1,'a token that expires within two minutes is renewed before use');const s=await st(p);assert.equal(s.token,r.answer.access_token);assert.equal(auth.at(-1),'Bearer '+s.token);
 await close();p=await open();assert.equal((await st(p)).token,s.token,'the renewed token was stored');assert.equal(r.refreshes,1)});
await scenario('GitHub answers 401: renew once and retry',async({open,api,r})=>{
 const p=await open();await signIn(p,r);const old=r.answer.access_token;
 await p.context().route('https://api.github.com/user',async x=>{if(x.request().headers().authorization==='Bearer '+old)return x.fulfill({status:401,headers:{'access-control-allow-origin':'*'},body:'{}'});return x.fallback()});
 await p.evaluate(()=>refresh());const s=await st(p);assert.ok(s.connected);assert.equal(r.refreshes,1);assert.notEqual(s.token,old)});
await scenario('declined in GitHub: nothing is stored and the reason is shown',async({open,r})=>{
 r.deny=true;const p=await open();await p.evaluate(()=>go('settings'));await p.getByRole('button',{name:'Logga in med GitHub',exact:true}).click();await p.getByText('WDJB-MJHT').waitFor();await p.clock.runFor(5100);
 await p.getByText('Inloggningen avbröts i GitHub.').waitFor();const s=await st(p);assert.ok(!s.connected&&!s.remembered);assert.equal(await p.evaluate(()=>sessionTransaction('readonly',x=>x.count())),0)});
await scenario('cancel stops polling',async({open,r})=>{
 const p=await open();await p.evaluate(()=>go('settings'));await p.getByRole('button',{name:'Logga in med GitHub',exact:true}).click();await p.getByText('WDJB-MJHT').waitFor();await p.getByRole('button',{name:'Avbryt'}).click();
 await p.clock.runFor(30000);assert.equal(r.calls.filter(x=>x==='/token').length,0);assert.ok(!(await st(p)).connected)});
await scenario('lock ends the GitHub sign-in on the device',async({open,close,r})=>{
 let p=await open();await signIn(p,r);await p.evaluate(()=>lockApp());await p.evaluate(()=>sessionQueue);await close();p=await open();assert.ok(!(await st(p)).connected)});
await scenario('sign-in panel fits a small phone with 200 % text: no overflow, 44 px targets',async({open})=>{
 const p=await open();await p.setViewportSize({width:320,height:568});await p.evaluate(()=>{document.documentElement.style.fontSize='32px';go('settings')});
 for(const step of ['start','code']){if(step==='code'){await p.getByRole('button',{name:'Logga in med GitHub',exact:true}).click();await p.getByText('WDJB-MJHT').waitFor()}
  const bad=await p.evaluate(()=>{const out=[];if(document.documentElement.scrollWidth>innerWidth)out.push('overflow');for(const n of document.querySelectorAll('#content button,#content a')){const r=n.getBoundingClientRect();if(r.width&&(r.height<43.5||r.width<43.5))out.push('small '+n.textContent)}return out});assert.deepEqual(bad,[],step)}});
site.close();console.log(passed+' passed');
