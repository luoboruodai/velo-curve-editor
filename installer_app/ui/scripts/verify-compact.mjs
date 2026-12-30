#!/usr/bin/env node
/**
 * verify-compact.mjs — Velo Installer v2 紧凑非仪表盘组件离线契约回归测试 (I2 席)
 *
 * 运行方式（在 installer_app/ui 下）：
 *   node scripts/verify-compact.mjs
 *
 * 特点：
 * - 只读 src/ 与配置，不修改任何 src/ 文件、不跑 vite build、不 git 操作。
 * - esbuild 全程内存打包 (write: false, CJS, @ -> src) + new Function 内存求值，0 临时文件落盘。
 * - 使用 react-dom/server renderToStaticMarkup 做离线 SSR 契约断言，配合轻量 HTML 树解析器。
 * - SSR 无浏览器 DOM：globalThis.ResizeObserver / MutationObserver 提供轻量空实现 polyfill，
 *   并在报告中如实声明（SSR 下 useEffect/useLayoutEffect 不执行）。
 * - 展开态验证：除默认收起态 SSR 外，另在内存 bundle 的 react useState 包装层按调用组件名定向覆盖
 *   useState 返回值（仍调用真实 useState 保持 hook 顺序），渲染“展开后”SSR 树以验证原地展开内容；
 *   这属于受控状态 SSR，不是浏览器真实点击事件，报告中如实标注。
 * - 规则失败时 process.exitCode = 1；全部通过时为 0。
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, "..");
const SRC_DIR = path.join(PROJECT_ROOT, "src");
const VIEWS2_DIR = path.join(SRC_DIR, "views2");

const req = createRequire(path.join(PROJECT_ROOT, "package.json"));
const esbuild = req("esbuild");
const ts = req("typescript");
const React = req("react");
const { renderToStaticMarkup } = req("react-dom/server");

const HAN_RE = /[\u3400-\u9fff]/;
const VOID_TAGS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "param", "source", "track", "wbr",
]);

/* -------------------------------------------------------------------------- */
/* 结果收集与断言工具                                                          */
/* -------------------------------------------------------------------------- */

const results = []; // { id, group, name, pass, details: string[] }
const notes = [];   // 口径说明 / 豁免项（不计入通过/失败数）

function record(group, id, name, pass, details = []) {
  results.push({
    id,
    group,
    name,
    pass: Boolean(pass),
    details: Array.isArray(details) ? details.filter(Boolean) : [String(details)],
  });
}

function recordSafe(group, id, name, fnOrResult) {
  try {
    const out = typeof fnOrResult === "function" ? fnOrResult() : fnOrResult;
    if (out && typeof out === "object" && "pass" in out) {
      record(group, id, name, out.pass, out.details ?? []);
    } else {
      record(group, id, name, Boolean(out));
    }
  } catch (err) {
    record(group, id, name, false, [
      `检查执行抛出异常: ${err && err.stack ? String(err.stack).split("\n").slice(0, 3).join(" | ") : String(err)}`,
    ]);
  }
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) {
    if (text[i] === "\n") line += 1;
  }
  return line;
}

function shortSnippet(str, max = 240) {
  const s = String(str).replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function uniq(arr) {
  return Array.from(new Set(arr));
}

/* -------------------------------------------------------------------------- */
/* 轻量 HTML 解析器（把 renderToStaticMarkup 字符串解析为可查询树）             */
/* -------------------------------------------------------------------------- */

function decodeEntities(s) {
  return String(s)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function parseHtml(html) {
  const root = { type: "element", tag: "#root", attrs: {}, children: [], parent: null };
  const stack = [root];
  const tokenRe =
    /<!--[\s\S]*?-->|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)(\/?)>/g;
  let lastIndex = 0;
  let m;

  const pushText = (raw, start, end) => {
    if (!raw) return;
    stack[stack.length - 1].children.push({
      type: "text",
      value: decodeEntities(raw),
      raw,
      start,
      end,
      parent: stack[stack.length - 1],
    });
  };

  while ((m = tokenRe.exec(html)) !== null) {
    if (m.index > lastIndex) pushText(html.slice(lastIndex, m.index), lastIndex, m.index);
    lastIndex = tokenRe.lastIndex;

    const full = m[0];
    if (full.startsWith("<!--")) continue;

    if (m[1]) {
      const closeTag = m[1].toLowerCase();
      for (let i = stack.length - 1; i >= 1; i -= 1) {
        if (stack[i].tag.toLowerCase() === closeTag) {
          stack[i].end = tokenRe.lastIndex;
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const tag = m[2];
    const attrRaw = m[3] || "";
    const selfClosing = m[4] === "/";
    const attrs = {};
    const attrRe = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let am;
    while ((am = attrRe.exec(attrRaw)) !== null) {
      const key = am[1];
      const val = am[2] ?? am[3] ?? am[4] ?? "";
      attrs[key] = decodeEntities(val);
    }

    const node = {
      type: "element",
      tag,
      attrs,
      children: [],
      parent: stack[stack.length - 1],
      start: m.index,
      end: tokenRe.lastIndex,
    };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing && !VOID_TAGS.has(tag.toLowerCase())) {
      stack.push(node);
    }
  }
  if (lastIndex < html.length) pushText(html.slice(lastIndex), lastIndex, html.length);
  return root;
}

function walkElements(node, fn) {
  if (node.type !== "element") return;
  if (node.tag !== "#root") fn(node);
  for (const child of node.children) walkElements(child, fn);
}

function findAll(root, pred) {
  const out = [];
  walkElements(root, (el) => {
    if (pred(el)) out.push(el);
  });
  return out;
}

function textContent(node) {
  if (!node) return "";
  if (node.type === "text") return node.value;
  return node.children.map(textContent).join("");
}

function ownText(node) {
  if (!node || node.type !== "element") return "";
  return node.children
    .filter((c) => c.type === "text")
    .map((c) => c.value)
    .join("");
}

function outerHtml(node, html) {
  if (!node || node.start == null || node.end == null) return "";
  return html.slice(node.start, node.end);
}

function classTokens(el) {
  return (el.attrs.class || "").split(/\s+/).filter(Boolean);
}

function hasClass(el, cls) {
  return classTokens(el).includes(cls);
}

function isButton(el) {
  return el.tag.toLowerCase() === "button";
}

function isDisabled(el) {
  return "disabled" in el.attrs || el.attrs["aria-disabled"] === "true";
}

function isInsideTag(node, tags) {
  const set = new Set(tags.map((t) => t.toLowerCase()));
  let cur = node.parent;
  while (cur && cur.tag !== "#root") {
    if (set.has(cur.tag.toLowerCase())) return true;
    cur = cur.parent;
  }
  return false;
}

function hasTabularNumsNear(el, maxDepth = 2) {
  let cur = el;
  for (let d = 0; cur && cur.tag !== "#root" && d <= maxDepth; d += 1) {
    if (hasClass(cur, "tabular-nums")) return cur;
    cur = cur.parent;
  }
  return null;
}

function findAncestor(el, pred) {
  let cur = el.parent;
  while (cur && cur.tag !== "#root") {
    if (pred(cur)) return cur;
    cur = cur.parent;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* esbuild 内存打包 + react useState 受控覆盖加载                               */
/* -------------------------------------------------------------------------- */

let hookOverrides = null; // Array<{ owner, initMatch, occurrence, value }>
let hookCounters = new Map();

const hookReact = new Proxy(React, {
  get(target, prop) {
    if (prop === "useState") {
      return (init) => {
        const frames = (new Error().stack || "").split("\n").slice(1);
        let owner = "unknown";
        for (const f of frames) {
          const m = f.trim().match(/^at ([A-Za-z_$][A-Za-z0-9_$]*) \(/);
          if (m && m[1] !== "useState") {
            owner = m[1];
            break;
          }
        }
        // 始终调用真实 useState 以保持 React hooks 链表顺序完整
        const tuple = target.useState(init);
        if (hookOverrides) {
          const key = `${owner}::${typeof init}`;
          const n = hookCounters.get(key) || 0;
          hookCounters.set(key, n + 1);
          const rule = hookOverrides.find(
            (r) =>
              r.owner === owner &&
              (r.occurrence ?? 0) === n &&
              (r.initMatch ? r.initMatch(init) : true),
          );
          if (rule) return [rule.value, tuple[1]];
        }
        return tuple;
      };
    }
    return Reflect.get(target, prop, target);
  },
});

function bundleRequire(id) {
  if (id === "react") return hookReact;
  return req(id);
}

function ssr(el, overrides = null) {
  hookOverrides = overrides;
  hookCounters = new Map();
  try {
    const html = renderToStaticMarkup(el);
    return { html, tree: parseHtml(html) };
  } finally {
    hookOverrides = null;
    hookCounters = new Map();
  }
}

/* -------------------------------------------------------------------------- */
/* 主流程                                                                      */
/* -------------------------------------------------------------------------- */

async function main() {
  const startedAt = Date.now();

  // 1. 轻量浏览器 Observer polyfill（仅内存全局，退出前恢复）
  const hadResizeObserver = Object.prototype.hasOwnProperty.call(globalThis, "ResizeObserver");
  const hadMutationObserver = Object.prototype.hasOwnProperty.call(globalThis, "MutationObserver");
  const savedRO = globalThis.ResizeObserver;
  const savedMO = globalThis.MutationObserver;

  class LightweightResizeObserver {
    constructor(callback) { this.callback = callback; }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  class LightweightMutationObserver {
    constructor(callback) { this.callback = callback; }
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  if (!hadResizeObserver) globalThis.ResizeObserver = LightweightResizeObserver;
  if (!hadMutationObserver) globalThis.MutationObserver = LightweightMutationObserver;

  console.log("=== Velo Installer v2 紧凑非仪表盘组件离线契约验证 (I2 席) ===");
  console.log(`工作目录: ${PROJECT_ROOT}`);
  console.log(`运行环境: Node ${process.version} | React ${req("react/package.json").version} | esbuild ${esbuild.version} | react-dom/server renderToStaticMarkup`);
  console.log(
    `Polyfill 环境声明: 纯 Node SSR（无 window/document），ResizeObserver polyfill=${!hadResizeObserver ? "本脚本注入轻量空实现" : "原生已存在"}，` +
      `MutationObserver polyfill=${!hadMutationObserver ? "本脚本注入轻量空实现" : "原生已存在"}。` +
      "SSR 下 useEffect / useLayoutEffect 不执行（SegmentedControl 在 typeof window === 'undefined' 时走 useEffect 分支）。",
  );
  console.log(
    "加载与清理说明: esbuild write:false 内存打包 + new Function 内存执行，全程 0 临时文件写入磁盘；脚本结束恢复全局 polyfill。",
  );
  console.log(
    "展开态测试口径: 默认收起态直接 renderToStaticMarkup；“展开后”通过内存 bundle 的 useState 定向首参覆盖渲染对应状态树验证（受控状态 SSR，非真实 DOM 点击事件）。",
  );

  try {
    // 2. esbuild 内存打包
    const buildStart = Date.now();
    const buildResult = await esbuild.build({
      stdin: {
        contents: [
          `export { CompactHeader } from "./src/views2/CompactHeader.tsx";`,
          `export { HostStrip } from "./src/views2/HostStrip.tsx";`,
          `export { CompactTaskView } from "./src/views2/CompactTaskView.tsx";`,
          `export { ProgressiveOptions } from "./src/views2/ProgressiveOptions.tsx";`,
          `export { HOSTS } from "./src/hosts.ts";`,
          `export { describeSimError } from "./src/simulation.ts";`,
          `export { buttonStyles } from "./src/components/base/buttons/button.tsx";`,
        ].join("\n"),
        resolveDir: PROJECT_ROOT,
        loader: "ts",
      },
      bundle: true,
      write: false,
      format: "cjs",
      platform: "node",
      jsx: "automatic",
      external: ["react", "react-dom", "react/*", "react-dom/*"],
      loader: { ".css": "empty", ".png": "dataurl", ".jpg": "dataurl", ".svg": "dataurl" },
      logLevel: "silent",
    });

    const bundleCode = buildResult.outputFiles[0].text;
    const mod = { exports: {} };
    new Function("module", "exports", "require", "__dirname", "__filename", bundleCode)(
      mod,
      mod.exports,
      bundleRequire,
      PROJECT_ROOT,
      path.join(PROJECT_ROOT, "<in-memory-compact-bundle.cjs>"),
    );
    const exp = mod.exports;
    const { CompactHeader, HostStrip, CompactTaskView, ProgressiveOptions, HOSTS, describeSimError, buttonStyles } = exp;

    const primaryBgToken = String(buttonStyles?.variant?.primary || "")
      .split(/\s+/)
      .find((c) => c.startsWith("bg-") && !c.includes(":"));
    if (!primaryBgToken) throw new Error("无法从 BoardUI buttonStyles.variant.primary 解析主按钮背景类名");
    const isPrimaryButton = (el) => isButton(el) && hasClass(el, primaryBgToken);

    console.log(
      `内存打包完成: ${Date.now() - buildStart}ms, bundle ${(bundleCode.length / 1024).toFixed(0)} KB; ` +
        `BoardUI primary 识别类: "${primaryBgToken}" (来自 buttonStyles.variant.primary)\n`,
    );

    /* ---------------------------------------------------------------------- */
    /* A. 源码文本规则（fs 读 src/views2/*.tsx）                                */
    /* ---------------------------------------------------------------------- */

    const expectedFiles = [
      "CompactHeader.tsx",
      "HostStrip.tsx",
      "CompactTaskView.tsx",
      "ProgressiveOptions.tsx",
    ];
    const actualViewFiles = fs
      .readdirSync(VIEWS2_DIR)
      .filter((f) => f.endsWith(".tsx"))
      .sort();
    const allSourceFiles = uniq([...expectedFiles, ...actualViewFiles]);

    const sourceTexts = new Map();
    for (const file of allSourceFiles) {
      const full = path.join(VIEWS2_DIR, file);
      if (fs.existsSync(full)) {
        sourceTexts.set(file, fs.readFileSync(full, "utf8"));
      } else {
        sourceTexts.set(file, null);
      }
    }

    recordSafe("A. 源码文本规则", "S0", "views2 预期 4 个组件文件均存在且非空", () => {
      const missing = expectedFiles.filter((f) => {
        const t = sourceTexts.get(f);
        return t === null || t.trim().length === 0;
      });
      return {
        pass: missing.length === 0,
        details: missing.length
          ? [`缺失或为空: ${missing.join(", ")}`]
          : [`已读取: ${allSourceFiles.filter((f) => sourceTexts.get(f) !== null).join(", ")}`],
      };
    });

    // 半格间距类（破坏 4/8pt 整数网格的 .5 间距/尺寸工具类，含负值）
    const halfStepRe =
      /(?<![\w-])-?(?:m[trblxyse]?|p[trblxyse]?|space-[xy]|gap-[xy]?|size|w|h|min-w|min-h|max-w|max-h|inset-[xy]?|top|right|bottom|left)-\d+\.5(?![\w.])/g;
    // 任意像素值类（如 w-[236px]、px-[10px]、left-[23px] 等 -[...Npx...]）
    const arbitraryPxRe = /(?<![\w])-?[a-zA-Z][\w:-]*-\[[^\]]*\d+(?:\.\d+)?px[^\]]*\]/g;

    // 彩色左边框 / 左边条模式
    const leftArbitraryRe = /(?<![\w-])border-[ls]-\[[^\]]*\]/g; // border-l-[23px] / border-l-[3px] / border-s-[...]
    const leftThickRe = /(?<![\w-])border-[ls]-(?:2|4|8)(?![\w-])/g; // border-l-2 / border-l-4 / border-l-8
    const leftColorDirectRe =
      /(?<![\w-])border-[ls]-(?:accent(?:-\d+)?|status-[\w-]+|blue|rose|red|green|lime|yellow|amber|emerald|orange|indigo|violet|purple|pink|cyan|sky|teal)(?:-\d+)?(?![\w-])/g;

    for (const file of allSourceFiles) {
      const text = sourceTexts.get(file);
      const label = `views2/${file}`;

      recordSafe("A. 源码文本规则", `S1a:${file}`, `[无半格间距] ${label} 不含 .5 半格间距/尺寸类`, () => {
        if (text === null) return { pass: false, details: ["文件不存在"] };
        const hits = [];
        for (const m of text.matchAll(halfStepRe)) {
          hits.push(`${label}:${lineNumberAt(text, m.index)} → "${m[0]}"`);
        }
        return {
          pass: hits.length === 0,
          details: hits.length ? hits : [`扫描 ${text.split("\n").length} 行，0 处 .5 半格间距类（p-3.5/mt-2.5/px-3.5/py-2.5/space-y-2.5 等均匹配此规则）`],
        };
      });

      recordSafe("A. 源码文本规则", `S1b:${file}`, `[无任意px值] ${label} 不含 -[Npx] 任意像素类`, () => {
        if (text === null) return { pass: false, details: ["文件不存在"] };
        const hits = [];
        for (const m of text.matchAll(arbitraryPxRe)) {
          hits.push(`${label}:${lineNumberAt(text, m.index)} → "${m[0]}"`);
        }
        return {
          pass: hits.length === 0,
          details: hits.length ? hits : ["0 处任意像素值类（如 w-[236px]）"],
        };
      });

      recordSafe("A. 源码文本规则", `S2a:${file}`, `[无彩色左边条] ${label} 无彩色左边框/左边条/border-l-[...]`, () => {
        if (text === null) return { pass: false, details: ["文件不存在"] };
        const hits = [];
        for (const m of text.matchAll(leftArbitraryRe)) {
          hits.push(`${label}:${lineNumberAt(text, m.index)} → 任意宽度左边框 "${m[0]}"`);
        }
        for (const m of text.matchAll(leftColorDirectRe)) {
          hits.push(`${label}:${lineNumberAt(text, m.index)} → 彩色左边框类 "${m[0]}"`);
        }
        // border-l-2 / border-l-4 等需结合彩色上下文判断（同 class 字符串或相邻行含颜色 token）
        const lines = text.split("\n");
        for (const m of text.matchAll(leftThickRe)) {
          const lineNo = lineNumberAt(text, m.index);
          const context = lines.slice(Math.max(0, lineNo - 4), Math.min(lines.length, lineNo + 5)).join(" ");
          const colorNear =
            /(?:border|text|bg)-(?:status-|accent|rose|red|blue|green|lime|yellow|amber|emerald|orange|indigo|violet|purple|pink|cyan|sky|teal|error)[\w-]*/.test(
              context,
            );
          if (colorNear) {
            hits.push(`${label}:${lineNo} → "${m[0]}" 与颜色类同处上下文`);
          } else {
            notes.push(`[S2a 提示] ${label}:${lineNo} 出现 "${m[0]}"（未在同段上下文匹配到彩色 token，未判为彩色左边框，供人工知悉）`);
          }
        }
        // 左侧 bg-accent 色条：bg-accent 与 left-0 / inset-y-0 / 窄宽度条同处一个类字符串
        const classStrings = text.match(/["'`][^"'`]*bg-accent[^"'`]*["'`]/g) || [];
        for (const cs of classStrings) {
          if (/(?:^|\s)(?:left-0|inset-y-0|start-0)(?:\s|$)/.test(cs) || /(?:^|\s)w-(?:0\.5|1|1\.5|2)(?:\s|$)/.test(cs)) {
            const idx = text.indexOf(cs);
            hits.push(`${label}:${lineNumberAt(text, idx)} → 疑似左侧 bg-accent 色条: ${shortSnippet(cs, 140)}`);
          }
        }
        return {
          pass: hits.length === 0,
          details: hits.length ? uniq(hits) : ["0 处彩色左边框、左边条或 bg-accent 左侧色条"],
        };
      });

      recordSafe("A. 源码文本规则", `S2b:${file}`, `[无24px大圆角] ${label} 不含 rounded-3xl`, () => {
        if (text === null) return { pass: false, details: ["文件不存在"] };
        const hits = [];
        const re = /(?<![\w-])rounded-3xl(?![\w-])/g;
        for (const m of text.matchAll(re)) {
          hits.push(`${label}:${lineNumberAt(text, m.index)} → "${m[0]}"`);
        }
        return {
          pass: hits.length === 0,
          details: hits.length ? hits : ["0 处 rounded-3xl"],
        };
      });

      recordSafe("A. 源码文本规则", `S3:${file}`, `[不嵌套弹窗] ${label} 无 Modal import / <Modal 使用`, () => {
        if (text === null) return { pass: false, details: ["文件不存在"] };
        const hits = [];
        const importModalRe = /^[^\n]*\bimport\b[^\n]*(?:\bModal\w*\b|from\s*["'][^"']*modal[^"']*["'])[^\n]*$/gim;
        const dynamicImportRe = /\bimport\(\s*["'][^"']*modal[^"']*["']\s*\)/gi;
        const jsxModalRe = /<(?:[A-Z][A-Za-z0-9]*\.)?Modal\b|<[A-Z][A-Za-z0-9]*Modal\b/g;
        for (const re of [importModalRe, dynamicImportRe, jsxModalRe]) {
          for (const m of text.matchAll(re)) {
            hits.push(`${label}:${lineNumberAt(text, m.index)} → "${shortSnippet(m[0], 120)}"`);
          }
        }
        // 交叉验证 AST（避免正则漏掉多行 import）
        const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
        const visit = (node) => {
          if (ts.isImportDeclaration(node)) {
            const spec = node.moduleSpecifier.text;
            const clause = node.importClause ? node.importClause.getText(sf) : "";
            if (/modal/i.test(spec) || /\bModal\w*\b/.test(clause)) {
              const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf));
              hits.push(`${label}:${lc.line + 1} → AST ImportDeclaration "${shortSnippet(node.getText(sf), 120)}"`);
            }
          }
          if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
            const tagName = node.tagName.getText(sf);
            if (/(^|\.)Modal$|Modal$/.test(tagName)) {
              const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf));
              hits.push(`${label}:${lc.line + 1} → AST JSX <${tagName}>`);
            }
          }
          ts.forEachChild(node, visit);
        };
        visit(sf);
        const uniqueHits = uniq(hits);
        return {
          pass: uniqueHits.length === 0,
          details: uniqueHits.length ? uniqueHits : ["源码正则 + TS AST 双重检查：0 处 Modal 导入或 JSX 使用"],
        };
      });
    }

    /* ---------------------------------------------------------------------- */
    /* 构造测试数据（使用项目真实 HOSTS 与 describeSimError）                    */
    /* ---------------------------------------------------------------------- */

    const noop = () => {};
    const byId = Object.fromEntries(HOSTS.map((h) => [h.id, h]));
    const ae = byId.afterEffects || HOSTS.find((h) => h.stage === "supported") || HOSTS[0];
    const td = byId.touchdesigner || HOSTS.find((h) => h.stage === "inProgress");
    const cavalry = byId.cavalry || HOSTS.find((h) => h.stage === "planned");
    const blender = byId.blender;
    const c4d = byId.cinema4d;

    const sampleBackups = [
      { id: "bk-1", path: "/tmp/velo-backups/velo-1.2.0-20251201", sourceVersion: "1.2.0", createdAt: "2025-12-01T10:20:30.000Z" },
      { id: "bk-2", path: "/tmp/velo-backups/velo-1.1.0-20251120", sourceVersion: "1.1.0", createdAt: "2025-11-20T08:15:00.000Z" },
    ];

    const baseOptions = {
      backupBeforeInstall: true,
      allowUnsignedCep: false,
      csxsVersion: "11",
    };

    function makeTaskProps(overrides = {}) {
      const lang = overrides.lang ?? "zh";
      const host = overrides.host ?? ae;
      return {
        lang,
        host,
        os: "macos",
        installed: null,
        stage: "idle",
        percent: 0,
        statusMessage: lang === "zh" ? "离线包已校验，可安装" : "Offline package verified",
        error: null,
        blocker: null,
        isLive: false,
        options: { ...baseOptions },
        onOptionsChange: noop,
        pathText: host.defaultPaths.macos,
        onPathChange: noop,
        onInstall: noop,
        onRestore: noop,
        onOpenGuide: noop,
        backups: sampleBackups,
        payloadOk: true,
        onRevealInFinder: noop,
        ...overrides,
      };
    }

    function makeHeaderProps(overrides = {}) {
      return {
        lang: "zh",
        iconUrl: "velo-icon.png",
        dark: false,
        reducedMotion: false,
        liveSupported: true,
        live: false,
        onToggleDark: noop,
        onToggleLang: noop,
        onToggleMotion: noop,
        onToggleLive: noop,
        onOpenAbout: noop,
        onOpenGuide: noop,
        ...overrides,
      };
    }

    // 11 个场景 × 2 语言 = 22 组 CompactTaskView SSR（要求至少 6 种组合，已超额覆盖）
    const scenarioDefs = [
      {
        key: "ae-idle-old",
        title: "AE 已装旧版 idle (installed=1.2.0, stage=idle)",
        overrides: (lang) => ({ host: ae, installed: "1.2.0", stage: "idle", percent: 0 }),
        kind: "supported",
      },
      {
        key: "ae-busy",
        title: "AE 安装中 busy (stage=installing, percent=42.4)",
        overrides: () => ({ host: ae, installed: "1.2.0", stage: "installing", percent: 42.4 }),
        kind: "busy",
      },
      {
        key: "ae-busy-reduced-motion",
        title: "AE 安装中 busy + reducedMotion 静态百分比分支",
        overrides: () => ({ host: ae, installed: "1.2.0", stage: "installing", percent: 67.8 }),
        kind: "busy-reduced",
        stateOverrides: [{ owner: "useReducedMotion", initMatch: () => true, occurrence: 0, value: true }],
      },
      {
        key: "ae-success",
        title: "AE 成功 (stage=success, installed=1.4.0)",
        overrides: (lang) => ({
          host: ae,
          installed: "1.4.0",
          stage: "success",
          percent: 100,
          statusMessage: lang === "zh" ? "安装完成" : "Installation complete",
        }),
        kind: "supported",
      },
      {
        key: "ae-error-write",
        title: "AE 失败带 error (write, stage=error, replaced=false)",
        overrides: (lang) => ({
          host: ae,
          installed: "1.2.0",
          stage: "error",
          percent: 55,
          statusMessage: lang === "zh" ? "写入失败，已自动回滚" : "Write failed and rolled back",
          error: describeSimError("write", lang, false),
        }),
        kind: "failure",
      },
      {
        key: "td-inProgress",
        title: "TouchDesigner 未适配 (stage=inProgress)",
        overrides: (lang) => ({
          host: td,
          installed: null,
          stage: "idle",
          statusMessage: lang === "zh" ? "" : "",
        }),
        kind: "unsupported",
      },
      {
        key: "cavalry-planned",
        title: "Cavalry planned (stage=planned)",
        overrides: () => ({ host: cavalry, installed: null, stage: "idle" }),
        kind: "unsupported",
      },
      {
        key: "ae-error-permission-blocker",
        title: "AE permission 错误 + blocker=permission (附加组合)",
        overrides: (lang) => ({
          host: ae,
          installed: "1.2.0",
          stage: "error",
          blocker: "permission",
          statusMessage: lang === "zh" ? "目标目录无写入权限" : "Target folder is not writable",
          error: describeSimError("permission", lang, false),
        }),
        kind: "failure",
      },
      {
        key: "ae-partial-debugPref",
        title: "AE 部分失败 debugPref (stage=success, error.replaced=true, 附加组合)",
        overrides: (lang) => ({
          host: ae,
          installed: "1.4.0",
          stage: "success",
          error: describeSimError("debugPref", lang, true),
          statusMessage: lang === "zh" ? "面板已更新，调试偏好未开启" : "Panel updated; debug preference off",
        }),
        kind: "failure",
      },
      blender && {
        key: "blender-planned",
        title: "Blender planned 未适配 (附加宿主组合)",
        overrides: () => ({ host: blender, installed: null, stage: "idle" }),
        kind: "unsupported",
      },
      c4d && {
        key: "c4d-planned",
        title: "Cinema 4D planned 未适配 (附加宿主组合)",
        overrides: () => ({ host: c4d, installed: null, stage: "idle" }),
        kind: "unsupported",
      },
    ].filter(Boolean);

    // 缓存默认渲染结果供多项断言复用
    const renderedScenarios = [];

    recordSafe("B. 渲染冒烟与数据", "R0", "真实数据 HOSTS / describeSimError 可用且 5 宿主阶段符合预期", () => {
      const stages = Object.fromEntries(HOSTS.map((h) => [h.id, h.stage]));
      const ok =
        HOSTS.length >= 5 &&
        stages.afterEffects === "supported" &&
        stages.touchdesigner === "inProgress" &&
        stages.cavalry === "planned" &&
        typeof describeSimError("write", "zh", false).raw === "string";
      return {
        pass: ok,
        details: [`HOSTS 阶段分布: ${JSON.stringify(stages)}`],
      };
    });

    for (const def of scenarioDefs) {
      for (const lang of ["zh", "en"]) {
        const caseId = `${def.key}/${lang}`;
        const props = makeTaskProps({ lang, ...def.overrides(lang) });
        try {
          const { html, tree } = ssr(React.createElement(CompactTaskView, props), def.stateOverrides || null);
          renderedScenarios.push({ def, lang, caseId, props, html, tree });
        } catch (err) {
          record("B. 渲染冒烟与数据", `render:${caseId}`, `CompactTaskView SSR 渲染 (${caseId})`, false, [
            String(err && err.stack ? err.stack.split("\n").slice(0, 4).join(" | ") : err),
          ]);
        }
      }
    }

    recordSafe("B. 渲染冒烟与数据", "R1", `CompactTaskView 全部 ${scenarioDefs.length * 2} 组 SSR 渲染成功且非空`, () => {
      const expected = scenarioDefs.length * 2;
      return {
        pass: renderedScenarios.length === expected && renderedScenarios.every((r) => r.html.length > 200),
        details: [
          `成功渲染 ${renderedScenarios.length}/${expected} 组（场景：${scenarioDefs.map((d) => d.key).join(", ")}，各含 zh/en）`,
        ],
      };
    });

    /* ---------------------------------------------------------------------- */
    /* C. Button Hierarchy（每个 CompactTaskView 渲染）                         */
    /* ---------------------------------------------------------------------- */

    for (const item of renderedScenarios) {
      const { caseId, html, tree, props, def } = item;
      const buttons = findAll(tree, isButton);
      const primaryButtons = buttons.filter(isPrimaryButton);
      const primaryTexts = primaryButtons.map((b) => `"${textContent(b).trim()}"`);

      recordSafe("C. 按钮层级", `B1:${caseId}`, `[主按钮≤1] ${caseId} 实心 primary 按钮最多 1 个`, {
        pass: primaryButtons.length <= 1,
        details: [
          `检出 BoardUI primary (${primaryBgToken}) 按钮 ${primaryButtons.length} 个: ${primaryTexts.join(", ") || "无"}`,
          `全部 <button> 数: ${buttons.length}`,
        ],
      });

      if (def.kind === "unsupported" || props.host.stage !== "supported") {
        const hostLabel = `${props.host.id}(${props.host.stage})`;
        recordSafe(
          "C. 按钮层级",
          `B2a:${caseId}`,
          `[未适配主按钮disabled] ${caseId} (${hostLabel}) 主按钮必须 disabled`,
          () => {
            const details = [];
            let ok = primaryButtons.length === 1;
            if (primaryButtons.length !== 1) {
              details.push(`期望 1 个占位主按钮，实际 ${primaryButtons.length} 个`);
            }
            for (const b of primaryButtons) {
              const nativeDisabled = "disabled" in b.attrs;
              if (!nativeDisabled) ok = false;
              details.push(
                `主按钮 outerHTML: ${shortSnippet(outerHtml(b, html), 260)} | 原生 disabled 属性=${nativeDisabled ? "有" : "无"} | aria-disabled=${b.attrs["aria-disabled"] ?? "无"}`,
              );
            }
            return { pass: ok, details };
          },
        );

        recordSafe(
          "C. 按钮层级",
          `B2b:${caseId}`,
          `[无onInstall入口] ${caseId} (${hostLabel}) 无任何可触发 onInstall 的入口`,
          () => {
            const details = [];
            let ok = true;
            // 1) HTML 中无未 disabled 的主按钮，也无文案为安装/更新类动作的启用按钮
            const installLikeRe = /安装\s*Velo|Install\s+Velo|更新\s*Velo|Update\s+Velo|Reinstall|重新安装/;
            const enabledInstallLike = buttons.filter(
              (b) => !isDisabled(b) && installLikeRe.test(textContent(b)),
            );
            if (enabledInstallLike.length > 0) {
              ok = false;
              details.push(`存在启用状态且文案为安装类的按钮: ${enabledInstallLike.map((b) => textContent(b)).join(", ")}`);
            }
            // 2) 无 <a> 链接、<form> 提交入口或 submit 按钮
            const links = findAll(tree, (el) => el.tag.toLowerCase() === "a");
            const forms = findAll(tree, (el) => el.tag.toLowerCase() === "form");
            const submits = findAll(tree, (el) => el.tag.toLowerCase() === "input" && el.attrs.type === "submit");
            if (links.length || forms.length || submits.length) {
              ok = false;
              details.push(`存在潜在跳转/提交入口: a=${links.length}, form=${forms.length}, submit=${submits.length}`);
            }
            // 3) 主按钮自身不带安装动作文案
            for (const b of primaryButtons) {
              const txt = textContent(b).trim();
              details.push(`主按钮文案="${txt}"，disabled=${isDisabled(b)}，全部按钮数=${buttons.length}（其中启用按钮=${buttons.filter((x) => !isDisabled(x)).length}）`);
            }
            details.push(`链接数=${links.length}，表单数=${forms.length}，启用安装文案按钮数=${enabledInstallLike.length}（另见 AST 静态检查 B3）`);
            return { pass: ok, details };
          },
        );
      }
    }

    // AST 静态验证 onInstall 只绑定在 isSupported 为真的分支
    recordSafe(
      "C. 按钮层级",
      "B3",
      "[onInstall静态守卫] CompactTaskView.tsx 中 onInstall 回调不出现在非支持宿主分支",
      () => {
        const file = "CompactTaskView.tsx";
        const text = sourceTexts.get(file);
        if (!text) return { pass: false, details: ["CompactTaskView.tsx 不存在"] };
        const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
        const failures = [];
        const guardedHandlers = [];
        const isSupportedConds = [];

        const visitConds = (node) => {
          if (ts.isConditionalExpression(node) && node.condition.getText(sf).trim() === "isSupported") {
            isSupportedConds.push(node);
          }
          ts.forEachChild(node, visitConds);
        };
        visitConds(sf);

        const visit = (node) => {
          // 禁止 onInstall 出现在 isSupported 条件表达式的 whenFalse 分支内
          if (ts.isIdentifier(node) && node.text === "onInstall") {
            let p = node.parent;
            while (p) {
              if (isSupportedConds.includes(p)) {
                // 判断 node 落在 whenFalse 还是 whenTrue 区间
                if (node.getStart(sf) >= p.whenFalse.getStart(sf) && node.end <= p.whenFalse.end) {
                  const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf));
                  failures.push(`line ${lc.line + 1}: onInstall 出现在 isSupported 的 else(false) 分支内`);
                }
                break;
              }
              p = p.parent;
            }
          }

          // 所有引用 onInstall 的 JSX 属性（onClick 等）必须在 isSupported 的 whenTrue 分支
          if (ts.isJsxAttribute(node) && node.initializer && node.initializer.getText(sf).includes("onInstall")) {
            let p = node.parent;
            let guarded = false;
            while (p) {
              if (isSupportedConds.includes(p)) {
                const inTrue =
                  node.getStart(sf) >= p.whenTrue.getStart(sf) && node.end <= p.whenTrue.end;
                guarded = inTrue;
                break;
              }
              if (ts.isIfStatement(p) && p.expression.getText(sf).trim() === "isSupported") {
                if (p.thenStatement && node.getStart(sf) >= p.thenStatement.getStart(sf) && node.end <= p.thenStatement.end) {
                  guarded = true;
                }
                break;
              }
              p = p.parent;
            }
            const lc = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            if (guarded) {
              guardedHandlers.push(`line ${lc.line + 1}: ${shortSnippet(node.getText(sf), 60)} (在 isSupported 真分支)`);
            } else {
              failures.push(`line ${lc.line + 1}: 未受 isSupported 保护的 onInstall JSX 绑定 "${shortSnippet(node.getText(sf), 80)}"`);
            }
          }
          ts.forEachChild(node, visit);
        };
        visit(sf);

        return {
          pass: failures.length === 0,
          details: failures.length
            ? failures
            : [`受 isSupported 真分支保护的 onInstall 绑定: ${guardedHandlers.join("; ") || "未发现 JSX onInstall 绑定"}；else 分支 0 处引用`],
        };
      },
    );

    /* ---------------------------------------------------------------------- */
    /* D. 失败详情默认收起 + 原地展开验证                                       */
    /* ---------------------------------------------------------------------- */

    const failureItems = renderedScenarios.filter((r) => r.def.kind === "failure");
    for (const item of failureItems) {
      const { caseId, html, tree, props, lang } = item;
      const expectedBtnText = lang === "zh" ? "详情" : "Details";
      const hideText = lang === "zh" ? "收起详情" : "Hide details";
      const raw = props.error.raw;

      recordSafe("D. 失败详情与高级选项", `D1:${caseId}`, `[失败详情默认收起] ${caseId} 含“${expectedBtnText}”按钮且默认不含 error.raw`, () => {
        const buttons = findAll(tree, isButton);
        const detailBtns = buttons.filter((b) => textContent(b).trim() === expectedBtnText);
        const fullText = findAll(tree, () => true).length ? collectAllText(tree) : "";
        const rawInHtml = html.includes(raw) || html.includes(raw.split("\n")[0]);
        const rawInText = fullText.includes(raw);
        const hasModalRole = findAll(tree, (el) => {
          const role = el.attrs.role;
          return el.tag.toLowerCase() === "dialog" || role === "dialog" || role === "alertdialog";
        }).length;
        const detailVisible = fullText.includes(props.error.detail);
        const btnEnabled = detailBtns.length > 0 && detailBtns.every((b) => !isDisabled(b));

        const pass =
          detailBtns.length >= 1 &&
          !rawInHtml &&
          !rawInText &&
          detailVisible &&
          btnEnabled &&
          hasModalRole === 0;

        return {
          pass,
          details: [
            `详情按钮数=${detailBtns.length}（可点击未 disabled=${btnEnabled}），人类可读 detail 默认展示=${detailVisible}`,
            `error.raw 出现在 HTML=${rawInHtml} / 文本=${rawInText}，dialog/alertdialog 元素数=${hasModalRole}`,
            `error.raw 首行（仅作核对，不应出现）: ${shortSnippet(raw.split("\n")[0], 100)}`,
          ],
        };
      });

      // 受控模拟 showRaw = true（CompactTaskView 内第 2 个 useState(false)：backupsOpen 为第 1 个，showRaw 为第 2 个）
      recordSafe("D. 失败详情与高级选项", `D2:${caseId}`, `[详情原地展开] ${caseId} 展开后 raw 在原卡片 h-24 槽位内渲染且不弹窗`, () => {
        const overrides = [
          { owner: "CompactTaskView", initMatch: (v) => v === false, occurrence: 1, value: true },
        ];
        const open = ssr(React.createElement(CompactTaskView, props), overrides);
        const pres = findAll(open.tree, (el) => el.tag.toLowerCase() === "pre");
        const presWithRaw = pres.filter((p) => textContent(p).includes(raw));
        const hideBtns = findAll(open.tree, isButton).filter((b) => textContent(b).trim() === hideText);
        const slot = findAncestor(presWithRaw[0] || pres[0], (el) => hasClass(el, "h-24"));
        const dialogs = findAll(open.tree, (el) => {
          const role = el.attrs.role;
          return el.tag.toLowerCase() === "dialog" || role === "dialog" || role === "alertdialog";
        });
        const card = findAll(open.tree, (el) => hasClass(el, "velo-card"))[0];
        const pass =
          presWithRaw.length >= 1 &&
          hideBtns.length >= 1 &&
          Boolean(slot) &&
          Boolean(card) &&
          dialogs.length === 0;
        return {
          pass,
          details: [
            `展开态 SSR：含 error.raw 的 <pre> 数=${presWithRaw.length}，“${hideText}”按钮数=${hideBtns.length}，<pre> 位于 h-24 固定状态槽位内=${Boolean(slot)}`,
            `外层 velo-card 卡片仍存在=${Boolean(card)}，dialog 弹窗数=${dialogs.length}（原地替换状态槽内容，不新增浮层）`,
          ],
        };
      });
    }

    // 源码交叉验证 showRaw 由按钮点击原地切换
    recordSafe("D. 失败详情与高级选项", "D3", "[详情切换实现] CompactTaskView.tsx 详情按钮通过 setShowRaw 原地切换", () => {
      const text = sourceTexts.get("CompactTaskView.tsx") || "";
      const hasToggle = /onClick=\{\(\)\s*=>\s*setShowRaw\(\(prev\)\s*=>\s*!prev\)\}/.test(text) || /setShowRaw\(/.test(text);
      const resetsOnErrorChange = /setShowRaw\(false\)/.test(text);
      return {
        pass: hasToggle && resetsOnErrorChange,
        details: [`包含 setShowRaw 切换逻辑=${hasToggle}，状态切换时重置 setShowRaw(false)=${resetsOnErrorChange}`],
      };
    });

    /* ---------------------------------------------------------------------- */
    /* E. 高级选项默认收起（CompactTaskView 内嵌 + ProgressiveOptions 独立）    */
    /* ---------------------------------------------------------------------- */

    function checkOptionsCollapsed(group, id, name, tree) {
      const triggers = findAll(tree, isButton).filter((b) => {
        const t = textContent(b).trim();
        return t === "高级选项" || t === "Advanced options";
      });
      if (triggers.length === 0) {
        return { pass: false, details: ["未找到“高级选项 / Advanced options”折叠触发按钮"] };
      }
      const details = [];
      let pass = true;
      for (const btn of triggers) {
        const expanded = btn.attrs["aria-expanded"];
        const controls = btn.attrs["aria-controls"];
        const panelExists = controls
          ? findAll(tree, (el) => el.attrs.id === controls).length > 0
          : true;
        const fullText = collectAllText(tree);
        const leakedLabels = [
          "替换前备份当前版本",
          "Back up current version before replacing",
          "允许未签名面板",
          "Allow unsigned panels",
        ].filter((s) => fullText.includes(s));
        if (expanded !== "false" || panelExists || leakedLabels.length > 0) pass = false;
        details.push(
          `触发器 aria-expanded=${expanded ?? "缺失"}，aria-controls=${controls ?? "缺失"}，对应面板已在 DOM=${panelExists}，折叠内容文案泄漏=${leakedLabels.length ? leakedLabels.join(" / ") : "无"}`,
        );
      }
      return { pass, details };
    }

    function collectAllText(tree) {
      const parts = [];
      (function rec(n) {
        if (n.type === "text") {
          if (!isInsideTag(n, ["script", "style"])) parts.push(n.value);
          return;
        }
        for (const c of n.children) rec(c);
      })(tree);
      return parts.join("\n");
    }

    for (const item of renderedScenarios.filter((r) => r.props.host.stage === "supported")) {
      recordSafe("D. 失败详情与高级选项", `E1:${item.caseId}`, `[高级选项默认收起] CompactTaskView 内嵌 ${item.caseId} 折叠内容未展开`, () =>
        checkOptionsCollapsed("E", item.caseId, "", item.tree),
      );
    }

    for (const lang of ["zh", "en"]) {
      for (const hostObj of [ae, td]) {
        const props = {
          lang,
          host: hostObj,
          options: { ...baseOptions, allowUnsignedCep: true },
          onOptionsChange: noop,
          disabled: false,
        };
        const key = `po-${hostObj.id}/${lang}`;
        recordSafe("D. 失败详情与高级选项", `E1:${key}`, `[高级选项默认收起] 独立 ProgressiveOptions (${hostObj.id}, ${lang}) 默认收起`, () => {
          const r = ssr(React.createElement(ProgressiveOptions, props));
          return checkOptionsCollapsed("E", key, "", r.tree);
        });

        // 受控 open = true 验证展开后内容确实出现且不含主按钮
        recordSafe("D. 失败详情与高级选项", `E2:${key}`, `[高级选项可展开] 独立 ProgressiveOptions (${hostObj.id}, ${lang}) open 后渲染选项面板`, () => {
          const r = ssr(React.createElement(ProgressiveOptions, props), [
            { owner: "ProgressiveOptions", initMatch: (v) => v === false, occurrence: 0, value: true },
          ]);
          const trigger = findAll(r.tree, isButton).find((b) =>
            /高级选项|Advanced options/.test(textContent(b)),
          );
          const expanded = trigger?.attrs["aria-expanded"];
          const controls = trigger?.attrs["aria-controls"];
          const panel = controls ? findAll(r.tree, (el) => el.attrs.id === controls)[0] : null;
          const fullText = collectAllText(r.tree);
          const backupLabelPresent =
            fullText.includes("替换前备份当前版本") || fullText.includes("Back up current version before replacing");
          const panelPrimaryBtns = panel ? findAll(panel, isPrimaryButton).length : -1;
          const csxsBtnCheck = hostObj.usesCepOptions
            ? ["7", "8", "9", "10", "11", "12"].every((v) => {
                const btn = findAll(panel || r.tree, isButton).find((b) => textContent(b).trim() === v);
                return btn && hasTabularNumsNear(btn, 1);
              })
            : true;
          const pass = expanded === "true" && Boolean(panel) && backupLabelPresent && panelPrimaryBtns === 0 && csxsBtnCheck;
          return {
            pass,
            details: [
              `open=true SSR：aria-expanded=${expanded}，对应 id 面板存在=${Boolean(panel)}，备份选项文案可见=${backupLabelPresent}`,
              `面板内 primary 按钮数=${panelPrimaryBtns}（CSXS 版本按钮均应为 secondary 且带 tabular-nums），CSXS 按钮 tabular-nums 检查=${csxsBtnCheck}（usesCepOptions=${hostObj.usesCepOptions}）`,
            ],
          };
        });
      }
    }

    /* ---------------------------------------------------------------------- */
    /* F. 键值标签不含冒号（：或 :）                                            */
    /* ---------------------------------------------------------------------- */

    function collectKvLabels(tree, { minCount }) {
      const labels = [];
      // 1) <label> 元素文本
      for (const el of findAll(tree, (n) => n.tag.toLowerCase() === "label")) {
        const t = textContent(el).trim();
        if (t) labels.push({ kind: "label", text: t, el });
      }
      // 2) 键值左列 span（CompactTaskView / ProgressiveOptions 使用 w-24 shrink-0 作为键名列）
      for (const el of findAll(tree, (n) => n.tag.toLowerCase() === "span" && hasClass(n, "w-24") && hasClass(n, "shrink-0"))) {
        const t = textContent(el).trim();
        if (t) labels.push({ kind: "kv-span(w-24)", text: t, el });
      }
      const bad = labels.filter((l) => l.text.includes("：") || l.text.includes(":"));
      return {
        ok: labels.length >= minCount && bad.length === 0,
        total: labels.length,
        texts: labels.map((l) => `${l.kind}:"${l.text}"`),
        bad: bad.map((l) => `${l.kind}:"${l.text}"`),
      };
    }

    for (const item of renderedScenarios) {
      recordSafe("F. 键值标签无冒号", `F1:${item.caseId}`, `[键值无冒号] ${item.caseId} 键值标签不含 ： 或 :`, () => {
        const r = collectKvLabels(item.tree, { minCount: 2 });
        return {
          pass: r.ok,
          details: r.ok
            ? [`共检查 ${r.total} 个键值标签: ${r.texts.join(", ")}`]
            : [`标签总数=${r.total}（应≥2），含冒号标签: ${r.bad.join("; ")}，全部标签: ${r.texts.join(", ")}`],
        };
      });
    }

    // ProgressiveOptions 独立渲染（默认收起态触发器文案 + 展开态所有 label / CSXS 键名）也做无冒号检查
    for (const lang of ["zh", "en"]) {
      for (const hostObj of [ae, td]) {
        const props = {
          lang,
          host: hostObj,
          options: { ...baseOptions, allowUnsignedCep: true },
          onOptionsChange: noop,
        };
        const closed = ssr(React.createElement(ProgressiveOptions, props));
        recordSafe("F. 键值标签无冒号", `F2a:po-${hostObj.id}/${lang}`, `[键值无冒号] ProgressiveOptions 收起态触发器 (${hostObj.id}/${lang}) 不含冒号`, () => {
          const trigger = findAll(closed.tree, isButton).find((b) => /高级选项|Advanced options/.test(textContent(b)));
          const t = trigger ? textContent(trigger).trim() : "";
          return {
            pass: Boolean(trigger) && t.length > 0 && !t.includes("：") && !t.includes(":"),
            details: [`触发器文案="${t}"`],
          };
        });
        const opened = ssr(React.createElement(ProgressiveOptions, props), [
          { owner: "ProgressiveOptions", initMatch: (v) => v === false, occurrence: 0, value: true },
        ]);
        recordSafe("F. 键值标签无冒号", `F2b:po-${hostObj.id}/${lang}`, `[键值无冒号] ProgressiveOptions 展开态 (${hostObj.id}/${lang}) label/CSXS 键名不含冒号`, () => {
          const r = collectKvLabels(opened.tree, { minCount: 1 });
          return {
            pass: r.ok,
            details: r.ok
              ? [`展开态共检查 ${r.total} 个标签/键名: ${r.texts.join(", ")}`]
              : [`标签总数=${r.total}，含冒号项: ${r.bad.join("; ")}`],
          };
        });
      }
    }

    notes.push(
      "[范围说明 · 半格间距] 规则 1/2/3 按题目要求作用于 src/views2/*.tsx 源码文本。" +
        "渲染后的 DOM 中，BoardUI 库内部组件自带半格类（如 button.tsx 的 gap-0.5 / px-0.5 / py-1.5、progress.tsx 的 gap-1.5、SegmentedControl 轨道 p-1/gap-0.5），" +
        "不属于 views2 源码违规，未判失败；若主控需审计最终 computed spacing 需另立范围。",
    );

    /* ---------------------------------------------------------------------- */
    /* G. 版本号 / 百分比 tabular-nums                                          */
    /* ---------------------------------------------------------------------- */

    for (const item of renderedScenarios) {
      const { caseId, tree, props, def } = item;

      recordSafe("G. 数字 tabular-nums", `G1:${caseId}`, `[版本号 tabular-nums] ${caseId} 版本号/版本行数值带 tabular-nums`, () => {
        // 1) 所有含 v<digits> 的最内层元素自身必须带 tabular-nums
        const allEls = findAll(tree, () => true);
        const versionEls = allEls.filter((el) => {
          const t = textContent(el);
          if (!/v\d+(?:\.\d+)+/.test(t)) return false;
          const childHasVersion = el.children.some(
            (c) => c.type === "element" && /v\d+(?:\.\d+)+/.test(textContent(c)),
          );
          return !childHasVersion;
        });
        const badVersionEls = versionEls.filter((el) => !hasTabularNumsNear(el, 0));

        // 2) 当前版本键值所在行的数值区（避免 installed=null 时漏检）
        const versionLabel = findAll(tree, (el) => {
          const t = textContent(el).trim();
          return (t === "当前版本" || t === "Current version") && hasClass(el, "w-24");
        })[0];
        let valueHasTabular = false;
        let valueSummary = "未找到当前版本行";
        if (versionLabel && versionLabel.parent) {
          const row = versionLabel.parent;
          const values = row.children.filter((c) => c !== versionLabel && c.type === "element");
          valueHasTabular = values.some((v) => findAll(v, () => true).some((x) => hasClass(x, "tabular-nums")) || hasClass(v, "tabular-nums"));
          valueSummary = `当前版本行右侧值文本="${values.map((v) => textContent(v).trim()).join(" | ")}"，tabular-nums=${valueHasTabular}`;
        }

        const pass = versionEls.length > 0 ? badVersionEls.length === 0 && valueHasTabular : valueHasTabular;
        return {
          pass,
          details: [
            `检出 ${versionEls.length} 个版本号元素（均带 tabular-nums=${badVersionEls.length === 0}）: ${versionEls.map((el) => `"${shortSnippet(textContent(el), 50)}"`).join(", ") || "无 vX.Y 字符串（未安装/未适配占位）"}`,
            valueSummary,
          ].filter(Boolean).map((s) => (badVersionEls.length ? `${s}；违例子元素: ${badVersionEls.map((e) => shortSnippet(e.tag, 20)).join(",")}` : s)),
        };
      });

      if (def.kind === "busy" || def.kind === "busy-reduced") {
        recordSafe("G. 数字 tabular-nums", `G2:${caseId}`, `[百分比 tabular-nums] ${caseId} 进度百分比文本带 tabular-nums`, () => {
          const percentNodes = [];
          (function rec(n) {
            if (n.type === "text") {
              if (!isInsideTag(n, ["script", "style", "svg"]) && /\d+(?:\.\d+)?%/.test(n.value)) {
                percentNodes.push(n);
              }
              return;
            }
            for (const c of n.children) rec(c);
          })(tree);
          const bad = percentNodes.filter((tn) => !hasTabularNumsNear(tn.parent, 2));
          const pass = percentNodes.length >= 1 && bad.length === 0;
          return {
            pass,
            details: [
              `检出百分比文本节点 ${percentNodes.length} 个: ${percentNodes.map((n) => `"${n.value.trim()}"`).join(", ") || "无"}`,
              `未带 tabular-nums（自身或2级祖先内）的数量=${bad.length}`,
            ],
          };
        });
      }
    }

    /* ---------------------------------------------------------------------- */
    /* H. CompactHeader 顶栏克制 + 不支持多弹窗                                 */
    /* ---------------------------------------------------------------------- */

    const headerCases = [
      { key: "zh-default", props: makeHeaderProps({ lang: "zh" }) },
      { key: "en-default", props: makeHeaderProps({ lang: "en" }) },
      { key: "en-dark-live", props: makeHeaderProps({ lang: "en", dark: true, live: true, liveSupported: true }) },
      { key: "zh-no-live", props: makeHeaderProps({ lang: "zh", liveSupported: false }) },
      {
        key: "en-menuOpen",
        props: makeHeaderProps({ lang: "en", reducedMotion: true }),
        overrides: [{ owner: "CompactHeader", initMatch: (v) => v === false, occurrence: 0, value: true }],
      },
      {
        key: "zh-menuOpen-live",
        props: makeHeaderProps({ lang: "zh", live: true, reducedMotion: true }),
        overrides: [{ owner: "CompactHeader", initMatch: (v) => v === false, occurrence: 0, value: true }],
      },
    ];

    const headerRendered = [];
    for (const hc of headerCases) {
      try {
        const r = ssr(React.createElement(CompactHeader, hc.props), hc.overrides || null);
        headerRendered.push({ ...hc, ...r });
      } catch (err) {
        record("H. CompactHeader 顶栏", `render:${hc.key}`, `CompactHeader SSR (${hc.key})`, false, [
          String(err && err.message ? err.message : err),
        ]);
      }
    }

    const LARGE_HEIGHT_RE = /^(?:h|size|min-h)-(?:9|10|11|12|14|16|20)$/;

    for (const hr of headerRendered) {
      const { key, html, tree } = hr;
      recordSafe("H. CompactHeader 顶栏", `H1:${key}`, `[顶栏按钮克制] CompactHeader (${key}) 不含多个大按钮、主按钮=0、总控件数克制`, () => {
        const buttons = findAll(tree, isButton);
        const largeBtns = buttons.filter((b) => {
          if (isPrimaryButton(b)) return true;
          return classTokens(b).some((c) => LARGE_HEIGHT_RE.test(c) || c === "py-3" || c === "py-4");
        });
        const primaryCount = buttons.filter(isPrimaryButton).length;
        const isOpenMenu = key.includes("menuOpen");
        // 菜单关闭时默认顶栏按钮 ≤ 4 个；菜单打开时含菜单项行按钮，仍不应出现大按钮
        const totalOk = isOpenMenu ? buttons.length <= 10 : buttons.length <= 4;
        const pass = largeBtns.length <= 1 && primaryCount === 0 && totalOk;
        return {
          pass,
          details: [
            `大按钮数=${largeBtns.length}（规则≤1，按 bg-button-primary 或 h-9+/size-9+/py-3+ 判定），primary 按钮数=${primaryCount}（顶栏应为 0）`,
            `总 <button> 数=${buttons.length}（${isOpenMenu ? "展开菜单态 ≤10" : "默认顶栏 ≤4"}=${totalOk}）`,
            `各按钮尺寸类: ${buttons.map((b) => shortSnippet(classTokens(b).filter((c) => /^(?:h-|size-|py-)/.test(c)).join(" ") || "(menu-row)", 40)).join(" | ")}`,
          ],
        };
      });

      if (key.includes("menuOpen")) {
        recordSafe("H. CompactHeader 顶栏", `H2:${key}`, `[顶栏菜单内联] CompactHeader (${key}) 菜单原地展开且非 Modal 弹窗`, () => {
          const menus = findAll(tree, (el) => el.attrs.role === "menu");
          const dialogs = findAll(tree, (el) => el.tag.toLowerCase() === "dialog" || el.attrs.role === "dialog");
          const trigger = findAll(tree, isButton).find((b) => b.attrs["aria-haspopup"] === "menu");
          const pass = menus.length === 1 && dialogs.length === 0 && trigger?.attrs["aria-expanded"] === "true";
          return {
            pass,
            details: [`role="menu" 数=${menus.length}，aria-expanded=${trigger?.attrs["aria-expanded"]}，dialog 数=${dialogs.length}`],
          };
        });
      }
    }

    /* ---------------------------------------------------------------------- */
    /* I. HostStrip 渲染检查（SSR + 英文无中文 + primary 数）                    */
    /* ---------------------------------------------------------------------- */

    const hostStripRendered = [];
    for (const lang of ["zh", "en"]) {
      for (const disabled of [false, true]) {
        const key = `hoststrip-${lang}-${disabled ? "disabled" : "enabled"}`;
        try {
          const r = ssr(
            React.createElement(HostStrip, {
              lang,
              hosts: HOSTS,
              selected: "afterEffects",
              onSelect: noop,
              disabled,
            }),
          );
          hostStripRendered.push({ key, lang, ...r });
        } catch (err) {
          record("I. HostStrip", `render:${key}`, `HostStrip SSR (${key})`, false, [String(err && err.message)]);
        }
      }
    }

    for (const hr of hostStripRendered) {
      recordSafe("I. HostStrip", `I1:${hr.key}`, `[HostStrip 渲染] ${hr.key} 渲染 5 个分段且无 primary 实心按钮`, () => {
        const buttons = findAll(hr.tree, isButton);
        const primaries = buttons.filter(isPrimaryButton);
        return {
          pass: buttons.length === HOSTS.length && primaries.length === 0,
          details: [`分段按钮数=${buttons.length}（hosts=${HOSTS.length}），primary 按钮数=${primaries.length}`],
        };
      });
    }

    /* ---------------------------------------------------------------------- */
    /* J. 英文 props 下文本不含中文汉字（按钮 label 除外）                       */
    /* ---------------------------------------------------------------------- */

    const enCorpus = [];
    for (const r of renderedScenarios.filter((x) => x.lang === "en")) {
      enCorpus.push({
        label: `CompactTaskView (${r.caseId})`,
        html: r.html,
        tree: r.tree,
      });
    }
    // 展开态英文树也纳入英文文案检查（详情展开、高级选项展开、备份列表展开）
    const aeEnProps = makeTaskProps({ lang: "en", host: ae, installed: "1.2.0", stage: "error", error: describeSimError("write", "en", false) });
    enCorpus.push({
      label: "CompactTaskView (AE error showRaw=true 展开态 lang=en)",
      ...ssr(React.createElement(CompactTaskView, aeEnProps), [
        { owner: "CompactTaskView", initMatch: (v) => v === false, occurrence: 1, value: true },
      ]),
    });
    const aeEnIdleProps = makeTaskProps({ lang: "en", host: ae, installed: "1.2.0", stage: "idle", options: { ...baseOptions, allowUnsignedCep: true } });
    enCorpus.push({
      label: "CompactTaskView (AE advanced open=true 展开态 lang=en)",
      ...ssr(React.createElement(CompactTaskView, aeEnIdleProps), [
        { owner: "ProgressiveOptions", initMatch: (v) => v === false, occurrence: 0, value: true },
      ]),
    });
    enCorpus.push({
      label: "CompactTaskView (AE backupsOpen=true 展开态 lang=en)",
      ...ssr(React.createElement(CompactTaskView, aeEnIdleProps), [
        { owner: "CompactTaskView", initMatch: (v) => v === false, occurrence: 0, value: true },
      ]),
    });
    for (const hr of headerRendered.filter((x) => hrLang(x) === "en")) {
      enCorpus.push({ label: `CompactHeader (${hr.key})`, html: hr.html, tree: hr.tree });
    }
    for (const hr of hostStripRendered.filter((x) => x.lang === "en")) {
      enCorpus.push({ label: `HostStrip (${hr.key})`, html: hr.html, tree: hr.tree });
    }
    for (const hostObj of [ae, td]) {
      enCorpus.push({
        label: `ProgressiveOptions (open=true, ${hostObj.id} lang=en)`,
        ...ssr(
          React.createElement(ProgressiveOptions, {
            lang: "en",
            host: hostObj,
            options: { ...baseOptions, allowUnsignedCep: true },
            onOptionsChange: noop,
          }),
          [{ owner: "ProgressiveOptions", initMatch: (v) => v === false, occurrence: 0, value: true }],
        ),
      });
    }

    function hrLang(hr) {
      return hr.props.lang;
    }

    function collectTextNodesOutsideButtons(root) {
      const out = [];
      (function rec(n) {
        if (n.type === "text") {
          if (!isInsideTag(n, ["button", "script", "style"]) && n.value.trim()) out.push(n);
          return;
        }
        if (n.type === "element" && n.tag.toLowerCase() === "button") return; // 跳过整个按钮子树（按钮 label 豁免）
        for (const c of n.children) rec(c);
      })(root);
      return out;
    }

    for (const item of enCorpus) {
      recordSafe("J. 英文无中文", `J1:${item.label}`, `[英文文本无汉字] ${item.label} 非按钮文本不含中文汉字`, () => {
        const textNodes = collectTextNodesOutsideButtons(item.tree);
        const hanNodes = textNodes.filter((n) => HAN_RE.test(n.value));
        return {
          pass: hanNodes.length === 0,
          details: hanNodes.length
            ? hanNodes.slice(0, 20).map((n) => `非按钮文本含汉字: "${shortSnippet(n.value, 90)}"（所在标签 <${n.parent?.tag}>）`)
            : [`检查非按钮可见文本节点 ${textNodes.length} 个，0 处汉字（按钮内部 label 按规则豁免，另列口径说明）`],
        };
      });

      recordSafe("J. 英文无中文", `J2:${item.label}`, `[英文提示/非按钮label无汉字] ${item.label} title/placeholder/非按钮 aria-label 不含汉字`, () => {
        const offenders = [];
        walkElements(item.tree, (el) => {
          for (const attr of ["title", "placeholder"]) {
            if (el.attrs[attr] && HAN_RE.test(el.attrs[attr])) {
              offenders.push(`<${el.tag} ${attr}="${el.attrs[attr]}">（悬停提示/占位文案，非按钮 label）`);
            }
          }
          if (!isButton(el) && el.attrs["aria-label"] && HAN_RE.test(el.attrs["aria-label"])) {
            offenders.push(`<${el.tag} aria-label="${el.attrs["aria-label"]}">`);
          }
        });
        return {
          pass: offenders.length === 0,
          details: offenders.length
            ? uniq(offenders)
            : ["title / placeholder / 非按钮 aria-label 均无汉字"],
        };
      });
    }

    // 口径对照：按钮可见文字中的汉字（规则明确豁免）与按钮 aria-label 中的汉字（口径敏感，如实列出供主控裁决）
    recordSafe("J. 英文无中文", "J3", "[按钮 label 豁免项核对] 汇总英文模式下按钮内部汉字与按钮 aria-label 汉字（按规则豁免/口径说明）", () => {
      const btnTextHan = new Set();
      const btnAriaHan = new Set();
      for (const item of enCorpus) {
        walkElements(item.tree, (el) => {
          if (!isButton(el)) return;
          const txt = textContent(el).trim();
          if (txt && HAN_RE.test(txt)) btnTextHan.add(`${item.label} → 按钮可见文字 "${txt}"`);
          if (el.attrs["aria-label"] && HAN_RE.test(el.attrs["aria-label"])) {
            btnAriaHan.add(`${item.label} → 按钮 aria-label="${el.attrs["aria-label"]}"`);
          }
        });
      }
      notes.push(
        "[口径对照 · 按钮 label 豁免] 规则写明“英文文本不含中文汉字（按钮 label 除外）”。按按钮内可见文字豁免时，以下按钮文字不判失败：" +
          (btnTextHan.size ? Array.from(btnTextHan).join("；") : "无"),
      );
      notes.push(
        "[口径对照 · aria-label] 按钮 aria-label 中的汉字（若主控把 aria-label 也算“按钮 label”则豁免；若只豁免可见文字则属英文界面中文无障碍文案）：" +
          (btnAriaHan.size ? Array.from(btnAriaHan).join("；") : "无"),
      );
      return { pass: true, details: ["豁免项与 aria-label 口径对照已输出至末尾“口径说明”区，不重复计入失败数（title 悬停提示已在 J2 独立判失败）"] };
    });

    /* ---------------------------------------------------------------------- */
    /* 汇总输出与退出码                                                         */
    /* ---------------------------------------------------------------------- */

    const passed = results.filter((r) => r.pass);
    const failed = results.filter((r) => !r.pass);

    // 按组打印全部结果
    let currentGroup = null;
    for (const r of results) {
      if (r.group !== currentGroup) {
        currentGroup = r.group;
        console.log(`\n[${currentGroup}]`);
      }
      console.log(`${r.pass ? "✔ PASS" : "✘ FAIL"}  ${r.id}  ${r.name}`);
      // 失败项打印完整细节；通过项打印首行关键证据（精简噪音）
      if (!r.pass) {
        for (const d of r.details) console.log(`         └─ ${d}`);
      } else if (r.details.length > 0 && /S0|R0|R1|B3|D3|J3/.test(r.id)) {
        console.log(`         └─ ${r.details.join(" | ")}`);
      }
    }

    if (notes.length > 0) {
      console.log("\n=== 口径说明 / 豁免项 / 提示（不计入通过/失败数）===");
      for (const n of uniq(notes)) console.log(`  • ${n}`);
    }

    console.log("\n=== 汇总 ===");
    console.log(`检查总数: ${results.length}  |  通过: ${passed.length}  |  失败: ${failed.length}  |  耗时: ${Date.now() - startedAt}ms`);
    if (failed.length > 0) {
      console.log("\n失败项汇总（共 " + failed.length + " 项）:");
      failed.forEach((f, i) => {
        console.log(`  ${i + 1}. [${f.group}] ${f.id} — ${f.name}`);
        for (const d of f.details) console.log(`       ${d}`);
      });
      console.log(`\n结论: 存在契约未通过项，退出码 = 1`);
    } else {
      console.log(`\n结论: 全部契约检查通过，退出码 = 0`);
    }

    return failed.length > 0 ? 1 : 0;
  } finally {
    if (hadResizeObserver) globalThis.ResizeObserver = savedRO;
    else delete globalThis.ResizeObserver;
    if (hadMutationObserver) globalThis.MutationObserver = savedMO;
    else delete globalThis.MutationObserver;
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    console.error("verify-compact.mjs 发生未捕获致命错误:");
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 2;
  });
