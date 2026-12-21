#!/usr/bin/env node
// Nothing on a page is cut off on a phone.
//
// Irvan's rule: no truncated text, ever. Change the wording or the type size instead.
// The recipe cards used to keep a 680px minimum width and scroll sideways on a phone,
// which reads as a cut-off card however well the scroll works. This opens every page at
// 411 by 891, the frame he checks, and fails when the page or any box on it has content
// wider than the space it is given.
//
//   node tools/fit_check.js               every page
//   node tools/fit_check.js --page pho/   one page
// Exit code 1 on a finding, or when no page could be read at all.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const { pages, server } = require("./a11y_check.js");

const ROOT = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const WIDTH = 411;
const HEIGHT = 891;

// What each page is asked, evaluated in the browser at the phone's viewport.
const AUDIT = `(function () {
  var found = [];
  var doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth + 1) {
    found.push(
      "the page is " + (doc.scrollWidth - doc.clientWidth) + "px wider than the screen",
    );
  }
  [].slice.call(document.querySelectorAll("*")).forEach(function (el) {
    var style = getComputedStyle(el);
    var clips = style.overflowX === "auto" || style.overflowX === "scroll" || style.overflowX === "hidden";
    if (!clips || el.scrollWidth <= el.clientWidth + 1) return;
    var name = el.tagName.toLowerCase();
    if (typeof el.className === "string" && el.className.trim()) {
      name += "." + el.className.trim().split(/\\s+/).join(".");
    }
    found.push(name + " hides " + (el.scrollWidth - el.clientWidth) + "px of content");
  });
  return found;
})()`;

/**
 * Read every page at the phone's viewport, in one browser.
 * @param {{file: string, url: string}[]} list
 * @returns {Promise<{file: string, found: string[]|null, error: string|null}[]>}
 */
async function auditAll(list) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "masak-fit-"));
  const static_ = server();
  await new Promise((ready) =>
    static_.listen(0, "127.0.0.1", () => ready(undefined)),
  );
  const origin = "http://127.0.0.1:" + static_.address().port;
  const child = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--remote-debugging-port=0",
      "--user-data-dir=" + profile,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  let buffer = "";
  const url = await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.stderr.on("data", (chunk) => {
      buffer += chunk.toString();
      const found = buffer.match(/DevTools listening on (ws:\/\/\S+)/);
      if (found) resolve(found[1]);
    });
  });
  const socket = new WebSocket(url);
  const pending = new Map();
  let loaded = null;
  let id = 0;
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    }
    if (message.method === "Page.loadEventFired" && loaded) {
      const done = loaded;
      loaded = null;
      done();
    }
  });
  const send = (method, params, sessionId) =>
    new Promise((resolve) => {
      const next = ++id;
      pending.set(next, resolve);
      socket.send(JSON.stringify({ id: next, method, params, sessionId }));
    });
  await new Promise((resolve) =>
    socket.addEventListener("open", () => resolve(undefined)),
  );
  const target = await send("Target.createTarget", { url: "about:blank" });
  const sessionId = (
    await send("Target.attachToTarget", {
      targetId: target.result.targetId,
      flatten: true,
    })
  ).result.sessionId;
  await send("Page.enable", {}, sessionId);
  await send(
    "Emulation.setDeviceMetricsOverride",
    { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: true },
    sessionId,
  );
  const results = [];
  try {
    for (const page of list) {
      const navigated = new Promise((resolve) => {
        loaded = () => resolve(undefined);
      });
      try {
        await send("Page.navigate", { url: origin + page.url }, sessionId);
        await navigated;
        const answer = await send(
          "Runtime.evaluate",
          { expression: AUDIT, returnByValue: true },
          sessionId,
        );
        const found = answer.result && answer.result.result;
        if (!found || !found.value) {
          throw new Error("the page answered with nothing");
        }
        results.push({ file: page.file, found: found.value, error: null });
      } catch (error) {
        results.push({ file: page.file, found: null, error: error.message });
      }
    }
  } finally {
    socket.close();
    child.kill();
    static_.close();
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    } catch {
      // A leftover profile is not a finding.
    }
  }
  return results;
}

/**
 * Print what the audit found and set the exit code.
 * @param {{file: string, found: string[]|null, error: string|null}[]} results
 * @returns {number}
 */
function report(results) {
  const errors = results.filter((result) => result.error);
  let problems = 0;
  for (const error of errors) console.log(error.file + ": " + error.error);
  for (const result of results) {
    if (!result.found) continue;
    for (const finding of result.found) {
      problems += 1;
      console.log(path.relative(ROOT, result.file) + ": " + finding);
    }
  }
  if (errors.length) {
    console.log(
      results.length + " page(s) read, " + errors.length + " could not be read",
    );
    return 1;
  }
  console.log(
    results.length +
      " page(s) at " +
      WIDTH +
      " by " +
      HEIGHT +
      ", " +
      problems +
      " with content cut off",
  );
  return problems ? 1 : 0;
}

async function main(argv) {
  const at = argv.indexOf("--page");
  const all = pages();
  const list =
    at > -1
      ? all.filter((page) =>
          page.url.startsWith("/" + argv[at + 1].replace(/^\/+/, "")),
        )
      : all;
  if (!list.length) {
    console.log("fit: no page matched");
    return 1;
  }
  return report(await auditAll(list));
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}

module.exports = { auditAll, report };
