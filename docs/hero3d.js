// Restrained 3D navigation for the hero: six labelled portal rings, one per page section.
//
// Progressive enhancement: the HTML already contains a complete, accessible navigation
// (".portals" links). This script only adds the 3D scene on wide screens, when motion is
// allowed and WebGL works. If anything fails (no WebGL, CDN blocked, context lost) the
// page simply keeps the 2D navigation — no errors, no blank hero.
(function () {
  "use strict";

  var THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.166.1/build/three.module.min.js";
  var LOAD_TIMEOUT_MS = 10000;

  var stage = document.getElementById("hero-stage");
  var host = document.getElementById("hero-canvas");
  if (!stage || !host) return;
  var links = Array.prototype.slice.call(stage.querySelectorAll(".portal"));

  // Space activates the portal links like buttons (Enter already works natively).
  links.forEach(function (a) {
    a.addEventListener("keydown", function (e) {
      if (e.key === " " || e.key === "Spacebar") { e.preventDefault(); a.click(); }
    });
  });

  var wide = window.matchMedia("(min-width: 1000px)");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  function webglAvailable() {
    try {
      var c = document.createElement("canvas");
      return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
    } catch (e) { return false; }
  }

  var started = false;
  var api = null; // set once the scene is running

  function wanted() { return wide.matches && !reduced.matches; }

  function sync() {
    if (api) { api.setEnabled(wanted()); return; }
    if (!started && wanted()) start();
  }

  function start() {
    started = true;
    if (!webglAvailable() || typeof Promise === "undefined") return;
    var timeout = new Promise(function (_, reject) {
      setTimeout(function () { reject(new Error("Three.js load timed out")); }, LOAD_TIMEOUT_MS);
    });
    Promise.race([import(THREE_URL), timeout])
      .then(function (THREE) { api = build(THREE); api.setEnabled(wanted()); })
      .catch(function (err) {
        api = null;
        stage.classList.remove("is-3d");
        if (window.console) console.info("3D hero unavailable; using standard navigation.", err && err.message);
      });
  }

  function build(THREE) {
    var renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    var camBase = new THREE.Vector3(0, 0.15, 11);
    var lookAt = new THREE.Vector3(0, -0.28, 0);

    scene.add(new THREE.HemisphereLight(0xdff4ff, 0x0a1020, 1.1));
    var key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(-4, 5, 8);
    scene.add(key);
    var rim = new THREE.DirectionalLight(0x00c8ff, 1.2);
    rim.position.set(5, -2, -4);
    scene.add(rim);

    var ACCENT = new THREE.Color(0x00c8ff);
    var NEUTRAL = new THREE.Color(0xc9d6e6);

    // Shared geometry/materials keep the scene light.
    var R = 0.66;
    var ringGeo = new THREE.TorusGeometry(R, 0.03, 20, 96);
    var haloGeo = new THREE.TorusGeometry(R * 1.2, 0.006, 8, 96);
    var discGeo = new THREE.CircleGeometry(R * 0.96, 64);
    var dotGeo = new THREE.SphereGeometry(0.035, 16, 12);

    var root = new THREE.Group();
    scene.add(root);

    // 3 x 2 layout, gently curved towards the viewer like a shallow arc.
    var COLS = [-2.25, 0, 2.25], ROWS = [0.92, -1.22];
    var portals = links.map(function (link, i) {
      var col = i % 3, row = (i / 3) | 0;
      var x = COLS[col], y = ROWS[row], z = col === 1 ? -0.35 : 0;
      var g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = -x * 0.09;
      root.add(g);

      var ringMat = new THREE.MeshStandardMaterial({ color: NEUTRAL.clone(), metalness: 0.25, roughness: 0.32, emissive: ACCENT.clone(), emissiveIntensity: 0.16 });
      var ring = new THREE.Mesh(ringGeo, ringMat);
      g.add(ring);

      var haloMat = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.22 });
      var halo = new THREE.Mesh(haloGeo, haloMat);
      halo.rotation.x = 0.35;
      g.add(halo);

      var discMat = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.05, depthWrite: false });
      g.add(new THREE.Mesh(discGeo, discMat));

      var dot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: ACCENT }));
      dot.position.set(0, R * 1.2, 0);
      halo.add(dot);

      return { link: link, group: g, ring: ring, ringMat: ringMat, halo: halo, haloMat: haloMat, discMat: discMat,
               base: new THREE.Vector3(x, y, z), phase: i * 1.1, hover: 0, target: 0, lastX: NaN, lastY: NaN, lastS: NaN };
    });

    // Faint connecting lines echo the site's constellation background.
    var pts = [];
    [[0, 1], [1, 2], [3, 4], [4, 5], [0, 3], [1, 4], [2, 5]].forEach(function (pair) {
      var a = portals[pair[0]].base, b = portals[pair[1]].base;
      var d = new THREE.Vector3().subVectors(b, a).normalize().multiplyScalar(R * 1.25);
      pts.push(a.x + d.x, a.y + d.y, a.z + d.z, b.x - d.x, b.y - d.y, b.z - d.z);
    });
    var lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    root.add(new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x3b5878, transparent: true, opacity: 0.45 })));

    // Hover/focus on the HTML labels lights up the matching ring.
    portals.forEach(function (p) {
      var on = function () { p.target = 1; }, off = function () { p.target = 0; };
      p.link.addEventListener("pointerenter", on);
      p.link.addEventListener("pointerleave", off);
      p.link.addEventListener("focus", on);
      p.link.addEventListener("blur", off);
    });

    // Gentle pointer parallax (desktop only; eased, small range).
    var pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    var hero = stage.closest(".hero") || stage;
    hero.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var r = hero.getBoundingClientRect();
      pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      pointer.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    });
    hero.addEventListener("pointerleave", function () { pointer.x = 0; pointer.y = 0; });

    var w = 1, h = 1;
    function resize() {
      w = Math.max(1, host.clientWidth); h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      // Fit the whole 3 x 2 layout (plus label room) to the stage, whatever its proportions.
      var tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      var halfW = COLS[2] + R * 1.3, halfH = (ROWS[0] - ROWS[1]) / 2 + R * 1.25 + 0.3;
      camera.position.z = camBase.z = Math.max(halfH / tanHalf, halfW / (tanHalf * camera.aspect)) * 1.04;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      portals.forEach(function (p) { p.lastX = NaN; });
    }

    // Place each label link over its ring so the ring itself is a real, clickable link.
    var v = new THREE.Vector3(), edge = new THREE.Vector3();
    function placeLinks() {
      for (var i = 0; i < portals.length; i++) {
        var p = portals[i];
        v.copy(p.base); root.localToWorld(v);
        edge.copy(v); edge.x += R * 1.05;
        v.project(camera); edge.project(camera);
        var x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
        var size = Math.round(Math.abs(edge.x - v.x) * w); // projected ring diameter in px
        if (Math.abs(x - p.lastX) > 0.5 || Math.abs(y - p.lastY) > 0.5 || size !== p.lastS) {
          p.link.style.setProperty("--ring", size + "px");
          p.link.style.transform = "translate(" + (x - size / 2).toFixed(1) + "px," + (y - size / 2).toFixed(1) + "px)";
          p.lastX = x; p.lastY = y; p.lastS = size;
        }
      }
    }

    var clock = new THREE.Clock();
    var frame = 0, enabled = false, visible = true, pageVisible = !document.hidden;

    function render() {
      frame = 0;
      if (!running()) return;
      var dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;

      pointer.sx += (pointer.x - pointer.sx) * 0.05;
      pointer.sy += (pointer.y - pointer.sy) * 0.05;
      camera.position.x = camBase.x + pointer.sx * 0.45;
      camera.position.y = camBase.y - pointer.sy * 0.3;
      camera.lookAt(lookAt);

      for (var i = 0; i < portals.length; i++) {
        var p = portals[i];
        p.hover += (p.target - p.hover) * Math.min(1, dt * 9);
        var k = p.hover;
        p.group.position.y = p.base.y + Math.sin(t * 0.7 + p.phase) * 0.035;
        p.halo.rotation.z = t * 0.12 + p.phase + k * 0.6;
        p.ring.scale.setScalar(1 + k * 0.08);
        p.ringMat.color.copy(NEUTRAL).lerp(ACCENT, k * 0.85);
        p.ringMat.emissiveIntensity = 0.16 + k * 0.55;
        p.haloMat.opacity = 0.22 + k * 0.4;
        p.discMat.opacity = 0.05 + k * 0.07;
      }
      placeLinks();
      renderer.render(scene, camera);
      frame = requestAnimationFrame(render);
    }

    function running() { return enabled && visible && pageVisible; }
    function kick() { if (running() && !frame) { clock.getDelta(); frame = requestAnimationFrame(render); } }

    // Re-check the breakpoint on every resize: media-query change events can arrive late.
    var onResize = function () {
      if (enabled !== wanted()) { api.setEnabled(wanted()); return; }
      if (enabled) { resize(); placeLinks(); renderer.render(scene, camera); }
    };
    new ResizeObserver(onResize).observe(host);
    window.addEventListener("resize", onResize);
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; kick(); }, { threshold: 0 }).observe(stage);
    document.addEventListener("visibilitychange", function () { pageVisible = !document.hidden; kick(); });

    renderer.domElement.addEventListener("webglcontextlost", function (e) {
      e.preventDefault();
      enabled = false;
      stage.classList.remove("is-3d");
      links.forEach(function (a) { a.style.transform = ""; a.style.removeProperty("--ring"); });
      api.setEnabled = function () {}; // stay on the 2D navigation
    });

    resize();
    return {
      setEnabled: function (on) {
        enabled = on;
        stage.classList.toggle("is-3d", on);
        if (!on) {
          links.forEach(function (a) { a.style.transform = ""; a.style.removeProperty("--ring"); });
          portals.forEach(function (p) { p.lastX = NaN; });
          return;
        }
        resize(); placeLinks(); renderer.render(scene, camera); kick();
      }
    };
  }

  function listen(mq) {
    if (mq.addEventListener) mq.addEventListener("change", sync);
    else if (mq.addListener) mq.addListener(sync);
  }
  listen(wide); listen(reduced);

  // Load after the page itself so the 3D never delays content.
  var go = function () { (window.requestIdleCallback || setTimeout)(sync, { timeout: 1500 }); };
  if (document.readyState === "complete") go(); else window.addEventListener("load", go);
})();
