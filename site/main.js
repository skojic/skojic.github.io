// Command menu: ⌘K / Ctrl+K opens it, arrows move, Enter runs, Esc closes.
(() => {
  const dialog = document.querySelector(".palette");
  const input = dialog.querySelector("input");
  const list = dialog.querySelector("#palette-list");
  const status = dialog.querySelector(".status");
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

  if (!isMac) document.querySelectorAll("[data-mod]").forEach((el) => { el.textContent = "Ctrl"; });

  const go = (hash) => () => {
    dialog.close();
    const target = document.querySelector(hash);
    if (!target) { location.href = "/" + hash; return; }
    target.scrollIntoView();
    history.replaceState(null, "", hash);
  };
  const open = (url) => () => { dialog.close(); window.open(url, "_blank", "noopener"); };

  // "Go to" commands come from the header nav, so the menu and the nav always use the same names.
  // A nav item with the hidden attribute shows only in the menu.
  const sections = [...document.querySelectorAll(".site-header nav a[href*='#']")].map((a) => ({
    group: "Go to", label: a.textContent.trim(), run: go(new URL(a.href).hash),
  }));

  const commands = [
    ...sections,
    {
      group: "Do", label: "Copy email",
      run: async () => {
        try {
          await navigator.clipboard.writeText("srdjan.m.kojic@gmail.com");
          status.textContent = "Email copied";
          setTimeout(() => dialog.close(), 700);
        } catch {
          dialog.close();
          location.href = "mailto:srdjan.m.kojic@gmail.com";
        }
      },
    },
    { group: "Do", label: "Download CV", run: () => { dialog.close(); location.href = "/Srdjan_Kojic_CV.pdf"; } },
    { group: "Do", label: "Open GitHub", run: open("https://github.com/skojic") },
    { group: "Do", label: "Open LinkedIn", run: open("https://www.linkedin.com/in/srkki") },
  ];

  let shown = [];
  let active = 0;
  let lastFocus = null;

  function render() {
    const q = input.value.trim().toLowerCase();
    shown = commands.filter((c) => c.label.toLowerCase().includes(q));
    active = Math.min(active, Math.max(shown.length - 1, 0));
    list.replaceChildren();

    if (!shown.length) {
      const li = document.createElement("li");
      li.className = "empty";
      li.textContent = "Nothing matches. Try “work” or “email”.";
      list.append(li);
      input.removeAttribute("aria-activedescendant");
      return;
    }

    let group = "";
    shown.forEach((c, i) => {
      if (c.group !== group) {
        group = c.group;
        const g = document.createElement("li");
        g.className = "group";
        g.setAttribute("role", "presentation");
        g.textContent = group;
        list.append(g);
      }
      const li = document.createElement("li");
      li.id = `cmd-${i}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === active));
      li.textContent = c.label;
      li.addEventListener("mousemove", () => { if (active !== i) { active = i; render(); } });
      li.addEventListener("click", () => c.run());
      list.append(li);
    });
    input.setAttribute("aria-activedescendant", `cmd-${active}`);
    document.getElementById(`cmd-${active}`)?.scrollIntoView({ block: "nearest" });
  }

  function show() {
    if (dialog.open) return;
    lastFocus = document.activeElement;
    input.value = "";
    status.textContent = "";
    active = 0;
    render();
    dialog.showModal();
    input.focus();
  }

  document.querySelectorAll("[data-open-palette]").forEach((b) => b.addEventListener("click", show));

  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      dialog.open ? dialog.close() : show();
    }
  });

  input.addEventListener("input", () => { active = 0; render(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); active = (active + 1) % (shown.length || 1); render(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = (active - 1 + shown.length) % (shown.length || 1); render(); }
    else if (e.key === "Enter") { e.preventDefault(); shown[active]?.run(); }
  });

  // Return focus to where it was, or off the hidden input.
  dialog.addEventListener("close", () => {
    if (lastFocus && lastFocus !== document.body && document.contains(lastFocus)) lastFocus.focus();
    else document.activeElement?.blur();
  });

  // Clicking the backdrop closes the menu.
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
})();

// Light and dark theme switch. The inline snippet in each page's <head> sets the starting theme before first paint.
(() => {
  const root = document.documentElement;
  document.querySelectorAll("[data-theme-toggle]").forEach((b) => b.addEventListener("click", () => {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch {}
  }));
})();

// Home page motion and interaction. Everything here is extra: the page reads in full without it.
(() => {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // The pipeline line draws once, when it scrolls into view.
  const route = document.querySelector(".route");
  if (route && !calm && "IntersectionObserver" in window && route.getBoundingClientRect().top > innerHeight) {
    route.classList.add("wait");
    new IntersectionObserver(([e], o) => {
      if (e.isIntersecting) { route.classList.remove("wait"); o.disconnect(); }
    }, { threshold: .6 }).observe(route);
  }

  // The header marks the section being read.
  const links = [...document.querySelectorAll(".home .site-header nav a[href*='#']")];
  if (links.length && "IntersectionObserver" in window) {
    const spy = new IntersectionObserver((entries) => entries.forEach((e) => {
      const link = links.find((a) => a.hash === "#" + e.target.id);
      if (!link) return;
      if (e.isIntersecting) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }), { rootMargin: "-45% 0px -50% 0px" });
    links.forEach((a) => { const s = document.querySelector(a.hash); if (s) spy.observe(s); });
  }

  // Vegvord illustration: one robot goes quiet, an alert is sent, it comes back.
  const box = document.querySelector("[data-console]");
  if (!box) return;
  const button = box.querySelector("[data-silence]");
  const row = box.querySelector("[data-target]");
  const state = row.querySelector("b");
  const log = box.querySelector("[data-log]");
  button.hidden = false;
  button.addEventListener("click", () => {
    button.disabled = true;
    row.classList.add("quiet");
    state.textContent = "Gone quiet";
    log.textContent = "Robot B missed its report. Alert e-mail sent.";
    setTimeout(() => {
      row.classList.remove("quiet");
      state.textContent = "Running";
      log.textContent = "Robot B is reporting again. One “back to normal” e-mail sent.";
      button.disabled = false;
    }, 3500);
  });
})();
