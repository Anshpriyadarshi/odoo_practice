// One on-demand renderer. Scroll progress drives all transforms.
const root = document.querySelector("#rf-scene");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
if (root && !motion.matches && window.gsap && window.ScrollTrigger) {
  import("/repairflow/static/lib/three.module.min.js")
    .then((T) => setup(T))
    .catch(() => {});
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
  function display(cracked) {
    const texture = document.createElement("canvas");
    texture.width = 768;
    texture.height = 1580;
    const ctx = texture.getContext("2d");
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
        g.addColorStop(0, "#542006");
        g.addColorStop(0.28, "#fa7300");
        g.addColorStop(0.54, "#ffca4a");
        g.addColorStop(0.82, "#ff7200");
        g.addColorStop(1, "#682605");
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
    const map = new T.CanvasTexture(texture);
    map.colorSpace = T.SRGBColorSpace;
    return new T.MeshBasicMaterial({ map });
  }
  const dark = metal(0x26272b),
    silver = metal(0x999894, 0.68, 0.22),
    copper = metal(0xc67727);
  plate(rear, 3.04, 6.24, 0.5, 0.06, silver);
  plate(frame, 3.07, 6.27, 0.51, 0.1, silver);
  plate(frame, 2.91, 6.11, 0.43, 0.02, dark, 0, 0, 0.11);
  plate(board, 2.79, 5.98, 0.38, 0.04, metal(0x244341));
  for (let i = 0; i < 16; i++)
    plate(
      board,
      0.4,
      0.23,
      0.04,
      0.04,
      i % 3 ? dark : copper,
      ((i % 4) - 1.5) * 0.6,
      (i < 8 ? 2.35 : -2.35) + (i % 8 < 4 ? 0.2 : -0.2),
      0.06,
    );
  plate(battery, 2.42, 3.76, 0.13, 0.06, metal(0x494948));
  for (let i = 0; i < 3; i++) {
    const disk = add(
      lens,
      new T.CylinderGeometry(0.28, 0.28, 0.14, 36),
      dark,
      -0.86 + (i % 2) * 0.65,
      2.52 - Math.floor(i / 2) * 0.68,
      -0.13,
    );
    disk.rotation.x = Math.PI / 2;
  }
  for (const y of [1.45, 0.64])
    plate(frame, 0.065, 0.63, 0.03, 0.08, silver, -1.555, y, -0.06);
  plate(panel, 3.04, 6.23, 0.48, 0.03, metal(0x101014));
  for (const g of [cover, fresh]) {
    plate(g, 3.01, 6.19, 0.49, 0.025, dark);
    plate(g, 2.88, 6.06, 0.43, 0, display(g === cover), 0, 0, 0.043);
  }
  function light(col, p, x, y, z) {
    const l = new T.DirectionalLight(col, p);
    l.position.set(x, y, z);
    scene.add(l);
  }
  light(0xffffff, 3, -4, 5, 6);
  light(0xffaa44, 4, 3, 1, -4);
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
    .to(phone.rotation, { y: 1.06, x: -0.13, z: -0.07, duration: 22 }, 15)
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
  tl.addLabel("quality", 85).to(
    phone.rotation,
    { x: -0.08, y: 0.14, z: 0.12, duration: 15 },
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
      gs.from(root.querySelector(".rf-intro"), {
        y: 14,
        opacity: 0.35,
        duration: 0.55,
        ease: "power2.out",
      });
      return () => st.kill();
    },
  );
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    io.disconnect();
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
