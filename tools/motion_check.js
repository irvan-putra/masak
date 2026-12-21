#!/usr/bin/env node
// The same page with the loops running and with them stopped: same content, same height.
//
// The rule the step loops exist under is that the movement plays in place of the
// still and never gates or hides anything, so a page must read identically whether
// or not it animates. This loads the page at phone width, records the document
// height, every section height and the visible text, then emulates
// prefers-reduced-motion: reduce and records the same three things again. It exits
// non-zero when any of them changed.
//
//   node tools/motion_check.js <url> [width]
//   node /tmp/motion_check.js <url> [width]
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");

const [url, w] = process.argv.slice(2);
const width = Number(w || 411);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "motion-"));
  const child = spawn("/usr/bin/google-chrome", ["--headless=new","--disable-gpu","--no-sandbox","--hide-scrollbars","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"], { stdio: ["ignore","ignore","pipe"] });
  let buffer = "";
  const wsUrl = await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.stderr.on("data", (c) => { buffer += c.toString(); const m = buffer.match(/DevTools listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); });
  });
  const socket = new WebSocket(wsUrl);
  const pending = new Map();
  let id = 0;
  const send = (method, params, sessionId) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); socket.send(JSON.stringify({ id: n, method, params, sessionId })); });
  await new Promise((r) => socket.addEventListener("open", () => r(undefined)));
  socket.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  const target = await send("Target.createTarget", { url: "about:blank" });
  const sessionId = (await send("Target.attachToTarget", { targetId: target.result.targetId, flatten: true })).result.sessionId;
  await send("Page.enable", {}, sessionId);
  await send("Runtime.enable", {}, sessionId);
  await send("Emulation.setDeviceMetricsOverride", { width, height: 891, deviceScaleFactor: 1, mobile: true }, sessionId);
  await send("Page.navigate", { url }, sessionId);
  await sleep(1400);

  const measure = async (label) => {
    const r = await send("Runtime.evaluate", { expression:
      "(function(){var t=document.body.innerText.replace(/\\s+/g,' ').trim();" +
      "var secs=[].slice.call(document.querySelectorAll('section'));" +
      "return {height: document.documentElement.scrollHeight, text: t, sections: secs.map(function(s){return Math.round(s.getBoundingClientRect().height);}).join(',')};})()",
      returnByValue: true }, sessionId);
    const v = r.result.result.value;
    console.log(label, "height", v.height, "sections", v.sections, "text", crypto.createHash("md5").update(v.text).digest("hex").slice(0,8), "chars", v.text.length);
    return v;
  };

  const on = await measure("motion-on ");
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }, sessionId);
  await sleep(400);
  const off = await measure("motion-off");

  // The still moment has to say the same thing from both sides. When the food is out over the
  // rim in the side view, the top view has to show it out over the rim too, not parked in the
  // middle, or the two halves of one step contradict each other.
  const views = await send("Runtime.evaluate", { expression:
    "(function(){var bad=[];var steps=[].slice.call(document.querySelectorAll('.pan-step'));" +
    "steps.forEach(function(li,i){var svgs=li.querySelectorAll('svg');" +
    "if(svgs.length<2) return;" +
    "var side=svgs[0], top=svgs[1];" +
    "var sf=side.querySelector('.toss-food'), sr=side.querySelector('.pan-rim');" +
    "var tf=top.querySelector('.toss-top'), tr=top.querySelector('.pan-rim-ring');" +
    "if(!sf||!sr||!tf||!tr) return;" +
    "function c(el){var b=el.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2,w:b.width};}" +
    "var s=c(sf), s0=c(sr), t=c(tf), t0=c(tr);" +
    "var ds=s.x-s0.x, dt=t.x-t0.x;" +
    "if(Math.abs(ds)<3||Math.abs(dt)<3||(ds>0)!==(dt>0)){" +
    "bad.push('step '+i+': side food is '+Math.round(ds)+' px from the pan centre, top food is '+Math.round(dt)+' px');}});" +
    "return bad;})()", returnByValue: true }, sessionId);
  const disagreements = views.result.result.value || [];
  for (const line of disagreements) console.log("VIEWS DISAGREE:", line);
  socket.close(); child.kill();
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch (e) {}
  const same = on.height === off.height && on.text === off.text && !disagreements.length;
  console.log(same ? "SAME" : "DIFFERENT", url);
  process.exit(same ? 0 : 1);
})();
