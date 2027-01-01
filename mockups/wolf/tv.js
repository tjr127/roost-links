const {chromium}=require('playwright'),fs=require('fs');const {B,cards}=JSON.parse(fs.readFileSync('/tmp/wolf/night.json'));
const html=fs.readFileSync('/tmp/wolf/ticker.html','utf8'),men=B.order;
const J=a=>a.length<3?a.join(' and '):a.slice(0,-1).join(', ')+' and '+a.at(-1),sg=n=>n===0?'E':n>0?'+'+n:'-'+(-n);
const tp=(m,t,k)=>{const c=cards.find(c=>c.name===m);let s=0;for(let i=0;i<t;i++)s+=Number(c.holes[i][k])-Number(c.holes[i].par);return s};
const pts=t=>t?B.rows[t-1].pts:Object.fromEntries(men.map(m=>[m,0]));
const byPts=t=>men.slice().sort((a,b)=>pts(t)[b]-pts(t)[a]);
const pl=(v,m,lo)=>{const u=men.filter(q=>lo?v[q]<v[m]:v[q]>v[m]).length+1,t=men.filter(q=>v[q]===v[m]).length>1;return (t?'T':'')+u+['','st','nd','rd','th'][u]};
const lst=(order,t)=>order.map((m,i)=>({n:m,net:sg(tp(m,t,'n')),gross:sg(tp(m,t,'g')),thru:String(t),deck:i===1}));
const px=t=>({tag:'Wolf points',p:byPts(t).map(m=>({n:m,v:String(pts(t)[m]),l:pts(t)[m]===pts(t)[byPts(t)[0]]})),xs:'',x:''});
const netV=t=>Object.fromEntries(men.map(m=>[m,tp(m,t,'n')]));
const night=(m,t,rows)=>({nt:{t:m+"'s night",m:[],pr:[{l:'Wolf',v:`${pts(t)[m]}, ${pl(pts(t),m)}`,c:pts(t)[m]===Math.max(...Object.values(pts(t)))?'g':''},...rows,{l:'Low net',v:`${pl(netV(t),m,true)}, ${sg(netV(t)[m])}`}]}});
const pgLow=t=>({k:'low',t:'Low net',i:men.slice().sort((a,b)=>netV(t)[a]-netV(t)[b]).map((m,i)=>({n:m,v:sg(netV(t)[m]),g:i===0}))});
const sides=r=>({k:'wolf',t:'Hole '+r.h,x:r.pick==='lone'?r.wolf+' alone against '+J(r.oth):J(r.side)+' against '+J(r.oth)});
const base={on:true,frame:true};const r7=B.rows[6],r14=B.rows[13],r17=B.rows[16];
console.log(JSON.stringify({r7,r14,r17,fin:B.pts}));
const up=(m,h,shot,dist,x={})=>({hole:h,shot,dist,...x});
const n5=cards.find(c=>c.name==='Nick').holes[4],RES=({'-1':'Birdie',0:'Par',1:'Bogey',2:'Double bogey',3:'Triple bogey'})[n5.g-n5.par];console.log('hole5',JSON.stringify(n5),JSON.stringify(B.rows[4]));
const S={
 'tv-1-before':{on:true,pre:{day:'Casual night',course:'Whistling Straits',info:'18 holes, net',casual:true,game:'',teams:[],players:men.map(n=>({n,t:'Long tees'})),games:[{n:'Wolf',d:`Pick a partner or go alone. ${men[0]} is first.`,m:'$5 a man, $20 pot'},{n:'Low net',d:'Best net takes the pot',m:'$5 a man, $20 pot'}]}},
 'tv-2-wolf-on-tee':{...base,who:'Ty',up:up('Ty',7,'Shot 1','185 yards'),list:lst(['Ty','KOB','Nick','Clint'],6),fr:night('Ty',6,[{l:'This hole',v:'The wolf',c:'a'}]),px:px(6),pg:[{k:'wolf',t:'Hole 7',x:'Ty picks a partner after the tee shots, or goes alone'}],card:{hole:7,par:3,yards:185,note:'Ty is the wolf and tees off first.'}},
 'tv-3-pick-is-in':{...base,who:'Nick',up:up('Nick',7,'Shot 2','31 yards'),list:lst(['Nick','Clint','KOB','Ty'],6),fr:night('Nick',6,[{l:'With',v:'Ty',c:'a'},{l:'A win',v:'2 points'}]),px:px(6),pg:[sides(r7)],fl:{say:'Ty takes Nick, against '+J(r7.oth),big:true}},
 'tv-4-playing-the-hole':{...base,who:'Clint',up:up('Clint',7,'Shot 2','24 yards'),list:lst(['Clint','KOB','Nick','Ty'],6),fr:night('Clint',6,[{l:'With',v:'KOB',c:'a'},{l:'A win',v:'3 points'}]),px:px(6),pg:[sides(r7)]},
 'tv-5-hole-won':{...base,who:'Ty',up:up('Ty',7,'Birdie','1 putt',{flash:true,label:'Hole 7'}),list:lst(['Ty','Nick','KOB','Clint'],7).map((x,i)=>({...x,deck:false})),fr:night('Ty',7,[{l:'Won here',v:'2 points',c:'g'}]),px:px(7),pg:[sides(r7)],fl:{say:`${J(r7.win)} win hole 7, ${r7.each} points each`}},
 'tv-9-tied-hole':{...base,who:'Nick',up:up('Nick',5,RES,'2 putts',{flash:true,label:'Hole 5'}),list:lst(['Nick','Clint','KOB','Ty'],5).map(x=>({...x,deck:false})),fr:night('Nick',5,[{l:'Hole 5',v:'Tied'}]),px:px(5),pg:[sides(B.rows[4])],fl:{say:'Hole 5 is tied, no points'}},
 'tv-6-lone-wolf':{...base,who:r14.oth[0],up:up('',14,'Shot 2','142 yards'),list:lst([...r14.oth,r14.wolf],13),fr:night(r14.oth[0],13,[{l:'Against',v:r14.wolf+' alone',c:'a'},{l:'A win',v:'1 point'}]),px:px(13),pg:[sides(r14)],fl:{say:`${r14.wolf} goes alone against ${J(r14.oth)}`,big:true}},
 'tv-7-last-place':{...base,who:r17.wolf,up:up('',17,'Shot 1','165 yards'),list:lst([r17.wolf,...men.filter(m=>m!==r17.wolf)],16),fr:night(r17.wolf,16,[{l:'This hole',v:'The wolf',c:'a'}]),px:px(16),pg:[{k:'wolf',t:'Hole 17',x:r17.wolf+' picks a partner after the tee shots, or goes alone'}],card:{hole:17,par:3,yards:165,note:`Last place is the wolf on 17 and 18. That's ${r17.wolf}.`}},
 'tv-8-final':{on:true,final:{title:'Casual night, Friday, Jan 1',course:'Whistling Straits, 18',casual:true,rows:men.slice().sort((a,b)=>netV(18)[a]-netV(18)[b]).map(m=>{const c=cards.find(c=>c.name===m),q=k=>c.holes.reduce((a,x)=>a+Number(x[k]),0);const mon=(netV(18)[m]===Math.min(...Object.values(netV(18)))?20:0)+(B.won[m]||0)-10;return {p:m,n:q('n'),g:q('g'),u:q('pt'),m:mon>0?'+$'+mon:mon<0?'-$'+-mon:'Even'}}),
   prizes:[{k:'low',a:'Low net',b:men.slice().sort((a,b)=>netV(18)[a]-netV(18)[b])[0],c:'72 (E)',d:'+$15',win:true,lit:true},{k:'wolf',ti:'Wolf',a:'Wolf',b:B.lead[0],c:B.top+' points',sub:'$20 pot to the most points',hb:`${B.lead[0]} wins with ${B.top}`,d:'+$15',res:[],led:byPts(18).map(m=>({n:m,v:String(B.pts[m])})),win:true,lit:true}]}}};
(async()=>{const b=await chromium.launch();const only=process.argv[2];
await Promise.all(Object.entries(S).filter(([k])=>!only||k.includes(only)).map(async([k,d])=>{const c=await b.newContext({viewport:{width:1920,height:1080}});
 await c.route('http://tv.test/**',r=>{const u=new URL(r.request().url());if(u.pathname==='/tv.json')return r.fulfill({json:d});if(u.pathname==='/tv')return r.fulfill({body:html,contentType:'text/html'});
  r.fulfill({contentType:'text/html',body:`<style>body{margin:0;background:linear-gradient(#7fa9c9 0 38%,#5d8a4d 38%,#47763c)}iframe{position:absolute;inset:0;width:1920px;height:1080px;border:0;background:transparent}</style><iframe src="/tv" allowtransparency></iframe>${d.frame?'<iframe src="/tv?list"></iframe>':''}`})});
 await c.route('http://localhost:8765/**',r=>r.fulfill({json:{}}));
 const p=await c.newPage();p.on('pageerror',e=>console.log(k,e.message));await p.goto('http://tv.test/');await p.waitForTimeout(3500);await p.screenshot({path:`/tmp/wolf/shots/${k}.png`});await c.close()}));await b.close()})()
