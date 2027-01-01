const L=require('./lib.js');const seed='0.754';
const picks={"1":"KOB","2":"lone","3":"Clint","4":"Ty","5":"Nick","6":"Ty","7":"Nick","8":"KOB","9":"Ty","10":"Nick","11":"Clint","12":"Clint","13":"Ty","14":"lone","15":"Clint","16":"Clint","17":"Nick","18":"KOB"};
const upto=n=>Object.fromEntries(Object.entries(picks).filter(([h])=>+h<=n));
const night=(thru,cfg=L.cfg)=>({players:L.men,nine:'18',cfg,thru,seed});
const only=process.argv[2]?process.argv[2].split(','):null,want=k=>!only||only.includes(k);
const shot=async(p,f,full=true)=>{if(full){const h=await p.evaluate(()=>{const s=[...document.querySelectorAll('main section:not(.hide), section:not(.hide)')].pop();return Math.ceil(s.getBoundingClientRect().bottom+scrollY)+110});await p.setViewportSize({width:390,height:Math.max(844,h)});await p.waitForTimeout(250)}else await p.setViewportSize({width:390,height:844});await p.evaluate(()=>{document.querySelectorAll('nav.tabs,#tabbar,.botnav').forEach(()=>0)});await p.screenshot({path:'shots/'+f+'.png',fullPage:full})};
(async()=>{let p;
if(want('setup')){p=await L.open('Ty',night(0,null),{});p.setDefaultTimeout(6000);await p.evaluate(()=>showTab('adminsetup'));await p.waitForTimeout(600);await p.click('#setupbody button:has-text("Set up a casual night")');
 const c=async s=>{await p.click(`[data-ns="${s}"]`);await p.waitForTimeout(250)};
 await p.waitForSelector('[data-ns]');await c('to:money');await c('sw1:low');await c('sw1:wolf');await shot(p,'1-setup-money');
 await c('to:wolf');await p.evaluate(()=>scrollTo(0,0));await shot(p,'2-setup-order');
 console.log('order',await p.$$eval('.wfo b',x=>x.map(e=>e.textContent)));
 await c('save');await p.waitForTimeout(1200);await shot(p,'x-setup-saved');}
if(want('pick')){p=await L.open('Ty',night(6),{order:L.cfg.wolf,picks:upto(6)});await shot(p,'3-pick',false);
 await p.click('[data-wf="Nick"]');await shot(p,'4-pick-chosen',false);await p.click('[data-wf="lone"]');await shot(p,'x-pick-lone',false);}
if(want('mid')){p=await L.open('Ty',night(6),{order:L.cfg.wolf,picks:upto(7)});await shot(p,'5-locked');await p.click('[data-wfx=edit]');await shot(p,'x-change-pick',false);await p.click('[data-wfx=no]');
 await p.click('[data-wfo]');await p.waitForTimeout(200);await (await p.$('#wolf .card')).screenshot({path:'shots/7-holes.png'});}
if(want('wait')){p=await L.open('KOB',night(6),{order:L.cfg.wolf,picks:upto(6)});await shot(p,'6-waiting');await p.click('[data-wfx=for]');await p.click('[data-wf="Nick"]');await shot(p,'x-pick-for-him',false);}
if(want('last')){p=await L.open('Clint',night(16),{order:L.cfg.wolf,picks:upto(16)});await shot(p,'8-last-place',false);}
if(want('final')){p=await L.open('Ty',night(18),{order:L.cfg.wolf,picks});await shot(p,'9-final');
 const d=await p.evaluate(()=>{const B=wolfNight(data);return {B,cards:data.cards}});require('fs').writeFileSync('night.json',JSON.stringify(d));
 await p.evaluate(()=>showTab('settle'));await p.waitForTimeout(600);await shot(p,'x-settle');}
await L.b.close()})()
