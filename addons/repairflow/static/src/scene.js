// One on-demand renderer. Scroll progress drives all transforms.
const root = document.querySelector("#rf-scene");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
// Run before the optional 3D libraries load. The poster and WebGL canvas
// share one move so the handoff doesn't restart the entrance.
function enterHome() {
  if (!root || motion.matches || !root.animate || scrollY || location.hash)
    return;
  const animations = [];
  function enter(el, frames, duration, delay = 0) {
    if (!el) return;
    animations.push(
      el.animate(frames, {
        id: "rf-entry",
        duration,
        delay,
        fill: "backwards",
        easing: "cubic-bezier(.2,.78,.22,1)",
      }),
    );
  }
  const settled = { opacity: 1, transform: "none" };
  enter(
    document.querySelector(".rf-logo svg"),
    [
      { opacity: 0.25, transform: "rotate(-32deg) scale(.55)" },
      { opacity: 1, transform: "rotate(5deg) scale(1.08)", offset: 0.68 },
      settled,
    ],
    560,
  );
  [".rf-tag", "h1", "p", ".rf-actions", ".rf-scroll"].forEach((selector, i) => {
    enter(
      root.querySelector(".rf-intro " + selector),
      [
        {
          opacity: selector === ".rf-actions" ? 0.7 : 0.18,
          transform: "translateY(" + (i === 1 ? 34 : 16) + "px)",
        },
        settled,
      ],
      540,
      i * 85,
    );
  });
  root.querySelectorAll(".rf-art img, .rf-art canvas").forEach((el) => {
    enter(
      el,
      [
        {
          opacity: 0.15,
          transform: "translate(10%, 8%) rotate(-19deg) scale(.74)",
        },
        {
          opacity: 1,
          transform: "translate(0,-1%) rotate(1.5deg) scale(1.015)",
          offset: 0.72,
        },
        settled,
      ],
      1050,
    );
  });
  enter(
    root.querySelector(".rf-caption"),
    [{ opacity: 0 }, { opacity: 1 }],
    340,
    620,
  );
  const events = new AbortController();
  function finish() {
    events.abort();
    animations.forEach((a) => a.cancel());
  }
  for (const name of [
    "wheel",
    "touchstart",
    "keydown",
    "pointerdown",
    "pagehide",
  ])
    window.addEventListener(name, finish, {
      passive: true,
      signal: events.signal,
    });
  motion.addEventListener("change", finish, { signal: events.signal });
  Promise.allSettled(animations.map((a) => a.finished)).then(() =>
    events.abort(),
  );
}
enterHome();
if (
  root &&
  !motion.matches &&
  !navigator.connection?.saveData &&
  window.WebGL2RenderingContext
) {
  // Avoid fetching the animation engines on static pages or low-data visits.
  const lib = "/repairflow/static/lib/";
  const load = (name) =>
    new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = lib + name + ".min.js";
      script.async = false;
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  Promise.all([
    import(lib + "three.module.min.js"),
    load("gsap"),
    load("ScrollTrigger"),
  ])
    .then(([T]) => {
      if (!motion.matches) setup(T);
    })
    .catch(() => root.querySelector(".rf-art").classList.remove("loaded"));
}
function setup(T) {
  const art = root.querySelector(".rf-art"),
    canvas = art.querySelector("canvas");
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(31, 1, 0.1, 80);
  camera.position.z = 15;
  const phone = new T.Group();
  scene.add(phone);
  function group(name, z) {
    const g = new T.Group();
    g.name = name;
    g.position.z = z;
    phone.add(g);
    return g;
  }
  const rear = group("Rear cover", -0.2),
    board = group("Circuit board", -0.14),
    battery = group("Battery", -0.07),
    frame = group("Frame", 0.01),
    panel = group("Display", 0.14),
    cover = group("Broken glass", 0.19),
    fresh = group("Replacement", 0.19),
    lens = group("Camera assembly", -0.18);
  function metal(color, metalness = 0.5, roughness = 0.33) {
    return new T.MeshStandardMaterial({ color, metalness, roughness });
  }
  function add(g, geo, mat, x, y, z) {
    const m = new T.Mesh(geo, mat);
    g.add(m);
    m.position.set(x, y, z);
    return m;
  }
  function plate(g, w, h, r, d, mat, x = 0, y = 0, z = 0) {
    const s = new T.Shape(),
      a = w / 2,
      b = h / 2;
    s.moveTo(-a + r, -b);
    s.lineTo(a - r, -b);
    s.quadraticCurveTo(a, -b, a, -b + r);
    s.lineTo(a, b - r);
    s.quadraticCurveTo(a, b, a - r, b);
    s.lineTo(-a + r, b);
    s.quadraticCurveTo(-a, b, -a, b - r);
    s.lineTo(-a, -b + r);
    s.quadraticCurveTo(-a, -b, -a + r, -b);
    const geo = d
      ? new T.ExtrudeGeometry(s, {
          depth: d,
          bevelSize: 0.018,
          bevelThickness: 0.014,
          bevelSegments: 3,
          curveSegments: 8,
        })
      : new T.ShapeGeometry(s, 12);
    if (!d) {
      const { position, uv } = geo.attributes;
      for (let i = 0; i < position.count; i++)
        uv.setXY(i, position.getX(i) / w + 0.5, position.getY(i) / h + 0.5);
    }
    return add(g, geo, mat, x, y, z);
  }
  // Draw the OLED artwork at device resolution. Branches meet at one impact point.
  let clean;
  function display(cracked) {
    const texture = document.createElement("canvas");
    texture.width = 768;
    texture.height = 1580;
    const ctx = texture.getContext("2d");
    if (clean) ctx.drawImage(clean, 0, 0);
    else {
      const base = ctx.createLinearGradient(0, 0, 600, 1580);
      ["#302d2b", "#0e0d0e", "#201917", "#09090b"].forEach((v, i) =>
        base.addColorStop(i / 3, v),
      );
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 768, 1580);
      for (let k = 0; k < 3; k++) {
        ctx.save();
        ctx.translate(-140 + k * 170, 300 + k * 320);
        ctx.rotate(0.16 - k * 0.2);
        for (let i = 0; i < 370; i++) {
          const g = ctx.createLinearGradient(0, 0, 960, 200),
            f = i / 370;
          g.addColorStop(0, "#ab1333");
          g.addColorStop(0.28, "#ff551d");
          g.addColorStop(0.54, "#ffda8d");
          g.addColorStop(0.82, "#ff551d");
          g.addColorStop(1, "#ab1333");
          ctx.beginPath();
          ctx.moveTo(-200, 1070 + i);
          ctx.bezierCurveTo(
            560 + i * 1.6,
            600 - i,
            780 - i,
            490 + i * 1.55,
            800 + i * 1.7,
            -620,
          );
          ctx.strokeStyle = g;
          ctx.lineWidth = 4;
          ctx.globalAlpha = (1 - f) * 0.94;
          ctx.stroke();
          ctx.strokeStyle = "black";
          ctx.globalAlpha = 0.04 + 0.31 * f;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      clean = texture;
    }
    if (cracked) {
      let seed = 45;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      function crack(x, y, a, count, width) {
        for (let i = 0; i < count; i++) {
          const r = 10 + rand() * 65;
          a += (rand() - 0.5) * 0.45;
          ctx.beginPath();
          ctx.moveTo(x, y);
          x += Math.cos(a) * r;
          y += Math.sin(a) * r;
          ctx.lineTo(x, y);
          ctx.strokeStyle = "#171418";
          ctx.lineWidth = width + 1.5;
          ctx.stroke();
          ctx.strokeStyle = "rgba(250,249,246," + (0.48 + 0.5 * rand()) + ")";
          ctx.lineWidth = width;
          ctx.stroke();
          if (width > 1.5 && rand() < 0.24)
            crack(x, y, a + rand() - 0.9, 5, 0.9);
        }
      }
      for (let i = 0; i < 32; i++)
        crack(
          215,
          427,
          i * 2.4,
          i % 3 === 0 ? 24 : 3 + rand() * 6,
          i % 3 === 0 ? 2.6 : 1.2,
        );
      for (let i = 1; i < 6; i++) {
        ctx.beginPath();
        for (let j = 0; j < 18; j++) {
          const a = j * 0.37,
            r = i * 22 * (0.4 + rand() * 0.85);
          ctx.lineTo(215 + Math.cos(a) * r, 427 + Math.sin(a) * r);
        }
        ctx.strokeStyle = "#ffffff92";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
    ctx.fillStyle = "#060609";
    ctx.beginPath();
    ctx.roundRect(286, 29, 196, 52, 30);
    ctx.fill();
    ctx.fillStyle = "#21242b";
    ctx.beginPath();
    ctx.arc(448, 55, 13, 0, 7);
    ctx.fill();
    const glass = ctx.createLinearGradient(0, 0, 760, 340);
    for (const [t, col] of [
      [0, "#ffffff42"],
      [0.14, "#ffffff0a"],
      [0.15, "#ffffff1c"],
      [0.42, "#ffffff00"],
      [1, "#ffffff0c"],
    ])
      glass.addColorStop(t, col);
    ctx.fillStyle = glass;
    ctx.fillRect(0, 0, 768, 1580);
    ctx.fillStyle = "#080a0e";
    ctx.fillRect(310, 5, 148, 5);
    ctx.fillStyle = "#6585cf";
    ctx.beginPath();
    ctx.arc(445, 51, 5, 0, 7);
    ctx.fill();
    const map = new T.CanvasTexture(texture);
    map.colorSpace = T.SRGBColorSpace;
    return new T.MeshBasicMaterial({ map });
  }
  const dark = metal(0x26272b),
    silver = metal(0x999894, 0.68, 0.22),
    copper = metal(0xc67727);
  // Bake traces, solder pads and battery printing into two local textures.
  function surface(pcb) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 1024;
    const ctx = c.getContext("2d");
    ctx.fillStyle = pcb ? "#133539" : "#242428";
    ctx.fillRect(0, 0, 512, 1024);
    if (pcb) {
      for (let n = 0; n < 48; n++) {
        let x = 16 + 10 * n;
        ctx.strokeStyle = n % 4 ? "#427269" : "#bf8354";
        ctx.beginPath();
        ctx.moveTo(x, 12);
        ctx.lineTo(x, 320 + n * 2);
        ctx.lineTo(x + 40, 360 + n * 2);
        ctx.lineTo(x + 40, 1000);
        ctx.stroke();
        for (let y = 36; y < 1000; y += 76) {
          ctx.fillStyle = "#dfa75a";
          ctx.fillRect(x, y, 5, 14);
          ctx.fillStyle = "#080c0e";
          ctx.fillRect(x, y + 3, 5, 8);
        }
      }
    } else {
      ctx.fillStyle = "#b2b3b6";
      ctx.textAlign = "center";
      ctx.font = "bold 48px sans-serif";
      ctx.fillText("Li-ion", 256, 475);
      ctx.font = "22px monospace";
      ctx.fillText("RECHARGEABLE", 256, 520);
      ctx.fillText("3.85 V    15.4 Wh", 256, 560);
      for (let i = 0; i < 95; i++)
        ctx.fillRect(114 + i * 3, 823, 1 + (i % 3), 56);
      ctx.strokeStyle = "#55555a";
      ctx.strokeRect(12, 14, 488, 996);
    }
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    return new T.MeshStandardMaterial({ map, roughness: 0.55 });
  }
  const satin = metal(0xb9a59b, 0.46, 0.35);
  plate(rear, 3.04, 6.24, 0.5, 0.06, satin);
  plate(frame, 3.07, 6.27, 0.51, 0.1, silver);
  plate(frame, 2.91, 6.11, 0.43, 0.02, dark, 0, 0, 0.11);
  plate(board, 2.79, 5.98, 0.38, 0.025, metal(0x244341));
  plate(board, 2.77, 5.96, 0.37, 0, surface(true), 0, 0, 0.041);
  for (const y of [-2.49, 2.48]) {
    plate(board, 0.89, 0.68, 0.05, 0.036, dark, -0.74, y, 0.047);
    plate(board, 0.52, 0.68, 0.05, 0.036, silver, 0.09, y, 0.047);
    plate(board, 0.62, 0.21, 0.03, 0.028, copper, 0.85, y + 0.21, 0.048);
    plate(board, 0.62, 0.32, 0.03, 0.028, dark, 0.85, y - 0.14, 0.048);
  }
  plate(battery, 2.36, 3.76, 0.13, 0.04, metal(0x303034));
  plate(battery, 2.32, 3.71, 0.12, 0, surface(false), 0, 0, 0.056);
  plate(battery, 0.18, 3.66, 0.04, 0.015, copper, 1.29, 0, 0.025);
  plate(battery, 0.3, 0.21, 0.025, 0.02, dark, 1.2, 1.85, 0.05);
  // Titanium camera island, stepped lens barrels and coated optics.
  plate(rear, 1.69, 1.68, 0.36, 0.095, satin, -0.55, 2.12, -0.12);
  function disc(parent, x, y, z, r, d, mat) {
    const mesh = add(parent, new T.CylinderGeometry(r, r, d, 40), mat, x, y, z);
    mesh.rotation.x = Math.PI / 2;
  }
  const optic = metal(0x111831, 0.42, 0.12),
    glint = metal(0x84baff, 0.18, 0.15);
  for (const [x, y] of [
    [-0.98, 2.53],
    [-0.98, 1.72],
    [-0.2, 2.13],
  ]) {
    disc(lens, x, y, -0.18, 0.364, 0.15, silver);
    disc(lens, x, y, -0.258, 0.325, 0.018, dark);
    disc(lens, x, y, -0.27, 0.255, 0.012, optic);
    disc(lens, x, y, -0.281, 0.161, 0.012, metal(0x050509));
    disc(lens, x - 0.056, y + 0.076, -0.29, 0.042, 0.008, glint);
  }
  disc(rear, -0.19, 2.7, -0.145, 0.127, 0.02, metal(0xffefd8, 0.1));
  disc(rear, -0.19, 1.55, -0.145, 0.123, 0.02, dark);
  for (const y of [1.45, 0.64, 2.1])
    plate(
      frame,
      0.056,
      y > 2 ? 0.25 : 0.59,
      0.025,
      0.1,
      satin,
      -1.551,
      y,
      -0.038,
    );
  plate(frame, 0.048, 0.91, 0.021, 0.11, satin, 1.552, 0.97, -0.036);
  for (const side of [-1, 1]) {
    for (const y of [-2.34, 2.34])
      plate(frame, 0.036, 0.029, 0.012, 0.13, dark, side * 1.542, y, -0.044);
    for (let i = 0; i < 5; i++)
      add(
        frame,
        new T.SphereGeometry(0.046, 10, 7),
        dark,
        side * (0.53 + i * 0.119),
        -3.137,
        0.024,
      );
  }
  plate(frame, 0.53, 0.044, 0.018, 0.102, dark, 0, -3.142, -0.037);
  plate(panel, 3.04, 6.23, 0.48, 0.03, metal(0x101014, 0.18, 0.65));
  for (const g of [fresh, cover]) {
    plate(g, 3.01, 6.19, 0.49, 0.025, dark);
    plate(g, 2.88, 6.06, 0.43, 0, display(g === cover), 0, 0, 0.043);
  }
  function light(col, p, x, y, z) {
    const l = new T.DirectionalLight(col, p);
    l.position.set(x, y, z);
    scene.add(l);
    return l;
  }
  light(0xffffff, 3, -4, 5, 6);
  const rim = light(0xff835a, 2.1, 3, 1, -4);
  function tint() {
    rim.color.set(
      document.documentElement.dataset.mode === "dark" ? 0xff855c : 0xffddc7,
    );
    draw();
  }
  window.addEventListener("rf-theme", tint);
  light(0xcfe3ff, 2, -5, -4, 2);
  scene.add(new T.HemisphereLight(0xffffff, 0x888899, 1.7));
  let raf = 0,
    disposed = false;
  function draw() {
    if (!raf && !document.hidden && !disposed)
      raf = requestAnimationFrame(() => {
        raf = 0;
        const bounds = art.getBoundingClientRect();
        if (bounds.bottom < 0 || bounds.top > innerHeight) return;
        renderer.render(scene, camera);
        art.classList.add("loaded");
      });
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, innerWidth < 800 ? 1.25 : 2),
    );
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = Math.max(14.4, 12.5 / camera.aspect);
    camera.updateProjectionMatrix();
    draw();
  }
  const ro = new ResizeObserver(resize);
  tint();
  ro.observe(art);
  resize();
  const io = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) draw();
  });
  io.observe(art);
  const gs = window.gsap,
    ST = window.ScrollTrigger;
  gs.registerPlugin(ST);
  phone.rotation.set(-0.16, 0.44, -0.32);
  fresh.visible = false;
  board.visible = battery.visible = false;
  const stages = [
    "Inspection",
    "Screen removal",
    "Component inspection",
    "Screen replacement",
    "Assembly",
    "Quality check",
  ];
  let lastIndex = -1;
  const counter = art.querySelector(".rf-caption span"),
    label = art.querySelector(".rf-caption b");
  const tl = gs.timeline({
    paused: true,
    defaults: { ease: "none" },
    onUpdate() {
      const progress = this.progress();
      board.visible = battery.visible = progress > 0.3 && progress < 0.85;
      cover.visible = progress < 0.58;
      fresh.visible = progress >= 0.58;
      const idx = [0.15, 0.3, 0.5, 0.65, 0.85].filter(
        (n) => progress >= n,
      ).length;
      if (idx !== lastIndex) {
        lastIndex = idx;
        counter.textContent = "0" + (idx + 1) + " / 06";
        label.textContent = stages[idx];
      }
      draw();
    },
  });
  tl.addLabel("inspection", 0)
    .to(phone.rotation, { y: 0.22, z: -0.17, duration: 15 }, 0)
    .addLabel("removal", 15)
    .to(phone.rotation, { y: 1.12, x: -0.13, z: -0.07, duration: 22 }, 15)
    .to(cover.position, { z: 2.54, duration: 15 }, 15)
    .addLabel("inspect", 30);
  for (const [g, z] of [
    [panel, 1.65],
    [frame, 0.68],
    [battery, -0.24],
    [board, -1.02],
    [rear, -1.88],
    [lens, -2.53],
  ]) {
    tl.to(g.position, { z, duration: 20 }, 30);
  }
  // Stagger the internal parts to expose the printed board and cell.
  for (const [part, y, angle] of [
    [board, 0.48, -0.19],
    [battery, -0.58, -0.22],
  ]) {
    tl.to(part.position, { y, duration: 17 }, 30).to(
      part.rotation,
      { y: angle, duration: 17 },
      30,
    );
    tl.to(part.position, { y: 0, duration: 18 }, 65).to(
      part.rotation,
      { y: 0, duration: 18 },
      65,
    );
  }
  tl.addLabel("replacement", 50)
    .to(cover.position, { z: 6, duration: 8 }, 50)
    .fromTo(fresh.position, { z: 6 }, { z: 2.54, duration: 7 }, 58)
    .addLabel("assembly", 65);
  for (const [g, z] of [
    [fresh, 0.19],
    [panel, 0.14],
    [frame, 0.01],
    [battery, -0.07],
    [board, -0.14],
    [rear, -0.2],
    [lens, -0.18],
  ]) {
    tl.to(g.position, { z, duration: 20 }, 65);
  }
  tl.to(phone.rotation, { y: 1.25, duration: 13 }, 37)
    .to(phone.rotation, { y: 2.13, duration: 15 }, 50)
    .to(
      phone.rotation,
      { y: 3.36, z: -0.18, duration: 20, ease: "power1.inOut" },
      65,
    );
  tl.addLabel("quality", 85).to(
    phone.rotation,
    {
      x: -0.08,
      y: Math.PI * 2 + 0.14,
      z: 0.12,
      duration: 15,
      ease: "power1.inOut",
    },
    85,
  );
  const mm = gs.matchMedia();
  mm.add(
    { wide: "(min-width: 801px) and (min-height: 670px)", any: "all" },
    () => {
      const desktop = innerWidth > 800 && innerHeight >= 670;
      const st = ST.create({
        trigger: desktop ? root : art,
        start: desktop ? "center center" : "top 70%",
        end: desktop ? "+=135%" : "bottom 10%",
        pin: desktop,
        animation: tl,
        scrub: 0.35,
        invalidateOnRefresh: true,
      });
      return () => st.kill();
    },
  );
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    io.disconnect();
    window.removeEventListener("rf-theme", tint);
    ro.disconnect();
    mm.revert();
    tl.kill();
    scene.traverse((m) => {
      if (m.isMesh) {
        m.geometry.dispose();
        m.material.map?.dispose();
        m.material.dispose();
      }
    });
    renderer.dispose();
    art.classList.remove("loaded");
    canvas.hidden = true;
    document.removeEventListener("visibilitychange", draw);
  }
  document.addEventListener("visibilitychange", draw);
  canvas.addEventListener("webglcontextlost", dispose, { once: true });
  motion.addEventListener("change", dispose, { once: true });
  window.addEventListener("pagehide", dispose, { once: true });
  draw();
}
