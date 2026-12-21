#!/usr/bin/env node
// The numbers inside an inline drawing, checked against the page that draws it.
//
// The rule the drawings exist under: a picture may not show a number the page does not
// compute. A static check can see a digit typed into the markup; it cannot see a shape
// that stopped following its variable, or a label that happens to match one value and
// drifts from the rest. So this runs the page in the headless Chrome that is already on
// the machine and asks the page itself, through Tangle:
//
//   - every number in the drawing is the current value of a variable the drawing declares
//     it reads (data-reads on the <svg>), at the default state and at every input state
//     this check drags to;
//   - the drawing changes when an input changes, so a decorative picture that never
//     redraws fails here rather than passing as a drawing.
//
//   node tools/drawing_check.js               every page
//   node tools/drawing_check.js --page nasi-goreng/   one page
// Exit code 1 on a finding, or when no page could be read at all.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const { pages, server } = require("./a11y_check.js");

const ROOT = path.join(__dirname, "..");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";

// What each page is asked. It is a string because it is evaluated inside the browser, where
// the page's own `tangle` and `document` are in scope.
const AUDIT = `(function () {
  var svgs = [].slice.call(document.querySelectorAll("svg.drawing"));
  function readsOf(svg) {
    return (svg.getAttribute("data-reads") || "").trim().split(/\\s+/).filter(Boolean);
  }
  function textOf(svg) {
    var copy = svg.cloneNode(true);
    [].slice.call(copy.querySelectorAll("title")).forEach(function (title) {
      title.remove();
    });
    return (copy.textContent || "").replace(/\\s+/g, " ").trim();
  }
  function unknownNumbers() {
    var unknown = [];
    svgs.forEach(function (svg) {
      var values = readsOf(svg).map(function (name) {
        return Number(tangle.getValue(name));
      });
      var tokens = textOf(svg).match(/-?\\d+(?:\\.\\d+)?/g) || [];
      tokens.forEach(function (token) {
        if (values.indexOf(Number(token)) === -1) {
          unknown.push(token + " (drawing reads: " + readsOf(svg).join(", ") + ")");
        }
      });
    });
    return unknown;
  }
  function geometry() {
    var parts = [];
    svgs.forEach(function (svg) {
      [].slice.call(svg.querySelectorAll("[data-var]")).forEach(function (el) {
        parts.push(
          el.tagName +
            "|" +
            (el.textContent || "").trim() +
            "|" +
            (el.getAttribute("height") || "") +
            "|" +
            (el.getAttribute("y") || "") +
            "|" +
            (el.getAttribute("width") || "") +
            "|" +
            (el.getAttribute("r") || "") +
            "|" +
            (el.getAttribute("cx") || "") +
            "|" +
            (el.getAttribute("cy") || "") +
            "|" +
            (el.getAttribute("transform") || "") +
            "|" +
            (el.style && el.style.display ? el.style.display : ""),
        );
      });
    });
    return parts.join(";");
  }
  // Everything drawn on a plate has to sit on the plate. A dish or an egg placed past the
  // well reads as about to slide off, which is what a reader sees first.
  function offPlate() {
    var off = [];
    [].slice.call(document.querySelectorAll("svg.plate-drawing")).forEach(function (svg) {
      var well = svg.querySelector(".plate-well");
      if (!well) {
        off.push("a plate drawing has no well to sit on");
        return;
      }
      var w = well.getBBox();
      var inset = 4;
      [].slice.call(svg.querySelectorAll("*")).forEach(function (el) {
        if (el.closest("title")) return;
        if (
          el.classList.contains("plate-rim") ||
          el.classList.contains("plate-well") ||
          el.classList.contains("plate-front") ||
          el.classList.contains("pan-label")
        ) {
          return;
        }
        if (el.closest(".pan-label")) return;
        var b;
        try {
          b = el.getBBox();
        } catch (e) {
          return;
        }
        if (!b.width && !b.height) return;
        // A mound of food stands above the plate surface, so only the footprint and the
        // bottom are checked: past either edge and the item is off the plate.
        if (
          b.x < w.x + inset ||
          b.x + b.width > w.x + w.width - inset ||
          b.y + b.height > w.y + w.height - inset
        ) {
          off.push(
            (el.getAttribute("class") || el.tagName) +
              " at " +
              Math.round(b.x) +
              "," +
              Math.round(b.y) +
              " " +
              Math.round(b.width) +
              "x" +
              Math.round(b.height) +
              " runs past the plate well",
          );
        }
      });
    });
    return off;
  }
  // The vessel itself may not touch the edge of its own frame: at 411 px a rim flush against
  // the border reads as cropped, and a cropped vessel is a wrong vessel. Only the vessel's own
  // outline is measured. The food, the tools and the pours move inside it and are allowed to
  // sweep, and the oil and water fills are drawn full width and clipped on purpose.
  function cropped() {
    var bad = [];
    var MARGIN = 4;
    var PARTS = [
      "pot-body",
      "pot-rim",
      "pot-handle",
      "pan-rim",
      "pan-wall",
      "pan-handle",
      "pan-rim-ring",
      "plate-rim",
      "plate-well",
    ];
    [].slice.call(document.querySelectorAll("svg.drawing")).forEach(function (svg) {
      if (svg.classList.contains("legend-swatch")) return;
      var vb = (svg.getAttribute("viewBox") || "").trim().split(/\\s+/).map(Number);
      if (vb.length !== 4 || !vb[2] || !vb[3]) return;
      PARTS.forEach(function (part) {
        [].slice.call(svg.querySelectorAll("." + part)).forEach(function (el) {
          var b;
          try {
            b = el.getBBox();
          } catch (e) {
            return;
          }
          if (!b.width && !b.height) return;
          if (
            b.x < vb[0] + MARGIN ||
            b.y < vb[1] + MARGIN ||
            b.x + b.width > vb[0] + vb[2] - MARGIN ||
            b.y + b.height > vb[1] + vb[3] - MARGIN
          ) {
            bad.push(
              "the vessel runs to the edge of its frame: " +
                part +
                " at " +
                Math.round(b.x) +
                "," +
                Math.round(b.y) +
                " " +
                Math.round(b.width) +
                "x" +
                Math.round(b.height) +
                " in a " +
                vb[2] +
                " by " +
                vb[3] +
                " frame",
            );
          }
        });
      });
    });
    return bad;
  }
  // A tool is held from outside the vessel. If its handle ends inside the rim the drawing reads
  // as a spatula dropped in the pan, so the far end of every handle has to reach past the rim.
  function handleOut() {
    var bad = [];
    function dist(ax, ay, bx, by) {
      return Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
    }
    [].slice.call(document.querySelectorAll("svg.drawing")).forEach(function (svg) {
      var handles = svg.querySelectorAll(".mix-handle");
      if (!handles.length) return;
      var vb = (svg.getAttribute("viewBox") || "").trim().split(/\\s+/).map(Number);
      var sr = svg.getBoundingClientRect();
      if (vb.length !== 4 || !vb[2] || !sr.width) return;
      var scale = sr.width / vb[2];
      function toUser(r) {
        return {
          left: vb[0] + (r.left - sr.left) / scale,
          right: vb[0] + (r.right - sr.left) / scale,
          top: vb[1] + (r.top - sr.top) / scale,
          bottom: vb[1] + (r.bottom - sr.top) / scale,
        };
      }
      var ring = svg.querySelector(".pan-rim-ring");
      var rim = svg.querySelector(".pan-rim");
      var svgCTM = svg.getScreenCTM();
      [].slice.call(handles).forEach(function (handle) {
        // The far end of the handle, mapped through whatever transform the tool carries, so a
        // rotated or animated tool is measured where it actually is.
        var ctm = handle.getScreenCTM();
        if (!ctm || !svgCTM) return;
        var x = Number(handle.getAttribute("x")) + Number(handle.getAttribute("width")) / 2;
        var y = Number(handle.getAttribute("y"));
        var screenPoint = new DOMPoint(x, y).matrixTransform(ctm);
        var end = screenPoint.matrixTransform(svgCTM.inverse());
        if (ring) {
          var cx = Number(ring.getAttribute("cx"));
          var cy = Number(ring.getAttribute("cy"));
          var r = Number(ring.getAttribute("r"));
          var far = dist(cx, cy, end.x, end.y);
          if (far < r + 2) {
            bad.push(
              "the tool's handle ends inside the rim: " +
                Math.round(far) +
                " units from the middle, rim is " +
                r,
            );
          }
        } else if (rim) {
          var edge = toUser(rim.getBoundingClientRect()).top;
          if (end.y > edge - 2) {
            bad.push(
              "the tool's handle does not clear the rim: handle ends at " +
                Math.round(end.y) +
                ", rim at " +
                Math.round(edge),
            );
          }
        }
      });
    });
    return bad;
  }
  // A shape the stylesheet never reached renders in the browser's default fill, which is solid
  // black. That is how the pot and the garlic became black blocks while every other check was
  // green, so the paint is checked rather than assumed: nothing drawn may be left on the default.
  function unpainted() {
    var bad = [];
    var SHAPES = /^(path|rect|circle|ellipse|line|polyline|polygon|text)$/;
    [].slice.call(document.querySelectorAll("svg.drawing")).forEach(function (svg) {
      [].slice.call(svg.querySelectorAll("*")).forEach(function (el) {
        if (!SHAPES.test(el.tagName)) return;
        if (el.closest("defs") || el.closest("clipPath") || el.closest("title")) return;
        var style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") return;
        var black = [];
        if (style.fill === "rgb(0, 0, 0)") black.push("fill");
        if (style.stroke === "rgb(0, 0, 0)") black.push("stroke");
        if (!black.length) return;
        var name = el.tagName.toLowerCase();
        if (el.getAttribute("class")) {
          name += "." + el.getAttribute("class").trim().split(/\s+/).join(".");
        }
        bad.push(name + " has the browser default " + black.join(" and "));
      });
    });
    return bad;
  }
  var base = { geometry: geometry(), numbers: unknownNumbers(), unpainted: unpainted() };
  var inputs = [].slice.call(
    document.querySelectorAll(
      ".TKAdjustableNumber[data-var], .TKFlag[data-var], .TKChoice[data-var], .TKRange[data-var]",
    ),
  );
  var redrawn = [];
  var badStates = [];
  inputs.forEach(function (el) {
    var name = el.getAttribute("data-var");
    var current = Number(tangle.getValue(name));
    var next;
    if (el.classList.contains("TKFlag")) {
      next = current ? 0 : 1;
    } else {
      var min = Number(el.getAttribute("data-min"));
      var max = Number(el.getAttribute("data-max"));
      if (!isFinite(min) || !isFinite(max) || min === max) {
        return;
      }
      next = current === max ? min : max;
    }
    tangle.setValue(name, next);
    if (geometry() !== base.geometry) {
      redrawn.push(name);
    }
    var unknown = unknownNumbers();
    if (unknown.length) {
      badStates.push(name + "=" + next + ": " + unknown.join(", "));
    }
    tangle.setValue(name, current);
  });
  return {
    drawings: svgs.map(function (svg) {
      return { reads: readsOf(svg), text: textOf(svg) };
    }),
    numbers: base.numbers,
    offPlate: offPlate(),
    cropped: cropped(),
    handleOut: handleOut(),
    redrawn: redrawn,
    badStates: badStates,
    unpainted: base.unpainted,
  };
})()`;

/**
 * Run the audit in every page, in one browser.
 * @param {{file: string, url: string}[]} list
 * @returns {Promise<{file: string, report: object|null, error: string|null}[]>}
 */
async function auditAll(list) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "masak-drawings-"));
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
        const report = answer.result && answer.result.result;
        if (!report || !report.value) {
          throw new Error("the page answered with nothing");
        }
        results.push({ file: page.file, report: report.value, error: null });
      } catch (error) {
        results.push({ file: page.file, report: null, error: error.message });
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
 * @param {{file: string, report: object|null, error: string|null}[]} results
 * @returns {number}
 */
function report(results) {
  let drawings = 0;
  let problems = 0;
  const errors = results.filter((result) => result.error);
  for (const error of errors) console.log(error.file + ": " + error.error);
  for (const result of results) {
    if (!result.report) continue;
    const where = path.relative(ROOT, result.file);
    const drawn = result.report.drawings.length;
    drawings += drawn;
    for (const drawing of result.report.drawings) {
      if (!drawing.reads.length) {
        problems += 1;
        console.log(where + ": a drawing does not say which variables it reads");
      }
    }
    for (const number of result.report.numbers) {
      problems += 1;
      console.log(where + ": a drawing shows " + number + ", which is no value of the page");
    }
    for (const held of result.report.handleOut || []) {
      problems += 1;
      console.log(where + ": " + held);
    }
    for (const edge of result.report.cropped || []) {
      problems += 1;
      console.log(where + ": " + edge);
    }
    for (const off of result.report.offPlate || []) {
      problems += 1;
      console.log(where + ": " + off);
    }
    for (const paint of result.report.unpainted || []) {
      problems += 1;
      console.log(where + ": " + paint);
    }
    for (const state of result.report.badStates) {
      problems += 1;
      console.log(where + ": at " + state);
    }
    if (drawn && !result.report.redrawn.length) {
      problems += 1;
      console.log(where + ": a drawing never changes when an input changes");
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
      " page(s) read, " +
      drawings +
      " drawing(s) checked, " +
      problems +
      " problem(s)",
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
    console.log("drawings: no page matched");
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
