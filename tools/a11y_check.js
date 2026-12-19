#!/usr/bin/env node
// Accessibility of every recipe page, measured in a real browser: axe-core, run in the headless
// Chrome that is already on the machine, over the pages as Pages serves them.
//
// Why a browser and not a DOM harness: half of what axe checks is layout. A label that is present
// but clipped, a button with no accessible name, a colour that fails contrast: none of that exists
// in a DOM without a renderer, and a check that cannot see it would pass a page a screen reader
// cannot read.
//
// The site is static, so it is served from site/ over a local HTTP server and each page is opened
// at the URL it will have on Pages: site/<name>/index.html is /<name>/.
//
//   node tools/a11y_check.js               every page
//   node tools/a11y_check.js --page bend/  one page
// Exit code 1 on a violation, or when no page could be read at all.
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const SITE = ROOT;
const AXE = path.join(ROOT, "node_modules", "axe-core", "axe.min.js");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";

// The vendored Tangle library under indomie/tangle/lib carries its own headers and no pages of
// its own, so nothing here needs an exception: every page in the repo is one we wrote.
const VENDORED = new Set();
const SKIP_DIRS = new Set(["node_modules", ".git", "images", "assets"]);

/**
 * Every page under the site, as the URL path it is served at.
 * @returns {{file: string, url: string}[]} one entry per page
 */
function pages() {
  const out = [];
  const visit = (dir, rel) => {
    for (const entry of fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name, "en"))) {
      const next = rel ? rel + "/" + entry.name : entry.name;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) visit(path.join(dir, entry.name), next);
      } else if (entry.name === "index.html") {
        out.push({
          file: path.join(dir, entry.name),
          url: "/" + (rel ? rel + "/" : ""),
        });
      } else if (entry.name.endsWith(".html")) {
        out.push({ file: path.join(dir, entry.name), url: "/" + next });
      }
    }
  };
  visit(SITE, "");
  return out;
}

/**
 * A static server for site/, the way Pages serves it.
 * @returns {import('node:http').Server} a server, not yet listening
 */
function server() {
  return http.createServer((request, response) => {
    const pathname = decodeURIComponent(
      new URL(request.url, "http://masak.local").pathname,
    );
    let file = path.join(SITE, pathname);
    if (pathname.endsWith("/")) file = path.join(file, "index.html");
    if (
      !path.resolve(file).startsWith(SITE) ||
      !fs.existsSync(file) ||
      !fs.statSync(file).isFile()
    ) {
      response.writeHead(404, { "content-type": "text/plain" });
      response.end("not here\n");
      return;
    }
    const type = file.endsWith(".css")
      ? "text/css"
      : file.endsWith(".js")
        ? "text/javascript"
        : file.endsWith(".png")
          ? "image/png"
          : file.endsWith(".jpg") || file.endsWith(".jpeg")
            ? "image/jpeg"
            : file.endsWith(".svg")
              ? "image/svg+xml"
              : "text/html; charset=utf-8";
    const body = fs.readFileSync(file);
    response.writeHead(200, {
      "content-type": type,
      "content-length": body.length,
    });
    response.end(body);
  });
}

/**
 * Run axe in one page of a browser that is already running.
 * @param {{send: Function, navigate: () => Promise<void>}} cdp
 * @param {string} axeSource
 * @returns {Promise<object[]>} the violations
 */
async function axeInPage(cdp, axeSource) {
  await cdp.navigate();
  const result = await cdp.send("Runtime.evaluate", {
    expression:
      axeSource + "\n;axe.run(document, {resultTypes:['violations']})",
    awaitPromise: true,
    returnByValue: true,
  });
  const value =
    result.result && result.result.result && result.result.result.value;
  if (!value || !Array.isArray(value.violations))
    throw new Error("axe answered with nothing");
  return value.violations;
}

/**
 * Audit every page in one browser.
 * @param {{file: string, url: string}[]} list
 * @returns {Promise<{file: string, violations: object[], error: string|null}[]>}
 */
async function auditAll(list) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "masak-a11y-"));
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
  const axeSource = fs.readFileSync(AXE, "utf8");
  const target = await send("Target.createTarget", { url: "about:blank" });
  const sessionId = (
    await send("Target.attachToTarget", {
      targetId: target.result.targetId,
      flatten: true,
    })
  ).result.sessionId;
  await send("Page.enable", {}, sessionId);
  const results = [];
  try {
    for (const page of list) {
      const navigated = new Promise((resolve) => {
        loaded = () => resolve(undefined);
      });
      const cdp = {
        send: (method, params) => send(method, params, sessionId),
        navigate: async () => {
          await send("Page.navigate", { url: origin + page.url }, sessionId);
          await navigated;
        },
      };
      try {
        results.push({
          file: page.file,
          violations: await axeInPage(cdp, axeSource),
          error: null,
        });
      } catch (error) {
        results.push({ file: page.file, violations: [], error: error.message });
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
 * Print what the audit found, grouped by rule, and set the exit code.
 * @param {{file: string, violations: object[], error: string|null}[]} results
 * @returns {number}
 */
function report(results) {
  const errors = results.filter((result) => result.error);
  const findings = results.filter((result) => result.violations.length);
  const byRule = new Map();
  for (const result of findings) {
    for (const violation of result.violations) {
      const entry = byRule.get(violation.id) || {
        impact: violation.impact,
        help: violation.help,
        pages: [],
      };
      entry.pages.push(
        path.relative(ROOT, result.file) + " x" + violation.nodes.length,
      );
      byRule.set(violation.id, entry);
    }
  }
  for (const [rule, entry] of [...byRule].sort((a, b) =>
    a[0].localeCompare(b[0], "en"),
  )) {
    console.log(rule + " (" + entry.impact + "): " + entry.help);
    for (const page of entry.pages) console.log("  " + page);
  }
  for (const error of errors) console.log(error.file + ": " + error.error);
  if (errors.length) {
    console.log(
      results.length +
        " page(s) audited, " +
        errors.length +
        " could not be read",
    );
    return 1;
  }
  if (!results.length) {
    console.log("accessibility: no page to audit");
    return 1;
  }
  console.log(
    results.length +
      " page(s) audited, " +
      findings.length +
      " with violations, " +
      byRule.size +
      " rule(s) broken",
  );
  return findings.length ? 1 : 0;
}

async function main(argv) {
  const at = argv.indexOf("--page");
  const all = pages().filter(
    (page) => !VENDORED.has(path.relative(ROOT, page.file)),
  );
  const list =
    at > -1
      ? all.filter((page) =>
          page.url.startsWith("/" + argv[at + 1].replace(/^\/+/, "")),
        )
      : all;
  if (!list.length) {
    console.log("accessibility: no page matched");
    return 1;
  }
  return report(await auditAll(list));
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}

module.exports = { pages, server, axeInPage, auditAll, report };
