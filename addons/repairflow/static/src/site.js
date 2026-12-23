(() => {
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
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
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
          ".rf-steps article, .rf-section h1, .rf-grid label, .rf-row, .rf-timeline li, .rf-success, .rf-qr, .rf-error:not([hidden])",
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
