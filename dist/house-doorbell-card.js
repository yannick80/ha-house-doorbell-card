/**
 * House Doorbell Card – an invisible Home Assistant dashboard card that shows
 * a pop-up with a fresh camera picture when a doorbell rings. Made for wall
 * displays. https://github.com/yannick80/ha-house-doorbell-card
 *
 * Plain custom element, no build step and no dependencies.
 */

(function () {
"use strict";

const VERSION = "0.1.1";
const CARD = "house-doorbell-card";

// An older ring (or one from the future) opens nothing, so a reconnect or a
// page reload long after the ring stays quiet.
const RING_WINDOW_MS = 60000;
// A picture counts as fresh if it was taken after the ring, or just before it:
// the camera's motion picture often shows the visitor walking up.
const PICTURE_BEFORE_MS = 10000;
// Cameras without last_image_timestamp: load whatever is there after this time.
const FALLBACK_MS = 7000;
// The motion picture often arrives just before the snapshot. Only one is shown:
// the snapshot, or the motion picture if there is no snapshot by this time.
const SNAPSHOT_WAIT_MS = 10000;
const NO_PICTURE_MS = 25000;
const PICTURE_SIZE = 800;

const STRINGS = {
  de: {
    rings: "{v} klingelt",
    door: "Tür",
    wait: "Bild wird geholt …",
    none: "Kein aktuelles Bild von der Kamera",
    failed: "Bild konnte nicht geladen werden",
    close: "Schließen",
    edit: "Klingel-Pop-up: unsichtbar, bis es klingelt",
    hint: "Bitte 'doorbells' einrichten (event und camera je Klingel)",
  },
  en: {
    rings: "{v} is ringing",
    door: "Door",
    wait: "Getting a picture …",
    none: "No current picture from the camera",
    failed: "The picture could not be loaded",
    close: "Close",
    edit: "Doorbell pop-up: invisible until someone rings",
    hint: "Please set up 'doorbells' (event and camera for each bell)",
  },
};

function strings(hass) {
  const lang = String((hass && ((hass.locale && hass.locale.language) || hass.language)) || "en").slice(0, 2);
  return STRINGS[lang] || STRINGS.en;
}

// ------------------------------------------------------------ logic (no DOM)

// Event entities hold the time of the last ring as their state.
function ringTime(st) {
  if (!st || !/^\d{4}-\d\d-\d\dT/.test(String(st.state))) return NaN;
  return Date.parse(st.state);
}

// `seen`: time of the last ring already handled on this page (or undefined)
function isNewRing(st, seen, now) {
  const t = ringTime(st);
  return isFinite(t) && t !== seen && Math.abs(now - t) <= RING_WINDOW_MS;
}

function userAllowed(hass, users) {
  if (users === undefined || users === null) return true;
  const list = (Array.isArray(users) ? users : [users]).map((u) => String(u).toLowerCase());
  if (!list.length) return true;
  const u = hass && hass.user;
  if (!u) return false;
  return list.indexOf(String(u.name || "").toLowerCase()) !== -1 || list.indexOf(String(u.id || "").toLowerCase()) !== -1;
}

// The camera's picture if it belongs to this ring: { url, time, source }, else null.
// `tried`: the picture that is loading or could not be loaded.
function pickPicture(cam, ring, tried, now) {
  const a = (cam && cam.attributes) || {};
  if (!a.entity_picture) return null;
  const sep = a.entity_picture.indexOf("?") === -1 ? "?" : "&";
  const url = `${a.entity_picture}${sep}width=${PICTURE_SIZE}&height=${PICTURE_SIZE}&t=`;
  if (!a.last_image_timestamp) {
    return tried || now - ring < FALLBACK_MS ? null : { url: url + ring, time: ring, source: "" };
  }
  const time = Date.parse(a.last_image_timestamp);
  if (!isFinite(time) || time < ring - PICTURE_BEFORE_MS) return null;
  const source = String(a.last_image_source || "");
  if (source === "motion" && now - ring < SNAPSHOT_WAIT_MS) return null;
  if (tried && (time <= tried.time || (tried.source === "snapshot" && source !== "snapshot"))) return null;
  return { url: url + time, time: time, source: source };
}

function checkConfig(config) {
  if (!config || typeof config !== "object") throw new Error("Invalid configuration");
  const bells = config.doorbells === undefined ? [] : config.doorbells;
  if (!Array.isArray(bells)) throw new Error("'doorbells' must be a list");
  bells.forEach((b) => {
    if (!b || String(b.event || "").indexOf("event.") !== 0) throw new Error("each doorbell needs 'event' (an event entity)");
    if (b.camera && String(b.camera).indexOf("camera.") !== 0) throw new Error("'camera' must be a camera entity");
  });
  const duration = config.duration === undefined ? 60 : Number(config.duration);
  if (!(duration >= 5 && duration <= 600)) throw new Error("'duration' must be 5 to 600 seconds");
  return { ...config, doorbells: bells, duration: duration };
}

// ------------------------------------------------------------ DOM

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// Below the keypad of house-alarm-card (z-index 9999): a PIN entry goes on.
const STYLE = `
  .veil {
    position: fixed;
    top: 0; right: 0; bottom: 0; left: 0;
    z-index: 9990;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.8);
    font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, Roboto, sans-serif));
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .box {
    width: 92vw;
    max-width: calc(100vh - 130px);
    min-width: 280px;
    border-radius: 24px;
    overflow: hidden;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color, #212121);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
  }
  .head { display: flex; align-items: center; height: 72px; padding: 0 20px; font-size: 26px; }
  .head ha-icon { --mdc-icon-size: 34px; color: var(--warning-color, #ffa600); margin-right: 14px; }
  .title { flex: 1; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .time { color: var(--secondary-text-color, #727272); margin: 0 16px; }
  .close { font: inherit; border: none; background: none; color: inherit; padding: 8px; cursor: pointer; }
  .close ha-icon { margin: 0; color: inherit; display: block; }
  .pic { position: relative; padding-top: 100%; background: rgba(127, 127, 127, 0.15); }
  .msg, img { position: absolute; top: 0; left: 0; width: 100%; height: 100%; }
  .msg { display: flex; align-items: center; justify-content: center; text-align: center; font-size: 20px; color: var(--secondary-text-color, #727272); }
  img { object-fit: contain; }
`;

// One pop-up per page, independent of the card element: Home Assistant makes
// new elements when someone opens another view or edits the dashboard.
const seen = {};
let popup = null;

function closePopup() {
  const p = popup;
  if (!p) return;
  popup = null;
  clearTimeout(p.closeTimer);
  clearInterval(p.tick);
  document.removeEventListener("keydown", p.onKey);
  if (p.host.parentNode) p.host.parentNode.removeChild(p.host);
}

function openPopup(hass, bell, duration) {
  closePopup();
  if (!document.body) return;
  const t = strings(hass);
  const ring = ringTime(hass.states[bell.event]);
  const cam = bell.camera && hass.states[bell.camera];
  const name = bell.name || (cam && cam.attributes && cam.attributes.friendly_name) || t.door;
  const host = document.createElement("div");
  host.setAttribute("data-house-doorbell", "");
  const root = host.attachShadow({ mode: "open" });
  const style = root.appendChild(el("style"));
  style.textContent = STYLE;
  const veil = root.appendChild(el("div", "veil"));
  // a press that began before the pop-up appeared must not close it
  const opened = Date.now();
  veil.addEventListener("click", () => {
    if (Date.now() - opened > 400) closePopup();
  });
  const box = veil.appendChild(el("div", "box"));
  const head = box.appendChild(el("div", "head"));
  head.appendChild(el("ha-icon")).setAttribute("icon", "mdi:bell-ring");
  head.appendChild(el("div", "title", t.rings.replace("{v}", name)));
  const clock = new Date(ring);
  head.appendChild(el("div", "time", `${clock.getHours()}:${String(clock.getMinutes()).padStart(2, "0")}`));
  const x = head.appendChild(el("button", "close"));
  x.setAttribute("aria-label", t.close);
  x.appendChild(el("ha-icon")).setAttribute("icon", "mdi:close");
  const p = { host, bell, ring, t, opened, hass, shown: null, loading: null };
  if (bell.camera) {
    p.pic = box.appendChild(el("div", "pic"));
    p.msg = p.pic.appendChild(el("div", "msg", t.wait));
  }
  p.onKey = (ev) => {
    if (ev.key === "Escape") closePopup();
  };
  document.addEventListener("keydown", p.onKey);
  popup = p;
  p.closeTimer = setTimeout(closePopup, duration * 1000);
  p.tick = setInterval(() => updatePopup(p.hass), 1000);
  document.body.appendChild(host);
  updatePopup(hass);
}

function updatePopup(hass) {
  const p = popup;
  if (!p || !p.pic || !hass) return;
  p.hass = hass;
  const now = Date.now();
  // one picture per ring: what is on screen stays
  const next = p.img ? null : pickPicture(hass.states[p.bell.camera], p.ring, p.loading || p.shown, now);
  if (next) {
    p.loading = next;
    const img = el("img");
    img.setAttribute("alt", "");
    img.addEventListener("load", () => {
      if (popup !== p || p.loading !== next) return;
      p.loading = null;
      p.shown = next;
      p.img = p.pic.appendChild(img);
      p.msg.textContent = "";
    });
    img.addEventListener("error", () => {
      if (popup !== p || p.loading !== next) return;
      p.loading = null;
      // not again with the same picture, but a newer one may still come
      if (!p.shown) {
        p.shown = { time: next.time, source: "" };
        p.msg.textContent = p.t.failed;
        p.failed = true;
      }
    });
    img.src = next.url;
  } else if (!p.img && !p.loading && !p.failed && now - p.opened > NO_PICTURE_MS) {
    p.msg.textContent = p.t.none;
  }
}

// ------------------------------------------------------------ card

class HouseDoorbellCard extends HTMLElement {
  static getStubConfig(hass) {
    const states = (hass && hass.states) || {};
    const event = Object.keys(states).find((id) => id.indexOf("event.") === 0 && states[id].attributes && states[id].attributes.device_class === "doorbell");
    return { doorbells: event ? [{ event: event }] : [] };
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    // Home Assistant takes hidden cards out of the page unless they ask for this.
    this.connectedWhileHidden = true;
  }

  setConfig(config) {
    this._config = checkConfig(config);
    this._render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (!this._config || !hass || !hass.states) return;
    if (first) this._render();
    this._check();
  }

  get hass() {
    return this._hass;
  }

  // set by the dashboard editor: the card must be visible to be edited
  set preview(v) {
    this._preview = Boolean(v);
    this._render();
  }

  get preview() {
    return Boolean(this._preview);
  }

  getCardSize() {
    return 1;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 3, rows: 1, min_rows: 1 };
  }

  _check() {
    const hass = this._hass;
    const now = Date.now();
    this._config.doorbells.forEach((bell) => {
      const st = hass.states[bell.event];
      if (isNewRing(st, seen[bell.event], now) && userAllowed(hass, this._config.users)) {
        seen[bell.event] = ringTime(st);
        try {
          openPopup(hass, bell, this._config.duration);
        } catch (e) {
          console.error(`${CARD}: pop-up failed`, e);
          closePopup();
        }
      }
    });
    updatePopup(hass);
  }

  _render() {
    if (!this._config) return;
    const empty = !this._config.doorbells.length;
    const hide = !this._preview && !empty;
    const changed = this.hidden !== hide;
    this.hidden = hide;
    const root = this.shadowRoot;
    root.innerHTML = "";
    if (!hide) {
      const card = root.appendChild(el("ha-card"));
      card.style.setProperty("padding", "16px");
      const t = strings(this._hass);
      card.textContent = empty ? t.hint : t.edit;
    }
    if (changed) this.dispatchEvent(new CustomEvent("card-visibility-changed", { detail: { value: !hide }, bubbles: true, composed: true }));
  }
}

if (!customElements.get(CARD)) customElements.define(CARD, HouseDoorbellCard);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === CARD)) {
  window.customCards.push({
    type: CARD,
    name: "House Doorbell Card",
    description: "Invisible until someone rings: pop-up with a fresh camera picture",
    preview: false,
    documentationURL: "https://github.com/yannick80/ha-house-doorbell-card",
  });
}

console.info(`%c ${CARD} %c ${VERSION} `, "color:#fff;background:#555;font-weight:700", "color:#555;background:#eee");

// Test hook: only active when evaluated with a CommonJS-style `module` (node tests)
if (typeof module !== "undefined" && module && module.exports) {
  module.exports = { HouseDoorbellCard, isNewRing, pickPicture, userAllowed, checkConfig, closePopup, STRINGS };
}
})();
