const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const source=fs.readFileSync('app.js','utf8');
const start=source.indexOf('const SESSION_DB='),end=source.indexOf('function lockApp()',start);
assert.ok(start>=0&&end>start);
const ctx=vm.createContext({crypto:webcrypto,utf8:new TextEncoder(),decoder:new TextDecoder()});
vm.runInContext(source.slice(start,end)+';globalThis.helpers={sealSession,openSession,validSessionTime,SESSION_DURATION,writeScopes}',ctx);
const h=ctx.helpers;
test('session restores with a non-extractable key and expires at seven days',async()=>{
 const now=Date.now(),record=await h.sealSession('synthetic-read-only-token',now);
 assert.equal(record.key.extractable,false);
 assert.equal(record.expires-now,h.SESSION_DURATION);
 assert.equal((await h.openSession(record,now+1000)).secret,'synthetic-read-only-token');
 await assert.rejects(h.openSession(record,record.expires));
 await assert.rejects(h.openSession(record,now-1));
 await assert.rejects(webcrypto.subtle.exportKey('raw',record.key));
});
test('session ciphertext authenticates timestamps and rejects tampering',async()=>{
 const now=Date.now(),r=await h.sealSession('synthetic-read-only-token',now);
 await assert.rejects(h.openSession({...r,created:r.created-1,expires:r.expires-1},now));
 let bytes=new Uint8Array(r.ciphertext.slice(0));bytes[0]^=1;
 await assert.rejects(h.openSession({...r,ciphertext:bytes.buffer},now));
 await assert.rejects(h.openSession({...r,v:2},now));
 await assert.rejects(h.openSession(null,now));
});
test('period is counted from login and write scopes are recognised',async()=>{
 const login=Date.now()-60000,record=await h.sealSession('synthetic-read-only-token',login);
 assert.equal(record.expires,login+7*24*60*60*1000);
 assert.equal(h.writeScopes(null).length,0);assert.equal(h.writeScopes('').length,0);assert.equal(h.writeScopes('read:user, read:org, user:email').length,0);
 for(const x of ['repo','public_repo','read:user, workflow','write:packages','gist','user','admin:org'])assert.ok(h.writeScopes(x).length,x);
});
test('session starts without opt-in, stays read only and is revoked on logout',()=>{
 assert.doesNotMatch(source,/consent\.checked/);
 assert.match(source,/if\(\(state\.remembered\|\|!state\.write\)&&body!==undefined\)throw/);
 assert.match(source,/localStorage\.removeItem\(SESSION_MARKER\)/);
 assert.match(source,/localStorage\.getItem\(SESSION_MARKER\)!==String\(stored\.created\)/);
 assert.match(source,/function logout\(show=true,revoke=true,keepFace=false\)\{if\(revoke\)clearTrustedSession/);
 assert.match(source,/response\.status===401&&\(state\.remembered\|\|state\.faceId\)/);
});
test('NEXUS-024: valid after 167 hours, ended at exactly 168 hours',async()=>{
 const H=3600000,login=Date.UTC(2026,11,18,9,0),r=await h.sealSession('synthetic-read-only-token',login);
 assert.equal(h.SESSION_DURATION,168*H);
 assert.equal((await h.openSession(r,login+167*H)).secret,'synthetic-read-only-token');
 assert.equal((await h.openSession(r,login+168*H-1)).secret,'synthetic-read-only-token');
 await assert.rejects(h.openSession(r,login+168*H));
 assert.equal(h.validSessionTime(r.created,r.expires,login+167*H),true);assert.equal(h.validSessionTime(r.created,r.expires,login+168*H),false);
});
