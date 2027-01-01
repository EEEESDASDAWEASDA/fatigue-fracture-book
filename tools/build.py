#!/usr/bin/env python3
"""电子书构建与自查。

做两件事：
1. 自查每本书：JSON 是否合法，章节、图片、交互页面是否存在，章节间链接和锚点是否对得上。
2. 生成阅读器要读的数据文件：library.js（书架）和每本书的 bundle.js（整本书的内容）。
   用 .js 而不是 .json，是为了直接双击 index.html 也能看（浏览器不允许本地网页用 fetch 读文件）。

用法：
    python3 tools/build.py                 构建并自查所有书
    python3 tools/build.py --include-drafts  连同以下划线开头的文件夹（如 _template）一起构建

以下划线开头的书文件夹默认不上书架，可以用来放草稿和模板。
"""
from __future__ import annotations

import datetime
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BOOKS = ROOT / "books"
ALLOWED_HTML = {"br", "sub", "sup"}
CALLOUTS = ("大白话", "小算例", "注意", "出处与可信度")

FENCE = re.compile(r"^(```|~~~).*?^\1[ \t]*$", re.S | re.M)
INLINE_CODE = re.compile(r"`[^`\n]*`")
MATH_BLOCK = re.compile(r"\$\$.*?\$\$", re.S)
MATH_INLINE = re.compile(r"\$(?:\\.|[^$\\\n])+?\$")
HEADING = re.compile(r"^(#{1,6})[ \t]+(.*?)[ \t]*$", re.M)
ANCHOR = re.compile(r"\{#([^}]*)\}\s*$")
IMAGE = re.compile(r"!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+\"[^\"]*\")?\s*\)")
LINK = re.compile(r"(?<!!)\[((?:[^\[\]]|\[[^\]]*\])*)\]\(\s*<?([^)\s>]+)>?(?:\s+\"[^\"]*\")?\s*\)")
INTERACTIVE = re.compile(r"^::interactive\{(.*)\}[ \t]*$", re.M)
ATTR = re.compile(r'(\w+)="([^"]*)"')
HTML_TAG = re.compile(r"</?([A-Za-z][A-Za-z0-9-]*)(?:\s[^<>]*)?/?>")
EXTERNAL_IN_HTML = re.compile(r"""(?:src|href)\s*=\s*["'](https?:)?//[^"']+["']|@import\s+url\(\s*["']?https?:""", re.I)


class Report:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.warnings: list[str] = []

    def error(self, where: str, msg: str) -> None:
        self.errors.append(f"[错误] {where}：{msg}")

    def warn(self, where: str, msg: str) -> None:
        self.warnings.append(f"[提醒] {where}：{msg}")


def strip_code_and_math(text: str) -> str:
    """去掉代码块、行内代码和公式，避免把里面的括号当成链接。保留换行，行号不变。"""

    def blank(m: re.Match) -> str:
        return re.sub(r"[^\n]", " ", m.group(0))

    for pattern in (FENCE, INLINE_CODE, MATH_BLOCK, MATH_INLINE):
        text = pattern.sub(blank, text)
    return text


def line_of(text: str, pos: int) -> int:
    return text.count("\n", 0, pos) + 1


def is_external(url: str) -> bool:
    return bool(re.match(r"^(?:[a-z][a-z0-9+.-]*:|//)", url, re.I))


def read_json(path: Path, rep: Report):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        rep.error(str(path.relative_to(ROOT)), "文件不存在")
    except json.JSONDecodeError as e:
        rep.error(str(path.relative_to(ROOT)), f"不是合法的 JSON（第 {e.lineno} 行第 {e.colno} 列：{e.msg}）")
    except UnicodeDecodeError:
        rep.error(str(path.relative_to(ROOT)), "不是 UTF-8 编码")
    return None


def scan_chapter(book_dir: Path, file: str, text: str, rep: Report) -> dict:
    """返回这一章的锚点、引用到的其他文件，顺便报告格式问题。"""
    where = f"{book_dir.name}/{file}"
    clean = strip_code_and_math(text)
    info = {"anchors": set(), "links": [], "chars": len(re.sub(r"\s", "", text))}

    h1 = 0
    for m in HEADING.finditer(clean):
        level, title = len(m.group(1)), m.group(2)
        h1 += level == 1
        a = ANCHOR.search(title)
        if a:
            name = a.group(1)
            if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", name):
                rep.error(where, f"第 {line_of(clean, m.start())} 行锚点 {{#{name}}} 只能用小写英文、数字和连字符")
            elif name in info["anchors"]:
                rep.error(where, f"第 {line_of(clean, m.start())} 行锚点 {{#{name}}} 在本章重复了")
            info["anchors"].add(name)
    if h1 != 1:
        rep.warn(where, f"应该恰好有一个一级标题，现在有 {h1} 个")
    if re.search(r"\\\(|\\\[", clean):
        rep.warn(where, "公式请用 $...$ 和 $$...$$，不要用 \\( \\) 和 \\[ \\]")
    for m in HTML_TAG.finditer(clean):
        if m.group(1).lower() not in ALLOWED_HTML:
            rep.warn(where, f"第 {line_of(clean, m.start())} 行有 HTML 标签 <{m.group(1)}>，约定里只允许 br、sub、sup")
    for m in re.finditer(r"^>\s*\*\*([^*]+)\*\*", clean, re.M):
        if m.group(1).strip() not in CALLOUTS:
            rep.warn(where, f"第 {line_of(clean, m.start())} 行提示框标签“{m.group(1).strip()}”不在约定的四种里")

    base = (book_dir / file).parent
    for m in IMAGE.finditer(clean):
        url = m.group(2)
        if is_external(url):
            rep.warn(where, f"第 {line_of(clean, m.start())} 行图片用了外部网址 {url}，建议存到 figures/")
            continue
        if not (base / url.split("#")[0].split("?")[0]).resolve().is_file():
            rep.error(where, f"第 {line_of(clean, m.start())} 行图片不存在：{url}")
        if not m.group(1).strip():
            rep.warn(where, f"第 {line_of(clean, m.start())} 行图片没有图题")
    for m in INTERACTIVE.finditer(clean):
        attrs = dict(ATTR.findall(m.group(1)))
        target = attrs.get("file", "")
        path = (base / target).resolve()
        if not target or not path.is_file():
            rep.error(where, f"第 {line_of(clean, m.start())} 行交互页面不存在：{target or '（没写 file）'}")
        else:
            if EXTERNAL_IN_HTML.search(path.read_text(encoding="utf-8", errors="replace")):
                rep.warn(where, f"交互页面 {target} 引用了外部网址上的资源，离线或网络受限时会打不开")
    for m in LINK.finditer(IMAGE.sub(lambda x: " " * len(x.group(0)), clean)):
        url = m.group(2)
        if is_external(url):
            continue
        info["links"].append((url, line_of(clean, m.start())))
    return info


def check_links(book_dir: Path, chapters: dict[str, dict], rep: Report) -> None:
    for file, info in chapters.items():
        where = f"{book_dir.name}/{file}"
        base = (book_dir / file).parent
        for url, line in info["links"]:
            path_part, _, anchor = url.partition("#")
            if not path_part:
                if anchor and anchor not in info["anchors"]:
                    rep.error(where, f"第 {line} 行链接的锚点 #{anchor} 在本章不存在")
                continue
            target = (base / path_part).resolve()
            try:
                rel = target.relative_to(book_dir.resolve()).as_posix()
            except ValueError:
                rep.error(where, f"第 {line} 行链接指到了这本书的文件夹外面：{url}")
                continue
            if rel.endswith(".md"):
                if rel not in chapters:
                    rep.error(where, f"第 {line} 行链接的章节不在 book.json 里或不存在：{url}")
                elif anchor and anchor not in chapters[rel]["anchors"]:
                    rep.error(where, f"第 {line} 行链接的锚点 #{anchor} 在 {rel} 里不存在")
            elif not target.is_file():
                rep.error(where, f"第 {line} 行链接的文件不存在：{url}")


def build_book(book_dir: Path, rep: Report) -> dict | None:
    name = book_dir.name
    book = read_json(book_dir / "book.json", rep)
    if not isinstance(book, dict):
        return None
    for key in ("id", "title", "parts"):
        if not book.get(key):
            rep.error(f"{name}/book.json", f"缺少 {key}")
    if book.get("id") != name:
        rep.error(f"{name}/book.json", f"id 应该和文件夹名一致（文件夹是 {name}，id 是 {book.get('id')}）")
    if not isinstance(book.get("parts"), list):
        return None

    texts: dict[str, str] = {}
    scanned: dict[str, dict] = {}
    for part in book["parts"]:
        for ch in part.get("chapters", []):
            file = ch.get("file", "")
            if not ch.get("title"):
                rep.error(f"{name}/book.json", f"章节 {file} 缺少 title")
            path = book_dir / file
            if not file or not path.is_file():
                rep.error(f"{name}/book.json", f"章节文件不存在：{file}")
                continue
            if file in texts:
                rep.error(f"{name}/book.json", f"章节重复列出：{file}")
                continue
            try:
                texts[file] = path.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                rep.error(f"{name}/{file}", "不是 UTF-8 编码")
                continue
            scanned[file] = scan_chapter(book_dir, file, texts[file], rep)
    listed = set(texts)
    for path in sorted((book_dir / "chapters").glob("*.md")) if (book_dir / "chapters").is_dir() else []:
        rel = path.relative_to(book_dir).as_posix()
        if rel not in listed:
            rep.warn(f"{name}/{rel}", "这个章节文件没有列进 book.json，读者看不到")
    check_links(book_dir, scanned, rep)

    glossary = []
    if (book_dir / "glossary.json").is_file():
        raw = read_json(book_dir / "glossary.json", rep)
        if isinstance(raw, list):
            seen = set()
            for i, item in enumerate(raw):
                where = f"{name}/glossary.json 第 {i + 1} 条"
                if not isinstance(item, dict) or not item.get("term") or not item.get("short"):
                    rep.error(where, "每条至少要有 term 和 short")
                    continue
                if item["term"] in seen:
                    rep.error(where, f"术语重复：{item['term']}")
                seen.add(item["term"])
                if len(item["short"]) > 80:
                    rep.warn(where, f"“{item['term']}”的 short 有 {len(item['short'])} 个字，约定不超过 80")
                target = item.get("chapter")
                if target:
                    file, _, anchor = target.partition("#")
                    if file not in scanned:
                        rep.error(where, f"“{item['term']}”指向的章节不存在：{target}")
                    elif anchor and anchor not in scanned[file]["anchors"]:
                        rep.error(where, f"“{item['term']}”指向的锚点不存在：{target}")
                glossary.append(item)
        elif raw is not None:
            rep.error(f"{name}/glossary.json", "最外层应该是一个列表")
    else:
        rep.warn(name, "没有 glossary.json，正文里的术语不会有点击解释")

    built = datetime.datetime.now().strftime("%Y%m%d%H%M%S")
    bundle = dict(book, glossary=glossary, chapterText=texts, builtAt=built)
    payload = json.dumps(bundle, ensure_ascii=False, separators=(",", ":")).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    (book_dir / "bundle.js").write_text(
        "/* 自动生成，不要手改。改内容后重新运行 tools/build.py */\n"
        "window.__EBOOK_BUNDLES__=window.__EBOOK_BUNDLES__||{};\n"
        f"window.__EBOOK_BUNDLES__[{json.dumps(name)}]={payload};\n", encoding="utf-8")
    chars = sum(s["chars"] for s in scanned.values())
    print(f"  {name}：{len(texts)} 章，约 {chars} 字，{len(glossary)} 条术语")
    return {"id": name, "title": book.get("title", name), "subtitle": book.get("subtitle", ""),
            "description": book.get("description", ""), "authors": book.get("authors", ""),
            "updated": book.get("updated", ""), "chapterCount": len(texts), "charCount": chars,
            "draft": name.startswith("_"), "builtAt": built}


def main() -> int:
    include_drafts = "--include-drafts" in sys.argv
    rep = Report()
    shelf = []
    print("构建电子书：")
    for book_dir in sorted(p for p in BOOKS.iterdir() if p.is_dir()) if BOOKS.is_dir() else []:
        if book_dir.name.startswith(".") or (book_dir.name.startswith("_") and not include_drafts):
            continue
        if not (book_dir / "book.json").is_file():
            rep.warn(book_dir.name, "文件夹里没有 book.json，已跳过")
            continue
        entry = build_book(book_dir, rep)
        if entry:
            shelf.append(entry)
    shelf.sort(key=lambda b: (b["draft"], b["title"]))
    library = {"books": shelf, "builtAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M")}
    (ROOT / "library.js").write_text(
        "/* 自动生成，不要手改。改内容后重新运行 tools/build.py */\n"
        f"window.__EBOOK_LIBRARY__={json.dumps(library, ensure_ascii=False, separators=(',', ':'))};\n", encoding="utf-8")
    print(f"书架上共 {len(shelf)} 本。")
    for line in rep.warnings + rep.errors:
        print(line)
    print(f"自查结果：{len(rep.errors)} 个错误，{len(rep.warnings)} 个提醒。")
    return 1 if rep.errors else 0


if __name__ == "__main__":
    sys.exit(main())
