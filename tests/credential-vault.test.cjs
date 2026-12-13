const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const source=fs.readFileSync('app.js','utf8');
const start=source.indexOf("const VAULT_ID="),end=source.indexOf("function passInput(",start);
assert.ok(start>=0&&end>start);
const storage=new Map();
const context=vm.createContext({crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,btoa,atob,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
vm.runInContext(source.slice(start,end)+';globalThis.vault={sealCredential,openCredential,savedCredential,forgetCredential,VAULT_ID}',context);
const v=context.vault,pass='A unique long test passphrase!',token='fake_token_for_unit_tests';
test('encrypt, restore and reject wrong password',async()=>{
 const record=await v.sealCredential(token,true,pass);
 assert.ok(!record.includes(token)&&!record.includes(pass));
 const decrypted=await v.openCredential(record,pass);
 assert.equal(decrypted.token,token);assert.equal(decrypted.write,true);
 await assert.rejects(v.openCredential(record,'incorrect passphrase'),/Fel lösenfras/);
 const corrupted=JSON.parse(record);const raw=Buffer.from(corrupted.ciphertext,'base64');raw[0]^=1;corrupted.ciphertext=raw.toString('base64');
 await assert.rejects(v.openCredential(JSON.stringify(corrupted),pass),/Fel lösenfras/);
});
test('fresh salt and IV, short passphrase rejected, read-only preference retained',async()=>{
 const a=await v.sealCredential(token,false,pass),b=await v.sealCredential(token,false,pass);
 assert.notEqual(JSON.parse(a).salt,JSON.parse(b).salt);assert.notEqual(JSON.parse(a).iv,JSON.parse(b).iv);
 assert.equal((await v.openCredential(a,pass)).write,false);
 await assert.rejects(v.sealCredential(token,false,'123456'),/12 tecken/);
});
test('forget removes encrypted vault',()=>{storage.set(v.VAULT_ID,'ciphertext');assert.equal(v.savedCredential(),'ciphertext');v.forgetCredential();assert.equal(v.savedCredential(),null)});
