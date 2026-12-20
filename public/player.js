"use strict";

var DATA = "https://cdn.emulatorjs.org/stable/data/";
var DB_NAME = "zelda-player";
var DB_STORE = "cart";
var KEY = "current";
var MAX_BYTES = 12 * 1024 * 1024;
var SLOW_LOAD_MS = 15000;
var OFFLINE_TEXT = "You are offline. The emulator loads from the network, so connect before you play.";
var UNSUPPORTED_TEXT = "This browser cannot run the emulator. Update it, or try a current version of Chrome, Edge, Firefox, or Safari.";
var started = false;
var preparing = false;
var slowTimer = 0;
var gameWatcher = null;

var gate = document.getElementById("gate");
var stage = document.getElementById("stage");
var game = document.getElementById("game");
var panel = document.getElementById("cartridge");
var statusEl = document.getElementById("status");
var savedEl = document.getElementById("saved");
var nameEl = document.getElementById("file-name");
var continueBtn = document.getElementById("continue");
var forgetBtn = document.getElementById("forget");
var fileInput = document.getElementById("file");
var drop = document.getElementById("drop");
var onscreen = document.getElementById("onscreen");
var padsEl = document.getElementById("pads");
var controls = document.getElementById("controls");
var loadingEl = document.getElementById("loading");
var loadingText = document.getElementById("loading-text");
var loadingBack = document.getElementById("loading-back");

function setStatus(text, tone) {
  statusEl.textContent = text || "";
  if (text && tone) {
    statusEl.setAttribute("data-tone", tone);
  } else {
    statusEl.removeAttribute("data-tone");
  }
}

function setPreparing(value) {
  preparing = value;
  panel.classList.toggle("is-busy", value);
}

// The emulator core is WebAssembly. Old browsers, and browsers that turn
// WebAssembly off, cannot start it, so say so instead of showing a blank screen.
function canRunEmulator() {
  try {
    if (typeof WebAssembly !== "object") return false;
    return new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])) instanceof WebAssembly.Module;
  } catch (e) {
    return false;
  }
}

function openDb() {
  return new Promise(function (resolve, reject) {
    var req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = function () {
      var db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
    };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
  });
}

function withStore(mode, work) {
  return openDb().then(function (db) {
    return new Promise(function (resolve, reject) {
      var result;
      var tx = db.transaction(DB_STORE, mode);
      var rq = work(tx.objectStore(DB_STORE));
      rq.onsuccess = function () { result = rq.result; };
      tx.oncomplete = function () { db.close(); resolve(result); };
      tx.onerror = function () { db.close(); reject(tx.error); };
      tx.onabort = function () { db.close(); reject(tx.error); };
    });
  });
}

function idbGet() {
  return withStore("readonly", function (store) {
    return store.get(KEY);
  }).then(function (rec) { return rec || null; });
}

function idbSet(value) {
  return withStore("readwrite", function (store) {
    return store.put(value, KEY);
  });
}

function idbDel() {
  return withStore("readwrite", function (store) {
    return store.delete(KEY);
  });
}

function gameId(name) {
  var h = 2166136261;
  var s = String(name || "cart");
  var i;
  for (i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h = h >>> 0;
  return h === 0 ? 1 : h;
}

function validate(file) {
  if (!file) return "Choose a cartridge file.";
  if (file.size < 1024) return "That file is too small to be a SNES cartridge.";
  if (file.size > MAX_BYTES) return "That file is too large for this player (12 MB max).";
  if (!/\.(sfc|smc|fig|swc|zip|7z)$/i.test(file.name)) {
    return "Use a .sfc, .smc, .fig, .swc, .zip, or .7z file.";
  }
  return "";
}

function fileFromRecord(rec) {
  return new File([rec.buf], rec.name, {
    type: rec.type || "application/octet-stream"
  });
}

function showRecord(rec) {
  if (!rec || !rec.name) {
    nameEl.textContent = "";
    savedEl.hidden = true;
    return;
  }
  nameEl.textContent = rec.name;
  savedEl.hidden = false;
}

function stopWatching() {
  if (slowTimer) {
    clearTimeout(slowTimer);
    slowTimer = 0;
  }
  if (gameWatcher) {
    gameWatcher.disconnect();
    gameWatcher = null;
  }
}

// Covers the stage until the emulator draws its own screen.
function showLoading() {
  stopWatching();
  if (typeof MutationObserver !== "function") return;
  loadingBack.hidden = true;
  loadingEl.hidden = false;
  loadingText.textContent = "Loading the emulator...";
  gameWatcher = new MutationObserver(function () {
    if (game.firstChild) {
      stopWatching();
      loadingEl.hidden = true;
    }
  });
  gameWatcher.observe(game, { childList: true });
  slowTimer = setTimeout(function () {
    slowTimer = 0;
    if (game.firstChild) return;
    loadingText.textContent = "Still loading. A slow connection can take a while.";
    loadingBack.hidden = false;
  }, SLOW_LOAD_MS);
}

function setPlaying(value) {
  document.documentElement.classList.toggle("is-playing", value);
  document.body.classList.toggle("is-playing", value);
}

function backToGate(message) {
  stopWatching();
  started = false;
  loadingEl.hidden = true;
  setPlaying(false);
  gate.hidden = false;
  stage.hidden = true;
  setStatus(message, "error");
  fileInput.focus();
  if (statusEl.scrollIntoView) statusEl.scrollIntoView({ block: "nearest" });
}

function boot(file) {
  if (started) return;
  started = true;
  try {
    localStorage.setItem("zelda-onscreen", onscreen.checked ? "1" : "0");
  } catch (e) { /* private mode */ }

  window.EJS_player = "#game";
  window.EJS_core = "snes";
  window.EJS_gameUrl = file;
  window.EJS_gameName = file.name.replace(/\.[^.]+$/, "") || "cartridge";
  window.EJS_gameID = gameId(file.name);
  window.EJS_pathtodata = DATA;
  window.EJS_startOnLoaded = true;
  window.EJS_color = "#c6a15a";
  window.EJS_backgroundColor = "#0e1110";
  window.EJS_alignStartButton = "center";
  window.EJS_volume = 0.8;
  window.EJS_disableAutoLang = true;
  window.EJS_language = "en-US";
  window.EJS_controlScheme = "snes";
  window.EJS_browserMode = onscreen.checked ? "mobile" : "desktop";
  window.EJS_threads = false;
  window.EJS_fixedSaveInterval = 8000;
  window.EJS_Buttons = {
    cheat: false,
    cacheManager: false,
    screenRecord: false
  };
  window.EJS_defaultOptions = {
    "save-state-location": "browser"
  };
  window.EJS_onExit = function () { location.reload(); };

  setPlaying(true);
  gate.hidden = true;
  stage.hidden = false;
  showLoading();

  var script = document.createElement("script");
  script.src = DATA + "loader.js";
  script.async = false;
  script.onerror = function () {
    if (script.parentNode) script.parentNode.removeChild(script);
    backToGate("The emulator did not load. Check the network and try again.");
  };
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      document.body.appendChild(script);
    });
  });
}

function startFromFile(file) {
  if (started || preparing) return;
  var problem = validate(file);
  if (!problem && !canRunEmulator()) problem = UNSUPPORTED_TEXT;
  if (problem) {
    setStatus(problem, "error");
    return;
  }
  setPreparing(true);
  setStatus("Keeping the cartridge in this browser...");
  file.arrayBuffer().then(function (buf) {
    var copy = buf.slice(0);
    var rec = {
      name: file.name,
      type: file.type || "application/octet-stream",
      savedAt: Date.now(),
      buf: copy
    };
    return idbSet(rec).then(function () {
      showRecord(rec);
      boot(new File([buf], file.name, { type: rec.type }));
    });
  }).catch(function () {
    setStatus("Could not store the cartridge. Playing this visit only.");
    boot(file);
  }).then(function () {
    setPreparing(false);
  }, function () {
    setPreparing(false);
  });
}

function renderPads() {
  var pads = [];
  var names = [];
  var i;
  try {
    pads = navigator.getGamepads ? navigator.getGamepads() : [];
  } catch (e) { /* controller access is turned off */ }
  for (i = 0; i < pads.length; i++) {
    if (pads[i]) names.push(pads[i].id);
  }
  if (names.length) {
    padsEl.textContent = "Controller connected: " + names.join(", ");
    padsEl.setAttribute("data-connected", "true");
  } else {
    padsEl.textContent = "No controller yet. Press a button on it, or use the keyboard.";
    padsEl.setAttribute("data-connected", "false");
  }
}

function draggingFiles(event) {
  var types = event.dataTransfer && event.dataTransfer.types;
  var i;
  if (!types) return false;
  for (i = 0; i < types.length; i++) {
    if (types[i] === "Files") return true;
  }
  return false;
}

continueBtn.addEventListener("click", function () {
  if (started || preparing) return;
  if (!canRunEmulator()) {
    setStatus(UNSUPPORTED_TEXT, "error");
    return;
  }
  setPreparing(true);
  setStatus("Opening the saved cartridge...");
  idbGet().then(function (rec) {
    if (!rec || !rec.buf) {
      setStatus("No cartridge is saved in this browser.", "error");
      showRecord(null);
      fileInput.focus();
      return;
    }
    boot(fileFromRecord(rec));
  }).catch(function () {
    setStatus("Could not read the saved cartridge.", "error");
  }).then(function () {
    setPreparing(false);
  }, function () {
    setPreparing(false);
  });
});

forgetBtn.addEventListener("click", function () {
  idbDel().then(function () {
    showRecord(null);
    setStatus("Removed from this browser. The file on your device is unchanged.");
    fileInput.focus();
  }).catch(function () {
    setStatus("Could not remove the saved cartridge.", "error");
  });
});

fileInput.addEventListener("change", function () {
  var file = fileInput.files && fileInput.files[0];
  if (file) startFromFile(file);
  fileInput.value = "";
});

loadingBack.addEventListener("click", function () {
  location.reload();
});

// A file dropped anywhere on the page counts. Without this, a near miss makes
// the browser leave the page and open the file instead.
window.addEventListener("dragover", function (event) {
  if (!draggingFiles(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = started ? "none" : "copy";
  if (!started) drop.classList.add("hot");
});
window.addEventListener("dragleave", function (event) {
  var inside = event.clientX > 0 && event.clientY > 0 &&
    event.clientX < window.innerWidth && event.clientY < window.innerHeight;
  if (event.relatedTarget || inside) return;
  drop.classList.remove("hot");
});
window.addEventListener("drop", function (event) {
  if (!draggingFiles(event)) return;
  event.preventDefault();
  drop.classList.remove("hot");
  if (started) return;
  var file = event.dataTransfer.files && event.dataTransfer.files[0];
  if (file) startFromFile(file);
});

window.addEventListener("gamepadconnected", renderPads);
window.addEventListener("gamepaddisconnected", renderPads);

window.addEventListener("offline", function () {
  if (!started && !statusEl.textContent) setStatus(OFFLINE_TEXT, "error");
});
window.addEventListener("online", function () {
  if (statusEl.textContent === OFFLINE_TEXT) setStatus("");
});

try {
  if (localStorage.getItem("zelda-onscreen") === "0") onscreen.checked = false;
} catch (e) { /* private mode */ }

// There is room for the key chart beside the chooser on a wide screen.
if (window.matchMedia && window.matchMedia("(min-width: 64rem)").matches) {
  controls.open = true;
}

idbGet().then(function (rec) {
  showRecord(rec);
  if (rec && rec.name) {
    setStatus("Ready. Continue uses the cartridge already in this browser.");
  }
}).catch(function () {
  setStatus("This browser will not remember the cartridge. You can still play after you choose a file.");
}).then(function () {
  if (navigator.onLine === false && !statusEl.textContent) setStatus(OFFLINE_TEXT, "error");
});

renderPads();
