import { launch, sleep, freePort } from '../test/cdp.mjs';
const U='http://127.0.0.1:8787/';
// portrait
const p=await launch({port:await freePort(),url:U+'?mobile=1',width:390,height:844,mobile:true,headless:true});
try{await p.waitFor('!!(window.AE&&window.AE.game)',25000);await sleep(1800);await p.screenshot('shots/11-mobile-portrait.png');console.log('portrait ok')}finally{await p.close()}
// mobile landscape with joystick held
const m=await launch({port:await freePort(),url:U+'?mobile=1',width:844,height:390,mobile:true,headless:true});
try{
 await m.waitFor('!!(window.AE&&window.AE.game)',25000); await m.eval('AE.debug.start()'); await sleep(1200);
 await m.eval(`(()=>{AE.debug.spawn('pyro_slime',-2,4);AE.debug.spawn('raider',2,3);return 1})()`);
 await m.touch.start(120,300); await m.touch.move(190,260); await sleep(500);
 await m.screenshot('shots/10-mobile-landscape.png');
 await m.touch.end(); console.log('mobile ok');
}finally{await m.close()}
// 2D desktop
const d=await launch({port:await freePort(),url:U,width:1440,height:900,headless:true});
try{
 await d.waitFor('!!(window.AE&&window.AE.game)',25000); await d.eval('AE.debug.start()'); await d.eval(`(()=>{AE.debug.teleport(-96,-72,1);AE.debug.spawn('raider',-90,-70);AE.debug.setView('2d');return 1})()`); await sleep(1500);
 await d.screenshot('shots/13-2d-view.png'); console.log('2d ok');
}finally{await d.close()}
