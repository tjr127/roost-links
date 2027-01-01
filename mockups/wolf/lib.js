const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
const DIST='/tmp/wolf/repo/dist-test/',base=fs.readFileSync('/tmp/base.json','utf8');
const MT={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webmanifest':'application/json','.svg':'image/svg+xml'};
exports.open=async(user,N,mock,extra={})=>{
 const b=exports.b||(exports.b=await chromium.launch());
 const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block',...extra.ctx});
 await c.route('http://roost.test/**',r=>{let p=new URL(r.request().url()).pathname;if(p==='/')p='/index.html';const f=DIST+p.slice(1);fs.existsSync(f)?r.fulfill({body:fs.readFileSync(f),contentType:MT[path.extname(f)]||'text/plain'}):r.fulfill({status:404,body:''})});
 await c.route('https://script.google.com/**',r=>r.fulfill({body:base,contentType:'application/json',headers:{'access-control-allow-origin':'*'}}));
 await c.route(/supabase\.co/,r=>r.fulfill({status:200,body:'{"ok":false}',contentType:'application/json',headers:{'access-control-allow-origin':'*'}}));
 await c.addInitScript(([u,n,m,tab])=>{if(!localStorage.seeded){localStorage.seeded=1;localStorage.roostAuth=JSON.stringify({name:u,token:'',admin:u==='Ty',shared:true});localStorage.me=u;localStorage.roostTestNight=JSON.stringify(n);localStorage.roostWolfMock=JSON.stringify(m||{});localStorage.tab=tab}},[user,N,mock,extra.tab||'field']);
 const p=await c.newPage();p.on('pageerror',e=>console.log('ERR',e.message));
 await p.goto('http://roost.test/');await p.waitForFunction(()=>window.data&&document.querySelector('#tncard .tn'),null,{timeout:30000});
 await p.addStyleTag({content:'#testbar{display:none!important}'});await p.waitForTimeout(800);return p};
exports.cfg={fmt:'own',hcp:'net',allow:1,sides:'none',game:'',count:'net',pots:{team:0,low:5,wolf:5},tie:{team:'tb',low:'split'},tb:['putts','split'],teams:[],over:{},fun:{},wolf:['Clint','KOB','Ty','Nick'],by:'Ty',at:'2027-01-01T00:00:00Z'};
exports.men=['Clint','KOB','Ty','Nick'];
