// "The Engineer's Hub": a restrained 3D world that sits behind the whole page.
//
// A dark stage with a stepped central platform and six gateways (About, Career,
// Projects, Expertise, Leadership, Contact). On wide screens the hero is interactive:
// selecting a gateway flies the camera to it and opens a clean HTML panel; Home flies
// back. Scrolling the page moves the camera around the hub, so every section sits over
// the same 3D world. Phones and tablets get a lighter version of the same world behind
// the standard 2D hero.
//
// Progressive enhancement: the HTML already contains a complete, accessible 2D page.
// The world is only added when motion is allowed and WebGL works. If anything fails
// (no WebGL, CDN blocked, import maps unsupported, context lost) the page keeps the
// 2D version — no errors, no blank hero.
(function () {
  "use strict";

  var LOAD_TIMEOUT_MS = 12000;
  var root = document.documentElement;
  var hero = document.getElementById("hero");
  var host = document.getElementById("world");
  var stage = document.getElementById("hero-stage");
  var panelsWrap = document.getElementById("zone-panels");
  if (!hero || !host || !stage) return;

  var links = Array.prototype.slice.call(stage.querySelectorAll(".portal[data-zone]"));
  var ZONES = links.map(function (a) { return a.getAttribute("data-zone"); });

  // Space activates the gateway links like buttons (Enter already works natively).
  links.forEach(function (a) {
    a.addEventListener("keydown", function (e) {
      if (e.key === " " || e.key === "Spacebar") { e.preventDefault(); a.click(); }
    });
  });

  // Project buttons inside the panels open the existing project video viewer.
  Array.prototype.forEach.call(document.querySelectorAll("[data-project]"), function (b) {
    b.addEventListener("click", function () {
      if (window.openProject) window.openProject(b.getAttribute("data-project"));
    });
  });

  var wide = window.matchMedia("(min-width: 1200px)");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var touch = window.matchMedia("(hover: none), (pointer: coarse)");
  function worldWanted() { return !reduced.matches; }

  function webglAvailable() {
    try {
      var c = document.createElement("canvas");
      return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
    } catch (e) { return false; }
  }
  function lowPower() {
    var conn = navigator.connection;
    return !!((conn && conn.saveData) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2));
  }

  var started = false, api = null;

  function sync() {
    if (api) { api.update(); return; }
    if (!started && worldWanted()) start();
  }

  function start() {
    started = true;
    if (!webglAvailable() || lowPower() || typeof Promise === "undefined") return;
    var timeout = new Promise(function (_, reject) {
      setTimeout(function () { reject(new Error("3D libraries timed out")); }, LOAD_TIMEOUT_MS);
    });
    var wantBloom = !touch.matches;
    var load = import("three").then(function (THREE) {
      if (!wantBloom) return { THREE: THREE, post: null };
      // Bloom is optional polish: if the add-ons fail, the world still renders without it.
      return Promise.all([
        import("three/addons/postprocessing/EffectComposer.js"),
        import("three/addons/postprocessing/RenderPass.js"),
        import("three/addons/postprocessing/UnrealBloomPass.js"),
        import("three/addons/postprocessing/OutputPass.js")
      ]).then(function (m) { return { THREE: THREE, post: m }; }, function () { return { THREE: THREE, post: null }; });
    });
    Promise.race([load, timeout])
      .then(function (lib) { api = build(lib.THREE, lib.post); api.update(); })
      .catch(function (err) {
        api = null;
        root.classList.remove("has-world");
        hero.classList.remove("is-world", "zone-open", "world-away");
        if (window.console) console.info("3D world unavailable; using the standard page.", err && err.message);
      });
  }

  function build(THREE, post) {
    var CYAN = new THREE.Color(0x22d3ff);
    var WHITE = new THREE.Color(0xffffff);
    var BG = 0x05070c;
    var MOBILE = touch.matches;

    var renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: MOBILE ? "default" : "high-performance" });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Phones render without bloom, so they get a brighter exposure and stronger glow instead.
    renderer.toneMappingExposure = MOBILE ? 1.7 : 1.05;
    var GLOW_BOOST = MOBILE ? 1.8 : 1;
    renderer.setClearColor(BG, 1);
    host.insertBefore(renderer.domElement, host.firstChild);

    // Sharp on Retina and phone screens, but with a ceiling on the total pixel count.
    function pixelRatioFor(w, h) {
      var budget = MOBILE ? 2.6e6 : 5e6;
      return Math.max(1, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(budget / (w * h))));
    }

    var scene = new THREE.Scene();
    // Slightly lighter than the clear colour: after tone mapping the fogged floor then
    // matches the sky exactly, so there is no visible horizon line.
    scene.fog = new THREE.FogExp2(0x090c14, 0.032);
    var camera = new THREE.PerspectiveCamera(40, 1, 0.1, 140);
    var clock = new THREE.Clock();

    // ---------- Lighting ----------
    scene.add(new THREE.HemisphereLight(0x9fc9ff, BG, 0.7));
    var key = new THREE.DirectionalLight(0xdfeeff, 1.1);
    key.position.set(6, 12, 8);
    scene.add(key);
    var coreLight = new THREE.PointLight(0x22d3ff, 18, 20, 1.6);
    coreLight.position.set(0, 2.6, 0);
    scene.add(coreLight);

    // ---------- Shared materials ----------
    var darkMat = new THREE.MeshStandardMaterial({ color: 0x131b27, roughness: 0.42, metalness: 0.55 });
    var frameMat = new THREE.MeshStandardMaterial({ color: 0x1d2836, roughness: 0.3, metalness: 0.7 });
    function glow(opacity, additive) {
      opacity = Math.min(1, opacity * GLOW_BOOST);
      return new THREE.MeshBasicMaterial({ color: CYAN.clone(), transparent: opacity < 1 || additive, opacity: opacity,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !additive, side: THREE.DoubleSide });
    }
    function flatRing(r, w, opacity) {
      var m = new THREE.Mesh(new THREE.RingGeometry(r, r + w, 160), glow(opacity, true));
      m.rotation.x = -Math.PI / 2;
      return m;
    }

    // ---------- Floor ----------
    // The floor fades out towards its edge so the horizon melts into darkness.
    var fadeCanvas = document.createElement("canvas");
    fadeCanvas.width = fadeCanvas.height = 256;
    var fctx = fadeCanvas.getContext("2d");
    var fgrad = fctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    fgrad.addColorStop(0, "#fff"); fgrad.addColorStop(0.45, "#fff"); fgrad.addColorStop(1, "#000");
    fctx.fillStyle = fgrad; fctx.fillRect(0, 0, 256, 256);
    var floor = new THREE.Mesh(new THREE.CircleGeometry(40, 96), new THREE.MeshStandardMaterial({
      color: 0x0a0f17, roughness: 0.5, metalness: 0.45, transparent: true, alphaMap: new THREE.CanvasTexture(fadeCanvas), depthWrite: false }));
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    var grid = new THREE.GridHelper(48, 24, 0x183652, 0x10243a);
    grid.material.transparent = true; grid.material.opacity = 0.26; grid.position.y = 0.005;
    scene.add(grid);
    var RG = 7.6; // gateway circle radius
    [[4.15, 0.03, 0.28], [RG, 0.03, 0.22], [12, 0.02, 0.12], [18, 0.02, 0.07]].forEach(function (r) {
      var ring = flatRing(r[0], r[1], r[2]); ring.position.y = 0.012; scene.add(ring);
    });

    // ---------- Central stepped platform ----------
    var TIERS = [{ r: 3.5, h: 0.3 }, { r: 2.65, h: 0.3 }, { r: 1.85, h: 0.3 }];
    var y = 0;
    TIERS.forEach(function (t, i) {
      var tier = new THREE.Mesh(new THREE.CylinderGeometry(t.r, t.r + 0.06, t.h, 112), darkMat);
      tier.position.y = y + t.h / 2;
      scene.add(tier);
      var rim = new THREE.Mesh(new THREE.TorusGeometry(t.r - 0.03, 0.028, 8, 180), glow(i === 2 ? 1 : 0.85, false));
      rim.rotation.x = Math.PI / 2; rim.position.y = y + t.h + 0.005;
      scene.add(rim);
      y += t.h;
    });
    var TOP = y;
    [0.7, 1.25].forEach(function (r) { var m = flatRing(r, 0.02, 0.55); m.position.y = TOP + 0.01; scene.add(m); });
    var topGlow = new THREE.Mesh(new THREE.CircleGeometry(1.8, 64), glow(0.07, true));
    topGlow.rotation.x = -Math.PI / 2; topGlow.position.y = TOP + 0.008;
    scene.add(topGlow);

    // Core: a slowly turning crystal with a thin halo and a soft light column.
    var crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), new THREE.MeshStandardMaterial({
      color: 0xa8f0ff, emissive: 0x22d3ff, emissiveIntensity: 1.1, roughness: 0.15, metalness: 0.1, flatShading: true }));
    crystal.scale.set(1, 1.7, 1);
    var CORE_Y = TOP + 1.55;
    crystal.position.y = CORE_Y;
    scene.add(crystal);
    var halo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.012, 8, 128), glow(0.7, true));
    halo.position.y = CORE_Y; halo.rotation.x = Math.PI / 2.3;
    scene.add(halo);

    var gradCanvas = document.createElement("canvas");
    gradCanvas.width = 4; gradCanvas.height = 128;
    var gctx = gradCanvas.getContext("2d");
    var grad = gctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, "#000"); grad.addColorStop(0.55, "#333"); grad.addColorStop(1, "#fff");
    gctx.fillStyle = grad; gctx.fillRect(0, 0, 4, 128);
    var gradTex = new THREE.CanvasTexture(gradCanvas);
    var beamMat = glow(0.11, true); beamMat.alphaMap = gradTex;
    var beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.95, 7, 48, 1, true), beamMat);
    beam.position.y = TOP + 3.5;
    scene.add(beam);

    // ---------- Gateways ----------
    // Angles measured from +Z (towards the viewer); the front stays open so the core is visible.
    var ANGLES = [280, 240, 200, 160, 120, 80];
    var FACE_TARGET = new THREE.Vector3(0, 0, 14);
    var PORTAL_R = 1.3, PORTAL_Y = 0.3 + PORTAL_R + 0.15;
    var ringGeo = new THREE.TorusGeometry(PORTAL_R, 0.075, 16, 128);
    var innerGeo = new THREE.TorusGeometry(PORTAL_R - 0.11, 0.022, 8, 128);
    var surfaceGeo = new THREE.CircleGeometry(PORTAL_R - 0.12, 64);
    var plinthGeo = new THREE.CylinderGeometry(1.25, 1.4, 0.3, 64);
    var plinthRimGeo = new THREE.TorusGeometry(1.24, 0.02, 8, 120);
    var pulseGeo = new THREE.PlaneGeometry(0.9, 0.09);

    var gates = ZONES.map(function (zone, i) {
      var a = THREE.MathUtils.degToRad(ANGLES[i]);
      var pos = new THREE.Vector3(Math.sin(a) * RG, 0, Math.cos(a) * RG);
      var g = new THREE.Group();
      g.position.copy(pos);
      g.lookAt(FACE_TARGET); // gateways turn towards the viewer so each reads clearly
      scene.add(g);

      var plinth = new THREE.Mesh(plinthGeo, darkMat); plinth.position.y = 0.15; g.add(plinth);
      var pr = new THREE.Mesh(plinthRimGeo, glow(0.8, false)); pr.rotation.x = Math.PI / 2; pr.position.y = 0.305; g.add(pr);
      var frame = new THREE.Mesh(ringGeo, frameMat); frame.position.y = PORTAL_Y; g.add(frame);
      var innerMat = glow(0.9, false);
      var inner = new THREE.Mesh(innerGeo, innerMat); inner.position.y = PORTAL_Y; g.add(inner);
      var surfMat = glow(0.06, true);
      var surface = new THREE.Mesh(surfaceGeo, surfMat); surface.position.y = PORTAL_Y; g.add(surface);

      // Light line on the floor from the platform to the gateway, with a slow travelling pulse.
      var dir = pos.clone().normalize();
      var startR = TIERS[0].r + 0.15, endR = RG - 1.45, len = endR - startR;
      var line = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.045), glow(0.45, true));
      line.rotation.x = -Math.PI / 2;
      line.rotation.z = -Math.atan2(dir.z, dir.x);
      line.position.set(dir.x * (startR + len / 2), 0.014, dir.z * (startR + len / 2));
      scene.add(line);
      var pulse = new THREE.Mesh(pulseGeo, glow(0.95, true));
      pulse.rotation.copy(line.rotation);
      pulse.position.y = 0.016;
      scene.add(pulse);

      var facing = new THREE.Vector3().subVectors(FACE_TARGET, pos).setY(0).normalize();
      return { zone: zone, link: links[i], group: g, pos: pos, dir: dir, facing: facing, inner: inner, innerMat: innerMat, surfMat: surfMat,
               frame: frame, pulse: pulse, startR: startR, len: len, phase: i * 0.57,
               center: new THREE.Vector3(pos.x, PORTAL_Y, pos.z), hover: 0, target: 0, lastX: NaN, lastY: NaN, lastS: NaN };
    });

    // ---------- Background: faint vertical light strips far away ----------
    var rand = (function (seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; })(42);
    var STRIPS = MOBILE ? 32 : 46;
    var stripMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, transparent: true, opacity: 0.55 }), STRIPS);
    var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), tp = new THREE.Vector3(), col = new THREE.Color();
    var UP = new THREE.Vector3(0, 1, 0);
    for (var t = 0; t < STRIPS; t++) {
      // Leave the front sector empty: strips there would pass right in front of the camera.
      var ang = THREE.MathUtils.degToRad(30) + (t / STRIPS) * THREE.MathUtils.degToRad(300) + rand() * 0.08;
      var rad = 30 + rand() * 6, h0 = 3 + rand() * 9;
      tp.set(Math.sin(ang) * rad, h0 / 2 + rand() * 1.5, Math.cos(ang) * rad);
      q.setFromAxisAngle(UP, ang);
      sc.set(0.07, h0, 0.07);
      stripMesh.setMatrixAt(t, m4.compose(tp, q, sc));
      stripMesh.setColorAt(t, col.copy(CYAN).multiplyScalar(0.12 + rand() * 0.3));
    }
    scene.add(stripMesh);

    // ---------- Floating holographic shapes, seen as the camera travels with the page ----------
    // Kept out of the front sector so they never sit between the hero camera and the hub.
    var holoMat = new THREE.LineBasicMaterial({ color: 0x5fe3ff, transparent: true, opacity: 0.32, depthWrite: false });
    var holoGeos = [new THREE.IcosahedronGeometry(1, 0), new THREE.OctahedronGeometry(1, 0), new THREE.DodecahedronGeometry(1, 0), new THREE.BoxGeometry(1.3, 1.3, 1.3)]
      .map(function (gg) { return new THREE.EdgesGeometry(gg); });
    var holos = [];
    var HOLO = MOBILE ? 7 : 11;
    for (var hI = 0; hI < HOLO; hI++) {
      var ha = THREE.MathUtils.degToRad(62 + (hI / HOLO) * 236 + rand() * 14);
      var hr = 12.5 + rand() * 8, hs = 0.55 + rand() * 0.75;
      var holo = new THREE.LineSegments(holoGeos[hI % holoGeos.length], holoMat);
      holo.position.set(Math.sin(ha) * hr, 2.4 + rand() * 6.5, Math.cos(ha) * hr);
      holo.scale.setScalar(hs);
      holo.rotation.set(rand() * 3, rand() * 3, 0);
      holos.push({ mesh: holo, y: holo.position.y, spin: 0.08 + rand() * 0.14, bob: rand() * 6 });
      scene.add(holo);
    }
    // A few large, tilted hologram rings floating around the hub.
    var bigRings = [], ringMat = glow(0.1, true);
    [[15, 5.5, 110, 2.2], [17, 7.5, 215, 2.8], [14, 3.8, 300, 1.8]].forEach(function (d, i) {
      var ra = THREE.MathUtils.degToRad(d[2]);
      var br = new THREE.Mesh(new THREE.TorusGeometry(d[3], 0.018, 8, 160), ringMat);
      br.position.set(Math.sin(ra) * d[0], d[1], Math.cos(ra) * d[0]);
      br.rotation.set(0.9 + i * 0.3, ra, 0);
      bigRings.push(br);
      scene.add(br);
    });

    // A little drifting dust for depth.
    var DUST = MOBILE ? 160 : 260, dustPos = new Float32Array(DUST * 3);
    for (var p = 0; p < DUST; p++) {
      var dr = 3 + rand() * 22, da = rand() * Math.PI * 2;
      dustPos[p * 3] = Math.sin(da) * dr; dustPos[p * 3 + 1] = rand() * 11; dustPos[p * 3 + 2] = Math.cos(da) * dr;
    }
    var dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    var dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0x8fdcff, size: MOBILE ? 0.06 : 0.045, transparent: true, opacity: 0.45, depthWrite: false }));
    scene.add(dust);

    // ---------- Post-processing (optional bloom, desktop only) ----------
    // The composer renders into a multisampled target so edges stay smooth with bloom on.
    var composer = null;
    if (post) {
      try {
        var rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
        composer = new post[0].EffectComposer(renderer, rt);
        composer.addPass(new post[1].RenderPass(scene, camera));
        composer.addPass(new post[2].UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.5, 0.38));
        composer.addPass(new post[3].OutputPass());
      } catch (e) { composer = null; }
    }

    // ---------- Camera ----------
    var HUB_BASE = new THREE.Vector3(0, 9.6, 26.5), HUB_LOOK = new THREE.Vector3(0, 0.9, -1.6);
    var INTRO_BASE = new THREE.Vector3(0, 22, 42);
    var hubFit = 1;          // camera distance multiplier, so the hub fits any screen shape
    var camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
    var fromPos = new THREE.Vector3(), fromLook = new THREE.Vector3(), toPos = new THREE.Vector3(), toLook = new THREE.Vector3();
    var tmpPos = new THREE.Vector3(), tmpLook = new THREE.Vector3();
    var flight = null; // { t0, dur, arc }
    var introDone = false;

    function ease(x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
    function smooth(x) { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }
    function lerp(a, b, k) { return a + (b - a) * k; }
    function fly(pos, look, dur, arc) {
      fromPos.copy(camPos); fromLook.copy(camLook); toPos.copy(pos); toLook.copy(look);
      flight = { t0: clock.elapsedTime, dur: dur, arc: arc };
    }
    function zonePose(gate, outPos, outLook) {
      outPos.copy(gate.center).addScaledVector(gate.facing, 7.2); outPos.y = 3.1;
      outLook.copy(gate.center);
    }

    // Scroll drives the camera: at the top it frames the hub; further down the page it
    // circles the hub, rising and dipping, so every section sits over a moving 3D world.
    var heroP = 0, pageP = 0;
    function readScroll() {
      var sy = window.scrollY || window.pageYOffset || 0;
      var hh = Math.max(1, hero.offsetHeight);
      var max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      heroP = Math.min(1, Math.max(0, sy / (hh * 0.85)));
      pageP = Math.min(1, Math.max(0, sy / max));
    }
    function scrollPose(outPos, outLook) {
      var e = smooth(heroP);
      var r0 = HUB_BASE.z * hubFit, y0 = HUB_BASE.y * hubFit;
      var theta = (pageP * 1.2 + e * 0.12) * Math.PI;
      var radius = lerp(r0, 17.5 + Math.sin(pageP * Math.PI * 2) * 3, e);
      var height = lerp(y0, 5.6 + Math.sin(pageP * Math.PI * 3 + 0.6) * 3.2, e);
      outPos.set(Math.sin(theta) * radius, height, Math.cos(theta) * radius);
      outLook.set(0, lerp(HUB_LOOK.y, 2.2, e), lerp(HUB_LOOK.z, 0, e));
    }

    // ---------- Pointer parallax (mouse only, small and eased) ----------
    var pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    window.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    }, { passive: true });
    document.addEventListener("pointerleave", function () { pointer.x = 0; pointer.y = 0; });

    // ---------- Zones (interactive hub, wide screens only) ----------
    var activeZone = null, enabled = false, hubMode = false;
    function gateFor(zone) { for (var i = 0; i < gates.length; i++) if (gates[i].zone === zone) return gates[i]; return null; }
    function showPanel(zone) {
      if (!panelsWrap) return;
      Array.prototype.forEach.call(panelsWrap.querySelectorAll(".zone-panel"), function (pnl) {
        pnl.hidden = pnl.getAttribute("data-zone") !== zone;
      });
      panelsWrap.hidden = !zone;
      if (zone) {
        var hd = panelsWrap.querySelector("#zp-" + zone + " h2");
        if (hd) hd.focus({ preventScroll: true });
      }
    }
    function hubReady() { return enabled && hubMode && heroP < 0.25; }
    function openZone(zone) {
      var gate = gateFor(zone);
      if (!gate || !hubReady()) return false;
      var prev = activeZone;
      activeZone = zone;
      gates.forEach(function (g) { g.target = g.zone === zone ? 1 : 0; });
      hero.classList.add("zone-open");
      showPanel(null);
      zonePose(gate, tmpPos, tmpLook);
      fly(tmpPos, tmpLook, prev ? 1.3 : 1.6, prev ? 0.6 : 1.2);
      // The panel appears part-way through the flight so the move feels responsive.
      setTimeout(function () { if (activeZone === zone) showPanel(zone); }, 650);
      return true;
    }
    function closeZone(focusLink) {
      if (!activeZone) return;
      var gate = gateFor(activeZone);
      activeZone = null;
      gates.forEach(function (g) { g.target = 0; });
      showPanel(null);
      hero.classList.remove("zone-open");
      scrollPose(tmpPos, tmpLook);
      fly(tmpPos, tmpLook, 1.4, 1.0);
      if (focusLink && gate) gate.link.focus({ preventScroll: true });
    }

    links.forEach(function (a, i) {
      a.addEventListener("click", function (e) {
        if (!hubReady()) return; // 2D layout: normal anchor scroll
        e.preventDefault();
        openZone(a.getAttribute("data-zone"));
      });
      a.addEventListener("pointerenter", function () { if (!activeZone) gates[i].target = 1; });
      a.addEventListener("pointerleave", function () { if (!activeZone) gates[i].target = 0; });
      a.addEventListener("focus", function () { if (!activeZone) gates[i].target = 1; });
      a.addEventListener("blur", function () { if (!activeZone) gates[i].target = 0; });
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-zone-open]"), function (b) {
      b.addEventListener("click", function (e) {
        if (openZone(b.getAttribute("data-zone-open"))) e.preventDefault();
      });
    });
    var homeBtn = document.getElementById("zone-home");
    if (homeBtn) homeBtn.addEventListener("click", function () { closeZone(true); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && activeZone && !document.querySelector("dialog[open]")) closeZone(true);
    });
    // Following a "read more" link resets the hub, so it is in its home state when the visitor scrolls back.
    if (panelsWrap) Array.prototype.forEach.call(panelsWrap.querySelectorAll(".zone-more"), function (a) {
      a.addEventListener("click", function () { setTimeout(function () { closeZone(false); }, 400); });
    });

    // ---------- Layout ----------
    var w = 1, h = 1, dpr = 1, navH = 0, stageH = 0, away = false, veil = -1;
    function resize() {
      w = Math.max(1, host.clientWidth); h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      if (hubMode) {
        // On narrower desktop screens the camera steps back so the hub fits beside the text.
        hubFit = Math.min(1.3, Math.max(1, 1440 / w)) * 1.1;
      } else {
        // Portrait phones and tablets: step back so the whole hub stays in view.
        hubFit = 1; // set below, once the stage height is known
      }
      var navEl = document.querySelector(".nav");
      navH = navEl ? navEl.offsetHeight : 0;
      // Phones and tablets: an open 3D stage at the top of the hero, above the text.
      stageH = hubMode ? 0 : Math.round(Math.min(360, Math.max(230, h * 0.38)));
      root.style.setProperty("--world-stage", stageH + "px");
      // Fit the hub to the stage: wide enough for the screen width, small enough for the stage height.
      if (!hubMode) hubFit = Math.min(1.8, Math.max(0.95, 0.62 / camera.aspect, 0.5 * h / stageH));
      dpr = pixelRatioFor(w, h);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      if (composer) { composer.setPixelRatio(dpr); composer.setSize(w, h); }
      gates.forEach(function (g) { g.lastX = NaN; });
      readScroll();
      if (!activeZone && !flight && introDone) scrollPose(camPos, camLook);
    }

    // The hub slides from beside the text (hero) to the centre (rest of the page).
    function applyViewOffset() {
      var e = smooth(heroP);
      var ox = hubMode ? -w * 0.24 * (1 - e) : 0;
      var oy = hubMode ? -(navH / 2) * (1 - e) : (h / 2 - navH - stageH * 0.55) * (1 - e);
      camera.setViewOffset(w, h, Math.round(ox), Math.round(oy), w, h);
      camera.updateProjectionMatrix();
    }

    var v = new THREE.Vector3(), edge = new THREE.Vector3(), camRight = new THREE.Vector3();
    function placeLinks() {
      var heroTop = hero.getBoundingClientRect().top;
      camRight.setFromMatrixColumn(camera.matrixWorld, 0);
      for (var i = 0; i < gates.length; i++) {
        var g = gates[i];
        v.copy(g.center); edge.copy(g.center).addScaledVector(camRight, PORTAL_R * 1.05);
        v.project(camera); edge.project(camera);
        var x = (v.x * 0.5 + 0.5) * w, yy = (-v.y * 0.5 + 0.5) * h - heroTop;
        var size = Math.max(44, Math.round(Math.abs(edge.x - v.x) * w));
        if (Math.abs(x - g.lastX) > 0.5 || Math.abs(yy - g.lastY) > 0.5 || size !== g.lastS) {
          g.link.style.setProperty("--ring", size + "px");
          g.link.style.transform = "translate(" + (x - size / 2).toFixed(1) + "px," + (yy - size / 2).toFixed(1) + "px)";
          g.lastX = x; g.lastY = yy; g.lastS = size;
        }
      }
    }

    // ---------- Loop ----------
    var raf = 0, pageVisible = !document.hidden, lastFrame = 0;
    var MIN_FRAME_MS = MOBILE ? 31 : 0; // ~30 fps on phones and tablets to save battery
    var parallax = new THREE.Vector3();

    function step() {
      var dt = Math.min(clock.getDelta(), 0.05), time = clock.elapsedTime;

      var nowAway = heroP > 0.35;
      if (nowAway !== away) {
        away = nowAway;
        hero.classList.toggle("world-away", away);
        if (away && activeZone) closeZone(false);
      }

      if (flight) {
        var k = Math.min(1, (time - flight.t0) / flight.dur), e = ease(k);
        camPos.lerpVectors(fromPos, toPos, e); camPos.y += Math.sin(Math.PI * e) * flight.arc;
        camLook.lerpVectors(fromLook, toLook, e);
        if (k >= 1) flight = null;
      } else if (!activeZone) {
        scrollPose(tmpPos, tmpLook);
        var follow = 1 - Math.exp(-dt * 4.5);
        camPos.lerp(tmpPos, follow); camLook.lerp(tmpLook, follow);
      }
      pointer.sx += (pointer.x - pointer.sx) * 0.04;
      pointer.sy += (pointer.y - pointer.sy) * 0.04;
      var calm = activeZone ? 0.25 : 1;
      parallax.set((pointer.sx * 0.9 + Math.sin(time * 0.11) * 0.35) * calm, -pointer.sy * 0.45 * calm, 0);
      camera.position.copy(camPos).add(parallax);
      camera.lookAt(camLook);
      applyViewOffset();
      camera.updateMatrixWorld();

      // Below the hero a soft veil keeps the page text easy to read over the world.
      var vNow = Math.round(smooth(heroP) * (MOBILE ? 0.8 : 0.72) * 100) / 100;
      if (vNow !== veil) { veil = vNow; host.style.setProperty("--veil", String(vNow)); }

      crystal.rotation.y = time * 0.35;
      crystal.position.y = CORE_Y + Math.sin(time * 0.9) * 0.08;
      halo.rotation.z = time * 0.25;
      halo.position.y = crystal.position.y;
      coreLight.intensity = 16 + Math.sin(time * 1.3) * 3;

      for (var i = 0; i < gates.length; i++) {
        var g = gates[i];
        g.hover += (g.target - g.hover) * Math.min(1, dt * 6);
        var hv = g.hover;
        g.innerMat.color.copy(CYAN).lerp(WHITE, hv * 0.3);
        g.surfMat.opacity = 0.06 + hv * 0.16;
        g.frame.scale.setScalar(1 + hv * 0.04);
        g.inner.scale.setScalar(1 + hv * 0.04);
        var f = (time * 0.28 + g.phase) % 1;
        var r = g.startR + f * g.len;
        g.pulse.position.x = g.dir.x * r; g.pulse.position.z = g.dir.z * r;
        g.pulse.material.opacity = Math.sin(Math.PI * f) * 0.95;
      }
      for (var j = 0; j < holos.length; j++) {
        var hb = holos[j];
        hb.mesh.rotation.y += hb.spin * dt; hb.mesh.rotation.x += hb.spin * 0.4 * dt;
        hb.mesh.position.y = hb.y + Math.sin(time * 0.5 + hb.bob) * 0.25;
      }
      for (var b = 0; b < bigRings.length; b++) bigRings[b].rotation.z = time * (0.05 + b * 0.02);
      var away01 = smooth(heroP);
      holoMat.opacity = 0.08 + away01 * 0.12;
      ringMat.opacity = 0.1 + away01 * 0.12;
      dust.rotation.y = time * 0.01;

      if (hubMode && !away) placeLinks();
      if (composer) composer.render(); else renderer.render(scene, camera);
    }

    function loop(now) {
      raf = 0;
      if (!running()) return;
      raf = requestAnimationFrame(loop);
      if (MIN_FRAME_MS && now - lastFrame < MIN_FRAME_MS) return;
      lastFrame = now;
      step();
    }
    function running() { return enabled && pageVisible; }
    function kick() { if (running() && !raf) { clock.getDelta(); raf = requestAnimationFrame(loop); } }

    function onResize() { if (enabled) { resize(); step(); } }
    new ResizeObserver(onResize).observe(host);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", readScroll, { passive: true });
    document.addEventListener("visibilitychange", function () { pageVisible = !document.hidden; kick(); });

    function resetLinks() { links.forEach(function (a) { a.style.transform = ""; a.style.removeProperty("--ring"); }); gates.forEach(function (g) { g.lastX = NaN; g.target = 0; }); }
    function leaveHub() {
      if (activeZone) { activeZone = null; showPanel(null); hero.classList.remove("zone-open"); }
      resetLinks();
    }

    var lost = false;
    renderer.domElement.addEventListener("webglcontextlost", function (e) {
      e.preventDefault();
      lost = true; enabled = false; hubMode = false;
      leaveHub();
      root.classList.remove("has-world");
      hero.classList.remove("is-world", "world-away");
    });

    return {
      update: function () {
        var on = !lost && worldWanted();
        var hub = on && wide.matches;
        if (hubMode && !hub) leaveHub();
        enabled = on; hubMode = hub;
        root.classList.toggle("has-world", on);
        hero.classList.toggle("is-world", hub);
        if (!on) { flight = null; return; }
        resize();
        if (!introDone) {
          introDone = true;
          scrollPose(tmpPos, tmpLook);
          if ((window.scrollY || 0) > 80) { camPos.copy(tmpPos); camLook.copy(tmpLook); }
          else {
            camPos.copy(INTRO_BASE).multiplyScalar(hubFit); camLook.set(0, 0.5, -3);
            fly(tmpPos, tmpLook, 3.2, 0);
          }
        }
        step();
        kick();
      }
    };
  }

  function listen(mq) {
    if (mq.addEventListener) mq.addEventListener("change", sync);
    else if (mq.addListener) mq.addListener(sync);
  }
  listen(wide); listen(reduced);

  // Load after the page itself so the 3D never delays the content.
  var go = function () { (window.requestIdleCallback || setTimeout)(sync, { timeout: 1200 }); };
  if (document.readyState === "complete") go(); else window.addEventListener("load", go);
})();
