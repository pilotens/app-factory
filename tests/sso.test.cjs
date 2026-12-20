// GitHub sign-in (device flow): token handling in the app and the relay worker. Synthetic values only.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ctx=vm.createContext({URL,JSON,state:{}});
vm.runInContext(fs.readFileSync('sso.js','utf8')+';globalThis.h={validSsoConfig,grantFrom,grantSecret,grantFromSecret}',ctx);
const {h}=ctx,json=x=>JSON.parse(JSON.stringify(x));
const T='ghu_'+'a'.repeat(36),R='ghr_'+'b'.repeat(76);
test('relay address must be a bare https origin',()=>{
 assert.deepEqual(json(h.validSsoConfig({relay:'https://relay.example.workers.dev'})),{relay:'https://relay.example.workers.dev'});
 assert.deepEqual(json(h.validSsoConfig({relay:'https://relay.example.workers.dev/'})),{relay:'https://relay.example.workers.dev'});
 for(const relay of ['','http://relay.example','https://u:p@relay.example','https://relay.example/x','https://relay.example/?a=1','https://relay.example:8443','javascript:alert(1)',1])assert.equal(h.validSsoConfig({relay}),null,String(relay));
 assert.equal(h.validSsoConfig(null),null);assert.equal(h.validSsoConfig(JSON.parse(fs.readFileSync('sso.json','utf8'))),null,'shipped config keeps sign-in off until set up');
});
test('only GitHub App user tokens are accepted, with expiry and refresh token',()=>{
 const now=1e12,g=h.grantFrom({access_token:T,expires_in:28800,refresh_token:R,refresh_token_expires_in:15897600},now);
 assert.deepEqual(json(g),{t:T,r:R,x:now+28800e3,rx:now+15897600e3});
 assert.deepEqual(json(h.grantFrom({access_token:T},now)),{t:T,r:'',x:0,rx:0},'non-expiring token');
 for(const x of [{access_token:'ghp_'+'a'.repeat(36)},{access_token:'gho_'+'a'.repeat(36)},{access_token:T,expires_in:28800},{access_token:T,expires_in:28800,refresh_token:'x'},{error:'authorization_pending'},null])assert.equal(h.grantFrom(x,now),null,JSON.stringify(x));
});
test('stored sign-in round-trips and plain tokens are not mistaken for it',()=>{
 const g={t:T,r:R,x:5,rx:6};assert.deepEqual(json(h.grantFromSecret(h.grantSecret(g))),g);
 for(const s of [T,'sso:{','sso:'+JSON.stringify({t:'x',r:'',x:0,rx:0}),'sso:'+JSON.stringify({t:T,r:'bad',x:0,rx:0}),'sso:'+JSON.stringify({t:T,r:R,x:'1',rx:0})])assert.equal(h.grantFromSecret(s),null,s);
});
const ORIGIN='https://pilotens.github.io',env={CLIENT_ID:'Iv23liExample',ALLOWED_ORIGIN:ORIGIN};
async function call(path,body,{origin=ORIGIN,method='POST',upstream}={}){
 const {default:w}=await import('../worker/sso-relay.mjs');const seen=[];
 const res=await w.fetch(new Request('https://relay.example'+path,{method,headers:{Origin:origin,'Content-Type':'application/json'},body:method==='POST'?JSON.stringify(body??{}):undefined}),env,{},async(url,init)=>{seen.push([url,JSON.parse(init.body)]);return upstream?upstream(url,init):new Response(JSON.stringify({ok:true}),{status:200})});
 return {res,seen,body:res.status===204||res.status===403?null:await res.json()};
}
test('relay forwards exactly the three device-flow calls with its fixed client ID',async()=>{
 let r=await call('/device/code',{client_id:'other'});assert.equal(r.res.status,200);assert.deepEqual(r.seen,[['https://github.com/login/device/code',{client_id:'Iv23liExample'}]]);assert.equal(r.res.headers.get('Access-Control-Allow-Origin'),ORIGIN);
 r=await call('/token',{device_code:'a'.repeat(40)});assert.deepEqual(r.seen[0],['https://github.com/login/oauth/access_token',{client_id:'Iv23liExample',device_code:'a'.repeat(40),grant_type:'urn:ietf:params:oauth:grant-type:device_code'}]);
 r=await call('/refresh',{refresh_token:R});assert.deepEqual(r.seen[0][1],{client_id:'Iv23liExample',refresh_token:R,grant_type:'refresh_token'});
 assert.ok(!JSON.stringify(r.seen).includes('secret'),'no client secret anywhere');
});
test('relay refuses other origins, paths, methods and malformed input without calling GitHub',async()=>{
 for(const [path,body,opt,status] of [['/device/code',{},{origin:'https://evil.example'},403],['/device/code',{},{origin:null},403],['/user',{},{},404],['/device/code',{},{method:'GET'},405],['/token',{device_code:'../x'},{},400],['/refresh',{refresh_token:'ghp_x'},{},400],['/token',{},{},400]]){
  const r=await call(path,body,opt);assert.equal(r.res.status,status,path+JSON.stringify(opt));assert.equal(r.seen.length,0)}
 const pre=await call('/token',undefined,{method:'OPTIONS'});assert.equal(pre.res.status,204);assert.equal(pre.res.headers.get('Access-Control-Allow-Methods'),'POST');
});
test('relay passes GitHub answers through and reports an unreachable GitHub',async()=>{
 let r=await call('/token',{device_code:'a'.repeat(40)},{upstream:()=>new Response(JSON.stringify({error:'authorization_pending'}),{status:200})});assert.deepEqual(r.body,{error:'authorization_pending'});
 r=await call('/device/code',{},{upstream:()=>{throw Error('down')}});assert.equal(r.res.status,502);assert.equal(r.res.headers.get('Cache-Control'),'no-store');
});
