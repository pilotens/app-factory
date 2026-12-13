const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('operations.js','utf8');
const ctx=vm.createContext({URL});
vm.runInContext(source+';globalThis.helpers={defaultDomains,normalizePrefs,approvedJob,safeLaunch,eligibleIntegrationRepo,providerCheckLabel,validCtiReport}',ctx);
const h=ctx.helpers;
const json=x=>JSON.parse(JSON.stringify(x));
test('known domains and unknown projects',()=>{assert.deepEqual(json(h.defaultDomains('CTI')),['cyber']);assert.deepEqual(json(h.defaultDomains('Custombuild')),['products']);assert.deepEqual(json(h.defaultDomains('traceless')),['cyber','products']);assert.deepEqual(json(h.defaultDomains('new-game')),['unclassified'])});
test('preferences strip unrelated data and invalid categories',()=>{assert.deepEqual(json(h.normalizePrefs({'42':{domains:['games','games','invalid'],enabled:false,token:'fake'},'bad':{domains:['health']},'43':{domains:[]}})),{'42':{domains:['games'],enabled:false},'43':{domains:['unclassified'],enabled:true}})});
test('only explicit private CTI collector can be started',()=>{let r={name:'CTI',private:true,archived:false},w={path:'.github/workflows/cti-collect.yml',state:'active'};assert.equal(h.approvedJob(r,w),true);assert.equal(h.approvedJob({...r,private:false},w),false);assert.equal(h.approvedJob({...r,archived:true},w),false);assert.equal(h.approvedJob({...r,name:'Other'},w),false);assert.equal(h.approvedJob(r,{...w,path:'.github/workflows/deploy.yml'}),false);assert.equal(h.approvedJob(r,{...w,state:'disabled_manually'}),false)});

test('safe app launch addresses and favorite preferences',()=>{assert.equal(h.safeLaunch('https://example.com/app/'),'https://example.com/app/');for(const url of ['javascript:alert(1)','http://example.com','https://user:pass@example.com','https://example.com/?token=x','https://example.com/#secret'])assert.equal(h.safeLaunch(url),'');assert.deepEqual(json(h.normalizePrefs({'42':{domains:['games'],favorite:true,launch:'https://example.com/app/'}})),{'42':{domains:['games'],enabled:true,favorite:true,launch:'https://example.com/app/'}});assert.deepEqual(json(h.defaultDomains('constructor')),['unclassified'])});

test('provider check is scoped to private active CTI on main',()=>{const r={private:true,archived:false,name:'CTI',default_branch:'main'};assert.equal(h.eligibleIntegrationRepo(r),true);for(const x of [{...r,private:false},{...r,archived:true},{...r,name:'Other'},{...r,default_branch:'dev'}])assert.equal(h.eligibleIntegrationRepo(x),false)});
test('provider status reports only actual observed conclusions',()=>{assert.equal(h.providerCheckLabel(null)[0],'muted');assert.equal(h.providerCheckLabel({status:'in_progress'})[0],'warn');assert.equal(h.providerCheckLabel({status:'completed',conclusion:'success'})[0],'good');assert.equal(h.providerCheckLabel({status:'completed',conclusion:'failure'})[0],'warn');assert.equal(h.providerCheckLabel({status:'completed',conclusion:'skipped'})[0],'muted')});

test('CTI report validates required schema and date',()=>{const r={schema:'cti.report.v1',generated_at:'2026-12-13',items:[{id:'CVE-test'}]};assert.equal(h.validCtiReport(r),true);assert.equal(h.validCtiReport({...r,generated_at:'invalid'}),false);assert.equal(h.validCtiReport({...r,items:[null]}),false);assert.equal(h.validCtiReport({...r,schema:'other'}),false)});
