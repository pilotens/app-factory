const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const source=fs.readFileSync('app.js','utf8');
const start=source.indexOf('const SESSION_DB='),end=source.indexOf('function lockApp()',start);
assert.ok(start>=0&&end>start);
const ctx=vm.createContext({crypto:webcrypto,utf8:new TextEncoder(),decoder:new TextDecoder()});
vm.runInContext(source.slice(start,end)+';globalThis.helpers={sealSession,openSession,validSessionTime,SESSION_DURATION}',ctx);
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
test('remembered sessions remain read only, require opt-in and revoke on logout',()=>{
 assert.match(source,/if\(state\.remembered&&body!==undefined\)throw/);
 assert.match(source,/if\(!consent\.checked\)return/);
 assert.match(source,/localStorage\.removeItem\(SESSION_MARKER\)/);
 assert.match(source,/localStorage\.getItem\(SESSION_MARKER\)!==String\(stored\.created\)/);
 assert.match(source,/function logout\(show=true,revoke=true\)\{if\(revoke\)clearTrustedSession/);
 assert.match(source,/render\(\);restoreTrustedSession\(\)/);
 assert.match(source,/response\.status===401&&state\.remembered/);
 assert.match(source,/state\.write=false;state\.remembered=true/);
});
