import { launch, sleep, freePort } from '../test/cdp.mjs';
const d=await launch({port:await freePort(),url:'http://127.0.0.1:8787/',width:1280,height:720,headless:true});
try{
 await d.waitFor('!!(window.AE&&window.AE.game)',25000);
 await d.eval('AE.debug.start()');
 await sleep(1500);
 for(const q of ['high','medium','low']){
  await d.eval(`AE.debug.setQuality('${q}')`);
  await sleep(1200);
  console.log(q, await d.eval('JSON.stringify(AE.debug.stats())'));
 }
 const save=await d.eval('(()=>{AE.state.player.primogems=7777;AE.debug.save();return AE.state.player.primogems})()');
 console.log('saved',save);
 await d.send('Page.reload');
 await sleep(2500);
 await d.waitFor('!!(window.AE&&window.AE.game)',25000);
 console.log('after reload', await d.eval('AE.state.player.primogems'));
}finally{await d.close()}
