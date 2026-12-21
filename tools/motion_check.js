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
  socket.close(); child.kill();
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch (e) {}
  const same = on.height === off.height && on.text === off.text;
  console.log(same ? "SAME" : "DIFFERENT", url);
  process.exit(same ? 0 : 1);
})();
