// App Factory sign-in relay (Cloudflare Worker, free plan).
// github.com's OAuth endpoints cannot be called from a web page on another origin, so this worker forwards
// exactly three requests of the GitHub device flow for one GitHub App. It holds no secret: the device flow and
// its refresh need only the public client ID. It stores and logs nothing. Tokens only pass through.
// Settings (Worker → Settings → Variables): CLIENT_ID = the GitHub App's client ID,
// ALLOWED_ORIGIN = https://pilotens.github.io
const GITHUB='https://github.com';
const ROUTES={
 '/device/code':(env)=>['/login/device/code',{client_id:env.CLIENT_ID}],
 '/token':(env,b)=>typeof b.device_code==='string'&&/^[A-Za-z0-9]{20,100}$/.test(b.device_code)&&['/login/oauth/access_token',{client_id:env.CLIENT_ID,device_code:b.device_code,grant_type:'urn:ietf:params:oauth:grant-type:device_code'}],
 '/refresh':(env,b)=>typeof b.refresh_token==='string'&&/^ghr_[A-Za-z0-9_]{20,300}$/.test(b.refresh_token)&&['/login/oauth/access_token',{client_id:env.CLIENT_ID,refresh_token:b.refresh_token,grant_type:'refresh_token'}]
};
export default {async fetch(request,env,ctx,upstream=fetch){
 const allowed=String(env.ALLOWED_ORIGIN||''),origin=request.headers.get('Origin');
 const cors={'Access-Control-Allow-Origin':allowed,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600','Vary':'Origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 const reply=(status,body)=>new Response(body===undefined?null:JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});
 if(!allowed||!env.CLIENT_ID||origin!==allowed)return new Response('Forbidden',{status:403,headers:{'Cache-Control':'no-store'}});
 if(request.method==='OPTIONS')return reply(204);
 if(request.method!=='POST')return reply(405,{error:'method_not_allowed'});
 const route=ROUTES[new URL(request.url).pathname];if(!route)return reply(404,{error:'not_found'});
 let body={};const text=await request.text();if(text.length>2000)return reply(413,{error:'too_large'});
 if(text)try{body=JSON.parse(text)}catch{return reply(400,{error:'bad_json'})}
 if(!body||typeof body!=='object')return reply(400,{error:'bad_request'});
 const target=route(env,body);if(!target)return reply(400,{error:'bad_request'});
 let answer;try{answer=await upstream(GITHUB+target[0],{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json','User-Agent':'app-factory-sso-relay'},body:JSON.stringify(target[1]),redirect:'error'})}
 catch{return reply(502,{error:'github_unreachable'})}
 let data;try{data=await answer.json()}catch{return reply(502,{error:'github_bad_response'})}
 return reply(answer.ok?200:answer.status,data)
}};
