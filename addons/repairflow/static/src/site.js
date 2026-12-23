(() => {
  function animateProcess(section) {
    const preview = section.nextElementSibling;
    const tracker = preview.querySelector(".rf-timeline");
    if (!tracker) return;
    const steps = section.querySelectorAll("article");
    const symbols = [
      [
        "M12 12H36Q40 12 40 16V37Q40 41 36 41H12Q8 41 8 37V16Q8 12 12 12ZM16 7V16M32 7V16M8 21H40",
        "M17 30L22 35L32 25",
      ],
      [
        "M9 41V7L14 10L19 7L24 10L29 7L34 10L39 7V24M9 41L14 38L19 41L24 38M16 18H32M16 25H24M16 32H20",
        "M43 34A9 9 0 1 1 25 34A9 9 0 1 1 43 34M30 34L33 37L38 31",
      ],
      [
        "M33 22V38Q33 43 28 43H14Q9 43 9 38V10Q9 5 14 5H28M17 9H24M18 38H24",
        "M37 4Q37 13 45 13Q37 13 37 22Q37 13 29 13Q37 13 37 4ZM15 25L20 30L28 21",
      ],
    ];
    steps.forEach((step, i) => {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 48 48");
      svg.setAttribute("aria-hidden", "true");
      symbols[i].forEach((d) => {
        const path = document.createElementNS(svg.namespaceURI, "path");
        path.setAttribute("d", d);
        path.setAttribute("pathLength", "1");
        svg.append(path);
      });
      step.append(svg);
    });
    const headings = [section, preview].map((block) =>
      block.querySelector("h2"),
    );
    headings.forEach((h) => {
      const words = h.textContent.trim().split(/\s+/);
      h.replaceChildren();
      words.forEach((word, i) => {
        const span = document.createElement("span");
        span.textContent = word;
        span.style.setProperty("--word", i * 72 + "ms");
        if (i) h.append(" ");
        h.append(span);
      });
    });
    const nodes = [...headings, ...steps, tracker];
    if (!window.IntersectionObserver) return;
    // Replay on a return visit only after the entire block has left the viewport.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target;
          if (entry.isIntersecting) el.classList.add("rf-playing");
          else if (
            entry.boundingClientRect.top > innerHeight ||
            entry.boundingClientRect.bottom < 0
          )
            el.classList.remove("rf-playing");
        }
      },
      { rootMargin: "0px 0px -4% 0px" },
    );
    nodes.forEach((n) => observer.observe(n));
  }
  function boot() {
    const root = document.querySelector(".rf");
    if (!root || root.dataset.bound) return;
    root.dataset.bound = "1";
    const doc = document.documentElement;
    const toggle = root.querySelector(".rf-mode");
    function apply(mode) {
      doc.dataset.mode = mode;
      toggle.setAttribute("aria-pressed", String(mode === "dark"));
      window.dispatchEvent(new Event("rf-theme"));
    }
    apply(doc.dataset.mode);
    toggle.addEventListener("click", () => {
      apply(doc.dataset.mode === "dark" ? "light" : "dark");
      try {
        localStorage.setItem("rf-theme", doc.dataset.mode);
      } catch {}
    });
    const process = root.querySelector("#process");
    if (process) animateProcess(process);
    if (!process && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const observer = new IntersectionObserver((entries) => {
        let order = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.unobserve(entry.target);
          entry.target.animate(
            [
              { opacity: 0.35, transform: "translateY(12px)" },
              { opacity: 1, transform: "translateY(0)" },
            ],
            {
              duration: 360,
              delay: Math.min(order++, 6) * 45,
              easing: "ease-out",
              fill: "backwards",
            },
          );
        }
      });
      root
        .querySelectorAll(
          ".rf-section h1, .rf-grid label, .rf-row, .rf-timeline li, .rf-success, .rf-qr, .rf-error:not([hidden])",
        )
        .forEach((el) => observer.observe(el));
    }
    root.querySelectorAll("form").forEach((form) => {
      form.addEventListener("submit", (event) => {
        if (form.dataset.busy) return event.preventDefault();
        form.dataset.busy = "1";
        form
          .querySelectorAll("button")
          .forEach((b) => b.setAttribute("aria-disabled", "true"));
        if (event.submitter) event.submitter.textContent = "Saving…";
      });
    });
    const page = root.querySelector("[data-rf-state]");
    if (!page) return;
    let timer,
      busy = false,
      active = true;
    const warning = document.getElementById("rf-network");
    const current = page.querySelector(".current");
    if (current && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      current.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 250 });
    async function poll() {
      clearTimeout(timer);
      if (busy || !active || document.hidden) return;
      busy = true;
      try {
        const res = await fetch("/my/repairs/" + page.dataset.key + "/status", {
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        });
        if (!res.ok) throw Error();
        const status = await res.json();
        if (
          status.state !== page.dataset.rfState &&
          !root.querySelector("[data-busy]")
        )
          location.replace(location.pathname);
        warning.hidden = true;
      } catch {
        warning.hidden = false;
      } finally {
        busy = false;
        if (active && !document.hidden) timer = setTimeout(poll, 3000);
      }
    }
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("pagehide", () => {
      active = false;
      clearTimeout(timer);
    });
    timer = setTimeout(poll, 3000);
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", boot);
  else boot();
  window.addEventListener("pageshow", (e) => {
    if (e.persisted && document.querySelector(".rf")) location.reload();
  });
})();
