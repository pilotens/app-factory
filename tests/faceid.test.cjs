// Face ID sign-in: the PRF-derived key, the sealed record and its 30-day period. Synthetic values only.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const app=fs.readFileSync('app.js','utf8');
const b64src=app.slice(app.indexOf('function b64('),app.indexOf('async function vaultKey'));
const ctx=vm.createContext({crypto:webcrypto,utf8:new TextEncoder(),decoder:new TextDecoder(),btoa,atob,state:{}});
vm.runInContext(b64src+fs.readFileSync('faceid.js','utf8')+';globalThis.h={faceKeyFrom,sealFace,openFace,validFaceRecord,FACE_DURATION}',ctx);
const {h}=ctx,prf=n=>new Uint8Array(32).fill(n),id=new Uint8Array(32).fill(7),salt=new Uint8Array(32).fill(9);
test('key comes only from the PRF result and cannot be exported',async()=>{
 const k=await h.faceKeyFrom(prf(1));assert.equal(k.extractable,false);assert.equal(k.algorithm.name,'AES-GCM');
 await assert.rejects(webcrypto.subtle.exportKey('raw',k));
 await assert.rejects(h.faceKeyFrom(new Uint8Array(16)));await assert.rejects(h.faceKeyFrom(undefined));
});
test('sealed sign-in opens with the same Face ID key and not with another',async()=>{
 const now=Date.now(),k=await h.faceKeyFrom(prf(1)),r=await h.sealFace('synthetic-read-only-token',k,id,salt,now,now);
 assert.equal(r.expires-r.created,30*864e5);assert.ok(h.validFaceRecord(r,now));
 assert.equal(await h.openFace(r,k,now+1000),'synthetic-read-only-token');
 await assert.rejects(h.openFace(r,await h.faceKeyFrom(prf(2)),now+1000),/passar inte/);
 assert.doesNotMatch(Buffer.from(r.ciphertext).toString('latin1'),/synthetic/);
});
test('30-day period, record fields and timestamps are authenticated',async()=>{
 const now=Date.now(),k=await h.faceKeyFrom(prf(1)),r=await h.sealFace('t0ken-value',k,id,salt,now,now);
 assert.equal(await h.openFace(r,k,r.expires-1),'t0ken-value');
 await assert.rejects(h.openFace(r,k,r.expires));await assert.rejects(h.openFace(r,k,now-1));
 await assert.rejects(h.openFace({...r,created:r.created-1,expires:r.expires-1},k,now));
 await assert.rejects(h.openFace({...r,id:new Uint8Array(32).fill(8)},k,now),'credential ID is bound to the ciphertext');
 const bad=new Uint8Array(r.ciphertext.slice(0));bad[0]^=1;await assert.rejects(h.openFace({...r,ciphertext:bad.buffer},k,now));
 for(const x of [null,{...r,v:2},{...r,salt:new Uint8Array(16)},{...r,iv:new Uint8Array(8)}])assert.equal(h.validFaceRecord(x,now),false);
 await assert.rejects(h.sealFace('x',k,id,salt,now-31*864e5,now),'an old period cannot be resealed');
});
test('wiring: write mode is never stored, lock keeps Face ID, sign-out removes it',()=>{
 const face=fs.readFileSync('faceid.js','utf8');
 assert.match(face,/if\(!state\.connected\|\|!token\|\|state\.write\)/);
 assert.match(face,/userVerification:'required'/);assert.match(face,/authenticatorAttachment:'platform'/);
 assert.match(app,/function lockApp\(\)\{logout\(false,true,true\)/);
 assert.match(app,/if\(!keepFace&&\(state\.faceId\|\|hasFace\(\)\)\)removeFace\(\)/);
 assert.match(app,/if\(state\.remembered\|\|state\.faceId\)return;/,'no plain seven-day session while Face ID is on');
 assert.doesNotMatch(face,/localStorage\.setItem\(FACE_MARKER,[^)]*(token|secret)/);
});
