{
  // 試行と確定の見本
  const demo = document.getElementById("demo");
  const update = "update core.stores set time_zone = 'UTC' where org_id = '…0112';";
  const STORES = [["S001", "本店"], ["S002", "駅前店"], ["S003", "空港店"], ["S004", "オンライン"]];
  const stores = (cell) => ({ head: ["code", "name", "time_zone"], rows: STORES.map((x) => [...x, cell]) });
  const STATE = {
    sql: {
      name: "Not run",
      text: "書いただけでは、DB に何も送りません。",
      acts: [],
      table: stores("Asia/Tokyo"),
      sent: "（なし）",
    },
    trial: {
      name: "Trial",
      text: "DB はまだ変更されていません。",
      acts: [["sql", "Discard"], ["done", "Commit 4 rows"]],
      table: stores("<del>Asia/Tokyo</del> → <ins>UTC</ins>"),
      sent: `begin;\n${update}  -- 4 rows\n-- 変わった行と、連動した変更を読み取る\nrollback;`,
    },
    done: {
      name: "Committed",
      text: "試行と同じ影響だったため、確定しました。",
      acts: [["log", "Show SQL log"]],
      table: stores("<ins>UTC</ins>"),
      sent: `begin;\n${update}  -- 4 rows\n-- 試行と同じ影響かを照合し、違えば取り消す\ncommit;`,
    },
    log: {
      name: "SQL log",
      text: "誰が・どこから・いつ実行したかが残ります。",
      acts: [],
      table: { head: ["Time", "Status", "By"], rows: [["14:02", "Committed", "Claude Code → Screen"], ["14:01", "Read", "Claude Code"]] },
      sent: "（なし。記録はファイルに保存する）",
    },
  };
  const draw = (name) => {
    const s = STATE[name];
    for (const b of demo.querySelectorAll(".seg button")) {
      b.setAttribute("aria-pressed", String(b.dataset.to === name));
    }
    demo.querySelector(".bar b").textContent = s.name;
    demo.querySelector(".bar span").textContent = s.text;
    demo.querySelector(".acts").innerHTML = s.acts
      .map(([to, label]) => `<button type="button" class="btn ${to === "done" ? "go" : ""}" data-to="${to}">${label}</button>`)
      .join(" ");
    demo.querySelector("thead").innerHTML = `<tr>${s.table.head.map((x) => `<th>${x}</th>`).join("")}</tr>`;
    demo.querySelector("tbody").innerHTML = s.table.rows.map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join("")}</tr>`).join("");
    demo.querySelector(".sent pre").textContent = s.sent;
  };
  demo.addEventListener("click", (e) => {
    const to = e.target.closest("[data-to]")?.dataset.to;
    if (to) {
      draw(to);
    }
  });
  draw("trial");

  // 動画は、押したときだけ読み込む。見えない位置に移ると、小窓で再生を続ける
  const films = [...document.querySelectorAll(".film")];
  const settle = (film) => {
    const v = film.querySelector("video");
    const isOut = film.closest("section").classList.contains("away") || film.dataset.out === "1";
    const float = Boolean(v) && isOut && (film.classList.contains("float") || !v.paused);
    film.classList.toggle("float", float);
    if (isOut && !float) {
      v?.pause();
    }
    return float;
  };
  const seen = new IntersectionObserver((all) => {
    for (const x of all) {
      const film = x.target.closest(".film");
      film.dataset.out = x.intersectionRatio < 0.25 ? "1" : "";
      settle(film);
    }
  }, { threshold: [0, 0.25, 0.5] });
  const play = (film, at) => {
    const says = [...film.querySelectorAll(".says button")];
    let v = film.querySelector("video");
    if (!v) {
      const poster = film.querySelector(".view");
      const box = document.createElement("div");
      box.className = "view";
      box.innerHTML = '<div class="mini"><button type="button" class="to"></button><button type="button" class="off" aria-label="動画を閉じる"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg></button></div>';
      box.querySelector(".to").textContent = `${film.dataset.name}へ戻る`;
      box.querySelector(".to").addEventListener("click", () => go(film.closest("section").id, { to: film }));
      box.querySelector(".off").addEventListener("click", () => {
        v.pause();
        film.classList.remove("float");
        tidy();
      });
      v = document.createElement("video");
      Object.assign(v, { controls: true, playsInline: true, preload: "auto", poster: poster.querySelector("img").src, src: `${film.dataset.film}.mp4` });
      v.setAttribute("aria-label", poster.getAttribute("aria-label"));
      v.addEventListener("timeupdate", () => {
        const n = says.findLastIndex((b) => Number(b.dataset.t) <= v.currentTime + 0.05);
        const [from, to] = [Number(says[n]?.dataset.t ?? 0), Number(says[n + 1]?.dataset.t ?? v.duration)];
        for (const [m, b] of says.entries()) {
          b.classList.toggle("now", m === n);
        }
        says[n]?.style.setProperty("--p", `${Math.min(100, ((v.currentTime - from) / (to - from)) * 100)}%`);
      });
      box.prepend(v);
      poster.replaceWith(box);
      seen.observe(film.querySelector(".stage"));
    }
    for (const other of films) {
      if (other !== film) {
        other.querySelector("video")?.pause();
        other.classList.remove("float");
      }
    }
    tidy();
    const start = () => {
      v.currentTime = at;
      v.play().catch(() => {});
    };
    if (v.readyState > 0) {
      start();
    } else {
      v.addEventListener("loadedmetadata", start, { once: true });
    }
  };
  for (const film of films) {
    film.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-t]");
      if (b) {
        play(film, Number(b.dataset.t));
      }
    });
  }

  // PostgreSQL の機能の検索
  const word = document.getElementById("pg-word");
  const kinds = document.getElementById("pg-kind");
  let kind = "";
  const count = document.getElementById("pg-count");
  const bodies = [...document.querySelectorAll("#pg-table tbody")];
  const filter = () => {
    const w = word.value.trim().toLowerCase();
    let n = 0;
    for (const body of bodies) {
      let here = 0;
      for (const row of body.querySelectorAll("tr[data-k]")) {
        const ok = (w === "" || row.textContent.toLowerCase().includes(w)) && (kind === "" || row.dataset.k === kind);
        row.hidden = !ok;
        here += Number(ok);
      }
      body.hidden = here === 0;
      n += here;
    }
    count.textContent = n === 0 ? "一致する機能はありません" : `${n} 件`;
  };
  word.addEventListener("input", filter);
  kinds.addEventListener("click", (e) => {
    const picked = e.target.closest("button");
    if (picked) {
      kind = picked.dataset.kind;
      for (const b of kinds.children) {
        b.setAttribute("aria-pressed", String(b === picked));
      }
      filter();
    }
  });
  filter();
  const reset = () => {
    word.value = "";
    kinds.firstElementChild.click();
  };

  for (const b of document.querySelectorAll("[data-copy]")) {
    b.addEventListener("click", () => {
      const text = b.closest(".term").querySelector("pre").textContent;
      const done = (ok) => {
        b.textContent = ok ? "コピー済み" : "選択してコピー";
        setTimeout(() => {
          b.textContent = "コピー";
        }, 1600);
      };
      (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => done(true), () => done(false));
    });
  }

  // 章の切り替え。隠した章も、ブラウザーのページ内検索の対象に残す
  const sections = [...document.querySelectorAll("section[id]")];
  const nav = document.getElementById("nav");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let now = null;
  const tidy = () => {
    for (const s of sections) {
      const stays = s !== now && s.querySelector(".film.float") !== null;
      s.classList.toggle("away", stays);
      if (s === now || stays) {
        s.removeAttribute("hidden");
      } else {
        s.setAttribute("hidden", "until-found");
      }
    }
  };
  const mark = (id) => {
    document.body.classList.toggle("at-home", now.id === "home");
    for (const a of nav.querySelectorAll("a")) {
      const on = a.hash === `#${now.id}` || a.hash === `#${id}`;
      a.toggleAttribute("aria-current", on);
      if (on) {
        a.setAttribute("aria-current", "page");
      }
    }
    for (const d of nav.querySelectorAll(".subs")) {
      d.hidden = d.dataset.of !== now.id;
    }
    const name = nav.querySelector(`.list a[href="#${now.id}"] span:last-child`)?.textContent ?? "目次";
    document.getElementById("here").textContent = name;
    document.title = now.id === "home" ? "cellar の仕様" : `${name}｜cellar の仕様`;
    if (now.id === "home") {
      nav.querySelector(".list").scrollTop = 0;
    }
    nav.querySelector(`.list > a[aria-current]`)?.scrollIntoView({ block: "nearest" });
  };
  const flash = (el) => {
    el.classList.remove("hit");
    void el.offsetWidth;
    el.classList.add("hit");
    setTimeout(() => el.classList.remove("hit"), 2400);
  };
  const show = (id, { to = null, y = 0 } = {}) => {
    const target = to ?? document.getElementById(id);
    const next = target?.closest("section[id]") ?? sections[0];
    const isSame = next === now;
    const swap = () => {
      for (const film of now?.querySelectorAll(".film") ?? []) {
        if (!isSame) {
          film.dataset.out = "1";
          settle(film);
        }
      }
      now = next;
      tidy();
      for (const film of now.querySelectorAll(".film.float")) {
        film.classList.remove("float");
      }
      mark(id);
      if (target && target !== next) {
        target.scrollIntoView({ block: to ? "center" : "start", behavior: "instant" });
        if (to && !to.matches(".film")) {
          flash(to);
        }
      } else {
        scrollTo({ top: y, behavior: "instant" });
      }
    };
    if (isSame || now === null || !document.startViewTransition || calm.matches) {
      swap();
    } else {
      const { ready, finished } = document.startViewTransition(swap);
      ready.catch(() => {});
      finished.catch(() => {});
    }
  };
  const keep = () => {
    try {
      history.replaceState({ y: scrollY }, "");
    } catch {}
  };
  const go = (id, how) => {
    keep();
    try {
      history.pushState({ y: 0 }, "", `#${id}`);
    } catch {}
    show(id, how);
    menu(false);
  };
  const here = () => decodeURIComponent(location.hash.slice(1)) || "home";
  try {
    history.scrollRestoration = "manual";
  } catch {}
  const menuButton = document.getElementById("menu");
  const menu = (on) => {
    nav.classList.toggle("open", on);
    menuButton.setAttribute("aria-expanded", String(on));
  };
  menuButton.addEventListener("click", () => menu(!nav.classList.contains("open")));
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      e.preventDefault();
      if (a.hash === "#main") {
        document.getElementById("main").focus();
      } else {
        go(a.hash.slice(1));
      }
    } else if (!e.target.closest("#nav, #menu")) {
      menu(false);
    }
  });
  addEventListener("popstate", (e) => show(here(), { y: e.state?.y ?? 0 }));
  for (const s of sections) {
    s.addEventListener("beforematch", () => {
      now = s;
      tidy();
      mark(s.id);
    });
  }
  show(here());

  // 検索。一覧は、ページの文から作る
  const spot = document.getElementById("spot");
  const ask = document.getElementById("word");
  const hits = document.getElementById("hits");
  const plain = (x) => x.normalize("NFKC").toLowerCase();
  const textOf = (el) => (el?.textContent ?? "").replaceAll(/\s+/g, " ").trim();
  const items = sections.slice(1).flatMap((s) => {
    const link = nav.querySelector(`.list > a[href="#${s.id}"]`);
    const chapter = textOf(link.lastElementChild);
    const icon = link.querySelector(".i");
    const add = (el, label, text, rank, kind = chapter) => ({ s, el, icon, label, text, rank, kind, a: plain(label), b: plain(`${label} ${text} ${chapter}`) });
    return [
      add(null, chapter, textOf(s.querySelector(".title p")), 0, "章"),
      ...[...s.querySelectorAll("h3")].map((x) => add(x, textOf(x), "", 1)),
      ...[...s.querySelectorAll("dl > div")].map((x) => add(x, textOf(x.children[0]), textOf(x.children[1]), 2)),
      ...[...s.querySelectorAll("tbody tr:not(.kind)")].map((x) => {
        const [first, ...rest] = [...x.children].filter((c) => !c.matches(".m"));
        const sql = first.querySelector("code");
        return add(x, x.dataset.k && sql ? textOf(first).slice(0, -textOf(sql).length) : textOf(first), [x.dataset.k ? sql : null, ...rest].map(textOf).filter(Boolean).join("　"), 2);
      }),
      ...[...s.querySelectorAll(":scope > ul > li, .layers li")].map((x) => add(x, textOf(x), "", 3)),
      ...[...s.querySelectorAll(".says button")].map((x) => add(x, textOf(x.lastElementChild), "", 3, `${chapter}　動画 ${textOf(x.firstElementChild)}`)),
    ];
  });
  let found = [];
  let at = 0;
  const lit = (text, words) => {
    const out = document.createDocumentFragment();
    const low = plain(text);
    let from = 0;
    while (from < text.length) {
      const next = low.length === text.length ? words.map((w) => [low.indexOf(w, from), w.length]).filter(([n]) => n >= 0).toSorted((x, y) => x[0] - y[0])[0] : undefined;
      if (!next) {
        break;
      }
      const m = document.createElement("mark");
      m.textContent = text.slice(next[0], next[0] + next[1]);
      out.append(text.slice(from, next[0]), m);
      from = next[0] + next[1];
    }
    out.append(text.slice(from));
    return out;
  };
  const pick = (n) => {
    at = Math.max(0, Math.min(n, found.length - 1));
    for (const [m, li] of [...hits.children].entries()) {
      li.setAttribute("aria-selected", String(m === at));
    }
    hits.children[at]?.scrollIntoView({ block: "nearest" });
    ask.setAttribute("aria-activedescendant", found.length > 0 ? `hit-${at}` : "");
  };
  const look = () => {
    const words = plain(ask.value).split(/\s+/).filter(Boolean);
    const all = words.length === 0 ? items.filter((x) => x.rank === 0) : items.filter((x) => words.every((w) => x.b.includes(w)));
    const score = (x) => x.rank + (words.every((w) => x.a.includes(w)) ? 0 : 4) - (x.a.startsWith(words[0] ?? "") ? 1 : 0);
    found = words.length === 0 ? all : all.toSorted((x, y) => score(x) - score(y)).slice(0, 40);
    hits.replaceChildren(...found.map((x, n) => {
      const li = document.createElement("li");
      li.id = `hit-${n}`;
      li.role = "option";
      const [box, b, small, em] = ["span", "b", "small", "em"].map((t) => document.createElement(t));
      b.append(lit(x.label, words));
      const first = Math.max(0, Math.min(...words.map((w) => plain(x.text).indexOf(w)).filter((i) => i >= 0), x.text.length) - 24);
      small.append(lit(words.length > 0 && first > 0 && first < x.text.length - 24 ? `…${x.text.slice(first)}` : x.text, words));
      em.textContent = x.kind;
      box.append(b, small);
      li.append(x.icon.cloneNode(true), box, em);
      return li;
    }));
    document.getElementById("said").textContent = words.length === 0 ? "" : all.length === 0 ? "一致する内容はありません" : all.length > 40 ? `${all.length} 件のうち、先頭の 40 件` : `${all.length} 件`;
    pick(0);
  };
  const open = () => {
    menu(false);
    if (!spot.open) {
      ask.value = "";
      spot.showModal();
      look();
    }
  };
  const choose = () => {
    const x = found[at];
    if (!x) {
      return;
    }
    spot.close();
    if (x.el?.dataset.k) {
      reset();
    }
    const film = x.el?.closest(".film");
    go(x.s.id, film ? { to: film } : x.el ? { to: x.el } : {});
    if (film) {
      play(film, Number(x.el.dataset.t));
    }
  };
  ask.addEventListener("input", look);
  ask.addEventListener("keydown", (e) => {
    if (e.isComposing) {
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      pick((at + step + found.length) % Math.max(1, found.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose();
    }
  });
  hits.addEventListener("click", (e) => {
    const n = [...hits.children].indexOf(e.target.closest("li"));
    if (n >= 0) {
      pick(n);
      choose();
    }
  });
  spot.addEventListener("click", (e) => {
    if (e.target === spot) {
      spot.close();
    }
  });
  for (const id of ["find", "find2"]) {
    document.getElementById(id).addEventListener("click", open);
  }
  document.getElementById("shut").addEventListener("click", () => spot.close());
  if (!/Mac|iPhone|iPad/.test(navigator.platform)) {
    nav.querySelector(".find kbd").textContent = "Ctrl K";
  }
  addEventListener("keydown", (e) => {
    const typing = e.target.closest?.("input, textarea, video");
    if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !typing)) {
      e.preventDefault();
      open();
    } else if (e.key === "Escape") {
      menu(false);
    }
  });
}
