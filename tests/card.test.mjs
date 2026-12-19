// Card tests: `node --test tests/*.mjs` – no npm dependencies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SOURCE = readFileSync(new URL("../dist/house-doorbell-card.js", import.meta.url), "utf8");

// ------------------------------------------------------------ minimal DOM stub

class FakeEl {
  constructor(tag = "div") {
    this.tagName = tag.toUpperCase();
    this.className = "";
    this._text = "";
    this.attributes = {};
    this.children = [];
    this.listeners = {};
    const props = {};
    this.style = { setProperty: (k, v) => (props[k] = v), getPropertyValue: (k) => props[k] || "", _props: props };
  }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set innerHTML(v) { this.children = []; this._text = ""; }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k); }
  attachShadow() { this.shadowRoot = new FakeEl("#shadow"); return this.shadowRoot; }
  removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; }
  getAttribute(k) { return this.attributes[k]; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  fire(type) { (this.listeners[type] || []).forEach((fn) => fn({ target: this })); }
  click() { (this.listeners.click || []).forEach((fn) => fn({ target: this })); }
  appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
  matches(sel) {
    if (sel.startsWith(".")) return sel.slice(1).split(".").every((c) => this.className.split(" ").includes(c));
    return this.tagName === sel.toUpperCase();
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = (n) => n.children.forEach((c) => { if (c.matches(sel)) out.push(c); walk(c); });
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

function makeContext(extra = {}) {
  const registry = new Map();
  class HTMLElement {
    constructor() { this.dispatched = []; this.children = []; }
    attachShadow() { this.shadowRoot = new FakeEl("#shadow"); return this.shadowRoot; }
    dispatchEvent(ev) { this.dispatched.push(ev); return true; }
    appendChild(c) { this.children.push(c); return c; }
  }
  const ctx = {
    console: { info() {}, error(...a) { ctx.__errors.push(a); }, warn() {} },
    __errors: [],
    HTMLElement,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    customElements: {
      get: (t) => registry.get(t),
      define: (t, c) => { if (registry.has(t)) throw new Error(`already defined: ${t}`); registry.set(t, c); },
      whenDefined: () => new Promise(() => {}),
    },
    document: {
      createElement: (t) => { const C = registry.get(t); return C ? new C() : new FakeEl(t); },
      body: new FakeEl("body"),
      keyListeners: [],
      addEventListener(type, fn) { if (type === "keydown") this.keyListeners.push(fn); },
      removeEventListener(type, fn) { this.keyListeners = this.keyListeners.filter((f) => f !== fn); },
    },
    intervals: [],
    setInterval(fn, ms) { ctx.intervals.push({ fn, ms }); return ctx.intervals.length; },
    clearInterval(n) { if (n) ctx.intervals[n - 1].fn = () => {}; },
    timeouts: [],
    setTimeout(fn, ms) { ctx.timeouts.push({ fn, ms }); return ctx.timeouts.length; },
    clearTimeout(n) { if (n) ctx.timeouts[n - 1].fn = () => {}; },
    Intl, Date, Math, JSON, Number, String, Object, Array, Promise, Error, RegExp, Set, parseFloat, isFinite,
    ...extra,
  };
  ctx.window = ctx;
  return vm.createContext(ctx);
}


let now = 0;
const FakeDate = class extends Date {};
FakeDate.now = () => now;

function load() {
  now = RING + 1000;
  const ctx = makeContext({ module: { exports: {} }, Date: FakeDate });
  vm.runInContext(SOURCE, ctx, { filename: "house-doorbell-card.js" });
  return { ctx, ...ctx.module.exports };
}

const RING = Date.UTC(2026, 11, 19, 9, 0, 0);
const iso = (ms) => new Date(ms).toISOString();
const FRONT = "event.haustuer", CAM = "camera.haustuer", CELLAR = "event.kellertuer";
const CONFIG = { doorbells: [{ event: FRONT, camera: CAM, name: "Haustür" }, { event: CELLAR, name: "Kellertür" }], users: ["eg-display"] };

function hass({ ring = RING, cellar = "unknown", image = RING - 3600000, source = "motion", attrs, user = "eg-display" } = {}) {
  return {
    language: "de", user: { id: "u1", name: user },
    states: {
      [FRONT]: { state: typeof ring === "number" ? iso(ring) : ring, attributes: {} },
      [CELLAR]: { state: typeof cellar === "number" ? iso(cellar) : cellar, attributes: {} },
      [CAM]: { state: "idle", attributes: attrs || { entity_picture: "/api/camera_proxy/camera.haustuer?token=x", last_image_timestamp: iso(image), last_image_source: source } },
    },
  };
}

function setup(first = hass(), config = CONFIG) {
  const l = load();
  const card = new l.HouseDoorbellCard();
  card.setConfig(config);
  card.hass = first;
  const body = l.ctx.document.body;
  const root = () => body.children.length && body.children[0].shadowRoot;
  const text = () => (root() ? root().querySelector(".box").textContent : null);
  return { ...l, card, body, root, text };
}

test("a ring opens the pop-up with the name of the door", () => {
  const s = setup();
  assert.equal(s.body.children.length, 1);
  assert.match(s.text(), /Haustür klingelt/);
  assert.match(s.text(), /Bild wird geholt/);
});

test("an old, unknown or unavailable ring opens nothing", () => {
  for (const ring of [RING - 120000, "unknown", "unavailable"]) assert.equal(setup(hass({ ring })).body.children.length, 0);
});

test("only for the configured users; without 'users' for everyone", () => {
  assert.equal(setup(hass({ user: "yann" })).body.children.length, 0);
  assert.equal(setup(hass({ user: "yann" }), { doorbells: CONFIG.doorbells }).body.children.length, 1);
  assert.equal(setup(hass({ user: "EG-Display" })).body.children.length, 1);
});

test("a closed pop-up stays closed: next update, reconnect, new card element", () => {
  const s = setup();
  now += 1000;
  s.root().querySelector(".veil").click();
  assert.equal(s.body.children.length, 0);
  s.card.hass = hass();
  s.card.hass = hass({ ring: "unavailable" });
  s.card.hass = hass();
  const again = new s.HouseDoorbellCard();
  again.setConfig(CONFIG);
  again.hass = hass();
  assert.equal(s.body.children.length, 0);
  now += 20000;
  s.card.hass = hass({ ring: now });
  assert.equal(s.body.children.length, 1);
});

test("a tap in the moment it appears does not close it", () => {
  const s = setup();
  now += 100;
  s.root().querySelector(".veil").click();
  assert.equal(s.body.children.length, 1);
});

test("closes by itself, and with Escape", () => {
  const s = setup();
  const timer = s.ctx.timeouts.find((t) => t.ms === 60000);
  timer.fn();
  assert.equal(s.body.children.length, 0);
  const e = setup();
  e.ctx.document.keyListeners[0]({ key: "Escape" });
  assert.equal(e.body.children.length, 0);
  assert.equal(e.ctx.document.keyListeners.length, 0);
});

test("the old picture is never loaded, the fresh one is", () => {
  const s = setup();
  assert.equal(s.root().querySelector("img"), null);
  now = RING + 6000;
  const made = [];
  const create = s.ctx.document.createElement;
  s.ctx.document.createElement = (t) => { const e = create(t); if (t === "img") made.push(e); return e; };
  s.card.hass = hass({ image: RING + 5000, source: "snapshot" });
  s.card.hass = hass({ image: RING + 5000, source: "snapshot" });
  assert.equal(made.length, 1);
  assert.match(made[0].src, /^\/api\/camera_proxy\/camera\.haustuer\?token=x&width=800&height=800&t=\d+$/);
  assert.match(s.text(), /Bild wird geholt/);
  made[0].fire("load");
  assert.ok(s.root().querySelector("img"));
  assert.doesNotMatch(s.text(), /Bild wird geholt/);
  // the motion picture of the walk-up arrives late
  s.card.hass = hass({ image: RING - 3000, source: "motion" });
  s.card.hass = hass({ image: RING + 9000, source: "motion" });
  assert.equal(made.length, 1);
});

test("a picture that fails to load is said, a newer one is tried", () => {
  const s = setup();
  const made = [];
  const create = s.ctx.document.createElement;
  s.ctx.document.createElement = (t) => { const e = create(t); if (t === "img") made.push(e); return e; };
  s.card.hass = hass({ image: RING + 5000, source: "snapshot" });
  made[0].fire("error");
  assert.match(s.text(), /konnte nicht geladen werden/);
  s.card.hass = hass({ image: RING + 5000, source: "snapshot" });
  assert.equal(made.length, 1);
  s.card.hass = hass({ image: RING + 8000, source: "snapshot" });
  made[1].fire("load");
  assert.ok(s.root().querySelector("img"));
});

test("no fresh picture: said after a while", () => {
  const s = setup();
  now = RING + 30000;
  s.ctx.intervals[0].fn();
  assert.match(s.text(), /Kein aktuelles Bild/);
});

test("motion picture first, snapshot 2 s later: only the snapshot is loaded", () => {
  const s = setup();
  const made = [];
  const create = s.ctx.document.createElement;
  s.ctx.document.createElement = (t) => { const e = create(t); if (t === "img") made.push(e); return e; };
  now = RING + 3400;
  s.card.hass = hass({ image: RING - 400, source: "motion" });
  assert.equal(made.length, 0);
  now = RING + 5000;
  s.card.hass = hass({ image: RING + 4800, source: "snapshot" });
  made[0].fire("load");
  now = RING + 12000;
  s.card.hass = hass({ image: RING + 11000, source: "snapshot" });
  s.ctx.intervals[0].fn();
  assert.equal(made.length, 1);
});

test("no snapshot: the motion picture after 10 s, and it stays", () => {
  const s = setup();
  const made = [];
  const create = s.ctx.document.createElement;
  s.ctx.document.createElement = (t) => { const e = create(t); if (t === "img") made.push(e); return e; };
  now = RING + 3400;
  s.card.hass = hass({ image: RING - 400, source: "motion" });
  now = RING + 10500;
  s.ctx.intervals[0].fn();
  assert.equal(made.length, 1);
  made[0].fire("load");
  now = RING + 14000;
  s.card.hass = hass({ image: RING + 13000, source: "snapshot" });
  assert.equal(made.length, 1);
});

test("pickPicture: walk-up motion picture counts, but waits for a snapshot", () => {
  const { pickPicture } = load();
  const cam = (o) => hass(o).states[CAM];
  assert.equal(pickPicture(cam({ image: RING - 3000 }), RING, null, RING + 1000), null);
  const walk = pickPicture(cam({ image: RING - 3000 }), RING, null, RING + 10000);
  assert.equal(walk.source, "motion");
  assert.equal(pickPicture(cam({ image: RING - 3000, source: "" }), RING, null, RING + 1000).source, "");
  assert.equal(pickPicture(cam({ image: RING - 11000 }), RING, null, RING + 10000), null);
  assert.equal(pickPicture(cam({ image: RING + 5000, source: "snapshot" }), RING, walk, RING + 6000).source, "snapshot");
  assert.equal(pickPicture(undefined, RING, null, RING), null);
});

test("camera without last_image_timestamp: picture after 7 s, once", () => {
  const { pickPicture } = load();
  const cam = { attributes: { entity_picture: "/p" } };
  assert.equal(pickPicture(cam, RING, null, RING + 5000), null);
  const p = pickPicture(cam, RING, null, RING + 7500);
  assert.match(p.url, /^\/p\?width=800/);
  assert.equal(pickPicture(cam, RING, p, RING + 9000), null);
});

test("a second bell replaces the first; without camera there is no picture area", () => {
  const s = setup();
  now += 5000;
  s.card.hass = hass({ cellar: now });
  assert.equal(s.body.children.length, 1);
  assert.match(s.text(), /Kellertür klingelt/);
  assert.equal(s.root().querySelector(".pic"), null);
});

test("invisible but connected; visible in the editor and without doorbells", () => {
  const s = setup(hass({ ring: "unknown" }));
  assert.equal(s.card.hidden, true);
  assert.equal(s.card.connectedWhileHidden, true);
  s.card.preview = true;
  assert.equal(s.card.hidden, false);
  assert.match(s.card.shadowRoot.textContent, /unsichtbar/);
  s.card.preview = false;
  assert.equal(s.card.hidden, true);
  assert.equal(setup(hass(), {}).card.hidden, false);
});

test("wrong configuration is refused", () => {
  const { checkConfig } = load();
  for (const c of [null, { doorbells: "x" }, { doorbells: [{}] }, { doorbells: [{ event: "light.x" }] }, { doorbells: [{ event: "event.x", camera: "light.x" }] }, { duration: 1 }, { duration: "x" }]) assert.throws(() => checkConfig(c));
  assert.equal(checkConfig({}).duration, 60);
});

test("registered once, syntax for old WebViews", () => {
  const { ctx } = load();
  vm.runInContext(SOURCE, ctx);
  assert.equal(ctx.customCards.length, 1);
  const code = SOURCE.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /\?\.[a-zA-Z_[(]|\?\?|\.at\(|replaceAll|replaceChildren|\binset:/);
});
