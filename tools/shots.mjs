// 批量截图：desktop 9 张 + mobile 2 张
import { launch, sleep, freePort } from '../test/cdp.mjs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const URL0 = 'http://127.0.0.1:8787/';
const shots = [];
async function shot(cdp, name) {
  const out = path.join(ROOT, 'shots', name + '.png');
  const r = await cdp.screenshot(out);
  shots.push([name, r.bytes]);
  console.log('shot', name, r.bytes);
}
async function fresh(cdp, url = URL0) {
  await cdp.send('Page.navigate', { url });
  await sleep(1200);
  await cdp.waitFor('!!(window.AE && window.AE.game)', 20000);
  await sleep(700);
}
const desktop = [
  ['01-title', null, 2600],
  ['02-explore', `(()=>{AE.debug.start();AE.debug.teleport(-96,-72,1);AE.combat.player.rot=2.1;AE.view.cameraRig.yaw=2.1;AE.view.cameraRig.pitch=0.18;AE.view.cameraRig.dist=6.4;})()`, 2600],
  ['03-combat', `(()=>{AE.debug.start();AE.debug.teleport(0,6);AE.combat.player.rot=Math.PI;AE.view.cameraRig.yaw=Math.PI;AE.view.cameraRig.dist=5.4;for(const [id,x,z] of [['raider',0,2],['pyro_slime',-2,3],['anemo_slime',2,3],['raider_bow',-3,5]]) AE.debug.spawn(id,x,z);setTimeout(()=>AE.combat.attack('normal'),300);setTimeout(()=>AE.combat.castSkill(),800);})()`, 1900],
  ['04-boss', `(()=>{AE.debug.start();AE.debug.spawnBoss(1);AE.debug.teleport(-110,-56);AE.combat.player.rot=Math.PI;AE.view.cameraRig.yaw=Math.PI;AE.view.cameraRig.dist=7.5;})()`, 2200],
  ['05-gacha', `(()=>{AE.debug.start();AE.ui.openPanel('gacha');setTimeout(()=>AE.ui.doWish(10),250);})()`, 1900],
  ['06-character', `(()=>{AE.debug.start();AE.ui.openPanel('character');})()`, 1200],
  ['07-closeup', `(()=>{AE.debug.start();if(AE.state.active!==1)AE.combat.switchTo(1);AE.debug.teleport(0,6);AE.combat.player.rot=Math.PI;AE.view.cameraRig.yaw=0;AE.view.cameraRig.pitch=0.02;AE.view.cameraRig.dist=2.35;document.getElementById('hud').classList.add('hidden');document.getElementById('dmg-layer').style.display='none';})()`, 2200],
  ['08-map', `(()=>{AE.debug.start();AE.ui.openPanel('map');})()`, 1300],
  ['09-party', `(()=>{AE.debug.start();document.getElementById('hud').classList.remove('hidden');AE.ui.openPanel('character');AE.ui.selectedChar='lan';AE.ui.renderCharacter();})()`, 900],
];
const cdp = await launch({ port: await freePort(), url: URL0, width: 1440, height: 900, headless: true });
try {
  await cdp.waitFor('!!(window.AE && window.AE.game)', 25000);
  for (const [name, script, wait] of desktop) {
    if (name !== '01-title') await fresh(cdp);
    if (script) { try { await cdp.eval(script); } catch (e) { console.log('eval fail', name, e.message); } }
    await sleep(wait);
    await shot(cdp, name);
  }
  const errs = cdp.consoleErrors();
  console.log('desktop errors', errs.length);
  for (const e of errs.slice(0, 8)) console.log(' ', e.text.slice(0, 200));
} finally { await cdp.close(); }

const m = await launch({ port: await freePort(), url: URL0 + '?mobile=1', width: 844, height: 390, mobile: true, headless: true });
try {
  await m.waitFor('!!(window.AE && window.AE.game)', 25000);
  await sleep(700);
  await m.eval(`AE.debug.start()`);
  await sleep(1600);
  await m.eval(`(()=>{AE.debug.spawn('pyro_slime',-2,4);AE.debug.spawn('raider',2,3);AE.view.cameraRig.dist=5.4;})()`);
  await sleep(900);
  await shot(m, '10-mobile-landscape');
  const m2 = await launch({ port: await freePort(), url: URL0 + '?mobile=1', width: 390, height: 844, mobile: true, headless: true });
  try {
    await m2.waitFor('!!(window.AE && window.AE.game)', 25000);
    await sleep(1500);
    await shot(m2, '11-mobile-portrait');
  } finally { await m2.close(); }
} finally { await m.close(); }
console.log('DONE', JSON.stringify(shots));
