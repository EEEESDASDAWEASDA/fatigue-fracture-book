/* 断口研究读本 · 阅读器
 *
 * 数据来源：library.js（书架）和 books/<id>/bundle.js（整本书），都由 tools/build.py 生成。
 * 全部用 <script> 加载，所以直接双击 index.html 和放到任何静态网站上都能用。
 *
 * 地址格式：
 *   #/                       书架
 *   #/<书id>                 封面和目录
 *   #/<书id>/<章节文件>      某一章
 *   #/<书id>/<章节文件>@锚点 某一章的某一节
 *   #/<书id>/~glossary       术语表
 */
(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  function el(tag, attrs, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k === "html") node.innerHTML = v;
      else node.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null) node.append(kid);
    return node;
  }
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
    },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 隐私模式下存不了就算了 */ } },
  };

  const main = $("#main"), sidebar = $("#sidebar"), crumb = $("#crumb"), progress = $("#progress");
  const state = { bookId: null, book: null, chapters: [], file: null, pendingHit: null, restore: true };
  const CALLOUT = { "大白话": "plain", "小算例": "calc", "注意": "warn", "出处与可信度": "src" };

  // ---------------------------------------------------------------- 数据加载
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = el("script", { src });
      s.onload = resolve;
      s.onerror = () => reject(new Error("加载失败：" + src));
      document.head.append(s);
    });
  }
  async function loadLibrary() {
    if (!window.__EBOOK_LIBRARY__) await loadScript("library.js?v=" + Date.now());
    return window.__EBOOK_LIBRARY__ || { books: [] };
  }
  async function loadBook(id) {
    const bundles = (window.__EBOOK_BUNDLES__ = window.__EBOOK_BUNDLES__ || {});
    if (!bundles[id]) {
      const lib = await loadLibrary();
      const entry = lib.books.find((b) => b.id === id);
      await loadScript("books/" + encodeURIComponent(id) + "/bundle.js?v=" + ((entry && entry.builtAt) || Date.now()));
    }
    if (!bundles[id]) throw new Error("没有找到这本书：" + id);
    return bundles[id];
  }

  // ---------------------------------------------------------------- 地址
  function parseRoute() {
    let hash = location.hash.replace(/^#/, "");
    try { hash = decodeURIComponent(hash); } catch (e) { /* 保持原样 */ }
    if (!hash.startsWith("/")) return {};
    const rest = hash.slice(1);
    const slash = rest.indexOf("/");
    if (slash < 0) return { book: rest || null };
    const book = rest.slice(0, slash);
    const [file, anchor] = rest.slice(slash + 1).split("@");
    return { book, file: file || null, anchor: anchor || null };
  }
  const link = (book, file, anchor) => "#/" + book + (file ? "/" + file : "") + (anchor ? "@" + anchor : "");
  function resolvePath(fromFile, rel) {
    const parts = fromFile.split("/").slice(0, -1);
    for (const seg of rel.split("/")) {
      if (seg === "..") parts.pop();
      else if (seg && seg !== ".") parts.push(seg);
    }
    return parts.join("/");
  }
  const isExternal = (url) => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url);
  const bookUrl = (path) => "books/" + encodeURIComponent(state.bookId) + "/" + path.split("/").map(encodeURIComponent).join("/");

  // ---------------------------------------------------------------- Markdown 渲染
  const M0 = "\uE000", M1 = "\uE001", C0 = "\uE002", C1 = "\uE003";

  function renderMarkdown(source) {
    const code = [], math = [];
    const keepCode = (m) => { code.push(m); return C0 + (code.length - 1) + C1; };
    const keepMath = (tex, display) => { math.push({ tex: tex.trim(), display }); return M0 + (math.length - 1) + M1; };

    let text = source.replace(/\r\n?/g, "\n");
    text = text.replace(/^(```|~~~)[^\n]*\n[\s\S]*?\n\1[ \t]*$/gm, keepCode).replace(/`[^`\n]+`/g, keepCode);
    text = text.replace(/\$\$([\s\S]+?)\$\$/g, (m, tex, offset, whole) => {
      // 写在引用块里的多行公式，每行开头会带 ">"，要去掉
      const lineStart = whole.lastIndexOf("\n", offset - 1) + 1;
      if (/^\s*>/.test(whole.slice(lineStart, offset))) tex = tex.replace(/^[ \t]*(?:>[ \t]?)+/gm, "");
      return keepMath(tex, true);
    });
    text = text.replace(/\\\[([\s\S]+?)\\\]/g, (m, tex) => keepMath(tex, true));
    text = text.replace(/\\\(([\s\S]+?)\\\)/g, (m, tex) => keepMath(tex, false));
    text = text.replace(/\$((?:\\.|[^$\\\n])+?)\$/g, (m, tex) => keepMath(tex, false));
    text = text.replace(/^::interactive\{(.*)\}[ \t]*$/gm, (m, attrs) => {
      const a = {};
      attrs.replace(/(\w+)="([^"]*)"/g, (x, k, v) => { a[k] = v; return x; });
      const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
      return `\n\n<div class="interactive" data-file="${esc(a.file)}" data-title="${esc(a.title)}" data-height="${esc(a.height)}"></div>\n\n`;
    });
    text = text.replace(new RegExp(C0 + "(\\d+)" + C1, "g"), (m, i) => code[+i]);

    const holder = el("article", { html: window.marked.parse(text, { gfm: true }) });
    return { holder, math };
  }

  function texOf(math, text) {
    return text.replace(new RegExp(M0 + "(\\d+)" + M1, "g"), (m, i) => math[+i].tex);
  }

  function fillMath(root, math) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) if (walker.currentNode.nodeValue.includes(M0)) nodes.push(walker.currentNode);
    const splitter = new RegExp("(" + M0 + "\\d+" + M1 + ")");
    for (const node of nodes) {
      const frag = document.createDocumentFragment();
      for (const piece of node.nodeValue.split(splitter)) {
        const hit = piece.match(new RegExp("^" + M0 + "(\\d+)" + M1 + "$"));
        if (!hit) { if (piece) frag.append(piece); continue; }
        const item = math[+hit[1]];
        const span = el("span", { class: item.display ? "math-block" : "math-inline" });
        try {
          span.innerHTML = window.katex.renderToString(item.tex, { displayMode: item.display, throwOnError: true, strict: "ignore" });
        } catch (e) {
          span.className += " math-error";
          span.textContent = item.tex;
          span.title = "公式没能排出来：" + e.message;
        }
        if (item.display) span.style.display = "block";
        frag.append(span);
      }
      node.replaceWith(frag);
    }
    // 独占一段的公式，把外面的 <p> 去掉，避免多余的段距
    for (const block of $$(".math-block", root)) {
      const p = block.parentElement;
      if (p && p.tagName === "P" && p.textContent.trim() === block.textContent.trim() && p.children.length === 1) p.replaceWith(block);
    }
  }

  function decorate(holder, math, file) {
    // 提示框
    for (const bq of $$("blockquote", holder)) {
      const first = bq.firstElementChild;
      const strong = first && first.firstChild && first.firstChild.nodeName === "STRONG" ? first.firstChild : null;
      const kind = strong && CALLOUT[strong.textContent.trim()];
      if (!kind) continue;
      bq.classList.add("callout", kind);
      strong.replaceWith(el("span", { class: "callout-label", text: strong.textContent.trim() }));
    }
    // 图
    for (const img of $$("img", holder)) {
      const src = img.getAttribute("src") || "";
      if (!isExternal(src)) img.src = bookUrl(resolvePath(file, src));
      img.loading = "lazy";
      const caption = img.getAttribute("alt") || "";
      img.alt = texOf(math, caption);
      const figure = el("figure", {}, img.cloneNode(), caption ? el("figcaption", { text: caption }) : null);
      const p = img.parentElement;
      if (p && p.tagName === "P" && p.childNodes.length === 1) p.replaceWith(figure);
      else img.replaceWith(figure);
    }
    // 交互页面
    for (const box of $$("div.interactive", holder)) {
      const src = bookUrl(resolvePath(file, box.dataset.file || ""));
      const height = Math.max(240, parseInt(box.dataset.height, 10) || 560);
      box.append(
        el("div", { class: "bar" }, el("b", { text: box.dataset.title || "交互示意" }),
          el("a", { href: src, target: "_blank", rel: "noopener", text: "单独打开 ↗" })),
        el("iframe", { src, loading: "lazy", title: box.dataset.title || "交互示意", style: "height:" + height + "px" }));
    }
    fillMath(holder, math);
    // 表格
    for (const table of $$("table", holder)) {
      const wrap = el("div", { class: "table-wrap" });
      table.replaceWith(wrap);
      wrap.append(table);
    }
    // 链接
    for (const a of $$("a[href]", holder)) {
      const href = a.getAttribute("href");
      if (isExternal(href)) {
        a.target = "_blank"; a.rel = "noopener"; a.classList.add("ext");
      } else if (href.startsWith("#")) {
        a.setAttribute("href", link(state.bookId, file, href.slice(1)));
      } else {
        const [path, anchor] = href.split("#");
        const target = resolvePath(file, path);
        if (/\.md$/i.test(target)) {
          a.setAttribute("href", link(state.bookId, target, anchor));
          // 文献引用有两种写法：纯编号“12”排成上标 [12]；带页码图号的“01，图 6、10”排成行内小字 [01，图 6、10]。
          // 两种都加方括号，相邻的几条引用才不会连成一串；鼠标停上去显示文献题目。
          const citeText = a.textContent.trim();
          if (/^\d{1,3}(?:\s*[，,；;]\s*\S.*)?$/.test(citeText)) {
            a.classList.add("cite");
            if (!/^\d{1,3}$/.test(citeText)) a.classList.add("cite-loc");
            const heading = anchor && (state.book.chapterText[target] || "").match(new RegExp("^#{1,6}[ \\t]+(.*?)[ \\t]*\\{#" + anchor + "\\}", "m"));
            if (heading) a.title = heading[1].replace(/[*_`]/g, "");
          }
        }
        else { a.setAttribute("href", bookUrl(target) + (anchor ? "#" + anchor : "")); a.target = "_blank"; a.rel = "noopener"; }
      }
    }
    // 标题锚点
    let auto = 0;
    for (const h of $$("h1,h2,h3,h4", holder)) {
      const last = h.lastChild;
      const m = last && last.nodeType === 3 ? last.nodeValue.match(/\s*\{#([a-z0-9-]+)\}\s*$/) : null;
      let id;
      if (m) { last.nodeValue = last.nodeValue.slice(0, m.index); id = m[1]; } else id = "sec-" + ++auto;
      h.id = "s-" + id;
      h.dataset.anchor = id;
      if (h.tagName === "H2" || h.tagName === "H3") {
        h.append(el("a", { class: "h-anchor", href: link(state.bookId, file, id), "aria-label": "本节链接", text: "#" }));
      }
    }
  }

  // ---------------------------------------------------------------- 术语点击解释
  let termIndex = null;
  function buildTermIndex(book) {
    const map = new Map();
    (book.glossary || []).forEach((item, i) => {
      for (const word of [item.term].concat(item.aliases || [])) {
        if (!word) continue;
        const cjk = (word.match(/[\u3400-\u9fff]/g) || []).length;
        const latin = (word.match(/[A-Za-z]/g) || []).length;
        if (cjk >= 2 || (cjk === 0 && latin >= 3) || (cjk >= 1 && word.length >= 3)) if (!map.has(word)) map.set(word, i);
      }
    });
    const words = Array.from(map.keys()).sort((a, b) => b.length - a.length);
    const pattern = words.length ? new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g") : null;
    termIndex = { map, pattern };
  }
  const SKIP_TERMS = new Set(["A", "CODE", "PRE", "H1", "H2", "H3", "H4", "FIGCAPTION", "BUTTON", "TH", "IFRAME", "SCRIPT", "STYLE"]);
  function markTerms(holder) {
    if (!termIndex || !termIndex.pattern) return;
    let seen = new Set();
    for (const block of Array.from(holder.children)) {
      if (block.tagName === "H2") { seen = new Set(); continue; }
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          for (let p = node.parentElement; p && p !== holder; p = p.parentElement) {
            if (SKIP_TERMS.has(p.tagName) || p.classList.contains("katex") || p.classList.contains("callout-label") ||
                p.classList.contains("interactive") || p.classList.contains("math-error")) return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      for (const node of nodes) {
        const text = node.nodeValue;
        termIndex.pattern.lastIndex = 0;
        let m, last = 0, frag = null;
        while ((m = termIndex.pattern.exec(text))) {
          const word = m[0], idx = termIndex.map.get(word);
          if (seen.has(idx)) continue;
          if (/^[A-Za-z]/.test(word) && /[A-Za-z0-9]/.test(text[m.index - 1] || "")) continue;
          if (/[A-Za-z]$/.test(word) && /[A-Za-z0-9]/.test(text[m.index + word.length] || "")) continue;
          seen.add(idx);
          frag = frag || document.createDocumentFragment();
          frag.append(text.slice(last, m.index), el("span", { class: "term", tabindex: "0", "data-term": idx, text: word }));
          last = m.index + word.length;
        }
        if (frag) { frag.append(text.slice(last)); node.replaceWith(frag); }
      }
    }
  }
  const termpop = $("#termpop");
  let popFor = null, popTimer = null;
  function showTerm(target) {
    const item = state.book && state.book.glossary[+target.dataset.term];
    if (!item) return;
    popFor = target;
    termpop.replaceChildren(
      el("div", { class: "tp-title", text: item.term + (item.symbol ? "（" + item.symbol + "）" : "") }),
      (item.aliases || []).length ? el("div", { class: "tp-alias", text: item.aliases.join(" · ") }) : null,
      el("div", { text: item.short }),
      item.chapter ? el("a", { class: "tp-more", href: link(state.bookId, ...item.chapter.split("#")), text: "详细讲解 →" }) : null);
    termpop.hidden = false;
    const r = target.getBoundingClientRect(), w = termpop.offsetWidth, h = termpop.offsetHeight;
    let left = r.left + window.scrollX + r.width / 2 - w / 2;
    left = Math.max(window.scrollX + 12, Math.min(left, window.scrollX + document.documentElement.clientWidth - w - 12));
    let top = r.bottom + window.scrollY + 8;
    if (r.bottom + h + 16 > window.innerHeight && r.top - h - 8 > 60) top = r.top + window.scrollY - h - 8;
    termpop.style.left = left + "px";
    termpop.style.top = top + "px";
  }
  function hideTerm() { termpop.hidden = true; popFor = null; clearTimeout(popTimer); }
  document.addEventListener("click", (e) => {
    const t = e.target.closest ? e.target.closest(".term") : null;
    if (t) { e.preventDefault(); popFor === t && !termpop.hidden ? hideTerm() : showTerm(t); return; }
    if (!e.target.closest || !e.target.closest("#termpop")) hideTerm();
    else if (e.target.closest("a")) hideTerm();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.classList && e.target.classList.contains("term")) showTerm(e.target);
  });
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
    document.addEventListener("mouseover", (e) => {
      const t = e.target.closest ? e.target.closest(".term") : null;
      if (!t) return;
      clearTimeout(popTimer);
      popTimer = setTimeout(() => showTerm(t), 280);
    });
    document.addEventListener("mouseout", (e) => {
      if (e.target.closest && e.target.closest(".term")) {
        clearTimeout(popTimer);
        popTimer = setTimeout(() => { if (!termpop.matches(":hover")) hideTerm(); }, 350);
      }
    });
    termpop.addEventListener("mouseleave", hideTerm);
  }

  // ---------------------------------------------------------------- 各个页面
  function setChrome(inBook, crumbText) {
    document.body.classList.toggle("no-book", !inBook);
    sidebar.hidden = !inBook;
    $("#btn-menu").hidden = !inBook;
    $("#btn-search").hidden = !inBook;
    crumb.textContent = crumbText || "";
    closeDrawer();
  }

  async function renderShelf() {
    state.bookId = null; state.book = null; state.file = null;
    setChrome(false, "");
    document.title = "断口研究读本";
    let lib;
    try { lib = await loadLibrary(); } catch (e) { lib = { books: [] }; }
    const cards = lib.books.map((b) => {
      const pos = store.get("ebook.pos." + b.id, null);
      return el("a", { class: "card", href: link(b.id) },
        el("div", { class: "spine" }),
        el("h2", {}, b.title, b.draft ? el("span", { class: "badge", text: "草稿" }) : null),
        b.subtitle ? el("p", { class: "sub", text: b.subtitle }) : null,
        el("p", { class: "desc", text: b.description || "" }),
        el("div", { class: "meta" },
          el("span", { text: b.chapterCount + " 章" }),
          el("span", { text: "约 " + (b.charCount >= 10000 ? (b.charCount / 10000).toFixed(1) + " 万" : b.charCount) + " 字" }),
          b.updated ? el("span", { text: "更新于 " + b.updated }) : null),
        el("div", { class: "go", text: pos ? "继续阅读 →" : "打开 →" }));
    });
    main.replaceChildren(el("div", { class: "shelf" },
      el("h1", { text: "书架" }),
      el("p", { class: "lead", text: "选一本开始读。每本书都从零讲起，遇到带虚线的词，点一下就能看到大白话解释。" }),
      cards.length ? el("div", { class: "cards" }, cards)
        : el("div", { class: "empty", text: "书架上还没有书。把书放进 books/ 文件夹后运行 tools/build.py。" }),
      lib.builtAt ? el("p", { class: "foot", text: "内容最后整理于 " + lib.builtAt }) : null));
    window.scrollTo(0, 0);
  }

  function buildSidebar() {
    const book = state.book;
    const nodes = [
      el("a", { class: "toc-book", href: link(state.bookId), text: book.title }),
      el("div", { class: "toc-links" },
        el("a", { href: link(state.bookId), "data-nav": "cover", text: "封面" }),
        (book.glossary || []).length ? el("a", { href: link(state.bookId, "~glossary"), "data-nav": "glossary", text: "术语表" }) : null,
        el("a", { href: "#/", text: "书架" })),
    ];
    for (const part of book.parts) {
      if (part.title) nodes.push(el("div", { class: "toc-part", text: part.title }));
      for (const ch of part.chapters || []) {
        nodes.push(el("a", { class: "toc-ch", href: link(state.bookId, ch.file), "data-file": ch.file, text: ch.title }));
      }
    }
    sidebar.replaceChildren(...nodes);
    markRead();
  }
  function markRead() {
    const read = new Set(store.get("ebook.read." + state.bookId, []));
    for (const a of $$(".toc-ch", sidebar)) a.classList.toggle("read", read.has(a.dataset.file));
  }
  function highlightSidebar(file, sections) {
    $$(".toc-sec", sidebar).forEach((n) => n.remove());
    for (const a of $$(".toc-ch", sidebar)) a.classList.toggle("on", a.dataset.file === file);
    for (const a of $$(".toc-links a", sidebar)) a.classList.toggle("on", (a.dataset.nav === "cover" && !file) || (a.dataset.nav === "glossary" && file === "~glossary"));
    const active = $(".toc-ch.on", sidebar);
    if (active && sections && sections.length) {
      active.after(el("div", { class: "toc-sec" },
        sections.map((h) => el("a", { href: link(state.bookId, file, h.dataset.anchor), "data-anchor": h.dataset.anchor, text: h.firstChild ? h.textContent.replace(/#$/, "").trim() : "" }))));
    }
    if (active && !sidebar.hidden) {
      const r = active.getBoundingClientRect(), s = sidebar.getBoundingClientRect();
      if (r.top < s.top + 40 || r.bottom > s.bottom - 40) sidebar.scrollTop += r.top - s.top - s.height / 3;
    }
  }

  function renderCover() {
    const book = state.book;
    state.file = null;
    setChrome(true, book.title);
    document.title = book.title;
    const pos = store.get("ebook.pos." + state.bookId, null);
    const first = state.chapters[0];
    const resume = pos && state.chapters.find((c) => c.file === pos.file);
    const chars = Object.values(book.chapterText).reduce((n, t) => n + t.replace(/\s/g, "").length, 0);
    main.replaceChildren(el("div", { class: "cover" },
      el("h1", { text: book.title }),
      book.subtitle ? el("p", { class: "sub", text: book.subtitle }) : null,
      book.description ? el("p", { class: "desc", text: book.description }) : null,
      el("div", { class: "meta" },
        book.authors ? el("span", { text: book.authors }) : null,
        el("span", { text: state.chapters.length + " 章 · 约 " + (chars / 10000).toFixed(1) + " 万字" }),
        book.updated ? el("span", { text: "更新于 " + book.updated }) : null),
      first ? el("div", {},
        el("a", { class: "btn", href: link(state.bookId, (resume || first).file), "data-restore": resume ? "1" : null, text: resume ? "继续阅读：" + resume.title : "开始阅读" }),
        resume && resume !== first ? el("a", { class: "btn ghost", href: link(state.bookId, first.file), text: "从头开始" }) : null) : null,
      book.parts.map((part) => [
        el("h2", { text: part.title || "目录" }),
        el("ol", {}, (part.chapters || []).map((ch) => el("li", {},
          el("a", { href: link(state.bookId, ch.file) }, el("span", { class: "t", text: ch.title }), ch.summary ? el("span", { class: "s", text: ch.summary }) : null)))),
      ])));
    highlightSidebar(null);
    window.scrollTo(0, 0);
  }

  function renderGlossary() {
    const book = state.book;
    state.file = "~glossary";
    setChrome(true, book.title);
    document.title = "术语表 · " + book.title;
    const items = (book.glossary || []).slice().sort((a, b) => a.term.localeCompare(b.term, "zh-Hans-CN"));
    const list = el("div", {});
    const draw = (q) => {
      const key = q.trim().toLowerCase();
      const shown = items.filter((it) => !key || [it.term, it.symbol, it.short].concat(it.aliases || []).join(" ").toLowerCase().includes(key));
      list.replaceChildren(...(shown.length ? shown.map((it) => el("div", { class: "gloss-item" },
        el("span", { class: "g-term", text: it.term + (it.symbol ? "（" + it.symbol + "）" : "") }),
        (it.aliases || []).length ? el("span", { class: "g-alias", text: it.aliases.join(" · ") }) : null,
        el("p", { class: "g-short", text: it.short }),
        it.chapter ? el("a", { class: "g-more", href: link(state.bookId, ...it.chapter.split("#")), text: "详细讲解 →" }) : null))
        : [el("p", { class: "empty", text: "没有找到。换个词试试。" })]));
    };
    const input = el("input", { class: "gloss-filter", type: "search", placeholder: "筛选术语，共 " + items.length + " 条" });
    input.addEventListener("input", () => draw(input.value));
    draw("");
    main.replaceChildren(el("div", { class: "page" }, el("article", {}, el("h1", { text: "术语表" }), input, list)));
    highlightSidebar("~glossary");
    window.scrollTo(0, 0);
  }

  function renderChapter(file, anchor) {
    const book = state.book;
    const index = state.chapters.findIndex((c) => c.file === file);
    if (index < 0) {
      setChrome(true, book.title);
      main.replaceChildren(el("div", { class: "page" }, el("p", { class: "empty" }, "没有找到这一章。", el("a", { href: link(state.bookId), text: "回到目录" }))));
      return;
    }
    const chapter = state.chapters[index];
    state.file = file;
    setChrome(true, book.title);
    document.title = chapter.title + " · " + book.title;

    const { holder, math } = renderMarkdown(book.chapterText[file] || "");
    decorate(holder, math, file);
    markTerms(holder);

    const prev = state.chapters[index - 1], next = state.chapters[index + 1];
    main.replaceChildren(el("div", { class: "page" }, holder,
      el("nav", { class: "chapter-nav", "aria-label": "上一章和下一章" },
        prev ? el("a", { class: "prev", href: link(state.bookId, prev.file) }, el("small", { text: "← 上一章" }), prev.title) : el("span"),
        next ? el("a", { class: "next", href: link(state.bookId, next.file) }, el("small", { text: "下一章 →" }), next.title)
          : el("a", { class: "next", href: link(state.bookId) }, el("small", { text: "读完了" }), "回到目录")),
      book.updated ? el("p", { class: "updated", text: "本书更新于 " + book.updated }) : null));
    highlightSidebar(file, $$("h2", holder));

    const saved = store.get("ebook.pos." + state.bookId, null);
    if (state.pendingHit) { const hit = state.pendingHit; state.pendingHit = null; showHit(holder, hit); }
    else if (anchor) scrollToAnchor(anchor);
    else if (state.restore && saved && saved.file === file && saved.y > 0) window.scrollTo(0, saved.y);
    else window.scrollTo(0, 0);
    state.restore = false;
    store.set("ebook.pos." + state.bookId, { file, y: Math.round(window.scrollY) });
    main.focus({ preventScroll: true });
  }

  function scrollToAnchor(anchor) {
    const target = document.getElementById("s-" + anchor);
    if (target) target.scrollIntoView({ block: "start" });
  }

  // ---------------------------------------------------------------- 搜索
  let searchIndex = null;
  function plainText(md) {
    return md.replace(/^(```|~~~)[^\n]*$/gm, "").replace(/\{#[a-z0-9-]+\}/g, "").replace(/^::interactive.*$/gm, "")
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, "").replace(/[*_`>#|]/g, " ").replace(/\$\$?/g, " ").replace(/[ \t]+/g, " ");
  }
  function buildSearchIndex() {
    searchIndex = state.chapters.map((c) => ({
      chapter: c,
      lines: plainText(state.book.chapterText[c.file] || "").split(/\n+/).map((s) => s.trim()).filter((s) => s.length > 1),
    }));
  }
  function runSearch(q) {
    const box = $("#search-results");
    const key = q.trim().toLowerCase();
    if (!key) { box.replaceChildren(el("div", { class: "hint", text: "输入要找的词，会在整本书的所有章节里找。" })); return; }
    if (!searchIndex) buildSearchIndex();
    const out = [];
    for (const { chapter, lines } of searchIndex) {
      for (const line of lines) {
        const at = line.toLowerCase().indexOf(key);
        if (at < 0) continue;
        const from = Math.max(0, at - 36), to = Math.min(line.length, at + key.length + 60);
        const a = el("a", { class: "sr", href: link(state.bookId, chapter.file) },
          el("div", { class: "sr-ch", text: chapter.title }),
          el("div", { class: "sr-text" }, (from ? "…" : "") + line.slice(from, at), el("mark", { text: line.slice(at, at + key.length) }), line.slice(at + key.length, to) + (to < line.length ? "…" : "")));
        a.addEventListener("click", () => {
          state.pendingHit = { q: q.trim(), context: line.slice(Math.max(0, at - 8), at + key.length + 8) };
          closeSearch();
          if (state.file === chapter.file) { const hit = state.pendingHit; state.pendingHit = null; showHit($("article", main), hit); }
        });
        out.push(a);
        if (out.length >= 60) break;
      }
      if (out.length >= 60) break;
    }
    box.replaceChildren(...(out.length ? out : [el("div", { class: "hint", text: "没有找到“" + q.trim() + "”。" })]));
  }
  function showHit(article, hit) {
    if (!article) return;
    $$("mark.hit", article).forEach((m) => m.replaceWith(m.textContent));
    article.normalize();
    const key = hit.q.toLowerCase();
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) if (walker.currentNode.nodeValue.toLowerCase().includes(key) && !walker.currentNode.parentElement.closest(".katex")) nodes.push(walker.currentNode);
    const marks = [];
    for (const node of nodes.slice(0, 300)) {
      const text = node.nodeValue, frag = document.createDocumentFragment();
      let last = 0, at;
      while ((at = text.toLowerCase().indexOf(key, last)) >= 0) {
        const mark = el("mark", { class: "hit", text: text.slice(at, at + key.length) });
        frag.append(text.slice(last, at), mark);
        marks.push(mark);
        last = at + key.length;
      }
      frag.append(text.slice(last));
      node.replaceWith(frag);
    }
    if (!marks.length) { window.scrollTo(0, 0); return; }
    const squash = (s) => s.replace(/\s+/g, "");
    const want = squash(hit.context || "");
    const best = marks.find((m) => { const b = m.closest("p,li,td,th,h1,h2,h3,h4,figcaption,blockquote"); return b && want && squash(b.textContent).includes(want); }) || marks[0];
    best.scrollIntoView({ block: "center" });
  }
  function openSearch() {
    if (!state.book) return;
    $("#search").hidden = false;
    const input = $("#search-input");
    input.focus(); input.select();
    runSearch(input.value);
  }
  function closeSearch() { $("#search").hidden = true; }
  $("#btn-search").addEventListener("click", openSearch);
  $("#search-close").addEventListener("click", closeSearch);
  $("#search").addEventListener("click", (e) => { if (e.target.id === "search") closeSearch(); });
  let searchTimer = null;
  $("#search-input").addEventListener("input", (e) => { clearTimeout(searchTimer); searchTimer = setTimeout(() => runSearch(e.target.value), 120); });

  // ---------------------------------------------------------------- 设置
  const settings = Object.assign({ theme: "auto", font: "sans", size: 17 }, store.get("ebook.settings", {}));
  function applySettings() {
    const root = document.documentElement;
    const theme = settings.theme === "auto" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : settings.theme;
    root.dataset.theme = theme;
    root.dataset.font = settings.font;
    root.style.setProperty("--reader-size", settings.size + "px");
    $("#size-now").textContent = settings.size + " px";
    for (const b of $$("#settings [data-theme]")) b.classList.toggle("on", b.dataset.theme === settings.theme);
    for (const b of $$("#settings [data-font]")) b.classList.toggle("on", b.dataset.font === settings.font);
    store.set("ebook.settings", settings);
  }
  $("#btn-settings").addEventListener("click", (e) => { e.stopPropagation(); $("#settings").hidden = !$("#settings").hidden; });
  $("#settings").addEventListener("click", (e) => {
    e.stopPropagation();
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.theme) settings.theme = b.dataset.theme;
    if (b.dataset.font) settings.font = b.dataset.font;
    if (b.dataset.size) settings.size = Math.max(14, Math.min(24, settings.size + +b.dataset.size));
    applySettings();
  });
  document.addEventListener("click", () => { $("#settings").hidden = true; });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applySettings);

  // ---------------------------------------------------------------- 抽屉、滚动、键盘
  function closeDrawer() { document.body.classList.remove("drawer"); $("#scrim").hidden = true; }
  $("#btn-menu").addEventListener("click", () => {
    const open = !document.body.classList.contains("drawer");
    document.body.classList.toggle("drawer", open);
    $("#scrim").hidden = !open;
  });
  $("#scrim").addEventListener("click", closeDrawer);
  sidebar.addEventListener("click", (e) => { if (e.target.closest("a")) closeDrawer(); });
  main.addEventListener("click", (e) => { const a = e.target.closest("a[data-restore]"); if (a) state.restore = true; });

  let ticking = false;
  window.addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const doc = document.documentElement, max = doc.scrollHeight - window.innerHeight;
      const inChapter = state.book && state.file && state.file !== "~glossary";
      progress.style.width = inChapter && max > 0 ? Math.min(100, (window.scrollY / max) * 100) + "%" : "0";
      if (!inChapter) return;
      store.set("ebook.pos." + state.bookId, { file: state.file, y: Math.round(window.scrollY) });
      if (max > 0 && window.scrollY >= max - 80) {
        const read = new Set(store.get("ebook.read." + state.bookId, []));
        if (!read.has(state.file)) { read.add(state.file); store.set("ebook.read." + state.bookId, Array.from(read)); markRead(); }
      }
      let current = null;
      for (const h of $$("article h2", main)) { if (h.getBoundingClientRect().top <= 90) current = h.dataset.anchor; else break; }
      for (const a of $$(".toc-sec a", sidebar)) a.classList.toggle("on", a.dataset.anchor === current);
    });
  }, { passive: true });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeSearch(); hideTerm(); closeDrawer(); $("#settings").hidden = true; return; }
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "/" && state.book) { e.preventDefault(); openSearch(); return; }
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && state.book && state.file && $("#search").hidden) {
      const a = $(e.key === "ArrowLeft" ? ".chapter-nav .prev" : ".chapter-nav .next", main);
      if (a && a.getAttribute("href")) location.hash = a.getAttribute("href");
    }
  });

  // ---------------------------------------------------------------- 总调度
  async function route() {
    hideTerm();
    const r = parseRoute();
    if (!r.book) return renderShelf();
    try {
      if (state.bookId !== r.book) {
        main.replaceChildren(el("div", { class: "page" }, el("p", { class: "empty", text: "正在打开……" })));
        const book = await loadBook(r.book);
        state.bookId = r.book;
        state.book = book;
        state.chapters = book.parts.flatMap((p) => p.chapters || []).filter((c) => book.chapterText[c.file] != null);
        state.file = null;
        searchIndex = null;
        buildTermIndex(book);
        buildSidebar();
      }
    } catch (e) {
      state.bookId = null; state.book = null;
      setChrome(false, "");
      main.replaceChildren(el("div", { class: "shelf" }, el("div", { class: "empty" }, "这本书打不开：" + e.message + "。", el("a", { href: "#/", text: "回到书架" }))));
      return;
    }
    if (!r.file) return renderCover();
    if (r.file === "~glossary") return renderGlossary();
    if (state.file === r.file && $("article", main)) {   // 同一章内跳转，只滚动不重排
      if (state.pendingHit) { const hit = state.pendingHit; state.pendingHit = null; showHit($("article", main), hit); }
      else if (r.anchor) scrollToAnchor(r.anchor);
      else window.scrollTo(0, 0);
      return;
    }
    renderChapter(r.file, r.anchor);
  }

  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  applySettings();
  window.addEventListener("hashchange", route);
  route();
})();
