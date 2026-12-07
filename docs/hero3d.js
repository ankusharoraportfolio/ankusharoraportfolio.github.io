// "The Engineer's Hub": an immersive but restrained 3D landing world for the hero.
//
// A dark stage with a stepped central platform and six gateways (About, Career,
// Projects, Expertise, Leadership, Contact). Selecting a gateway flies the camera to it
// and opens a clean HTML panel; Home flies back.
//
// Progressive enhancement: the HTML already contains a complete, accessible 2D hero and
// navigation. The world is only added on wide screens, when motion is allowed and WebGL
// works. If anything fails (no WebGL, CDN blocked, import maps unsupported, context lost)
// the page keeps the 2D version — no errors, no blank hero.
(function () {
  "use strict";

  var LOAD_TIMEOUT_MS = 12000;
  var hero = document.getElementById("hero");
  var host = document.getElementById("hero-canvas");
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
  function wanted() { return wide.matches && !reduced.matches; }

  function webglAvailable() {
    try {
      var c = document.createElement("canvas");
      return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
    } catch (e) { return false; }
  }

  var started = false, api = null;

  function sync() {
    if (api) { api.setEnabled(wanted()); return; }
    if (!started && wanted()) start();
  }

  function start() {
    started = true;
    if (!webglAvailable() || typeof Promise === "undefined") return;
    var timeout = new Promise(function (_, reject) {
      setTimeout(function () { reject(new Error("3D libraries timed out")); }, LOAD_TIMEOUT_MS);
    });
    var load = import("three").then(function (THREE) {
      // Bloom is optional polish: if the add-ons fail, the world still renders without it.
      return Promise.all([
        import("three/addons/postprocessing/EffectComposer.js"),
        import("three/addons/postprocessing/RenderPass.js"),
        import("three/addons/postprocessing/UnrealBloomPass.js"),
        import("three/addons/postprocessing/OutputPass.js")
      ]).then(function (m) { return { THREE: THREE, post: m }; }, function () { return { THREE: THREE, post: null }; });
    });
    Promise.race([load, timeout])
      .then(function (lib) { api = build(lib.THREE, lib.post); api.setEnabled(wanted()); })
      .catch(function (err) {
        api = null;
        hero.classList.remove("is-world", "zone-open");
        if (window.console) console.info("3D hub unavailable; using the standard hero.", err && err.message);
      });
  }

  function build(THREE, post) {
    var CYAN = new THREE.Color(0x22d3ff);
    var WHITE = new THREE.Color(0xffffff);
    var BG = 0x05070c;

    var renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(dpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(BG, 1);
    host.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(BG, 0.034);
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
    [[4.15, 0.03, 0.28], [RG, 0.03, 0.22], [12, 0.02, 0.12]].forEach(function (r) {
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
    var STRIPS = 46;
    var stripMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, transparent: true, opacity: 0.55 }), STRIPS);
    var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), tp = new THREE.Vector3(), col = new THREE.Color();
    var UP = new THREE.Vector3(0, 1, 0);
    for (var t = 0; t < STRIPS; t++) {
      var ang = (t / STRIPS) * Math.PI * 2 + rand() * 0.08;
      var rad = 30 + rand() * 6, h0 = 3 + rand() * 9;
      tp.set(Math.sin(ang) * rad, h0 / 2 + rand() * 1.5, Math.cos(ang) * rad);
      q.setFromAxisAngle(UP, ang);
      sc.set(0.07, h0, 0.07);
      stripMesh.setMatrixAt(t, m4.compose(tp, q, sc));
      stripMesh.setColorAt(t, col.copy(CYAN).multiplyScalar(0.12 + rand() * 0.3));
    }
    scene.add(stripMesh);

    // A little drifting dust for depth.
    var DUST = 220, dustPos = new Float32Array(DUST * 3);
    for (var p = 0; p < DUST; p++) {
      var dr = 3 + rand() * 20, da = rand() * Math.PI * 2;
      dustPos[p * 3] = Math.sin(da) * dr; dustPos[p * 3 + 1] = rand() * 9; dustPos[p * 3 + 2] = Math.cos(da) * dr;
    }
    var dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    var dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0x8fdcff, size: 0.04, transparent: true, opacity: 0.45, depthWrite: false }));
    scene.add(dust);

    // ---------- Post-processing (optional bloom) ----------
    var composer = null;
    if (post) {
      try {
        composer = new post[0].EffectComposer(renderer);
        composer.addPass(new post[1].RenderPass(scene, camera));
        composer.addPass(new post[2].UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.5, 0.38));
        composer.addPass(new post[3].OutputPass());
      } catch (e) { composer = null; }
    }

    // ---------- Camera ----------
    var HUB_BASE = new THREE.Vector3(0, 9.6, 26.5), HUB_POS = HUB_BASE.clone(), HUB_LOOK = new THREE.Vector3(0, 0.9, -1.6);
    var INTRO_POS = new THREE.Vector3(0, 22, 42), INTRO_LOOK = new THREE.Vector3(0, 0.5, -3);
    var camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
    var fromPos = new THREE.Vector3(), fromLook = new THREE.Vector3(), toPos = new THREE.Vector3(), toLook = new THREE.Vector3();
    var tmpPos = new THREE.Vector3(), tmpLook = new THREE.Vector3();
    var flight = null; // { t0, dur, arc, done }
    var introDone = window.scrollY > 80;
    camPos.copy(introDone ? HUB_POS : INTRO_POS); camLook.copy(introDone ? HUB_LOOK : INTRO_LOOK);

    function ease(x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
    function fly(pos, look, dur, arc, done) {
      fromPos.copy(camPos); fromLook.copy(camLook); toPos.copy(pos); toLook.copy(look);
      flight = { t0: clock.elapsedTime, dur: dur, arc: arc, done: done };
    }
    function zonePose(gate, outPos, outLook) {
      outPos.copy(gate.center).addScaledVector(gate.facing, 7.2); outPos.y = 3.1;
      outLook.copy(gate.center);
    }

    // ---------- Pointer parallax (mouse only, small and eased) ----------
    var pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    hero.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var r = hero.getBoundingClientRect();
      pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      pointer.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    });
    hero.addEventListener("pointerleave", function () { pointer.x = 0; pointer.y = 0; });

    // ---------- Zones ----------
    var activeZone = null, enabled = false;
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
    function openZone(zone) {
      var gate = gateFor(zone);
      if (!gate || !enabled) return false;
      var prev = activeZone;
      activeZone = zone;
      gates.forEach(function (g) { g.target = g.zone === zone ? 1 : 0; });
      hero.classList.add("zone-open");
      showPanel(null);
      zonePose(gate, tmpPos, tmpLook);
      fly(tmpPos, tmpLook, prev ? 1.3 : 1.6, prev ? 0.6 : 1.2, null);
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
      fly(HUB_POS, HUB_LOOK, 1.4, 1.0, null);
      if (focusLink && gate) gate.link.focus({ preventScroll: true });
    }

    links.forEach(function (a, i) {
      a.addEventListener("click", function (e) {
        if (!enabled) return; // 2D mode: normal anchor scroll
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
        if (enabled && openZone(b.getAttribute("data-zone-open"))) e.preventDefault();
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
    var w = 1, h = 1;
    function resize() {
      w = Math.max(1, host.clientWidth); h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      // On narrower screens the camera steps back so the whole hub fits beside the text.
      HUB_POS.copy(HUB_BASE).multiplyScalar(Math.min(1.3, Math.max(1, 1440 / w)));
      if (!activeZone && !flight && introDone) camPos.copy(HUB_POS);
      // Shift the world to the right so the hub sits beside the text/panel column.
      camera.setViewOffset(w, h, -Math.round(w * 0.24), 0, w, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      if (composer) { composer.setPixelRatio(dpr); composer.setSize(w, h); }
      gates.forEach(function (g) { g.lastX = NaN; });
    }

    var v = new THREE.Vector3(), edge = new THREE.Vector3(), camRight = new THREE.Vector3();
    function placeLinks() {
      camRight.setFromMatrixColumn(camera.matrixWorld, 0);
      for (var i = 0; i < gates.length; i++) {
        var g = gates[i];
        v.copy(g.center); edge.copy(g.center).addScaledVector(camRight, PORTAL_R * 1.05);
        v.project(camera); edge.project(camera);
        var x = (v.x * 0.5 + 0.5) * w, yy = (-v.y * 0.5 + 0.5) * h;
        var size = Math.max(44, Math.round(Math.abs(edge.x - v.x) * w));
        if (Math.abs(x - g.lastX) > 0.5 || Math.abs(yy - g.lastY) > 0.5 || size !== g.lastS) {
          g.link.style.setProperty("--ring", size + "px");
          g.link.style.transform = "translate(" + (x - size / 2).toFixed(1) + "px," + (yy - size / 2).toFixed(1) + "px)";
          g.lastX = x; g.lastY = yy; g.lastS = size;
        }
      }
    }

    // ---------- Loop ----------
    var frame = 0, visible = true, pageVisible = !document.hidden;
    var parallax = new THREE.Vector3();

    function step() {
      var dt = Math.min(clock.getDelta(), 0.05), time = clock.elapsedTime;

      if (flight) {
        var k = Math.min(1, (time - flight.t0) / flight.dur), e = ease(k);
        camPos.lerpVectors(fromPos, toPos, e); camPos.y += Math.sin(Math.PI * e) * flight.arc;
        camLook.lerpVectors(fromLook, toLook, e);
        if (k >= 1) { var done = flight.done; flight = null; if (done) done(); }
      }
      pointer.sx += (pointer.x - pointer.sx) * 0.04;
      pointer.sy += (pointer.y - pointer.sy) * 0.04;
      var calm = activeZone ? 0.25 : 1;
      parallax.set((pointer.sx * 0.9 + Math.sin(time * 0.11) * 0.35) * calm, -pointer.sy * 0.45 * calm, 0);
      camera.position.copy(camPos).add(parallax);
      camera.lookAt(camLook);
      camera.updateMatrixWorld();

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
      dust.rotation.y = time * 0.01;

      placeLinks();
      if (composer) composer.render(); else renderer.render(scene, camera);
    }

    function loop() {
      frame = 0;
      if (!running()) return;
      step();
      frame = requestAnimationFrame(loop);
    }
    function running() { return enabled && visible && pageVisible; }
    function kick() { if (running() && !frame) { clock.getDelta(); frame = requestAnimationFrame(loop); } }

    function onResize() {
      if (enabled !== wanted()) { api.setEnabled(wanted()); return; }
      if (enabled) { resize(); step(); }
    }
    new ResizeObserver(onResize).observe(host);
    window.addEventListener("resize", onResize);
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; kick(); }, { threshold: 0 }).observe(hero);
    document.addEventListener("visibilitychange", function () { pageVisible = !document.hidden; kick(); });

    function resetLinks() { links.forEach(function (a) { a.style.transform = ""; a.style.removeProperty("--ring"); }); }

    renderer.domElement.addEventListener("webglcontextlost", function (e) {
      e.preventDefault();
      enabled = false;
      activeZone = null; showPanel(null);
      hero.classList.remove("is-world", "zone-open");
      resetLinks();
      api.setEnabled = function () {}; // stay on the 2D hero
    });

    return {
      setEnabled: function (on) {
        enabled = on;
        hero.classList.toggle("is-world", on);
        if (!on) {
          if (activeZone) { activeZone = null; showPanel(null); hero.classList.remove("zone-open"); }
          camPos.copy(HUB_POS); camLook.copy(HUB_LOOK); flight = null;
          resetLinks();
          gates.forEach(function (g) { g.lastX = NaN; g.target = 0; });
          return;
        }
        resize(); step();
        if (!introDone) { introDone = true; fly(HUB_POS, HUB_LOOK, 3.2, 0, null); }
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
