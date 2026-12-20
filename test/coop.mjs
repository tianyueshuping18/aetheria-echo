// 双标签页 co-op 实连：公共 MQTT 信令 + WebRTC DataChannel
import { launch, sleep, freePort } from './cdp.mjs';
const U = 'http://127.0.0.1:8787/';
const code = 'AE' + Math.random().toString(36).slice(2, 5).toUpperCase();
let a = null, b = null, ok = false;
const t0 = Date.now();
try {
  a = await launch({ port: await freePort(), url: U, width: 1000, height: 620, headless: true });
  await a.waitFor('!!(window.AE&&window.AE.game)', 25000);
  await a.eval('AE.debug.start()');
  const host = await a.eval(`(async()=>{const r=await AE.net.host('${code}');return JSON.stringify(r)})()`);
  console.log('host', host, 'code', code);
  await sleep(800);
  b = await launch({ port: await freePort(), url: U, width: 1000, height: 620, headless: true });
  await b.waitFor('!!(window.AE&&window.AE.game)', 25000);
  await b.eval('AE.debug.start()');
  const join = await b.eval(`(async()=>{const r=await AE.net.join('${code}');return JSON.stringify(r)})()`);
  console.log('join', join);
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    const sa = await a.eval('AE.net.status');
    const sb = await b.eval('AE.net.status');
    if (i % 4 === 0) console.log('status', i * 0.5, sa, sb);
    if (sa === 'online' && sb === 'online') { ok = true; break; }
    if (sa === 'error' || sb === 'error') break;
  }
  console.log('final', await a.eval('AE.net.status'), await b.eval('AE.net.status'));
  if (ok) {
    await a.eval(`(()=>{AE.debug.teleport(0,6);AE.debug.spawnBoss(1);return 1})()`);
    await sleep(3000);
    console.log('rigs A', await a.eval('JSON.stringify({rigs:Object.keys(AE.view.rigs),remote:AE.view.remoteRig&&AE.view.remoteRig.root.visible,active:AE.view.activeId})'));
    console.log('rigs B', await b.eval('JSON.stringify({rigs:Object.keys(AE.view.rigs),remote:AE.view.remoteRig&&AE.view.remoteRig.root.visible,active:AE.view.activeId})'));
    const remoteA = await a.eval('!!(AE.view.remoteRig && AE.view.remoteRig.root.visible)');
    const remoteB = await b.eval('!!(AE.view.remoteRig && AE.view.remoteRig.root.visible)');
    console.log('remote rig', remoteA, remoteB);
    await a.screenshot('shots/12-coop.png');
    const bossA = await a.eval('AE.combat.boss ? AE.combat.boss.hp : null');
    const bossB = await b.eval('AE.combat.boss ? AE.combat.boss.hp : null');
    console.log('boss hp', bossA, bossB);
    ok = remoteA || remoteB;
  }
  const errs = [...a.consoleErrors(), ...b.consoleErrors()];
  console.log('console errors', errs.length);
  for (const e of errs.slice(0, 5)) console.log(e.text.slice(0, 200));
} catch (e) {
  console.log('FAIL', e.message);
} finally {
  try { b && await b.close(); } catch {}
  try { a && await a.close(); } catch {}
}
console.log(ok ? 'COOP OK' : 'COOP FAIL', ((Date.now() - t0) / 1000).toFixed(1) + 's');
process.exit(ok ? 0 : 1);
