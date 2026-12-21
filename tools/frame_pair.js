#!/usr/bin/env node
// Shoot a section twice, side then top, and refuse to write a pair that is the same.
//
// A frame is evidence. If the top frame silently comes back as the side frame, a
// broken view switch hides behind a picture that looks fine, which is exactly how
// the aglio e olio pot lost its top view: the shot script clicked the first view
// control on the page, and that page has two of them.
//
// So this clicks the top button inside the section's own control, screenshots both
// states, and exits 1 when the two images are byte-identical.
//
//   node tools/frame_pair.js <url> <section-anchor> <out-prefix> [width] [height]
//   node tools/frame_pair.js http://127.0.0.1:8199/aglio-e-olio/ '#the-pot' /tmp/aglio-pot
//
// Writes <prefix>-side.png and <prefix>-top.png, or writes nothing and fails.
// that section's own view control. Fails loudly if the two frames are identical.
//   node /tmp/shootpair.js <url> <section> <out-prefix> [width] [height]
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");

const [url, section, prefix, w, h] = process.argv.slice(2);
const width = Number(w || 411);
const height = Number(h || 891);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "shootpair-"));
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
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true }, sessionId);
  await send("Page.navigate", { url }, sessionId);
  await sleep(1400);

  const clickTop = async () => {
    const r = await send("Runtime.evaluate", { expression:
      "(function(){var sec=document.querySelector(" + JSON.stringify(section) + ").closest('section');" +
      "var b=sec.querySelectorAll('.view-controls .choice-button');" +
      "if(b.length<2) return 'no-top-button:'+b.length;" +
      "b[1].click();return b[1].textContent.trim();})()", returnByValue: true }, sessionId);
    return r.result.result.value;
  };
  const scroll = async () => {
    await send("Runtime.evaluate", { expression: "(function(){var el=document.querySelector(" + JSON.stringify(section) + ");el.scrollIntoView({block:'start'});return 'ok';})()", returnByValue: true }, sessionId);
    await sleep(300);
  };
  const shot = async (out) => {
    const s = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }, sessionId);
    fs.writeFileSync(out, Buffer.from(s.result.data, "base64"));
    return crypto.createHash("md5").update(fs.readFileSync(out)).digest("hex");
  };

  await scroll();
  const sideHash = await shot(prefix + "-side.png");
  const label = await clickTop();
  if (String(label).startsWith("no-top-button")) { console.log("FAIL", prefix, label); process.exit(1); }
  await sleep(200);
  await scroll();
  const topHash = await shot(prefix + "-top.png");

  socket.close(); child.kill();
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch (e) {}
  if (sideHash === topHash) { console.log("FAIL", prefix, "side and top are identical (" + sideHash + ")"); process.exit(1); }
  console.log("ok", prefix, "side", sideHash.slice(0,8), "top", topHash.slice(0,8));
})();
