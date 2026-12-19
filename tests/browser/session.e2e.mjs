// Real Chromium, real IndexedDB, real process restarts. Synthetic credentials, mocked GitHub API.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {chromium,serve,attach,mockApi,profileDir,login,TOKEN} from './harness.mjs';
const site=await serve(),DAY=864e5;let passed=0;
async function scenario(name,fn){
 const dir=profileDir(),api=mockApi(),errors=[];let ctx;
 const open=async(opt={})=>{ctx=await chromium.launchPersistentContext(dir,{viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'sv-SE'});await attach(ctx,api);if(opt.init)await ctx.addInitScript(opt.init,opt.arg);const page=ctx.pages()[0];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());if(opt.at)await page.clock.setFixedTime(opt.at);await page.goto(site.url);await page.waitForFunction(()=>!state.restoring&&!state.busy);return page};
 const close=()=>ctx.close();
 try{await fn({open,close,api,dir});assert.deepEqual(errors,[]);passed++;console.log('ok   '+name)}
 catch(e){process.exitCode=1;console.log('FAIL '+name+'\n     '+(e.stack||e))}
 finally{await ctx?.close().catch(()=>{});fs.rmSync(dir,{recursive:true,force:true})}
}
const st=p=>p.evaluate(()=>({connected:state.connected,remembered:state.remembered,expires:state.rememberedExpires,write:state.write,owner:state.owner,note:state.sessionNote,view:state.view,notice:document.querySelector('#notice').textContent,marker:localStorage.getItem('app-factory:trusted-session-enabled-v1')}));
const rows=p=>p.evaluate(()=>sessionTransaction('readonly',s=>s.count()));

await scenario('login → close browser → reopen restores without any extra step',async({open,close})=>{
 let p=await open();await login(p);const a=await st(p);assert.ok(a.remembered&&a.connected);assert.ok(Math.abs(a.expires-Date.now()-7*DAY)<60000);
 await close();p=await open();const b=await st(p);assert.ok(b.connected&&b.remembered&&!b.write);assert.equal(b.owner,'example');assert.equal(b.expires,a.expires,'reopening must not extend');
 await p.reload();await p.waitForFunction(()=>!state.restoring&&!state.busy);assert.equal((await st(p)).expires,a.expires)});
await scenario('valid on day 6, expired after 7 days, record deleted',async({open,close})=>{
 let p=await open();await login(p);await close();
 p=await open({at:Date.now()+6*DAY});assert.ok((await st(p)).connected);await close();
 p=await open({at:Date.now()+7*DAY+1000});const s=await st(p);assert.ok(!s.connected);assert.match(s.notice,/upphört/);assert.equal(s.view,'settings');assert.equal(s.marker,null);assert.equal(await rows(p),0)});
await scenario('session expires while the app is open',async({open})=>{
 const p=await open();await login(p);await p.clock.setFixedTime(Date.now()+7*DAY+1000);await p.evaluate(()=>checkTrustedExpiry());const s=await st(p);assert.ok(!s.connected);assert.equal(s.marker,null)});
await scenario('lock and forget both end the session permanently',async({open,close})=>{
 for(const fn of ['lockApp','forgetAndLogout']){let p=await open();await login(p);await p.evaluate(f=>globalThis.eval(f)(),fn);await p.evaluate(()=>sessionQueue);assert.equal(await rows(p),0);await close();p=await open();assert.ok(!(await st(p)).connected);await close()}});
await scenario('401 ends the session, offline and 5xx do not',async({open,close,api})=>{
 let p=await open();await login(p);await close();
 api.offline=true;p=await open();let s=await st(p);assert.ok(s.connected&&s.remembered);assert.match(s.notice,/fortfarande inloggad/);
 api.offline=false;await p.evaluate(()=>dispatchEvent(new Event('online')));await p.waitForFunction(()=>!state.busy&&state.owner==='example');
 api.status=502;await p.evaluate(()=>refresh());s=await st(p);assert.ok(s.connected&&s.remembered&&s.marker);await close();
 api.status=401;p=await open();s=await st(p);assert.ok(!s.connected);assert.match(s.notice,/inte längre giltig/);assert.equal(s.marker,null)});
await scenario('network failure straight after token check keeps the new session',async({open,close,api})=>{
 api.fail['/user/repos']=502;let p=await open();await login(p);let s=await st(p);assert.ok(s.connected&&s.remembered);api.fail={};await close();p=await open();assert.ok((await st(p)).connected)});
await scenario('rejected token is not stored',async({open,api})=>{
 api.status=401;const p=await open();await login(p);const s=await st(p);assert.ok(!s.connected&&!s.marker);assert.equal(await rows(p),0)});
await scenario('storage failure: login works and the reason is shown',async({open})=>{
 const p=await open({init:()=>{IDBFactory.prototype.open=function(){const r={};setTimeout(()=>r.onerror?.());return r}}});await login(p);const s=await st(p);assert.ok(s.connected&&!s.remembered);assert.match(s.notice,/kunde inte sparas/)});
await scenario('storage that never answers does not block login',async({open})=>{
 const p=await open({init:()=>{IDBFactory.prototype.open=function(){return {}}}});await login(p);const s=await st(p);assert.ok(s.connected&&!s.remembered);assert.match(s.notice,/svarar inte/)});
await scenario('race: lock during login leaves nothing behind',async({open,close,api})=>{
 api.delay['/user/repos']=300;let p=await open();await p.evaluate(()=>go('settings'));await p.getByPlaceholder('Fine-grained GitHub token').fill(TOKEN);
 await p.evaluate(()=>{document.querySelector('form').requestSubmit();setTimeout(lockApp,60)});await p.waitForTimeout(700);await p.evaluate(()=>sessionQueue);
 let s=await st(p);assert.ok(!s.connected&&!s.marker);assert.equal(await rows(p),0);await close();p=await open();assert.ok(!(await st(p)).connected)});
await scenario('race: lock in the same tick as the session write',async({open})=>{
 const p=await open();await login(p);
 for(let i=0;i<15;i++){await p.evaluate(async i=>{state.connected=true;token='synthetic';state.loginAt=Date.now();const w=enableTrustedSession().catch(()=>{});for(let n=0;n<i;n++)await new Promise(r=>setTimeout(r,0));logout(false);await w;await sessionQueue},i);assert.equal(await rows(p),0);assert.equal((await st(p)).marker,null)}});
await scenario('lock in one tab locks the other',async({open})=>{
 const p=await open();await login(p);const q=await p.context().newPage();await q.goto(site.url);await q.waitForFunction(()=>state.connected&&!state.busy);await p.evaluate(()=>lockApp());await q.waitForFunction(()=>!state.connected)});
await scenario('write mode and write scopes are never persisted',async({open,close,api})=>{
 let p=await open();await login(p,{write:true});let s=await st(p);assert.ok(s.write&&!s.remembered&&!s.marker);assert.match(s.notice,/Skrivläge/);assert.equal(await rows(p),0);await close();
 p=await open();assert.ok(!(await st(p)).connected);api.scopes='repo, workflow';await login(p);s=await st(p);assert.ok(s.connected&&!s.remembered);assert.match(s.notice,/skrivbehörighet/);assert.equal(await rows(p),0)});
await scenario('read session cannot POST, write mode can',async({open,close,api})=>{
 let p=await open();await login(p);await close();p=await open();
 assert.match(await p.evaluate(()=>gh('/repos/example/demo-app/issues',{title:'x'}).catch(e=>e.message)),/endast läsning/);assert.equal(api.writes.length,0);
 await p.evaluate(()=>logout(false));await login(p,{write:true});await p.evaluate(()=>gh('/repos/example/demo-app/issues',{title:'x'}));assert.equal(api.writes.length,1)});
await scenario('existing passphrase vault starts the session on unlock and survives lock',async({open,close})=>{
 const pass='En lang syntetisk lösenfras';let p=await open();await p.evaluate(async([t,x])=>localStorage.setItem(VAULT_ID,await sealCredential(t,false,x)),[TOKEN,pass]);await close();
 p=await open();await p.getByPlaceholder('Lösenfras',{exact:true}).fill(pass);await p.getByRole('button',{name:'Lås upp',exact:true}).click();await p.waitForFunction(()=>state.remembered&&!state.busy);await close();
 p=await open();assert.ok((await st(p)).connected);await p.evaluate(()=>lockApp());assert.ok(await p.evaluate(()=>!!savedCredential()));assert.ok(await p.getByPlaceholder('Lösenfras',{exact:true}).isVisible())});
await scenario('no plaintext token anywhere in the browser profile',async({open,close,dir})=>{
 const p=await open();await login(p);await p.waitForTimeout(300);await close();const hit=[];
 (function walk(d){for(const f of fs.readdirSync(d,{withFileTypes:true})){const q=path.join(d,f.name);if(f.isDirectory())walk(q);else if(f.isFile()){const raw=fs.readFileSync(q);if(raw.includes(TOKEN)||raw.includes(Buffer.from(TOKEN,'utf16le')))hit.push(q)}}})(dir);assert.deepEqual(hit,[])});
// NEXUS-024: the exact 167/168 hour boundary, reopening, network loss and the write lock, with read times shown.
await scenario('167 h: reopen and offline keep a read-only session; 168 h ends it',async({open,close,api})=>{
 const H=36e5;let p=await open();await login(p);const a=await st(p);await close();
 p=await open({at:a.expires-H});let s=await st(p);assert.ok(s.connected&&s.remembered&&!s.write);assert.equal(s.expires,a.expires,'reopening must not extend');
 assert.match(await p.locator('.age').first().textContent(),/Arbetskö sammanställd .*, läst /);
 assert.match(await p.evaluate(()=>gh('/repos/example/demo-app/issues',{title:'x'}).catch(e=>e.message)),/endast läsning/);assert.equal(api.writes.length,0);await close();
 api.offline=true;p=await open({at:a.expires-H});s=await st(p);assert.ok(s.connected&&s.remembered);assert.match(s.notice,/fortfarande inloggad/);
 const home=await p.locator('#content').textContent();assert.doesNotMatch(home,/Inget väntar|ej analyserat/);await close();api.offline=false;
 p=await open({at:a.expires});s=await st(p);assert.ok(!s.connected);assert.match(s.notice,/upphört/);assert.equal(s.marker,null);assert.equal(await rows(p),0);assert.equal(api.writes.length,0)});
site.close();console.log(passed+' passed');
