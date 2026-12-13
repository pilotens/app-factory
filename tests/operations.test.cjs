const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('operations.js','utf8');
const ctx=vm.createContext({URL});
vm.runInContext(source+';globalThis.helpers={defaultDomains,normalizePrefs,approvedJob,safeLaunch,eligibleIntegrationRepo,providerCheckLabel,validCtiReport,validEvidence,validDiscovery,validIntelligence,validChatTarget,buildCyberPrompt}',ctx);
const h=ctx.helpers;
const json=x=>JSON.parse(JSON.stringify(x));
test('known domains and unknown projects',()=>{assert.deepEqual(json(h.defaultDomains('CTI')),['cyber']);assert.deepEqual(json(h.defaultDomains('Custombuild')),['products']);assert.deepEqual(json(h.defaultDomains('traceless')),['cyber','products']);assert.deepEqual(json(h.defaultDomains('new-game')),['unclassified'])});
test('preferences strip unrelated data and invalid categories',()=>{assert.deepEqual(json(h.normalizePrefs({'42':{domains:['games','games','invalid'],enabled:false,token:'fake'},'bad':{domains:['health']},'43':{domains:[]}})),{'42':{domains:['games'],enabled:false},'43':{domains:['unclassified'],enabled:true}})});
test('only explicit private CTI collector can be started',()=>{let r={name:'CTI',private:true,archived:false},w={path:'.github/workflows/cti-collect.yml',state:'active'};assert.equal(h.approvedJob(r,w),true);assert.equal(h.approvedJob({...r,private:false},w),false);assert.equal(h.approvedJob({...r,archived:true},w),false);assert.equal(h.approvedJob({...r,name:'Other'},w),false);assert.equal(h.approvedJob(r,{...w,path:'.github/workflows/deploy.yml'}),false);assert.equal(h.approvedJob(r,{...w,state:'disabled_manually'}),false)});

test('safe app launch addresses and favorite preferences',()=>{assert.equal(h.safeLaunch('https://example.com/app/'),'https://example.com/app/');for(const url of ['javascript:alert(1)','http://example.com','https://user:pass@example.com','https://example.com/?token=x','https://example.com/#secret'])assert.equal(h.safeLaunch(url),'');assert.deepEqual(json(h.normalizePrefs({'42':{domains:['games'],favorite:true,launch:'https://example.com/app/'}})),{'42':{domains:['games'],enabled:true,favorite:true,launch:'https://example.com/app/'}});assert.deepEqual(json(h.defaultDomains('constructor')),['unclassified'])});

test('provider check is scoped to private active CTI on main',()=>{const r={private:true,archived:false,name:'CTI',default_branch:'main'};assert.equal(h.eligibleIntegrationRepo(r),true);for(const x of [{...r,private:false},{...r,archived:true},{...r,name:'Other'},{...r,default_branch:'dev'}])assert.equal(h.eligibleIntegrationRepo(x),false)});
test('provider status reports only actual observed conclusions',()=>{assert.equal(h.providerCheckLabel(null)[0],'muted');assert.equal(h.providerCheckLabel({status:'in_progress'})[0],'warn');assert.equal(h.providerCheckLabel({status:'completed',conclusion:'success'})[0],'good');assert.equal(h.providerCheckLabel({status:'completed',conclusion:'failure'})[0],'warn');assert.equal(h.providerCheckLabel({status:'completed',conclusion:'skipped'})[0],'muted')});

test('CTI report validates required schema and date',()=>{const r={schema:'cti.report.v1',generated_at:'2026-12-13',items:[{id:'CVE-test'}]};assert.equal(h.validCtiReport(r),true);assert.equal(h.validCtiReport({...r,generated_at:'invalid'}),false);assert.equal(h.validCtiReport({...r,items:[null]}),false);assert.equal(h.validCtiReport({...r,schema:'other'}),false)});

test('CTI prompt is scoped and writing requires explicit selection',()=>{const p=h.buildCyberPrompt('Analysera EPSS',false);assert.ok(p.includes('Analysera EPSS'));assert.ok(p.includes('Ändra inga filer'));assert.ok(p.includes('cti-results'));const save=h.buildCyberPrompt('Analysera EPSS',true);assert.ok(save.includes('reports/chatgpt-latest.json'));assert.ok(save.includes('utan dubbletter'));assert.throws(()=>h.buildCyberPrompt(' ',false));assert.throws(()=>h.buildCyberPrompt('x'.repeat(6001),false))});
test('chat handoff permits only normal ChatGPT conversation URLs without prompts or credentials',()=>{assert.equal(h.validChatTarget('https://chatgpt.com/'),'https://chatgpt.com/');const u='https://chatgpt.com/c/12345678-1234-1234-1234-123456789abc';assert.equal(h.validChatTarget(u),u);for(const x of ['https://chatgpt.com/?q=secret','https://chatgpt.com/share/test','https://chatgpt.com.evil.example/','https://a:b@chatgpt.com/','https://chatgpt.com/#secret','javascript:alert(1)'])assert.equal(h.validChatTarget(x),'')});

test('Cyber prompt rendering does not require repository access',()=>{assert.match(source,/if\(selectedDomain==='cyber'\)\{[^}]*root\.append\(cyberPromptPanel\(cti\)\)/);assert.match(source,/function ctiAccessPanel\(/)});

test('evidence schema is bounded and rejects malformed rows',()=>{assert.equal(h.validEvidence({schema:'cti.evidence.v1',documents:[{id:'a'}],cve_correlations:[]}),true);assert.equal(h.validEvidence({schema:'cti.evidence.v1',documents:[null],cve_correlations:[]}),false);assert.equal(h.validEvidence({schema:'cti.evidence.v1',documents:Array(151).fill({}),cve_correlations:[]}),false)});

test('discovery schema bounds candidate list',()=>{assert.equal(h.validDiscovery({schema:'cti.discovery.v1',sources:[],candidates:[]}),true);assert.equal(h.validDiscovery({schema:'cti.discovery.v1',sources:[],candidates:Array(401).fill({})}),false);assert.equal(h.validDiscovery({schema:'other',sources:[],candidates:[]}),false)});

test('intelligence schema bounds and rejects malformed rows',()=>{let x={schema:'cti.intelligence.v1',counts:{},indicators:[],techniques:[],actors:[],timelines:[],history:[]};assert.equal(h.validIntelligence(x),true);assert.equal(h.validIntelligence({...x,indicators:[null]}),false);assert.equal(h.validIntelligence({...x,history:Array(351).fill({})}),false)});
