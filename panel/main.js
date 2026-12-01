"use strict";
(() => {
  var __defProp = Object.defineProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // node_modules/@openchamber/sdk/dist/ui/theme.js
  var TOKEN_VARS = [
    ["--oc-bg", "background"],
    ["--oc-elevated", "elevated"],
    ["--oc-fg", "foreground"],
    ["--oc-muted", "muted"],
    ["--oc-subtle", "subtle"],
    ["--oc-border", "border"],
    ["--oc-hover", "hover"],
    ["--oc-selection", "selection"],
    ["--oc-focus", "focus"],
    ["--oc-primary", "primary"],
    ["--oc-muted-surface", "mutedSurface"],
    ["--oc-elevated-fg", "elevatedForeground"],
    ["--oc-active", "active"],
    ["--oc-selection-fg", "selectionForeground"],
    ["--oc-primary-fg", "primaryForeground"],
    ["--oc-primary-text", "primaryText"],
    ["--oc-success-text", "successText"],
    ["--oc-warning-text", "warningText"],
    ["--oc-error-text", "errorText"],
    ["--oc-info-text", "infoText"],
    ["--oc-success", "success"],
    ["--oc-warning", "warning"],
    ["--oc-error", "error"],
    ["--oc-info", "info"],
    ["--oc-font", "font"],
    ["--oc-mono", "mono"],
    ["--oc-radius", "radius"],
    ["--surface-background", "background"],
    ["--surface-elevated", "elevated"],
    ["--surface-foreground", "foreground"],
    ["--surface-muted-foreground", "muted"],
    ["--surface-subtle", "subtle"],
    ["--interactive-border", "border"],
    ["--interactive-hover", "hover"],
    ["--interactive-selection", "selection"],
    ["--interactive-focus-ring", "focus"],
    ["--primary", "primary"],
    ["--surface-muted", "mutedSurface"],
    ["--surface-elevated-foreground", "elevatedForeground"],
    ["--interactive-active", "active"],
    ["--interactive-selection-foreground", "selectionForeground"],
    ["--primary-foreground", "primaryForeground"],
    ["--primary-text", "primaryText"],
    ["--success-text", "successText"],
    ["--warning-text", "warningText"],
    ["--error-text", "errorText"],
    ["--info-text", "infoText"],
    ["--status-success", "success"],
    ["--status-warning", "warning"],
    ["--status-error", "error"],
    ["--status-info", "info"],
    ["--font-sans", "font"],
    ["--font-mono", "mono"],
    ["--radius", "radius"]
  ];
  var applyHostTheme = (theme, root2) => {
    root2.style.colorScheme = theme.mode;
    for (const [name, key] of TOKEN_VARS) {
      root2.style.setProperty(name, theme.tokens[key]);
    }
    root2.style.setProperty("font-family", theme.tokens.font);
    root2.style.setProperty("font-size", "0.875rem");
    root2.style.setProperty("line-height", "1.45");
    root2.style.setProperty("color", theme.tokens.foreground);
  };
  var applyHostReady = (ctx, root2) => {
    applyHostTheme(ctx.theme, root2);
    if (root2.dataset) {
      root2.dataset.ocSurface = ctx.surface;
      root2.dataset.ocTheme = ctx.theme.mode;
    }
  };

  // node_modules/@openchamber/sdk/dist/ui/dom.js
  var STYLE_ID = "oc-sdk-ui-style";
  var clearNode = (node) => {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  };
  var ensureStyle = (css) => {
    const existing = document.getElementById(STYLE_ID);
    if (existing instanceof HTMLStyleElement) {
      if (existing.textContent !== css) {
        existing.textContent = css;
      }
      return;
    }
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = css;
    document.head.appendChild(style);
  };
  var el = (tag, className) => {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    return node;
  };
  var button = (className) => {
    const node = el("button", className);
    node.type = "button";
    return node;
  };
  var setText = (node, text3) => {
    const next = text3 ?? "";
    if (node.textContent !== next) {
      node.textContent = next;
    }
  };
  var setAttr = (node, name, value) => {
    if (value === void 0 || value === null || value === "") {
      node.removeAttribute(name);
    } else if (node.getAttribute(name) !== value) {
      node.setAttribute(name, value);
    }
  };
  var onOutsideClick = (node, handler) => {
    const listener = (event) => {
      if (event.target instanceof Node && node.contains(event.target)) {
        return;
      }
      handler();
    };
    document.addEventListener("pointerdown", listener, true);
    return () => {
      document.removeEventListener("pointerdown", listener, true);
    };
  };

  // node_modules/@openchamber/sdk/dist/scrollbar-style.js
  var GUEST_SCROLLBAR_CSS = `
:root {
  --oc-scrollbar-thumb: color-mix(in srgb, var(--oc-muted, currentColor) 40%, transparent);
  --oc-scrollbar-thumb-hover: color-mix(in srgb, var(--oc-muted, currentColor) 65%, transparent);
  scrollbar-gutter: stable;
}
* {
  scrollbar-width: thin;
  scrollbar-color: var(--oc-scrollbar-thumb) transparent;
}
/* Chromium's standard scrollbar properties otherwise override its pseudo-elements. */
@supports selector(::-webkit-scrollbar) {
  * { scrollbar-width: auto; scrollbar-color: auto; }
  ::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
  :root::-webkit-scrollbar, body::-webkit-scrollbar { background: var(--oc-bg, inherit); }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb {
    background: var(--oc-scrollbar-thumb);
    border-radius: 999px;
    min-width: 24px;
    min-height: 24px;
  }
  ::-webkit-scrollbar-thumb:hover { background: var(--oc-scrollbar-thumb-hover); }
  ::-webkit-scrollbar-corner { background: transparent; }
  ::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
}
@media (forced-colors: active) {
  * { scrollbar-color: auto; }
  ::-webkit-scrollbar-thumb, ::-webkit-scrollbar-thumb:hover { background: CanvasText; }
}
`;

  // node_modules/@openchamber/sdk/dist/ui/style.js
  var OC_ALIAS = {
    "surface-background": "bg",
    "surface-elevated": "elevated",
    "surface-elevated-foreground": "elevated-fg",
    "surface-foreground": "fg",
    "surface-muted-foreground": "muted",
    "surface-muted": "muted-surface",
    "surface-subtle": "subtle",
    "interactive-border": "border",
    "interactive-hover": "hover",
    "interactive-active": "active",
    "interactive-selection": "selection",
    "interactive-selection-foreground": "selection-fg",
    "interactive-focus-ring": "focus",
    "primary": "primary",
    "primary-foreground": "primary-fg",
    "primary-text": "primary-text",
    "success-text": "success-text",
    "warning-text": "warning-text",
    "error-text": "error-text",
    "info-text": "info-text",
    "status-success": "success",
    "status-warning": "warning",
    "status-error": "error",
    "status-info": "info",
    "font-sans": "font",
    "font-mono": "mono",
    "radius": "radius"
  };
  var v = (name, fallback) => `var(--${name}, var(--oc-${OC_ALIAS[name]}, ${fallback}))`;
  var bg = v("surface-background", "transparent");
  var elevated = v("surface-elevated", "transparent");
  var elevatedFg = v("surface-elevated-foreground", "inherit");
  var fg = v("surface-foreground", "inherit");
  var muted = v("surface-muted-foreground", "gray");
  var secondary = v("surface-muted", "transparent");
  var border = v("interactive-border", "currentColor");
  var hover = v("interactive-hover", "transparent");
  var active = v("interactive-active", "transparent");
  var selection = v("interactive-selection", "transparent");
  var selectionFg = v("interactive-selection-foreground", "inherit");
  var focus = v("interactive-focus-ring", "currentColor");
  var primary = v("primary", "currentColor");
  var primaryText = v("primary-text", "inherit");
  var errorText = v("error-text", "inherit");
  var font = v("font-sans", "inherit");
  var mono = v("font-mono", "monospace");
  var radius = v("radius", "9px");
  var mix = (color, pct, base = "transparent") => `color-mix(in srgb, ${color} ${pct}%, ${base})`;
  var focusRing = `box-shadow: 0 0 0 2px ${focus};`;
  var tone = (name) => {
    const color = v(`status-${name}`, "currentColor");
    return `
.oc-sdk[data-tone="${name}"], .oc-sdk [data-tone="${name}"] { --oc-sdk-tone: ${color}; --oc-sdk-tone-text: ${v(`${name}-text`, "inherit")}; }`;
  };
  var UI_CSS = `
${GUEST_SCROLLBAR_CSS}
.oc-sdk { box-sizing: border-box; color: ${fg}; font-family: ${font}; font-size: 0.875rem; line-height: 1.45; }
.oc-sdk *, .oc-sdk *::before, .oc-sdk *::after { box-sizing: border-box; }
/* :where() keeps the reset at zero specificity so every primitive class below overrides it. */
:where(.oc-sdk) :where(button, input, textarea), :where(button.oc-sdk, input.oc-sdk, textarea.oc-sdk) { font: inherit; color: inherit; margin: 0; }
:where(.oc-sdk) :where(button), :where(button.oc-sdk) { cursor: pointer; background: none; border: 0; padding: 0; }
.oc-sdk button:disabled, button.oc-sdk:disabled, .oc-sdk[aria-disabled="true"], .oc-sdk [aria-disabled="true"] { opacity: .5; pointer-events: none; }
.oc-sdk :focus-visible { outline: none; ${focusRing} }
.oc-sdk-mono { font-family: ${mono}; }
.oc-sdk-muted { color: ${muted}; }
${tone("success")}${tone("warning")}${tone("error")}${tone("info")}
.oc-sdk[data-tone="primary"], .oc-sdk [data-tone="primary"] { --oc-sdk-tone: ${primary}; --oc-sdk-tone-text: ${primaryText}; }

.oc-sdk-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 14px; border: 1px solid transparent; border-radius: ${radius}; font-size: 0.875rem; font-weight: 500; line-height: 1; white-space: nowrap; transition: background 150ms ease-out, color 150ms ease-out; }
.oc-sdk-btn[data-size="sm"] { height: 32px; padding: 0 10px; font-size: 0.8125rem; }
.oc-sdk-btn[data-size="xs"] { height: 24px; padding: 0 8px; font-size: 0.75rem; border-radius: 6px; }
.oc-sdk-btn[data-variant="default"] { color: ${primaryText}; background: ${mix(primary, 10, bg)}; border-color: ${mix(primary, 12)}; }
.oc-sdk-btn[data-variant="default"]:hover { background: ${mix(primary, 16, bg)}; }
.oc-sdk-btn[data-variant="default"]:active { background: ${mix(primary, 22, bg)}; }
.oc-sdk-btn[data-variant="secondary"] { background: ${secondary}; color: var(--oc-fg); }
.oc-sdk-btn[data-variant="secondary"]:hover { background-image: linear-gradient(${hover}, ${hover}); }
.oc-sdk-btn[data-variant="secondary"]:active { background-image: linear-gradient(${active}, ${active}); }
.oc-sdk-btn[data-variant="outline"] { background: ${elevated}; color: ${elevatedFg}; border-color: ${border}; }
.oc-sdk-btn[data-variant="outline"]:hover { background-image: linear-gradient(${hover}, ${hover}); }
.oc-sdk-btn[data-variant="outline"]:active { background-image: linear-gradient(${active}, ${active}); }
.oc-sdk-btn[data-variant="ghost"] { background: transparent; }
.oc-sdk-btn[data-variant="ghost"]:hover { background: ${hover}; }
.oc-sdk-btn[data-variant="ghost"]:active { background: ${active}; }
.oc-sdk-btn[data-variant="destructive"] { --oc-sdk-tone: ${v("status-error", "red")}; color: ${errorText}; background: ${mix("var(--oc-sdk-tone)", 7, bg)}; border-color: ${mix("var(--oc-sdk-tone)", 12)}; }
.oc-sdk-btn[data-variant="destructive"]:hover { background: ${mix("var(--oc-sdk-tone)", 9, bg)}; }
.oc-sdk-btn[data-variant="destructive"]:active { background: ${mix("var(--oc-sdk-tone)", 11, bg)}; }
.oc-sdk-btn[data-loading="true"] { opacity: .5; pointer-events: none; }
.oc-sdk-btn > .oc-sdk-spinner-ring { width: 14px; height: 14px; }

.oc-sdk-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.oc-sdk-field-label { font-size: 0.8125rem; font-weight: 500; }
.oc-sdk-field-note { font-size: 0.75rem; color: ${muted}; }
.oc-sdk-field[data-invalid="true"] .oc-sdk-field-note { color: ${errorText}; }
.oc-sdk-input { display: block; width: 100%; min-width: 0; height: 36px; padding: 0 12px; border: 0; border-radius: ${radius}; background: ${elevated}; color: ${elevatedFg}; font-size: 0.875rem; line-height: 1.45; appearance: none; box-shadow: inset 0 0 0 1px ${mix(border, 60)}; transition: background 150ms ease-out, box-shadow 150ms ease-out; }
textarea.oc-sdk-input { height: auto; padding: 8px 12px; resize: vertical; }
.oc-sdk-input::placeholder { color: ${muted}; }
.oc-sdk-input:hover:not(:focus) { background-image: linear-gradient(${hover}, ${hover}); }
.oc-sdk-input:focus, .oc-sdk-input:focus-visible { box-shadow: inset 0 0 0 2px ${focus}; }
.oc-sdk-field[data-invalid="true"] .oc-sdk-input { box-shadow: inset 0 0 0 1px ${v("status-error", "red")}; }
.oc-sdk-field[data-invalid="true"] .oc-sdk-input:focus { box-shadow: inset 0 0 0 2px ${v("status-error", "red")}; }
.oc-sdk-input[data-mono="true"] { font-family: ${mono}; }

.oc-sdk-search { position: relative; min-width: 0; }
.oc-sdk-search .oc-sdk-input { padding-left: 34px; padding-right: 34px; }
.oc-sdk-search-icon { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); color: ${muted}; pointer-events: none; }
.oc-sdk-search[data-active="true"] .oc-sdk-search-icon { color: ${primary}; }
.oc-sdk-search-clear { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); display: none; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 6px; color: ${muted}; }
.oc-sdk-search[data-active="true"] .oc-sdk-search-clear { display: inline-flex; }
.oc-sdk-search-clear:hover { background: ${hover}; color: ${fg}; }

.oc-sdk-select { position: relative; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.oc-sdk-trigger { display: inline-flex; align-items: center; gap: 6px; width: 100%; min-width: 0; height: 32px; padding: 0 8px 0 10px; border: 1px solid ${border}; border-radius: 6px; background: ${elevated}; color: ${elevatedFg}; font-size: 0.8125rem; text-align: left; transition: background 150ms ease-out; }
.oc-sdk-trigger:hover { background-image: linear-gradient(${hover}, ${hover}); }
.oc-sdk-trigger[aria-expanded="true"] { background-image: linear-gradient(${active}, ${active}); }
.oc-sdk-trigger-value { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oc-sdk-trigger-value[data-empty="true"] { color: ${muted}; }
.oc-sdk-trigger-chevron { flex: 0 0 auto; color: ${muted}; }
.oc-sdk-popup { --surface-foreground: ${elevatedFg}; position: fixed; z-index: 50; display: flex; flex-direction: column; gap: 2px; min-width: 160px; max-width: calc(100vw - 16px); max-height: min(320px, calc(100vh - 16px)); overflow: auto; padding: 4px; border: 1px solid ${mix(border, 60)}; border-radius: 12px; background: ${elevated}; color: ${elevatedFg}; box-shadow: 0 8px 24px ${mix(fg, 12)}; }
.oc-sdk-popup-search { flex: 0 0 auto; padding: 2px 2px 4px; }
.oc-sdk-popup-search .oc-sdk-input { height: 32px; font-size: 0.8125rem; }
.oc-sdk-option { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px; border-radius: 8px; font-size: 0.8125rem; text-align: left; }
.oc-sdk-option[data-active="true"] { background: ${hover}; }
.oc-sdk-option[aria-selected="true"] { background: ${selection}; color: ${selectionFg}; }
.oc-sdk-option[data-destructive="true"] { color: ${errorText}; }
.oc-sdk-option[data-destructive="true"][data-active="true"] { background: ${mix(v("status-error", "red"), 10)}; }
.oc-sdk-option-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oc-sdk-option-hint { flex: 0 0 auto; font-size: 0.75rem; color: ${muted}; }
.oc-sdk-option-check { flex: 0 0 auto; width: 12px; }
.oc-sdk-popup-empty { padding: 8px; font-size: 0.8125rem; color: ${muted}; }

.oc-sdk-check { display: inline-flex; align-items: flex-start; gap: 8px; width: 100%; text-align: left; }
.oc-sdk-check-box { flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center; width: 14px; height: 14px; margin-top: 3px; border: 1px solid ${border}; border-radius: 4px; color: ${primary}; transition: border-color 150ms ease-out; }
.oc-sdk-check[aria-checked="true"] .oc-sdk-check-box { border-color: ${mix(primary, 65, border)}; }
.oc-sdk-check-box > svg { display: none; }
.oc-sdk-check[aria-checked="true"] .oc-sdk-check-box > svg { display: block; }
.oc-sdk-check-thumb { flex: 0 0 auto; position: relative; width: 36px; height: 20px; border-radius: 9999px; background: ${border}; transition: background 150ms ease-out; }
.oc-sdk-check-thumb::after { content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 9999px; background: ${bg}; transition: transform 150ms ease-out; }
.oc-sdk-check[aria-checked="true"] .oc-sdk-check-thumb { background: ${primary}; }
.oc-sdk-check[aria-checked="true"] .oc-sdk-check-thumb::after { transform: translateX(16px); }
.oc-sdk-check:focus-visible { box-shadow: none; }
.oc-sdk-check:focus-visible .oc-sdk-check-box, .oc-sdk-check:focus-visible .oc-sdk-check-thumb { ${focusRing} }
.oc-sdk-check-text { display: flex; flex-direction: column; min-width: 0; }
.oc-sdk-check-label { font-size: 0.875rem; }
.oc-sdk-check-desc { font-size: 0.75rem; color: ${muted}; }

.oc-sdk-tabs { display: inline-flex; gap: 2px; padding: 2px; border-radius: 10px; max-width: 100%; overflow: auto; }
.oc-sdk-tabs[data-track="true"] { background: ${mix(fg, 4)}; }
.oc-sdk-tab { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 1px solid transparent; border-radius: 8px; font-size: 0.8125rem; font-weight: 500; color: ${muted}; white-space: nowrap; transition: color 150ms ease-out, background 150ms ease-out; }
.oc-sdk-tab:hover { color: ${fg}; }
.oc-sdk-tab[aria-selected="true"] { color: ${selectionFg}; background: ${selection}; border-color: ${border}; }
.oc-sdk-tab-count { font-size: 0.75rem; font-variant-numeric: tabular-nums; color: ${muted}; }

.oc-sdk-badge { display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 9999px; font-size: 11px; font-weight: 500; line-height: 16px; white-space: nowrap; background: ${hover}; color: ${muted}; }
.oc-sdk-badge[data-tone] { color: var(--oc-sdk-tone-text, var(--oc-sdk-tone)); background: ${mix("var(--oc-sdk-tone)", 15)}; }

.oc-sdk-list { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.oc-sdk-row { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px; border-radius: 6px; text-align: left; transition: background 120ms ease-out; }
.oc-sdk-row:hover, .oc-sdk-row[data-active="true"] { background: ${hover}; }
.oc-sdk-row[aria-selected="true"] { background: ${selection}; color: ${selectionFg}; }
.oc-sdk-row-lead { flex: 0 0 auto; width: 64px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: ${mono}; font-size: 0.75rem; color: ${muted}; }
.oc-sdk-row-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.oc-sdk-row-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oc-sdk-row-sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.75rem; color: ${muted}; }
.oc-sdk-row-meta { flex: 0 0 auto; font-size: 0.75rem; font-variant-numeric: tabular-nums; color: ${muted}; }
.oc-sdk-row[aria-selected="true"] .oc-sdk-row-lead, .oc-sdk-row[aria-selected="true"] .oc-sdk-row-sub, .oc-sdk-row[aria-selected="true"] .oc-sdk-row-meta { color: inherit; opacity: .75; }
.oc-sdk-list-empty { padding: 16px 8px; text-align: center; font-size: 0.8125rem; color: ${muted}; }

.oc-sdk-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 40px 16px; text-align: center; }
.oc-sdk-empty-title { margin: 0; font-size: 0.8125rem; font-weight: 600; }
.oc-sdk-empty-body { margin: 0; max-width: 32rem; font-size: 0.8125rem; color: ${muted}; }
.oc-sdk-empty-action { margin-top: 12px; }

@keyframes oc-sdk-spin { to { transform: rotate(360deg); } }
.oc-sdk-spinner { display: inline-flex; align-items: center; gap: 8px; font-size: 0.8125rem; color: ${muted}; }
.oc-sdk-spinner-ring { width: 16px; height: 16px; border: 2px solid ${border}; border-top-color: ${primary}; border-radius: 9999px; animation: oc-sdk-spin .8s linear infinite; }
.oc-sdk-spinner[data-size="sm"] .oc-sdk-spinner-ring { width: 12px; height: 12px; }

.oc-sdk-banner { display: flex; align-items: flex-start; gap: 12px; padding: 8px 12px; border: 1px solid ${mix("var(--oc-sdk-tone)", 40)}; border-radius: 8px; background: ${mix("var(--oc-sdk-tone)", 10)}; }
.oc-sdk-banner-text { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.oc-sdk-banner-title { font-size: 0.8125rem; font-weight: 500; color: var(--oc-sdk-tone-text, var(--oc-sdk-tone)); }
.oc-sdk-banner-body { font-size: 0.8125rem; color: ${muted}; }
.oc-sdk-banner-action { flex: 0 0 auto; }

.oc-sdk-separator { display: flex; align-items: center; gap: 8px; width: 100%; margin: 8px 0; font-size: 0.75rem; color: ${muted}; }
.oc-sdk-separator::before, .oc-sdk-separator::after { content: ""; flex: 1 1 auto; height: 1px; background: ${mix(border, 40)}; }
.oc-sdk-separator[data-labeled="false"]::after { display: none; }
.oc-sdk-popup > .oc-sdk-separator { margin: 4px 0; }

.oc-sdk-progress { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.oc-sdk-progress-label { display: flex; justify-content: space-between; font-size: 0.75rem; color: ${muted}; font-variant-numeric: tabular-nums; }
.oc-sdk-progress-track { height: 6px; border-radius: 9999px; background: ${border}; overflow: hidden; }
.oc-sdk-progress-fill { height: 100%; border-radius: 9999px; background: var(--oc-sdk-tone, ${primary}); transform-origin: left; transition: transform 200ms ease-out; }

.oc-sdk-menu { position: relative; display: inline-flex; }

.oc-sdk-text { white-space: pre-wrap; overflow-wrap: anywhere; }
.oc-sdk-text a { color: ${primaryText}; text-decoration: underline; text-underline-offset: 2px; }
.oc-sdk-text img { display: block; max-width: 100%; margin: 8px 0; border-radius: 8px; border: 1px solid ${mix(border, 60)}; }
`;

  // node_modules/@openchamber/sdk/dist/ui/button.js
  var ring = () => {
    const spinner = document.createElement("span");
    spinner.className = "oc-sdk-spinner-ring";
    spinner.setAttribute("aria-hidden", "true");
    return spinner;
  };
  var mountButton = (root2, initial) => {
    ensureStyle(UI_CSS);
    let props = initial;
    const node = button("oc-sdk oc-sdk-btn");
    const spinner = ring();
    const label = document.createElement("span");
    node.append(label);
    root2.append(node);
    const paint = () => {
      node.dataset.variant = props.variant ?? "default";
      node.dataset.size = props.size ?? "default";
      node.disabled = Boolean(props.disabled) || Boolean(props.loading);
      node.dataset.loading = props.loading ? "true" : "false";
      node.setAttribute("aria-busy", props.loading ? "true" : "false");
      if (props.loading && spinner.parentNode !== node) {
        node.prepend(spinner);
      } else if (!props.loading && spinner.parentNode === node) {
        spinner.remove();
      }
      setText(label, props.label);
    };
    const onClick = () => {
      if (props.disabled || props.loading) {
        return;
      }
      props.onClick();
    };
    node.addEventListener("click", onClick);
    paint();
    return {
      update: (next) => {
        props = { ...props, ...next };
        paint();
      },
      dispose: () => {
        node.removeEventListener("click", onClick);
        node.remove();
      }
    };
  };

  // node_modules/@openchamber/sdk/dist/ui/field.js
  var mountTextField = (root2, initial) => {
    ensureStyle(UI_CSS);
    let props = initial;
    const field = el("label", "oc-sdk oc-sdk-field");
    const caption = el("span", "oc-sdk-field-label");
    const input = props.multiline ? el("textarea", "oc-sdk-input") : el("input", "oc-sdk-input");
    const note = el("span", "oc-sdk-field-note");
    field.append(caption, input, note);
    root2.append(field);
    const paint = () => {
      setText(caption, props.label);
      caption.hidden = !props.label;
      if (input instanceof HTMLInputElement) {
        input.type = props.password ? "password" : "text";
      } else {
        input.rows = props.rows ?? 3;
      }
      if (input.value !== props.value) {
        input.value = props.value;
      }
      input.disabled = Boolean(props.disabled);
      setAttr(input, "placeholder", props.placeholder);
      input.dataset.mono = props.mono ? "true" : "false";
      const invalid = Boolean(props.error);
      field.dataset.invalid = invalid ? "true" : "false";
      input.setAttribute("aria-invalid", invalid ? "true" : "false");
      const text3 = props.error ?? props.helper ?? "";
      setText(note, text3);
      note.hidden = text3 === "";
    };
    const onInput = () => {
      props.onChange(input.value);
    };
    input.addEventListener("input", onInput);
    paint();
    return {
      update: (next) => {
        props = { ...props, ...next };
        paint();
      },
      dispose: () => {
        input.removeEventListener("input", onInput);
        field.remove();
      }
    };
  };

  // node_modules/@openchamber/sdk/dist/ui/icons.js
  var SVG_NS = "http://www.w3.org/2000/svg";
  var ICON_PATH = {
    search: "M18.031 16.617l4.283 4.282-1.415 1.415-4.282-4.283A8.96 8.96 0 0 1 11 20c-4.968 0-9-4.032-9-9s4.032-9 9-9 9 4.032 9 9a8.96 8.96 0 0 1-1.969 5.617zm-2.006-.742A6.977 6.977 0 0 0 18 11c0-3.868-3.133-7-7-7-3.868 0-7 3.132-7 7 0 3.867 3.132 7 7 7a6.977 6.977 0 0 0 4.875-1.975l.15-.15z",
    chevron: "M12 13.172l4.95-4.95 1.414 1.414L12 16 5.636 9.636 7.05 8.222z",
    check: "M10 15.172l9.192-9.193 1.415 1.414L10 18l-6.364-6.364 1.414-1.414z",
    close: "M12 10.586l4.95-4.95 1.414 1.414-4.95 4.95 4.95 4.95-1.414 1.414-4.95-4.95-4.95 4.95-1.414-1.414 4.95-4.95-4.95-4.95L7.05 5.636z"
  };
  var icon = (name, size, className) => {
    const node = document.createElementNS(SVG_NS, "svg");
    node.setAttribute("viewBox", "0 0 24 24");
    node.setAttribute("width", String(size));
    node.setAttribute("height", String(size));
    node.setAttribute("aria-hidden", "true");
    node.setAttribute("fill", "currentColor");
    if (className) {
      node.setAttribute("class", className);
    }
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", ICON_PATH[name]);
    node.append(path);
    return node;
  };

  // node_modules/@openchamber/sdk/dist/ui/navigation.js
  var navigationKey = (event, axis = "vertical") => {
    const [next, previous] = axis === "vertical" ? ["ArrowDown", "ArrowUp"] : ["ArrowRight", "ArrowLeft"];
    if (event.key === next || event.ctrlKey && event.key.toLowerCase() === "n")
      return "next";
    if (event.key === previous || event.ctrlKey && event.key.toLowerCase() === "p")
      return "previous";
    if (event.key === "Home")
      return "first";
    if (event.key === "End")
      return "last";
    return null;
  };
  var moveListSelection = (items, currentId, key) => {
    const enabled = items.filter((item) => !item.disabled);
    if (enabled.length === 0) {
      return null;
    }
    const first = enabled[0];
    const last = enabled[enabled.length - 1];
    if (key === "first" || !first || !last) {
      return first?.id ?? null;
    }
    if (key === "last") {
      return last.id;
    }
    const index = enabled.findIndex((item) => item.id === currentId);
    if (index === -1) {
      return key === "next" ? first.id : last.id;
    }
    const target = enabled[Math.min(enabled.length - 1, Math.max(0, index + (key === "next" ? 1 : -1)))];
    return target?.id ?? null;
  };

  // node_modules/@openchamber/sdk/dist/ui/option.js
  var optionId = (uid2, id) => `${uid2}-${id ?? ""}`;
  var createOption = (uid2, role, spec, on) => {
    const node = button("oc-sdk-option");
    node.id = optionId(uid2, spec.id);
    node.setAttribute("role", role);
    node.tabIndex = -1;
    node.disabled = Boolean(spec.disabled);
    if (role === "option") {
      node.setAttribute("aria-selected", spec.selected ? "true" : "false");
    }
    node.dataset.destructive = spec.destructive ? "true" : "false";
    const label = el("span", "oc-sdk-option-label");
    label.textContent = spec.label;
    node.append(label);
    if (spec.hint) {
      const hint = el("span", "oc-sdk-option-hint");
      hint.textContent = spec.hint;
      node.append(hint);
    }
    node.addEventListener("pointerenter", on.hover);
    node.addEventListener("click", on.pick);
    return node;
  };
  var highlightOption = (container, focusOwner, uid2, id) => {
    const target = optionId(uid2, id);
    for (const child of Array.from(container.children)) {
      if (child instanceof HTMLElement && child.classList.contains("oc-sdk-option")) {
        child.dataset.active = child.id === target ? "true" : "false";
      }
    }
    setAttr(focusOwner, "aria-activedescendant", id ? target : null);
    container.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  };

  // node_modules/@openchamber/sdk/dist/ui/popup.js
  var placePopup = (popup, trigger) => {
    const rect = trigger.getBoundingClientRect();
    popup.style.minWidth = `${Math.round(rect.width)}px`;
    popup.style.left = `${Math.round(rect.left)}px`;
    popup.style.top = `${Math.round(rect.bottom + 4)}px`;
    const height = popup.offsetHeight;
    const roomBelow = window.innerHeight - rect.bottom - 8;
    if (height > roomBelow && rect.top - 8 > roomBelow) {
      popup.style.top = `${Math.max(8, Math.round(rect.top - 4 - height))}px`;
    }
    const overflow = rect.left + popup.offsetWidth - window.innerWidth + 8;
    if (overflow > 0) {
      popup.style.left = `${Math.max(8, Math.round(rect.left - overflow))}px`;
    }
  };
  var openPopup = (host2, trigger, popup, close) => {
    host2.append(popup);
    placePopup(popup, trigger);
    const stopOutside = onOutsideClick(host2, close);
    const onResize = () => {
      close();
    };
    const onScroll = (event) => {
      if (event.target instanceof Node && popup.contains(event.target)) {
        return;
      }
      close();
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      stopOutside();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
      popup.remove();
    };
  };

  // node_modules/@openchamber/sdk/dist/ui/select.js
  var filterSelectOptions = (options, query) => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return [...options];
    }
    return options.filter((option) => option.label.toLowerCase().includes(needle) || option.id.toLowerCase().includes(needle));
  };
  var selectCount = 0;
  var mountSelect = (root2, initial) => {
    ensureStyle(UI_CSS);
    let props = initial;
    const uid2 = `oc-sdk-select-${selectCount += 1}`;
    const wrap = el("div", "oc-sdk oc-sdk-select");
    const caption = el("span", "oc-sdk-field-label");
    caption.id = `${uid2}-label`;
    const trigger = button("oc-sdk-trigger");
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-labelledby", caption.id);
    const value = el("span", "oc-sdk-trigger-value");
    trigger.append(value, icon("chevron", 14, "oc-sdk-trigger-chevron"));
    wrap.append(caption, trigger);
    root2.append(wrap);
    let query = "";
    let activeId = null;
    let closePopup = null;
    const popup = el("div", "oc-sdk oc-sdk-popup");
    const searchSlot = el("div", "oc-sdk-popup-search");
    const search = el("input", "oc-sdk-input");
    search.type = "text";
    search.autocomplete = "off";
    searchSlot.append(search);
    const listbox = el("div");
    listbox.setAttribute("role", "listbox");
    listbox.tabIndex = -1;
    popup.append(listbox);
    const visible = () => filterSelectOptions(props.options, props.searchable ? query : "");
    const focusOwner = () => props.searchable ? search : listbox;
    const setActive = (id) => {
      activeId = id;
      highlightOption(listbox, focusOwner(), uid2, id);
    };
    const paintOptions = () => {
      clearNode(listbox);
      const options = visible();
      if (options.length === 0) {
        const empty = el("div", "oc-sdk-popup-empty");
        empty.textContent = "No matches";
        listbox.append(empty);
      }
      for (const option of options) {
        listbox.append(createOption(uid2, "option", { ...option, selected: option.id === props.value }, {
          hover: () => setActive(option.id),
          pick: () => pick3(option.id)
        }));
      }
      setActive(options.some((option) => option.id === activeId) ? activeId : options[0]?.id ?? null);
    };
    const close = () => {
      const dispose = closePopup;
      closePopup = null;
      dispose?.();
      query = "";
      search.value = "";
      trigger.setAttribute("aria-expanded", "false");
    };
    const open = () => {
      if (closePopup || props.disabled) {
        return;
      }
      activeId = props.value;
      search.placeholder = props.searchPlaceholder ?? "Search";
      if (props.searchable)
        popup.prepend(searchSlot);
      else
        searchSlot.remove();
      paintOptions();
      closePopup = openPopup(wrap, trigger, popup, close);
      trigger.setAttribute("aria-expanded", "true");
      focusOwner().focus();
    };
    const pick3 = (id) => {
      close();
      trigger.focus();
      if (id !== props.value)
        props.onChange(id);
    };
    const onTriggerClick = () => {
      if (closePopup)
        close();
      else
        open();
    };
    const onTriggerKey = (event) => {
      if (!closePopup && navigationKey(event)) {
        event.preventDefault();
        open();
      }
    };
    const onPopupKey = (event) => {
      const step = navigationKey(event);
      if (step) {
        event.preventDefault();
        setActive(moveListSelection(visible(), activeId, step));
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (activeId)
          pick3(activeId);
      } else if (event.key === "Escape") {
        event.preventDefault();
        close();
        trigger.focus();
      } else if (props.searchable && event.target !== search && event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
        search.focus();
      }
    };
    const onSearchInput = () => {
      query = search.value;
      paintOptions();
    };
    const onFocusOut = (event) => {
      if (closePopup && !(event.relatedTarget instanceof Node && wrap.contains(event.relatedTarget)))
        close();
    };
    const paint = () => {
      setText(caption, props.label);
      caption.hidden = !props.label;
      const current2 = props.options.find((option) => option.id === props.value);
      setText(value, current2?.label ?? props.placeholder ?? "Select");
      value.dataset.empty = current2 ? "false" : "true";
      trigger.disabled = Boolean(props.disabled);
      if (closePopup)
        paintOptions();
    };
    trigger.addEventListener("click", onTriggerClick);
    trigger.addEventListener("keydown", onTriggerKey);
    popup.addEventListener("keydown", onPopupKey);
    search.addEventListener("input", onSearchInput);
    wrap.addEventListener("focusout", onFocusOut);
    paint();
    return {
      update: (next) => {
        props = { ...props, ...next };
        paint();
      },
      dispose: () => {
        close();
        trigger.removeEventListener("click", onTriggerClick);
        trigger.removeEventListener("keydown", onTriggerKey);
        popup.removeEventListener("keydown", onPopupKey);
        search.removeEventListener("input", onSearchInput);
        wrap.removeEventListener("focusout", onFocusOut);
        wrap.remove();
      }
    };
  };

  // node_modules/@openchamber/sdk/dist/ui/checkbox.js
  var mountToggle = (root2, initial, role) => {
    ensureStyle(UI_CSS);
    let props = initial;
    const node = button("oc-sdk oc-sdk-check");
    node.setAttribute("role", role);
    const control = el("span", role === "switch" ? "oc-sdk-check-thumb" : "oc-sdk-check-box");
    if (role === "checkbox") {
      control.append(icon("check", 12));
    }
    const text3 = el("span", "oc-sdk-check-text");
    const label = el("span", "oc-sdk-check-label");
    const description = el("span", "oc-sdk-check-desc");
    text3.append(label, description);
    node.append(control, text3);
    root2.append(node);
    const paint = () => {
      node.setAttribute("aria-checked", props.checked ? "true" : "false");
      node.disabled = Boolean(props.disabled);
      setText(label, props.label);
      setText(description, props.description);
      description.hidden = !props.description;
    };
    const onClick = () => {
      if (!props.disabled) {
        props.onChange(!props.checked);
      }
    };
    node.addEventListener("click", onClick);
    paint();
    return {
      update: (next) => {
        props = { ...props, ...next };
        paint();
      },
      dispose: () => {
        node.removeEventListener("click", onClick);
        node.remove();
      }
    };
  };
  var mountCheckbox = (root2, initial) => mountToggle(root2, initial, "checkbox");
  var mountSwitch = (root2, initial) => mountToggle(root2, initial, "switch");

  // node_modules/@openchamber/sdk/dist/ui/tabs.js
  var mountTabs = (root2, initial) => {
    ensureStyle(UI_CSS);
    let props = initial;
    const track2 = el("div", "oc-sdk oc-sdk-tabs");
    track2.setAttribute("role", "tablist");
    root2.append(track2);
    const paint = () => {
      clearNode(track2);
      track2.dataset.track = props.trackBackground ? "true" : "false";
      for (const item of props.items) {
        const tab = button("oc-sdk-tab");
        tab.setAttribute("role", "tab");
        const active2 = item.id === props.activeId;
        tab.setAttribute("aria-selected", active2 ? "true" : "false");
        tab.tabIndex = active2 ? 0 : -1;
        tab.dataset.id = item.id;
        const label = el("span");
        label.textContent = item.label;
        tab.append(label);
        if (item.count !== void 0) {
          const count = el("span", "oc-sdk-tab-count");
          count.textContent = String(item.count);
          tab.append(count);
        }
        tab.addEventListener("click", () => {
          if (item.id !== props.activeId)
            props.onChange(item.id);
        });
        track2.append(tab);
      }
    };
    const onKeyDown = (event) => {
      const step = navigationKey(event, "horizontal");
      if (!step) {
        return;
      }
      const next = moveListSelection(props.items, props.activeId, step);
      if (next && next !== props.activeId) {
        event.preventDefault();
        props.onChange(next);
        const tab = track2.querySelector(`[data-id="${CSS.escape(next)}"]`);
        if (tab instanceof HTMLElement)
          tab.focus();
      }
    };
    track2.addEventListener("keydown", onKeyDown);
    paint();
    return {
      update: (next) => {
        props = { ...props, ...next };
        paint();
      },
      dispose: () => {
        track2.removeEventListener("keydown", onKeyDown);
        track2.remove();
      }
    };
  };

  // node_modules/@openchamber/sdk/dist/ui/badge.js
  var applyTone = (node, tone2) => {
    setAttr(node, "data-tone", tone2 && tone2 !== "neutral" ? tone2 : null);
  };
  var mountBadge = (root2, initial) => {
    ensureStyle(UI_CSS);
    let props = initial;
    const node = el("span", "oc-sdk oc-sdk-badge");
    root2.append(node);
    const paint = () => {
      setText(node, props.label);
      applyTone(node, props.tone);
    };
    paint();
    return {
      update: (next) => {
        props = { ...props, ...next };
        paint();
      },
      dispose: () => {
        node.remove();
      }
    };
  };

  // node_modules/@openchamber/sdk/dist/ui/list.js
  var listCount = 0;
  var mountList = (root2, initial) => {
    ensureStyle(UI_CSS);
    let props = initial;
    const uid2 = `oc-sdk-list-${listCount += 1}`;
    const list = el("div", "oc-sdk oc-sdk-list");
    list.setAttribute("role", "listbox");
    list.tabIndex = 0;
    root2.append(list);
    let activeId = null;
    const rowId = (id) => `${uid2}-${id}`;
    const setActive = (id) => {
      activeId = id;
      for (const row of Array.from(list.children)) {
        if (row instanceof HTMLElement) {
          row.dataset.active = row.id === rowId(id ?? "") ? "true" : "false";
        }
      }
      setAttr(list, "aria-activedescendant", id ? rowId(id) : null);
      list.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
    };
    const span = (className, text3) => {
      const node = el("span", className);
      node.textContent = text3;
      return node;
    };
    const paint = () => {
      clearNode(list);
      setAttr(list, "aria-label", props.ariaLabel);
      if (props.items.length === 0) {
        list.append(span("oc-sdk-list-empty", props.emptyText ?? "Nothing here"));
        setActive(null);
        return;
      }
      for (const item of props.items) {
        const row = button("oc-sdk-row");
        row.id = rowId(item.id);
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", item.id === props.selectedId ? "true" : "false");
        row.disabled = Boolean(item.disabled);
        row.tabIndex = -1;
        if (item.leading)
          row.append(span("oc-sdk-row-lead", item.leading));
        const main = el("span", "oc-sdk-row-main");
        main.append(span("oc-sdk-row-title", item.title));
        if (item.subtitle)
          main.append(span("oc-sdk-row-sub", item.subtitle));
        row.append(main);
        if (item.badge) {
          const badge = span("oc-sdk-badge", item.badge.label);
          applyTone(badge, item.badge.tone);
          row.append(badge);
        }
        if (item.meta)
          row.append(span("oc-sdk-row-meta", item.meta));
        row.addEventListener("click", () => props.onSelect(item.id));
        list.append(row);
      }
      const stillThere = props.items.some((item) => item.id === activeId && !item.disabled);
      setActive(stillThere ? activeId : props.selectedId ?? null);
    };
    const onKeyDown = (event) => {
      const step = navigationKey(event);
      if (step) {
        event.preventDefault();
        setActive(moveListSelection(props.items, activeId, step));
        return;
      }
      if ((event.key === "Enter" || event.key === " ") && activeId) {
        event.preventDefault();
        props.onSelect(activeId);
      }
    };
    list.addEventListener("keydown", onKeyDown);
    paint();
    return {
      update: (next) => {
        props = { ...props, ...next };
        paint();
      },
      dispose: () => {
        list.removeEventListener("keydown", onKeyDown);
        list.remove();
      }
    };
  };

  // node_modules/@openchamber/sdk/dist/ui/empty.js
  var mountEmpty = (root2, initial) => {
    ensureStyle(UI_CSS);
    let props = initial;
    const shell = el("div", "oc-sdk oc-sdk-empty");
    const title = el("h2", "oc-sdk-empty-title");
    const body = el("p", "oc-sdk-empty-body");
    const slot = el("div", "oc-sdk-empty-action");
    shell.append(title, body, slot);
    root2.append(shell);
    let action = null;
    const paint = () => {
      setText(title, props.title);
      setText(body, props.body);
      body.hidden = !props.body;
      slot.hidden = !props.action;
      if (!props.action) {
        action?.dispose();
        action = null;
        return;
      }
      const next = { label: props.action.label, onClick: props.action.onClick };
      if (action) {
        action.update(next);
      } else {
        action = mountButton(slot, { ...next, variant: "outline", size: "sm" });
      }
    };
    paint();
    return {
      update: (next) => {
        props = { ...props, ...next };
        paint();
      },
      dispose: () => {
        action?.dispose();
        action = null;
        shell.remove();
      }
    };
  };

  // node_modules/@openchamber/sdk/dist/ui/text.js
  var MARKDOWN_TOKEN = /(!?)\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g;
  var isHttpUrl = (value) => {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  };
  var splitTextMedia = (text3) => {
    const parts = [];
    let last = 0;
    for (const match of text3.matchAll(MARKDOWN_TOKEN)) {
      const index = match.index ?? 0;
      if (index > last) {
        parts.push({ kind: "text", text: text3.slice(last, index) });
      }
      const marker = match[1] ?? "";
      const label = (match[2] ?? "").trim();
      const href = match[3] ?? "";
      if (!isHttpUrl(href)) {
        parts.push({ kind: "text", text: match[0] });
      } else if (marker === "!") {
        parts.push({ kind: "image", src: href, alt: label });
      } else {
        parts.push({ kind: "link", href, label: label || href });
      }
      last = index + match[0].length;
    }
    if (last < text3.length) {
      parts.push({ kind: "text", text: text3.slice(last) });
    }
    return parts;
  };
  var mountText = (root2, initial) => {
    ensureStyle(UI_CSS);
    let props = initial;
    const node = el("div", "oc-sdk oc-sdk-text");
    root2.append(node);
    const onClick = (event) => {
      if (!(event.target instanceof HTMLAnchorElement) || !props.onOpenUrl) {
        return;
      }
      event.preventDefault();
      props.onOpenUrl(event.target.href);
    };
    const paint = () => {
      clearNode(node);
      for (const part of splitTextMedia(props.text)) {
        if (part.kind === "text") {
          node.append(document.createTextNode(part.text));
        } else if (part.kind === "link") {
          const link = el("a");
          link.href = part.href;
          link.rel = "noopener noreferrer";
          link.target = "_blank";
          link.textContent = part.label;
          node.append(link);
        } else {
          const img = el("img");
          img.src = part.src;
          img.alt = part.alt;
          img.loading = "lazy";
          img.referrerPolicy = "no-referrer";
          node.append(img);
        }
      }
    };
    node.addEventListener("click", onClick);
    paint();
    return {
      update: (next) => {
        props = { ...props, ...next };
        paint();
      },
      dispose: () => {
        node.removeEventListener("click", onClick);
        node.remove();
      }
    };
  };

  // src/components/icons.ts
  var ICONS = {
    mic: '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M19 11v1a7 7 0 0 1-14 0v-1"/><path d="M12 19v2.5"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="2.2" fill="currentColor" stroke="none"/>',
    pause: '<path d="M9.5 5.5v13M14.5 5.5v13"/>',
    play: '<path d="M8.5 5.4 18.5 12l-10 6.6z" fill="currentColor" stroke="none"/>',
    check: '<path d="m20 6.5-10.5 11L4 12"/>',
    users: '<path d="M16 20.5v-1.8a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1.8"/><circle cx="9.5" cy="7.5" r="3.5"/><path d="M21 20.5v-1.8a4 4 0 0 0-3-3.86"/><path d="M16 4.14a4 4 0 0 1 0 7.72"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>',
    database: '<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6"/><path d="M4.5 12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3"/>',
    /* 会议：圆桌 + 四个座位（俯视），用在左上角品牌标识 */
    meeting: '<circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="3.9" r="1.6"/><circle cx="12" cy="20.1" r="1.6"/><circle cx="3.9" cy="12" r="1.6"/><circle cx="20.1" cy="12" r="1.6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"/>',
    send: '<path d="M21.5 2.5 11 13"/><path d="M21.5 2.5 15 21.5l-4-8.5-8.5-4z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    list: '<path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11"/><path d="M4 6.5h.01M4 12h.01M4 17.5h.01"/>',
    trash: '<path d="M3.5 6.5h17"/><path d="M9 6.5V4.5h6v2"/><path d="M18.5 6.5 17.6 20H6.4L5.5 6.5"/>',
    sparkles: '<path d="M12 3.5 13.8 8.2 18.5 10l-4.7 1.8L12 16.5l-1.8-4.7L5.5 10l4.7-1.8z"/><path d="M18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    refresh: '<path d="M20.5 12a8.5 8.5 0 1 1-2.6-6.1"/><path d="M20.5 4v5h-5"/>',
    /* 后台服务处理中：缺口圆弧，配合 .cm-ai-step 的旋转动画作为 loading 图标 */
    loading: '<path d="M12 3.5a8.5 8.5 0 1 1-8.5 8.5"/>',
    chevronLeft: '<path d="m14.5 6-6 6 6 6"/>',
    chevronRight: '<path d="m9.5 6 6 6-6 6"/>',
    chevronRightSm: '<path d="m10 7 5 5-5 5"/>',
    wave: '<path d="M4 10v4M8 6.5v11M12 4v16M16 7.5v9M20 10.5v3"/>',
    link: '<path d="M10 13.5a4 4 0 0 0 5.7 0l3-3a4 4 0 1 0-5.7-5.7L11.5 6.3"/><path d="M14 10.5a4 4 0 0 0-5.7 0l-3 3a4 4 0 1 0 5.7 5.7l1.5-1.5"/>',
    alert: '<path d="M12 4.5 21 19.5H3z"/><path d="M12 10v4M12 17h.01"/>',
    edit: '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    download: '<path d="M12 3.5v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4.5 20.5h15"/>',
    close: '<path d="M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5"/>',
    /* 会议文件按类型区分：转写（文本）/ 纪要（文档）/ 待办（表格）/ 录音（音频） */
    fileText: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 16.5h4"/>',
    fileDoc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M8.5 10.5h7M8.5 13.5h7M8.5 16.5h4.5"/>',
    /* 会议纪要 PDF：同一份纪要的另一种格式，靠文档里的「P」与 docx 区分 */
    filePdf: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9.2 19v-8h2.6a2.4 2.4 0 0 1 0 4.8H9.2"/>',
    fileSheet: '<rect x="4.5" y="4.5" width="15" height="15" rx="2"/><path d="M4.5 9.5h15M9.5 4.5v15M4.5 14.5h15"/>',
    fileAudio: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M15 11.6 9.8 13.2v3.4"/><circle cx="8.6" cy="17" r="1.6"/><path d="M15 11.6v4.6"/>',
    upload: '<path d="M12 16V4.5"/><path d="m7.5 9 4.5-4.5L16.5 9"/><path d="M4.5 15v3.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V15"/>',
    window: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9.2h17"/><path d="M6.6 6.9h.01M9 6.9h.01"/>',
    plug: '<path d="M9.2 3.5v4.4M14.8 3.5v4.4"/><path d="M6.6 7.9h10.8v3a5.4 5.4 0 0 1-10.8 0z"/><path d="M12 16.3v4.2"/>',
    settings: '<circle cx="12" cy="12" r="3.1"/><path d="M19.6 14.4a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V20.4a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3.6a2 2 0 0 1 0-4h.1A1.7 1.7 0 0 0 5.26 8.8a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9.72A1.7 1.7 0 0 0 10.75 2.9v-.1a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.1a1.7 1.7 0 0 0 1.56 1.03h.1a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.1 1.03z"/>'
  };
  function icon2(name, size = 16) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.7");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.innerHTML = ICONS[name] ?? "";
    return svg;
  }

  // node_modules/@openchamber/sdk/dist/api-version.js
  var OPENCHAMBER_SDK_CHANNEL = "openchamber.sdk";
  var OPENCHAMBER_SDK_API_VERSION = 1;

  // node_modules/@openchamber/sdk/dist/workspace.js
  var GUEST_STORAGE_KEY_MAX = 128;
  var GUEST_STORAGE_VALUE_BYTES = 65536;

  // node_modules/@openchamber/sdk/dist/contract.js
  var GUEST_FILE_STAT_KINDS = ["file", "directory", "other", "missing"];
  var isStartSessionResult = (value) => Boolean(value && "sessionId" in value);
  var isPromptResult = (value) => Boolean(value && "sent" in value && !("sessionId" in value));
  var GUEST_TOAST_MAX = 500;
  var GUEST_CLIPBOARD_TEXT_MAX = 32e3;
  var GUEST_COMPOSE_TEXT_MAX = 16e3;
  var GUEST_ATTACH_ID_MAX = 128;
  var GUEST_ATTACH_TITLE_MAX = 200;
  var GUEST_ATTACH_URL_MAX = 2e3;
  var GUEST_ATTACH_TEXT_MAX = 16e3;
  var GUEST_ATTACH_AUTHOR_MAX = 80;
  var GUEST_ATTACH_BRANCH_MAX = 200;
  var GUEST_ATTACH_DATA_MAX = 16e3;
  var GUEST_REQUEST_PATH_MAX = 2e3;
  var GUEST_REQUEST_TIMEOUT_MS = 2e4;
  var GUEST_FILE_PATH_MAX = 1024;
  var GUEST_FILE_CONTENT_MAX = 2e6;
  var GUEST_GENERATE_PROMPT_MAX = 64e3;
  var GUEST_GENERATE_SYSTEM_MAX = 8e3;
  var GUEST_GENERATE_OUTPUT_TOKENS_MAX = 4e3;
  var GUEST_GENERATE_TIMEOUT_MS = 9e4;
  var GUEST_BADGE_MAX = 999;
  var GUEST_RESOLVE_ERROR_MAX = 500;
  var HOST_REQUEST_ERROR_CODES = [
    "HOST_UNAVAILABLE",
    "HOST_TIMEOUT",
    "HOST_REJECTED",
    "DISCONNECTED",
    "DISABLED",
    "BAD_PATH",
    "NO_INTEGRATION",
    "NO_SERVICE",
    "SERVICE_FAILED",
    "NO_SESSION",
    "SESSION_BUSY",
    "NOT_GRANTED",
    "NO_DIRECTORY",
    "NOT_FOUND",
    "FILE_TOO_LARGE",
    "DENIED",
    "NO_MODEL",
    "MODEL_FAILED"
  ];
  var SERVICE_STATUS_VALUES = ["stopped", "starting", "ready", "failed"];
  var hostRequestErrorCodeSet = new Set(HOST_REQUEST_ERROR_CODES);
  var isHostRequestErrorCode = (value) => hostRequestErrorCodeSet.has(value);
  var resolveHostRequestErrorCode = (value) => value && isHostRequestErrorCode(value) ? value : "HOST_REJECTED";
  var isJsonValue = (value) => {
    if (value === void 0)
      return false;
    if (value === null || value === true || value === false)
      return true;
    if (String(value) === value)
      return true;
    if (Number(value) === value)
      return Number.isFinite(value);
    if (Array.isArray(value))
      return value.every(isJsonValue);
    if (Object(value) === value)
      return Object.values(value).every(isJsonValue);
    return false;
  };
  var isAttachData = (value) => isJsonValue(value) && JSON.stringify(value).length <= GUEST_ATTACH_DATA_MAX;
  var clampBranch = (value) => value?.trim().slice(0, GUEST_ATTACH_BRANCH_MAX) ?? "";
  var clampAttachRequest = (request) => {
    const id = request.id.trim().slice(0, GUEST_ATTACH_ID_MAX);
    const title = request.title.trim().slice(0, GUEST_ATTACH_TITLE_MAX);
    const url = request.url.trim().slice(0, GUEST_ATTACH_URL_MAX);
    const text3 = request.text?.trim().slice(0, GUEST_ATTACH_TEXT_MAX);
    const author = request.author?.trim().slice(0, GUEST_ATTACH_AUTHOR_MAX);
    const kind = request.kind === "pull" ? "pull" : "issue";
    const next = {
      providerId: request.providerId.trim(),
      id,
      title: title || id,
      url,
      kind
    };
    if (text3) {
      next.text = text3;
    }
    if (author) {
      next.author = author;
    }
    if (kind === "pull") {
      const head = clampBranch(request.branches?.head);
      const base = clampBranch(request.branches?.base);
      if (head && base) {
        next.branches = { head, base };
      }
    }
    if (isAttachData(request.data)) {
      next.data = request.data;
    }
    return next;
  };
  var clampStartSessionRequest = (request) => {
    const next = clampAttachRequest(request);
    if (request.projectId)
      next.projectId = request.projectId;
    if (request.navigation)
      next.navigation = request.navigation;
    if (request.worktree) {
      next.worktree = request.worktree;
    }
    return next;
  };
  var clampPromptRequest = (request) => {
    const next = {
      text: request.text.trim().slice(0, GUEST_COMPOSE_TEXT_MAX)
    };
    if (request.send) {
      next.send = true;
    }
    return next;
  };
  var clampBadgeCount = (count) => {
    if (count === null || !Number.isFinite(count))
      return null;
    return Math.min(GUEST_BADGE_MAX, Math.max(0, Math.round(count)));
  };
  var isGuestFilePath = (value) => value.length > 0 && value.length <= GUEST_FILE_PATH_MAX && !value.includes("\0") && !value.includes("\\");
  var isGuestRequestPath = (value) => {
    if (!value.startsWith("/") || value.includes("\0") || value.includes("\\") || value.includes("://")) {
      return false;
    }
    if (value.length > GUEST_REQUEST_PATH_MAX) {
      return false;
    }
    const segments = value.split("/");
    return !segments.some((segment) => segment === "." || segment === "..");
  };
  var serviceStatusSet = new Set(SERVICE_STATUS_VALUES);
  var isServiceStatusResult = (value) => Boolean(value && "status" in value && serviceStatusSet.has(String(value.status)) && !("body" in value));
  var isGuestRequestResult = (value) => Boolean(value && "status" in value && "body" in value && Number.isInteger(value.status));
  var isFileReadResult = (value) => Boolean(value && "content" in value && String(value.content) === value.content);
  var isFileWriteResult = (value) => Boolean(value && "written" in value && value.written === true);
  var isFileListResult = (value) => Boolean(value && "entries" in value && Array.isArray(value.entries));
  var fileStatKindSet = new Set(GUEST_FILE_STAT_KINDS);
  var isFileStatResult = (value) => Boolean(value && "kind" in value && "size" in value && fileStatKindSet.has(String(value.kind)) && Number.isFinite(value.size));
  var isGenerateResult = (value) => Boolean(value && "text" in value && String(value.text) === value.text && !("status" in value));
  var HOST_PUSH_TYPES = /* @__PURE__ */ new Set([
    "workspace",
    "ready",
    "directory",
    "session",
    "connection",
    "settings",
    "session-lifecycle",
    "item",
    "resolve",
    "action"
  ]);
  var asWireRecord = (data) => Object(data) === data ? data : null;
  var isNonEmptyString = (value) => String(value) === value && value.length > 0;
  var readResultMessage = (wire) => {
    if (!isNonEmptyString(wire.id))
      return null;
    if (wire.ok === true) {
      const message = {
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "result",
        id: wire.id,
        ok: true
      };
      if (Object(wire.payload) === wire.payload) {
        message.payload = wire.payload;
      }
      return message;
    }
    if (wire.ok === false && isNonEmptyString(wire.error)) {
      return {
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "result",
        id: wire.id,
        ok: false,
        error: wire.error,
        code: resolveHostRequestErrorCode(isNonEmptyString(wire.code) ? wire.code : void 0)
      };
    }
    return null;
  };
  var readHostMessage = (data) => {
    const wire = asWireRecord(data);
    if (!wire || wire.channel !== OPENCHAMBER_SDK_CHANNEL || wire.v !== OPENCHAMBER_SDK_API_VERSION)
      return null;
    if (wire.type === "result")
      return readResultMessage(wire);
    if (!HOST_PUSH_TYPES.has(String(wire.type)) || Object(wire.payload) !== wire.payload)
      return null;
    return wire;
  };

  // node_modules/@openchamber/sdk/dist/host.js
  var HostRequestError = class extends Error {
    constructor(code, message) {
      super(message);
      __publicField(this, "code");
      this.name = "HostRequestError";
      this.code = code;
    }
  };
  var rejectBadPath = () => Promise.reject(new HostRequestError("BAD_PATH", 'Request path must start with "/" and stay on the declared origin.'));
  var rejectBadFilePath = () => Promise.reject(new HostRequestError("BAD_PATH", `File path must be 1 to ${GUEST_FILE_PATH_MAX} characters without NUL or backslash.`));
  var nextId = (n) => {
    n.value += 1;
    return `oc-${n.value}`;
  };
  var connectHost = (options = {}) => {
    const target = options.target ?? ("window" in globalThis ? window : null);
    if (!target) {
      throw new HostRequestError("HOST_UNAVAILABLE", "No window. connectHost runs in a browser frame.");
    }
    const acceptSource = options.acceptSource ?? ((source2) => source2 === target.parent);
    const requestTimeoutMs = options.requestTimeoutMs ?? GUEST_REQUEST_TIMEOUT_MS;
    const readyListeners2 = /* @__PURE__ */ new Set();
    const directoryListeners = /* @__PURE__ */ new Set();
    const sessionListeners = /* @__PURE__ */ new Set();
    const lifecycleListeners = /* @__PURE__ */ new Set();
    const connectionListeners2 = /* @__PURE__ */ new Set();
    const settingsListeners = /* @__PURE__ */ new Set();
    const itemListeners = /* @__PURE__ */ new Set();
    let resolveHandler = null;
    let actionHandler = null;
    const pending = /* @__PURE__ */ new Map();
    const workspaceListeners = /* @__PURE__ */ new Map();
    let disposed = false;
    const ids = { value: 0 };
    let lastReady = null;
    let lastLifecycle = null;
    const lifecycleFromSession = (session) => {
      if (!session)
        return null;
      return {
        sessionId: session.id,
        phase: session.busy ? "started" : "completed"
      };
    };
    const post = (message) => {
      target.parent.postMessage(message, "*");
    };
    const emit2 = (listeners5, value) => {
      for (const listener of listeners5) {
        try {
          listener(value);
        } catch (error) {
          console.error(error);
        }
      }
    };
    const onMessage = (event) => {
      if (!(event instanceof MessageEvent))
        return;
      if (!acceptSource(event.source))
        return;
      const message = readHostMessage(event.data);
      if (!message)
        return;
      if (message.type === "workspace") {
        const listener = workspaceListeners.get(message.payload.subscriptionId);
        if (listener)
          emit2([listener], message.payload.snapshot);
        return;
      }
      if (message.type === "ready") {
        lastReady = message.payload;
        lastLifecycle = lifecycleFromSession(message.payload.session);
        emit2(readyListeners2, message.payload);
        emit2(directoryListeners, message.payload.directory);
        emit2(sessionListeners, message.payload.session);
        if (lastLifecycle) {
          emit2(lifecycleListeners, lastLifecycle);
        }
        emit2(connectionListeners2, message.payload.connection);
        emit2(settingsListeners, message.payload.settings);
        emit2(itemListeners, message.payload.item);
        return;
      }
      if (message.type === "directory") {
        if (lastReady) {
          lastReady = { ...lastReady, directory: message.payload.directory };
        }
        emit2(directoryListeners, message.payload.directory);
        return;
      }
      if (message.type === "session") {
        if (lastReady) {
          lastReady = { ...lastReady, session: message.payload.session };
        }
        if (!message.payload.session) {
          lastLifecycle = null;
        } else if (lastLifecycle?.sessionId !== message.payload.session.id) {
          lastLifecycle = lifecycleFromSession(message.payload.session);
        }
        emit2(sessionListeners, message.payload.session);
        return;
      }
      if (message.type === "session-lifecycle") {
        lastLifecycle = message.payload;
        emit2(lifecycleListeners, message.payload);
        return;
      }
      if (message.type === "connection") {
        if (lastReady) {
          lastReady = { ...lastReady, connection: message.payload.connection };
        }
        emit2(connectionListeners2, message.payload.connection);
        return;
      }
      if (message.type === "settings") {
        if (lastReady) {
          lastReady = { ...lastReady, settings: message.payload.settings };
        }
        emit2(settingsListeners, message.payload.settings);
        return;
      }
      if (message.type === "item") {
        if (lastReady) {
          lastReady = { ...lastReady, item: message.payload.item };
        }
        emit2(itemListeners, message.payload.item);
        return;
      }
      if (message.type === "action") {
        const answer = (payload) => {
          if (!disposed)
            post({
              channel: OPENCHAMBER_SDK_CHANNEL,
              v: OPENCHAMBER_SDK_API_VERSION,
              type: "action-result",
              id: message.id,
              payload
            });
        };
        const handler = actionHandler;
        if (!handler) {
          answer({ ok: false, error: "This extension does not handle background actions." });
          return;
        }
        Promise.resolve().then(() => handler(message.payload)).then(() => answer({ ok: true }), (error) => {
          const text3 = (error instanceof Error ? error.message : String(error)).trim();
          answer({ ok: false, error: (text3 || "Action failed.").slice(0, GUEST_RESOLVE_ERROR_MAX) });
        });
        return;
      }
      if (message.type === "resolve") {
        const answer = (payload) => {
          post({
            channel: OPENCHAMBER_SDK_CHANNEL,
            v: OPENCHAMBER_SDK_API_VERSION,
            type: "resolve-result",
            id: message.id,
            payload
          });
        };
        const handler = resolveHandler;
        if (!handler) {
          answer({ error: "This extension does not resolve commands." });
          return;
        }
        Promise.resolve().then(() => handler(message.payload)).then((item) => answer({ item: item ? clampAttachRequest(item) : null }), (error) => {
          const text3 = (error instanceof Error ? error.message : String(error)).trim();
          answer({ error: (text3 || "Command failed.").slice(0, GUEST_RESOLVE_ERROR_MAX) });
        });
        return;
      }
      const waiter = pending.get(message.id);
      if (!waiter)
        return;
      clearTimeout(waiter.timer);
      pending.delete(message.id);
      if (message.ok) {
        waiter.resolve(message.payload);
        return;
      }
      waiter.reject(new HostRequestError(message.code, message.error));
    };
    target.addEventListener("message", onMessage);
    post({
      channel: OPENCHAMBER_SDK_CHANNEL,
      v: OPENCHAMBER_SDK_API_VERSION,
      type: "hello"
    });
    const send = (message, timeoutMs = requestTimeoutMs) => {
      if (disposed || target.parent === target) {
        return Promise.reject(new HostRequestError("HOST_UNAVAILABLE", "No host frame. This page is not in an iframe."));
      }
      return new Promise((resolve, reject) => {
        const timer2 = setTimeout(() => {
          pending.delete(message.id);
          reject(new HostRequestError("HOST_TIMEOUT", "Host did not answer in time."));
        }, timeoutMs);
        pending.set(message.id, { resolve, reject, timer: timer2 });
        post(message);
      });
    };
    const request = (message) => send(message).then(() => void 0);
    const envelope = { channel: OPENCHAMBER_SDK_CHANNEL, v: OPENCHAMBER_SDK_API_VERSION };
    const requireIdentity = (value, maximum = 1024) => {
      if (!value.trim() || value.length > maximum)
        throw new HostRequestError("HOST_REJECTED", `Identity must contain 1 to ${maximum} characters.`);
    };
    const readWorkspace = async (query) => {
      if (query.kind !== "projects")
        requireIdentity(query.projectId);
      const result = await send({ ...envelope, type: "workspace-read", id: nextId(ids), payload: query });
      if (!result || !("kind" in result) || !("state" in result) || result.kind !== query.kind) {
        throw new HostRequestError("HOST_REJECTED", "Host did not return workspace data.");
      }
      return result;
    };
    const subscribeWorkspace = async (query, listener) => {
      if (query.kind !== "projects")
        requireIdentity(query.projectId);
      const subscriptionId = nextId(ids);
      workspaceListeners.set(subscriptionId, listener);
      try {
        await request({ ...envelope, type: "workspace-subscribe", id: nextId(ids), payload: { subscriptionId, query } });
      } catch (error) {
        workspaceListeners.delete(subscriptionId);
        if (!disposed)
          post({ ...envelope, type: "workspace-unsubscribe", id: nextId(ids), payload: { subscriptionId } });
        throw error;
      }
      return () => {
        if (!workspaceListeners.delete(subscriptionId) || disposed)
          return;
        post({ ...envelope, type: "workspace-unsubscribe", id: nextId(ids), payload: { subscriptionId } });
      };
    };
    const storage = async (payload) => {
      if ("key" in payload && (payload.key.length === 0 || payload.key.length > GUEST_STORAGE_KEY_MAX)) {
        throw new HostRequestError("HOST_REJECTED", "Storage key must contain 1 to 128 characters.");
      }
      if (payload.op === "set" && !isJsonValue(payload.value)) {
        throw new HostRequestError("HOST_REJECTED", "Storage values must be JSON.");
      }
      if (payload.op === "set" && new TextEncoder().encode(JSON.stringify(payload.value)).length > GUEST_STORAGE_VALUE_BYTES) {
        throw new HostRequestError("HOST_REJECTED", "Storage value exceeds 64 KiB.");
      }
      const result = await send({ ...envelope, type: "storage", id: nextId(ids), payload });
      if (!result || !("storage" in result) || result.op !== payload.op)
        throw new HostRequestError("HOST_REJECTED", "Host did not return storage data.");
      return result;
    };
    return {
      onAction: (handler) => {
        actionHandler = handler;
        return () => {
          if (actionHandler === handler)
            actionHandler = null;
        };
      },
      listProjects: async () => {
        const result = await readWorkspace({ kind: "projects" });
        if (result.kind !== "projects")
          throw new HostRequestError("HOST_REJECTED", "Expected projects.");
        return result;
      },
      listWorktrees: async (projectId) => {
        const result = await readWorkspace({ kind: "worktrees", projectId });
        if (result.kind !== "worktrees")
          throw new HostRequestError("HOST_REJECTED", "Expected worktrees.");
        return result;
      },
      listSessions: async (projectId) => {
        const result = await readWorkspace({ kind: "sessions", projectId });
        if (result.kind !== "sessions")
          throw new HostRequestError("HOST_REJECTED", "Expected sessions.");
        return result;
      },
      onProjects: (listener) => subscribeWorkspace({ kind: "projects" }, (snapshot) => {
        if (snapshot.kind === "projects")
          listener(snapshot);
      }),
      onWorktrees: (projectId, listener) => subscribeWorkspace({ kind: "worktrees", projectId }, (snapshot) => {
        if (snapshot.kind === "worktrees")
          listener(snapshot);
      }),
      onSessions: (projectId, listener) => subscribeWorkspace({ kind: "sessions", projectId }, (snapshot) => {
        if (snapshot.kind === "sessions")
          listener(snapshot);
      }),
      openSession: async (sessionId) => {
        requireIdentity(sessionId);
        await request({ ...envelope, type: "open-session", id: nextId(ids), payload: { sessionId } });
      },
      storage: {
        get: async (key) => {
          const result = await storage({ op: "get", key });
          return result.op === "get" && result.found ? result.value : void 0;
        },
        set: async (key, value) => {
          await storage({ op: "set", key, value });
        },
        delete: async (key) => {
          await storage({ op: "delete", key });
        },
        keys: async () => {
          const result = await storage({ op: "keys" });
          if (result.op !== "keys")
            throw new HostRequestError("HOST_REJECTED", "Expected storage keys.");
          return result.keys;
        }
      },
      onReady: (listener) => {
        readyListeners2.add(listener);
        if (lastReady)
          listener(lastReady);
        return () => {
          readyListeners2.delete(listener);
        };
      },
      onDirectory: (listener) => {
        directoryListeners.add(listener);
        if (lastReady)
          listener(lastReady.directory);
        return () => {
          directoryListeners.delete(listener);
        };
      },
      onSession: (listener) => {
        sessionListeners.add(listener);
        if (lastReady)
          listener(lastReady.session);
        return () => {
          sessionListeners.delete(listener);
        };
      },
      onSessionLifecycle: (listener) => {
        lifecycleListeners.add(listener);
        if (lastLifecycle)
          listener(lastLifecycle);
        return () => {
          lifecycleListeners.delete(listener);
        };
      },
      onConnection: (listener) => {
        connectionListeners2.add(listener);
        if (lastReady)
          listener(lastReady.connection);
        return () => {
          connectionListeners2.delete(listener);
        };
      },
      onSettings: (listener) => {
        settingsListeners.add(listener);
        if (lastReady)
          listener(lastReady.settings);
        return () => {
          settingsListeners.delete(listener);
        };
      },
      onItem: (listener) => {
        itemListeners.add(listener);
        if (lastReady)
          listener(lastReady.item);
        return () => {
          itemListeners.delete(listener);
        };
      },
      onResolve: (handler) => {
        resolveHandler = handler;
        return () => {
          if (resolveHandler === handler)
            resolveHandler = null;
        };
      },
      toast: (payload) => {
        const message = payload.message.trim();
        if (!message || message.length > GUEST_TOAST_MAX) {
          return Promise.reject(new HostRequestError("HOST_REJECTED", `Toast message must contain 1 to ${GUEST_TOAST_MAX} characters.`));
        }
        if (payload.copy && payload.copy !== true && (!payload.copy.text.length || payload.copy.text.length > GUEST_CLIPBOARD_TEXT_MAX)) {
          return Promise.reject(new HostRequestError("HOST_REJECTED", `Toast copy text must contain 1 to ${GUEST_CLIPBOARD_TEXT_MAX} characters.`));
        }
        return request({
          channel: OPENCHAMBER_SDK_CHANNEL,
          v: OPENCHAMBER_SDK_API_VERSION,
          type: "toast",
          id: nextId(ids),
          payload: { ...payload, message }
        });
      },
      openUrl: (url) => request({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "open-url",
        id: nextId(ids),
        payload: { url }
      }),
      openSurface: (surfaceId) => request({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "open-surface",
        id: nextId(ids),
        payload: { surfaceId }
      }),
      writeClipboard: (text3) => request({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "clipboard-write",
        id: nextId(ids),
        payload: { text: text3 }
      }),
      compose: (payload) => request({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "compose",
        id: nextId(ids),
        payload
      }),
      attach: (payload) => request({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "attach",
        id: nextId(ids),
        payload: clampAttachRequest(payload)
      }),
      startSession: async (payload) => {
        if (payload.projectId !== void 0)
          requireIdentity(payload.projectId);
        const worktree = payload.worktree;
        if (worktree && worktree !== true) {
          if (worktree.kind === "existing")
            requireIdentity(worktree.directory);
          else {
            if (worktree.name !== void 0)
              requireIdentity(worktree.name, 200);
            if (worktree.baseBranch !== void 0)
              requireIdentity(worktree.baseBranch, 200);
          }
        }
        const result = await send({
          channel: OPENCHAMBER_SDK_CHANNEL,
          v: OPENCHAMBER_SDK_API_VERSION,
          type: "start-session",
          id: nextId(ids),
          payload: clampStartSessionRequest(payload)
        }, options.requestTimeoutMs ?? 18e4);
        if (!isStartSessionResult(result)) {
          throw new HostRequestError("HOST_REJECTED", "Host did not return a session.");
        }
        return result;
      },
      prompt: (payload) => send({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "prompt",
        id: nextId(ids),
        payload: clampPromptRequest(payload)
      }).then((result) => {
        if (!isPromptResult(result)) {
          throw new HostRequestError("HOST_REJECTED", "Host did not return a prompt result.");
        }
        return result;
      }),
      sessionLink: (payload) => request({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "session-link",
        id: nextId(ids),
        payload: clampAttachRequest(payload)
      }),
      close: () => request({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "close",
        id: nextId(ids)
      }),
      oauthStart: () => request({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "oauth-start",
        id: nextId(ids)
      }),
      oauthDisconnect: () => request({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "oauth-disconnect",
        id: nextId(ids)
      }),
      request: (payload) => (isGuestRequestPath(payload.path) ? send({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "request",
        id: nextId(ids),
        payload
      }) : rejectBadPath()).then((result) => {
        if (!isGuestRequestResult(result)) {
          throw new HostRequestError("HOST_REJECTED", "Host request result was empty.");
        }
        return result;
      }),
      serviceRequest: (payload) => (isGuestRequestPath(payload.path) ? send({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "service-request",
        id: nextId(ids),
        payload
      }) : rejectBadPath()).then((result) => {
        if (!isGuestRequestResult(result)) {
          throw new HostRequestError("HOST_REJECTED", "Host service request result was empty.");
        }
        return result;
      }),
      serviceStatus: () => send({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "service-status",
        id: nextId(ids)
      }).then((result) => {
        if (!isServiceStatusResult(result)) {
          throw new HostRequestError("HOST_REJECTED", "Host did not return service status.");
        }
        return result;
      }),
      readFile: (path) => (isGuestFilePath(path) ? send({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "file-read",
        id: nextId(ids),
        payload: { path }
      }) : rejectBadFilePath()).then((result) => {
        if (!isFileReadResult(result)) {
          throw new HostRequestError("HOST_REJECTED", "Host did not return file content.");
        }
        return result;
      }),
      writeFile: (path, content) => {
        if (!isGuestFilePath(path)) {
          return rejectBadFilePath();
        }
        if (content.length > GUEST_FILE_CONTENT_MAX) {
          return Promise.reject(new HostRequestError("FILE_TOO_LARGE", `Content is over ${GUEST_FILE_CONTENT_MAX} characters.`));
        }
        return send({
          channel: OPENCHAMBER_SDK_CHANNEL,
          v: OPENCHAMBER_SDK_API_VERSION,
          type: "file-write",
          id: nextId(ids),
          payload: { path, content }
        }).then((result) => {
          if (!isFileWriteResult(result)) {
            throw new HostRequestError("HOST_REJECTED", "Host did not confirm the write.");
          }
          return result;
        });
      },
      listDir: (path) => (isGuestFilePath(path) ? send({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "file-list",
        id: nextId(ids),
        payload: { path }
      }) : rejectBadFilePath()).then((result) => {
        if (!isFileListResult(result)) {
          throw new HostRequestError("HOST_REJECTED", "Host did not return directory entries.");
        }
        return result;
      }),
      stat: (path) => (isGuestFilePath(path) ? send({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "file-stat",
        id: nextId(ids),
        payload: { path }
      }) : rejectBadFilePath()).then((result) => {
        if (!isFileStatResult(result)) {
          throw new HostRequestError("HOST_REJECTED", "Host did not return file status.");
        }
        return result;
      }),
      generate: (input) => {
        const prompt = input.prompt.trim();
        const system = input.system?.trim();
        if (prompt.length === 0 || prompt.length > GUEST_GENERATE_PROMPT_MAX) {
          return Promise.reject(new HostRequestError("HOST_REJECTED", `Prompt must be 1 to ${GUEST_GENERATE_PROMPT_MAX} characters.`));
        }
        if (system !== void 0 && (system.length === 0 || system.length > GUEST_GENERATE_SYSTEM_MAX)) {
          return Promise.reject(new HostRequestError("HOST_REJECTED", `System prompt must be 1 to ${GUEST_GENERATE_SYSTEM_MAX} characters.`));
        }
        const maxOutputTokens = input.maxOutputTokens === void 0 ? void 0 : Math.min(GUEST_GENERATE_OUTPUT_TOKENS_MAX, Math.max(1, Math.floor(input.maxOutputTokens)));
        if (maxOutputTokens !== void 0 && !Number.isFinite(maxOutputTokens)) {
          return Promise.reject(new HostRequestError("HOST_REJECTED", "maxOutputTokens must be a number."));
        }
        const payload = { prompt };
        if (system !== void 0)
          payload.system = system;
        if (maxOutputTokens !== void 0)
          payload.maxOutputTokens = maxOutputTokens;
        return send({
          channel: OPENCHAMBER_SDK_CHANNEL,
          v: OPENCHAMBER_SDK_API_VERSION,
          type: "generate",
          id: nextId(ids),
          payload
        }, options.requestTimeoutMs ?? GUEST_GENERATE_TIMEOUT_MS).then((result) => {
          if (!isGenerateResult(result)) {
            throw new HostRequestError("HOST_REJECTED", "Host did not return generated text.");
          }
          return result;
        });
      },
      setBadge: (count) => request({
        channel: OPENCHAMBER_SDK_CHANNEL,
        v: OPENCHAMBER_SDK_API_VERSION,
        type: "badge",
        id: nextId(ids),
        payload: { count: clampBadgeCount(count) }
      }),
      dispose: () => {
        for (const subscriptionId of workspaceListeners.keys()) {
          post({ ...envelope, type: "workspace-unsubscribe", id: nextId(ids), payload: { subscriptionId } });
        }
        workspaceListeners.clear();
        disposed = true;
        resolveHandler = null;
        actionHandler = null;
        target.removeEventListener("message", onMessage);
        for (const waiter of pending.values()) {
          clearTimeout(waiter.timer);
          waiter.reject(new HostRequestError("HOST_UNAVAILABLE", "Host client was disposed."));
        }
        pending.clear();
        readyListeners2.clear();
        directoryListeners.clear();
        sessionListeners.clear();
        lifecycleListeners.clear();
        connectionListeners2.clear();
        settingsListeners.clear();
        itemListeners.clear();
      }
    };
  };

  // src/utils/dom.ts
  function el2(tag, className, text3) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text3 !== void 0) node.textContent = text3;
    return node;
  }
  var uid = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;

  // src/utils/format.ts
  var pad2 = (n) => String(n).padStart(2, "0");
  function formatTimer(ms) {
    const total = Math.max(0, Math.floor(ms / 1e3));
    const hours = Math.floor(total / 3600);
    const text3 = `${pad2(Math.floor(total % 3600 / 60))}:${pad2(total % 60)}`;
    return hours > 0 ? `${hours}:${text3}` : text3;
  }
  function formatSegTime(ms) {
    const total = Math.max(0, Math.floor(ms / 1e3));
    return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
  }
  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  function clampText(text3, max) {
    return text3.length <= max ? text3 : `${text3.slice(0, max - 1)}\u2026`;
  }
  function formatDateTime(date = /* @__PURE__ */ new Date()) {
    const text3 = `${date.getFullYear()}\u5E74${date.getMonth() + 1}\u6708${date.getDate()}\u65E5`;
    return `${text3} ${date.getHours()}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}\u79D2`;
  }
  function dateLine() {
    const d = /* @__PURE__ */ new Date();
    return `${d.getMonth() + 1}\u6708${d.getDate()}\u65E5 \xB7 ${d.toLocaleDateString("zh-CN", { weekday: "long" })}`;
  }
  function formatStamp(date = /* @__PURE__ */ new Date()) {
    const day = `${date.getFullYear()}\u5E74${date.getMonth() + 1}\u6708${date.getDate()}\u65E5`;
    return `${day} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
  }
  var CLOCK_PATTERN = /(\d{1,2}):(\d{2})/g;
  var FULL_DAY_PATTERN = /(\d{4})年(\d{1,2})月(\d{1,2})日/;
  var MONTH_DAY_PATTERN = /(\d{1,2})月(\d{1,2})日/;
  var DATE_VALUE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
  var isoDay = (year, month, day) => `${year}-${pad2(month)}-${pad2(day)}`;
  function parseMeetingTime(text3) {
    const clocks = [...text3.matchAll(CLOCK_PATTERN)].map((match) => `${pad2(Number(match[1]))}:${match[2]}`);
    const full = FULL_DAY_PATTERN.exec(text3);
    const partial = full ? null : MONTH_DAY_PATTERN.exec(text3);
    const date = full ? isoDay(Number(full[1]), Number(full[2]), Number(full[3])) : partial ? isoDay((/* @__PURE__ */ new Date()).getFullYear(), Number(partial[1]), Number(partial[2])) : "";
    return { date, start: clocks[0] ?? "", end: clocks[1] ?? "" };
  }
  function dayText(value) {
    const match = DATE_VALUE_PATTERN.exec(value);
    return match ? `${Number(match[1])}\u5E74${Number(match[2])}\u6708${Number(match[3])}\u65E5` : "";
  }
  function nextDayText(value) {
    const match = DATE_VALUE_PATTERN.exec(value);
    if (!match) return "";
    const next = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1);
    return `${next.getFullYear()}\u5E74${next.getMonth() + 1}\u6708${next.getDate()}\u65E5`;
  }
  function windowText(fields) {
    const { start, end } = fields;
    if (!start || !end) return start || end;
    if (end >= start) return `${start} \u5230 ${end}`;
    const next = nextDayText(fields.date);
    return next ? `${start} \u5230 ${next} ${end}` : `${start} \u5230 ${end}`;
  }
  function composeMeetingTime(fields) {
    return [dayText(fields.date), windowText(fields)].filter(Boolean).join(" ");
  }
  function formatWindow(startMs, endMs) {
    const start = new Date(startMs);
    const end = new Date(endMs);
    const day = (date) => `${date.getFullYear()}\u5E74${date.getMonth() + 1}\u6708${date.getDate()}\u65E5`;
    const clock = (date) => `${date.getHours()}:${pad2(date.getMinutes())}`;
    const head = `${day(start)} ${clock(start)}`;
    return day(start) === day(end) ? `${head} \u5230 ${clock(end)}` : `${head} \u5230 ${day(end)} ${clock(end)}`;
  }

  // src/openchamber/host.ts
  var client = null;
  try {
    client = connectHost();
  } catch {
    client = null;
  }
  var host = client;
  var ready = false;
  var isHostReady = () => ready;
  var readyListeners = /* @__PURE__ */ new Set();
  function subscribeReady(listener) {
    readyListeners.add(listener);
    return () => {
      readyListeners.delete(listener);
    };
  }
  var connection = { connected: false, account: "" };
  var connectionListeners = /* @__PURE__ */ new Set();
  var hostConnection = () => connection;
  function subscribeConnection(listener) {
    connectionListeners.add(listener);
    return () => {
      connectionListeners.delete(listener);
    };
  }
  function applyConnection(next) {
    connection = { connected: Boolean(next?.connected), account: next?.account ?? "" };
    for (const listener of connectionListeners) listener();
  }
  var toastHost = document.getElementById("cm-toasts");
  function localToast(kind, message) {
    if (!toastHost) return;
    const node = el2("div", "cm-toast", message);
    node.dataset.tone = kind;
    toastHost.appendChild(node);
    window.setTimeout(() => node.remove(), 2800);
  }
  function notify(kind, message) {
    const text3 = clampText(message, 180);
    if (host && ready) {
      void host.toast({ kind, message: text3 }).catch(() => localToast(kind, text3));
      return;
    }
    localToast(kind, text3);
  }
  async function hostCall(label, run) {
    if (!host) {
      notify("error", "\u672A\u8FDE\u63A5 OpenChamber \u5BBF\u4E3B");
      return null;
    }
    try {
      return await run(host);
    } catch (error) {
      const detail = error instanceof HostRequestError ? `${error.code}: ${error.message}` : String(error);
      notify("error", `${label}\u5931\u8D25 \xB7 ${detail}`);
      return null;
    }
  }
  function initHost(onReady) {
    if (!host) return;
    host.onReady((ctx) => {
      ready = true;
      applyHostReady(ctx, document.documentElement);
      applyConnection(ctx.connection);
      for (const listener of readyListeners) listener();
      onReady?.();
    });
    host.onConnection((next) => applyConnection(next));
  }
  function disposeHost() {
    host?.dispose();
  }

  // src/openchamber/service.ts
  var ServiceError = class extends Error {
    constructor(code, message) {
      super(message);
      this.name = "ServiceError";
      this.code = code;
    }
  };
  var HOST_CODE_TEXT = {
    NO_SERVICE: "\u672C\u5730\u670D\u52A1\u672A\u8FD0\u884C\u6216\u672A\u83B7\u6388\u6743\uFF1A\u8BF7\u5728 \u8BBE\u7F6E \u2192 \u6269\u5C55 \u4E2D\u5141\u8BB8\u300C\u4F1A\u8BAE\u300D\u4F7F\u7528\u672C\u5730\u670D\u52A1",
    DISABLED: "\u6269\u5C55\u5DF2\u5728 \u8BBE\u7F6E \u2192 \u6269\u5C55 \u4E2D\u88AB\u6682\u505C",
    SERVICE_FAILED: "\u672C\u5730\u670D\u52A1\u542F\u52A8\u5931\u8D25\uFF0C\u8BF7\u67E5\u770B\u6269\u5C55\u65E5\u5FD7\u540E\u91CD\u8BD5",
    HOST_TIMEOUT: "\u672C\u5730\u670D\u52A1\u54CD\u5E94\u8D85\u65F6\uFF0C\u8BF7\u91CD\u8BD5",
    HOST_UNAVAILABLE: "\u672A\u8FDE\u63A5 OpenChamber \u5BBF\u4E3B\uFF0C\u672C\u5730\u6570\u636E\u5E93\u4E0D\u53EF\u7528",
    HOST_REJECTED: "\u5BBF\u4E3B\u62D2\u7EDD\u4E86\u8FD9\u6B21\u8C03\u7528",
    DISCONNECTED: "\u4E0E\u5BBF\u4E3B\u7684\u8FDE\u63A5\u5DF2\u65AD\u5F00",
    BAD_PATH: "\u8BF7\u6C42\u8DEF\u5F84\u4E0D\u5408\u6CD5"
  };
  var OUT_OF_DATE_TEXT = "\u672C\u5730\u670D\u52A1\u4ECD\u662F\u65E7\u7248\u672C\uFF08\u6269\u5C55\u66F4\u65B0\u524D\u542F\u52A8\u7684\u8FDB\u7A0B\uFF09\uFF1A\u8BF7\u5728 OpenChamber \u7684 \u8BBE\u7F6E \u2192 \u6269\u5C55 \u4E2D\u628A\u300C\u4F1A\u8BAE\u300D\u6682\u505C\u540E\u518D\u542F\u7528\uFF0C\u6216\u91CD\u542F OpenChamber";
  var UNKNOWN_ROUTE_PREFIX = "\u672A\u77E5\u63A5\u53E3";
  var SAVED_KEY = "cm-service-access";
  var LOCAL_PORT = 41933;
  var PROBE_TIMEOUT_MS = 1500;
  var direct = null;
  var source = null;
  var probe = null;
  var localBase = () => `http://127.0.0.1:${LOCAL_PORT}`;
  async function probeLocalService() {
    const base = localBase();
    try {
      const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
      probe = { base, authorized: response.ok };
      if (response.ok) {
        direct = { base, token: null };
        source = "local";
      }
    } catch {
      probe = null;
    }
  }
  function injectedAccess() {
    const raw = window.__CM_SERVICE_ACCESS__;
    if (!raw || raw.panel !== true) return null;
    return { base: window.location.origin, token: null };
  }
  function queryAccess() {
    try {
      const params = new URLSearchParams(window.location.search);
      const token = params.get("token");
      if (!token) return null;
      return { base: params.get("base") ?? window.location.origin, token };
    } catch {
      return null;
    }
  }
  function savedAccess() {
    try {
      const raw = window.localStorage.getItem(SAVED_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (typeof parsed?.base !== "string" || !parsed.base) return null;
      return { base: parsed.base, token: typeof parsed.token === "string" && parsed.token ? parsed.token : null };
    } catch {
      return null;
    }
  }
  function saveAccess(access) {
    try {
      window.localStorage.setItem(SAVED_KEY, JSON.stringify(access));
    } catch {
    }
  }
  function stripAccessQuery() {
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has("token") && !url.searchParams.has("base")) return;
      url.searchParams.delete("token");
      url.searchParams.delete("base");
      window.history.replaceState(null, "", url.toString());
    } catch {
    }
  }
  async function initDirectService() {
    const injected = injectedAccess();
    if (injected) {
      direct = injected;
      source = "injected";
      return;
    }
    const fromQuery = queryAccess();
    if (fromQuery) {
      direct = fromQuery;
      source = "params";
      saveAccess(fromQuery);
      stripAccessQuery();
      return;
    }
    const saved = savedAccess();
    if (saved) {
      direct = saved;
      source = "saved";
      return;
    }
    await probeLocalService();
  }
  var directAccessSource = () => source;
  var directAccess = () => direct ? { base: direct.base, hasToken: direct.token !== null } : null;
  function clearDirectService() {
    if (source === "injected") return;
    direct = null;
    source = null;
    try {
      window.localStorage.removeItem(SAVED_KEY);
    } catch {
    }
  }
  var isLocalAutoAccess = () => source === "local";
  function setDirectService(base, token) {
    const trimmed = base.trim().replace(/\/+$/, "");
    if (!trimmed) return { ok: false, reason: "\u8BF7\u586B\u5199\u672C\u5730\u670D\u52A1\u5730\u5740" };
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      return { ok: false, reason: "\u670D\u52A1\u5730\u5740\u683C\u5F0F\u4E0D\u5BF9\uFF0C\u5E94\u5F62\u5982 http://127.0.0.1:45917" };
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, reason: "\u670D\u52A1\u5730\u5740\u5FC5\u987B\u662F http(s) \u5730\u5740" };
    }
    const secret = token.trim();
    if (!secret) return { ok: false, reason: "\u8BF7\u586B\u5199\u8BBF\u95EE\u4EE4\u724C" };
    const access = { base: trimmed, token: secret };
    direct = access;
    source = "saved";
    saveAccess(access);
    return { ok: true, base: trimmed };
  }
  var hasDirectService = () => direct !== null;
  var isServiceUsable = () => host !== null && isHostReady() || direct !== null;
  async function localServiceStatus() {
    if (direct) {
      try {
        const response = await fetch(`${direct.base}/health`, {
          headers: direct.token ? { authorization: `Bearer ${direct.token}` } : void 0,
          signal: AbortSignal.timeout(2e3)
        });
        return response.ok ? "ready" : "failed";
      } catch {
        return "failed";
      }
    }
    if (!host) return null;
    try {
      const result = await host.serviceStatus();
      return result.status;
    } catch {
      return null;
    }
  }
  async function directRequest(method, path, body, query) {
    if (!direct) throw new ServiceError("HOST_UNAVAILABLE", HOST_CODE_TEXT.HOST_UNAVAILABLE);
    const url = new URL(`${direct.base}${path}`);
    for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
    const headers = { "content-type": "application/json" };
    if (direct.token) headers.authorization = `Bearer ${direct.token}`;
    let response;
    try {
      response = await fetch(url, {
        method,
        headers,
        body: body === void 0 ? void 0 : JSON.stringify(body)
      });
    } catch (error) {
      throw new ServiceError(
        "SERVICE_FAILED",
        `\u8FDE\u4E0D\u4E0A\u672C\u5730\u670D\u52A1\uFF08${direct.base}\uFF09\uFF1A${error instanceof Error ? error.message : String(error)}`
      );
    }
    if (response.status === 401) {
      throw new ServiceError(
        "UNAUTHORIZED",
        direct.token ? "\u63A5\u5165\u4EE4\u724C\u5DF2\u5931\u6548\uFF1A\u8BF7\u5728 OpenChamber \u7684\u300C\u8BBE\u7F6E \u2192 \u672C\u5730\u6570\u636E\u5E93\u300D\u91CD\u65B0\u590D\u5236\u63A5\u5165\u53C2\u6570" : "\u72EC\u7ACB\u8BBF\u95EE\u51ED\u636E\u5DF2\u5931\u6548\uFF1A\u8BF7\u5237\u65B0\u672C\u9875\uFF08\u9875\u9762\u7531\u672C\u5730\u670D\u52A1\u6258\u7BA1\u65F6\u4F1A\u81EA\u52A8\u7EED\u671F\uFF09"
      );
    }
    return { status: response.status, body: await response.text() };
  }
  async function serviceRequest(method, path, body, query) {
    let result;
    if (host !== null && isHostReady()) {
      try {
        result = await host.serviceRequest({
          method,
          path,
          query,
          body: body === void 0 ? void 0 : JSON.stringify(body)
        });
      } catch (error) {
        if (error instanceof HostRequestError) {
          throw new ServiceError(error.code, HOST_CODE_TEXT[error.code] ?? error.message);
        }
        throw new ServiceError("UNKNOWN", error instanceof Error ? error.message : String(error));
      }
    } else {
      result = await directRequest(method, path, body, query);
    }
    const payload = parsePayload(result.body);
    if (result.status < 200 || result.status >= 300) {
      const failure = asErrorBody(payload);
      const code = typeof failure?.code === "string" ? failure.code : `HTTP_${result.status}`;
      const detail = typeof failure?.error === "string" ? failure.error : `\u672C\u5730\u670D\u52A1\u8FD4\u56DE ${result.status}`;
      if (code === "NOT_FOUND" && detail.startsWith(UNKNOWN_ROUTE_PREFIX)) {
        throw new ServiceError("SERVICE_OUT_OF_DATE", `${OUT_OF_DATE_TEXT}\uFF08\u7F3A\u5C11\u63A5\u53E3 ${method} ${path}\uFF09`);
      }
      throw new ServiceError(code, detail);
    }
    return payload;
  }
  function asErrorBody(value) {
    return typeof value === "object" && value !== null ? value : null;
  }
  function parsePayload(body) {
    if (!body) return null;
    try {
      return JSON.parse(body);
    } catch {
      throw new ServiceError("BAD_RESPONSE", "\u672C\u5730\u670D\u52A1\u8FD4\u56DE\u4E86\u65E0\u6CD5\u89E3\u6790\u7684\u54CD\u5E94");
    }
  }
  function describeServiceError(error) {
    if (error instanceof ServiceError) return error.message;
    if (error instanceof HostRequestError) return HOST_CODE_TEXT[error.code] ?? error.message;
    return error instanceof Error && error.message ? error.message : String(error);
  }
  async function describeServiceUnavailable() {
    const status = await localServiceStatus();
    if (status === null) {
      if (probe?.authorized) {
        return `\u672C\u5730\u670D\u52A1\uFF08${probe.base}\uFF09\u6682\u65F6\u4E0D\u53EF\u7528\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5`;
      }
      if (probe) {
        return `\u68C0\u6D4B\u5230\u672C\u5730\u670D\u52A1\uFF08${probe.base}\uFF09\uFF0C\u4F46\u5F53\u524D\u9875\u9762\u672A\u83B7\u6388\u6743\uFF1A\u8BF7\u5728 OpenChamber\u300C\u8BBE\u7F6E \u2192 \u672C\u5730\u6570\u636E\u5E93\u300D\u91CC\u6253\u5F00\u300C\u5141\u8BB8\u672C\u673A\u7F51\u9875\u76F4\u63A5\u8BBF\u95EE\u6570\u636E\u5E93\u300D\uFF0C\u6216\u590D\u5236\u300C\u63A5\u5165\u53C2\u6570\u300D\u62FC\u5230\u672C\u9875\u5730\u5740\u540E\u6253\u5F00\u4E00\u6B21`;
      }
      return "\u5F53\u524D\u9875\u9762\u6CA1\u6709\u8FDE\u4E0A\u672C\u5730\u670D\u52A1\uFF1A\u53EF\u5728 OpenChamber\u300C\u8BBE\u7F6E \u2192 \u672C\u5730\u6570\u636E\u5E93\u300D\u6253\u5F00\u6258\u7BA1\u5730\u5740\uFF0C\u6216\u542F\u7528\u300C\u5141\u8BB8\u672C\u673A\u7F51\u9875\u76F4\u63A5\u8BBF\u95EE\u6570\u636E\u5E93\u300D\u540E\u5237\u65B0\u672C\u9875";
    }
    if (status === "failed") return "\u672C\u5730\u670D\u52A1\u542F\u52A8\u5931\u8D25\uFF0C\u8BF7\u67E5\u770B\u6269\u5C55\u65E5\u5FD7\u540E\u91CD\u8BD5";
    if (status === "stopped" || status === "starting") return "\u672C\u5730\u670D\u52A1\u5C1A\u672A\u5C31\u7EEA\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5";
    return "\u8BF7\u5728 \u8BBE\u7F6E \u2192 \u6269\u5C55 \u4E2D\u5141\u8BB8\u300C\u4F1A\u8BAE\u300D\u4F7F\u7528\u672C\u5730\u670D\u52A1";
  }

  // src/openchamber/environment.ts
  var listeners = /* @__PURE__ */ new Set();
  function emit() {
    for (const listener of listeners) listener();
  }
  function subscribeRuntime(listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }
  var permission = "unknown";
  var blocked = false;
  function markMicBlocked() {
    if (blocked) return;
    blocked = true;
    emit();
  }
  subscribeReady(emit);
  if (typeof navigator.permissions?.query === "function") {
    try {
      void navigator.permissions.query({ name: "microphone" }).then((status) => {
        permission = status.state;
        status.addEventListener?.("change", () => {
          permission = status.state;
          emit();
        });
        emit();
      }).catch(() => void 0);
    } catch {
    }
  }
  function isEmbedded() {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }
  function currentUrl() {
    try {
      const href = window.location.href;
      return /^https?:\/\//i.test(href) ? href : null;
    } catch {
      return null;
    }
  }
  function runtimeInfo() {
    const embedded = isEmbedded();
    const hostReady = isHostReady();
    const mode = embedded || hostReady ? "extension" : "standalone";
    const secure = window.isSecureContext === true;
    const micApi = typeof navigator.mediaDevices?.getUserMedia === "function";
    const micUsable = micApi && permission !== "denied" && !blocked;
    const hostCapture = mode === "extension" && isServiceUsable();
    const url = currentUrl();
    const hostLine = hostReady ? "\u5BBF\u4E3B\u8FDE\u63A5\uFF1A\u5DF2\u5C31\u7EEA" : "\u5BBF\u4E3B\u8FDE\u63A5\uFF1A\u672A\u5C31\u7EEA\uFF08\u5BBF\u4E3B\u80FD\u529B\u7A0D\u540E\u53EF\u7528\uFF09";
    const dbLine = hasDirectService() ? isLocalAutoAccess() ? "\u672C\u5730\u6570\u636E\u5E93\uFF1A\u53EF\u8BFB\u5199\uFF08\u5DF2\u6309\u56FA\u5B9A\u5730\u5740 http://127.0.0.1:41933 \u81EA\u52A8\u63A5\u5165\uFF09" : "\u672C\u5730\u6570\u636E\u5E93\uFF1A\u53EF\u8BFB\u5199\uFF08\u5F53\u524D\u9875\u9762\u7531\u672C\u5730\u670D\u52A1\u6258\u7BA1\uFF09" : isServiceUsable() ? "\u672C\u5730\u6570\u636E\u5E93\uFF1A\u901A\u8FC7\u5BBF\u4E3B\u4EE3\u7406\u8BBF\u95EE" : "\u672C\u5730\u6570\u636E\u5E93\uFF1A\u4E0D\u53EF\u7528\uFF1B\u53EF\u5728 OpenChamber \u9762\u677F\u7684\u300C\u8BBE\u7F6E \u2192 \u672C\u5730\u6570\u636E\u5E93\u300D\u91CC\u6253\u5F00\u6258\u7BA1\u5730\u5740\uFF0C\u6216\u5F00\u542F\u300C\u5141\u8BB8\u672C\u673A\u7F51\u9875\u76F4\u63A5\u8BBF\u95EE\u6570\u636E\u5E93\u300D";
    const micLine = !micApi ? "\u9EA6\u514B\u98CE\uFF1A\u4E0D\u53EF\u7528\uFF08\u5F53\u524D\u4E0A\u4E0B\u6587\u6CA1\u6709\u5F00\u653E\u9EA6\u514B\u98CE API\uFF09" : permission === "denied" ? "\u9EA6\u514B\u98CE\uFF1A\u9762\u677F\u4E0D\u53EF\u7528\uFF08sandbox iframe \u6216\u7AD9\u70B9\u6743\u9650\u672A\u653E\u884C\uFF09\uFF0C\u6539\u7531\u672C\u5730\u670D\u52A1\u91C7\u96C6" : blocked ? "\u9EA6\u514B\u98CE\uFF1A\u91C7\u96C6\u5931\u8D25\uFF08\u89C1\u5F55\u97F3\u9875\u5F02\u5E38\u63D0\u793A\uFF09" : permission === "granted" ? "\u9EA6\u514B\u98CE\uFF1A\u5DF2\u6388\u6743\uFF08\u9762\u677F\u53EF\u76F4\u63A5\u91C7\u96C6\uFF09" : "\u9EA6\u514B\u98CE\uFF1A\u53EF\u7528\uFF0C\u9996\u6B21\u5F55\u97F3\u65F6\u6D4F\u89C8\u5668\u4F1A\u8BF7\u6C42\u6388\u6743";
    if (mode === "extension") {
      return {
        mode,
        label: "\u6269\u5C55\u65B9\u5F0F",
        summary: "\u5F53\u524D\u901A\u8FC7 OpenChamber \u6269\u5C55\u65B9\u5F0F\u8BBF\u95EE",
        details: [
          "\u8FD0\u884C\u65B9\u5F0F\uFF1AOpenChamber \u9762\u677F\uFF08\u5BBF\u4E3B iframe\uFF09",
          hostLine,
          "\u5BBF\u4E3B\u80FD\u529B\uFF1A\u4F1A\u8BDD\u3001\u6587\u4EF6\u3001\u96C6\u6210\u5BC6\u94A5\u7B49\u53EF\u7528",
          dbLine,
          micLine,
          hostCapture ? "\u5F55\u97F3\u65B9\u5F0F\uFF1A\u672C\u5730\u670D\u52A1\u91C7\u96C6\uFF08\u670D\u52A1\u8C03\u7528\u7CFB\u7EDF\u5F55\u97F3\u7A0B\u5E8F\uFF0C\u9762\u677F\u53EA\u6536\u97F3\u9891\u4E0E\u72B6\u6001\uFF09" : "\u5F55\u97F3\u65B9\u5F0F\uFF1A\u672C\u5730\u670D\u52A1\u4E0D\u53EF\u7528\uFF1B\u9762\u677F iframe \u4E5F\u62FF\u4E0D\u5230\u9EA6\u514B\u98CE\uFF0C\u65E0\u6CD5\u771F\u5B9E\u5F55\u97F3",
          micUsable ? "" : "\u9762\u677F iframe \u4E3A sandbox \u4E14\u6CA1\u6709 allow-same-origin\uFF0C\u6D4F\u89C8\u5668\u4E0D\u4F1A\u628A\u9EA6\u514B\u98CE\u4EA4\u7ED9\u5B83\u3002",
          url ? `\u672C\u9875\u5730\u5740\uFF1A${url}` : "\u672C\u9875\u5730\u5740\uFF1A\u4E0D\u53EF\u7528",
          "\u542B\u672C\u5730\u6570\u636E\u5E93\u7684\u72EC\u7ACB\u8BBF\u95EE\u5730\u5740\uFF1A\u5728 \u8BBE\u7F6E \u2192 \u672C\u5730\u6570\u636E\u5E93 \u4E2D\u67E5\u770B\u5E76\u6253\u5F00\uFF08\u672C\u9875\u7531\u5BBF\u4E3B\u6258\u7BA1\uFF0C\u62FF\u4E0D\u5230\u6570\u636E\u5E93\uFF09"
        ].filter(Boolean),
        embedded,
        secure,
        micApi,
        micPermission: permission,
        micBlocked: blocked,
        micUsable,
        hostCapture,
        standaloneUrl: url
      };
    }
    return {
      mode,
      label: "\u72EC\u7ACB\u8BBF\u95EE",
      summary: "\u5F53\u524D\u901A\u8FC7\u6D4F\u89C8\u5668\u72EC\u7ACB\u8BBF\u95EE",
      details: [
        "\u8FD0\u884C\u65B9\u5F0F\uFF1A\u6D4F\u89C8\u5668\u76F4\u63A5\u6253\u5F00\u9762\u677F",
        "\u5BBF\u4E3B\u80FD\u529B\uFF1A\u4E0D\u53EF\u7528\uFF0C\u4F1A\u8BDD\u4E0E\u6587\u4EF6\u76F8\u5173\u64CD\u4F5C\u8D70\u672C\u5730\u6F14\u793A",
        dbLine,
        micLine,
        `\u5B89\u5168\u4E0A\u4E0B\u6587\uFF1A${secure ? "\u662F" : "\u5426"}`
      ],
      embedded,
      secure,
      micApi,
      micPermission: permission,
      micBlocked: blocked,
      micUsable,
      hostCapture,
      standaloneUrl: url
    };
  }
  function micAdvice(reason) {
    const info = runtimeInfo();
    if (info.mode === "extension") {
      return info.hostCapture ? `${reason}\u3002\u5F55\u97F3\u5DF2\u6539\u7531\u672C\u5730\u670D\u52A1\u91C7\u96C6\uFF0C\u8BF7\u5728\u300C\u540E\u53F0\u7BA1\u7406 \u2192 \u5F55\u97F3\u8BBE\u7F6E \u2192 \u5F55\u97F3\u8BBE\u5907\u300D\u786E\u8BA4\u672C\u5730\u670D\u52A1\u627E\u5230\u4E86\u53EF\u7528\u7684\u5F55\u97F3\u7A0B\u5E8F\u4E0E\u9EA6\u514B\u98CE\uFF08ffmpeg / sox / arecord\uFF09\u3002` : `${reason}\u3002\u9762\u677F\u4EE5 sandbox iframe \u8FD0\u884C\uFF0C\u6D4F\u89C8\u5668\u4E0D\u4F1A\u628A\u9EA6\u514B\u98CE\u4EA4\u7ED9\u5B83\uFF1B\u8BF7\u5148\u5728 \u8BBE\u7F6E \u2192 \u6269\u5C55 \u4E2D\u5141\u8BB8\u300C\u4F1A\u8BAE\u300D\u4F7F\u7528\u672C\u5730\u670D\u52A1\uFF0C\u8BA9\u5F55\u97F3\u7531\u672C\u5730\u670D\u52A1\u6267\u884C\u3002`;
    }
    if (!info.secure) {
      return `${reason}\u3002\u8BF7\u6539\u7528 http://localhost \u6216 https \u6253\u5F00\u9762\u677F\u540E\u91CD\u8BD5\u3002`;
    }
    return `${reason}\u3002\u8BF7\u68C0\u67E5\u7CFB\u7EDF\u4E0E\u6D4F\u89C8\u5668\u7684\u9EA6\u514B\u98CE\u6388\u6743\u540E\u91CD\u8BD5\u3002`;
  }
  async function servicePanelUrl() {
    if (!isServiceUsable()) return null;
    try {
      const info = await serviceRequest("GET", "/access");
      return typeof info?.panelUrl === "string" && info.panelUrl ? info.panelUrl : null;
    } catch {
      return null;
    }
  }
  async function openStandalone() {
    const { standaloneUrl, mode } = runtimeInfo();
    const panelUrl = await servicePanelUrl();
    if (panelUrl) {
      if (mode === "extension" && isHostReady()) {
        const opened2 = await hostCall("\u5728\u6D4F\u89C8\u5668\u4E2D\u6253\u5F00", (client2) => client2.openUrl(panelUrl));
        if (opened2 !== null) {
          notify("success", "\u5DF2\u5728\u6D4F\u89C8\u5668\u4E2D\u6253\u5F00\u72EC\u7ACB\u8BBF\u95EE\u9875\u9762\uFF08\u542B\u672C\u5730\u6570\u636E\u5E93\uFF09");
          return;
        }
      } else {
        const opened2 = window.open(panelUrl, "_blank", "noopener,noreferrer");
        if (opened2) {
          notify("success", "\u5DF2\u5728\u65B0\u6807\u7B7E\u9875\u4E2D\u6253\u5F00\u72EC\u7ACB\u8BBF\u95EE\u9875\u9762\uFF08\u542B\u672C\u5730\u6570\u636E\u5E93\uFF09");
          return;
        }
      }
      await hostCall("\u590D\u5236\u72EC\u7ACB\u8BBF\u95EE\u5730\u5740", (client2) => client2.writeClipboard(panelUrl));
      notify("info", `\u72EC\u7ACB\u8BBF\u95EE\u5730\u5740\u5DF2\u590D\u5236\uFF1A${panelUrl}`);
      return;
    }
    if (!standaloneUrl) {
      notify("error", "\u62FF\u4E0D\u5230\u72EC\u7ACB\u8BBF\u95EE\u5730\u5740\uFF0C\u8BF7\u7528\u6D4F\u89C8\u5668\u76F4\u63A5\u6253\u5F00 OpenChamber \u7684\u8BBF\u95EE\u5730\u5740\uFF08\u5982 http://127.0.0.1:\u7AEF\u53E3\uFF09\u518D\u8FDB\u5165\u300C\u4F1A\u8BAE\u300D\u9762\u677F");
      return;
    }
    if (mode === "extension" && isHostReady()) {
      const opened2 = await hostCall("\u5728\u6D4F\u89C8\u5668\u4E2D\u6253\u5F00", (client2) => client2.openUrl(standaloneUrl));
      if (opened2 !== null) notify("success", "\u5DF2\u5728\u6D4F\u89C8\u5668\u4E2D\u6253\u5F00\u72EC\u7ACB\u8BBF\u95EE\u9875\u9762");
      return;
    }
    const opened = window.open(standaloneUrl, "_blank", "noopener,noreferrer");
    notify(opened ? "info" : "error", opened ? "\u5DF2\u5728\u65B0\u6807\u7B7E\u9875\u4E2D\u6253\u5F00\u72EC\u7ACB\u8BBF\u95EE\u9875\u9762" : "\u6D4F\u89C8\u5668\u62E6\u622A\u4E86\u65B0\u7A97\u53E3\uFF0C\u8BF7\u624B\u52A8\u6253\u5F00\u8BE5\u5730\u5740");
  }

  // src/utils/audio.ts
  var PCM_BYTES_PER_MS = 32;
  function downsample(input, fromRate, toRate) {
    if (fromRate === toRate) return input;
    const ratio2 = fromRate / toRate;
    const length = Math.floor(input.length / ratio2);
    const result = new Float32Array(length);
    for (let index = 0; index < length; index += 1) {
      const start = Math.floor(index * ratio2);
      const end = Math.min(input.length, Math.floor((index + 1) * ratio2));
      let sum = 0;
      for (let cursor = start; cursor < end; cursor += 1) sum += input[cursor];
      result[index] = end > start ? sum / (end - start) : input[start] ?? 0;
    }
    return result;
  }
  function toInt16(input) {
    const result = new Int16Array(input.length);
    for (let index = 0; index < input.length; index += 1) {
      const sample = Math.max(-1, Math.min(1, input[index]));
      result[index] = sample < 0 ? sample * 32768 : sample * 32767;
    }
    return result;
  }
  function mixToMono(buffer) {
    const channels = buffer.numberOfChannels;
    const frames = buffer.length;
    const first = buffer.getChannelData(0);
    if (channels <= 1) return first;
    const mixed = new Float32Array(frames);
    for (let channel = 0; channel < channels; channel += 1) {
      const data = buffer.getChannelData(channel);
      for (let index = 0; index < frames; index += 1) mixed[index] += data[index];
    }
    for (let index = 0; index < frames; index += 1) mixed[index] /= channels;
    return mixed;
  }
  function yieldToUi() {
    return new Promise((resolve) => {
      window.setTimeout(resolve, 0);
    });
  }
  function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }

  // src/utils/download.ts
  function saveBlob(name, blob) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5e3);
  }
  function safeFileName(name) {
    const cleaned = name.replace(/[\\/:*?"<>|\r\n\t]/g, "_").trim();
    return cleaned || "\u672A\u547D\u540D\u4F1A\u8BAE";
  }
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("\u8BFB\u53D6\u6587\u4EF6\u5185\u5BB9\u5931\u8D25"));
      reader.onload = () => {
        const result = reader.result;
        if (typeof result !== "string") {
          reject(new Error("\u8BFB\u53D6\u6587\u4EF6\u5185\u5BB9\u5931\u8D25"));
          return;
        }
        resolve(result.slice(result.indexOf(",") + 1));
      };
      reader.readAsDataURL(blob);
    });
  }

  // src/services/repository.ts
  var SEGMENT_BATCH_SIZE = 150;
  var serviceReady = () => isServiceUsable();
  var loadServiceStatus = () => serviceRequest("GET", "/status");
  var loadAccessInfo = () => serviceRequest("GET", "/access");
  var LLM_SOURCES = ["openchamber", "host", "custom"];
  var PROMPT_KINDS = ["participants", "minutes", "process", "todos"];
  var PROMPT_KIND_LABELS = {
    participants: "\u8BC6\u522B\u5230\u4F1A\u4EBA\u5458",
    minutes: "\u6458\u8981\u3001\u8FC7\u7A0B\u4E0E\u7ED3\u8BBA",
    // 会议过程单独一段：摘要那一段里模型常把它省掉，缺了再用这段补一次
    process: "\u4F1A\u8BAE\u8FC7\u7A0B",
    todos: "\u5F85\u529E\u4E8B\u9879"
  };
  var loadServiceSettings = () => serviceRequest("GET", "/settings");
  var saveServiceSettings = (patch) => serviceRequest("PUT", "/settings", patch);
  var generateMinutesText = (kind, variables2) => serviceRequest("POST", "/minutes/generate", { kind, variables: variables2 });
  var renderMinutesPrompt = (kind, variables2) => serviceRequest("POST", "/minutes/render", { kind, variables: variables2 });
  var loadLlmProviders = (refresh = false) => serviceRequest("GET", "/llm/providers", void 0, refresh ? { refresh: "1" } : void 0);
  var loadLlmModels = (providerId) => serviceRequest(
    "GET",
    "/llm/models",
    void 0,
    providerId ? { provider: providerId } : void 0
  );
  var testLlm = () => serviceRequest(
    "POST",
    "/llm/test"
  );
  var DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  var PDF_MIME = "application/pdf";
  var listMinutesTemplates = () => serviceRequest("GET", "/minutes/templates");
  async function uploadMinutesTemplate(file) {
    const start = await serviceRequest("POST", "/minutes/templates", {
      name: file.name,
      size: file.size
    });
    const chunkBytes = Math.max(1, start.chunkBytes);
    let seq = 0;
    for (let offset = 0; offset < file.size; offset += chunkBytes) {
      const data = await blobToBase64(file.slice(offset, offset + chunkBytes));
      await serviceRequest(
        "PUT",
        `/minutes/templates/${encodeURIComponent(start.id)}/chunks`,
        { seq, data }
      );
      seq += 1;
    }
    return serviceRequest("POST", `/minutes/templates/${encodeURIComponent(start.id)}/finish`);
  }
  var activateMinutesTemplate = (id) => serviceRequest("PUT", `/minutes/templates/${encodeURIComponent(id)}/active`);
  var deleteMinutesTemplate = (id) => serviceRequest("DELETE", `/minutes/templates/${encodeURIComponent(id)}`);
  var exportMinutesTemplate = (id) => serviceRequest("POST", `/minutes/templates/${encodeURIComponent(id)}/export`);
  async function renderMinutesDocx(values) {
    const payload = await serviceRequest("POST", "/minutes/templates/render", { values });
    const rendered = payload?.rendered;
    if (!rendered?.base64) return null;
    return {
      blob: new Blob([base64ToBytes(rendered.base64)], { type: DOCX_MIME }),
      pdf: rendered.pdfBase64 ? new Blob([base64ToBytes(rendered.pdfBase64)], { type: PDF_MIME }) : null
    };
  }
  async function listMeetings(limit = 20) {
    const payload = await serviceRequest("GET", "/meetings", void 0, {
      limit: String(limit)
    });
    return payload.meetings ?? [];
  }
  var loadMeeting = (id) => serviceRequest("GET", `/meetings/${encodeURIComponent(id)}`);
  async function saveMeeting(id, patch) {
    const payload = await serviceRequest(
      "PUT",
      `/meetings/${encodeURIComponent(id)}`,
      patch
    );
    return payload.meeting;
  }
  var deleteMeeting = async (id) => {
    await serviceRequest("DELETE", `/meetings/${encodeURIComponent(id)}`);
  };
  async function saveParticipants(meetingId, participants) {
    const payload = await serviceRequest(
      "PUT",
      `/meetings/${encodeURIComponent(meetingId)}/participants`,
      { participants }
    );
    return payload.participants ?? [];
  }
  async function loadParticipants(meetingId) {
    const payload = await serviceRequest(
      "GET",
      `/meetings/${encodeURIComponent(meetingId)}/participants`
    );
    return payload.participants ?? [];
  }
  async function replaceSegments(meetingId, segments, onProgress) {
    const path = `/meetings/${encodeURIComponent(meetingId)}/segments`;
    await serviceRequest("DELETE", path);
    let written = 0;
    for (let offset = 0; offset < segments.length; offset += SEGMENT_BATCH_SIZE) {
      const batch = segments.slice(offset, offset + SEGMENT_BATCH_SIZE);
      const payload = await serviceRequest("POST", path, {
        startSeq: offset,
        segments: batch
      });
      written += payload.inserted;
      onProgress?.(written, segments.length);
    }
    onProgress?.(written, segments.length);
    return written;
  }
  var loadMeetingSpeakers = async (meetingId) => {
    const payload = await serviceRequest(
      "GET",
      `/meetings/${encodeURIComponent(meetingId)}/speakers`
    );
    return payload.speakers ?? [];
  };
  async function saveMeetingSpeakers(meetingId, input) {
    const payload = await serviceRequest(
      "PUT",
      `/meetings/${encodeURIComponent(meetingId)}/speakers`,
      input
    );
    return { speakers: payload.speakers ?? [], matched: payload.matched ?? 0 };
  }
  var loadVoiceprints = async () => {
    const payload = await serviceRequest("GET", "/speakers/voiceprints");
    return payload.voiceprints ?? [];
  };
  async function learnVoiceprint(input) {
    return serviceRequest("POST", "/speakers/voiceprints", input);
  }
  var deleteVoiceprint = async (id) => {
    await serviceRequest("DELETE", `/speakers/voiceprints/${encodeURIComponent(id)}`);
  };
  function startDiarization(input) {
    return serviceRequest("POST", "/diarize", {
      meetingId: input.meetingId,
      endpoint: input.endpoint,
      embedEndpoint: input.embedEndpoint ?? "",
      model: input.model ?? "",
      language: input.language ?? "",
      ...input.threshold === void 0 ? {} : { threshold: input.threshold },
      recordings: input.recordingIds.map((recordingId) => ({ recordingId }))
    });
  }
  var loadDiarization = () => serviceRequest("GET", "/diarize");
  var cancelDiarization = () => serviceRequest("POST", "/diarize/cancel");
  async function loadSegments(meetingId, offset, limit) {
    const payload = await serviceRequest(
      "GET",
      `/meetings/${encodeURIComponent(meetingId)}/segments`,
      void 0,
      { offset: String(offset), limit: String(limit) }
    );
    return { total: payload.total ?? 0, segments: payload.segments ?? [] };
  }
  async function saveTodos(meetingId, todos) {
    const payload = await serviceRequest(
      "PUT",
      `/meetings/${encodeURIComponent(meetingId)}/todos`,
      { todos }
    );
    return payload.todos ?? [];
  }
  async function saveProcessingRun(meetingId, run) {
    const payload = await serviceRequest(
      "POST",
      `/meetings/${encodeURIComponent(meetingId)}/processing-runs`,
      run
    );
    return payload.run;
  }
  function toBase64(bytes) {
    let binary = "";
    const step = 32768;
    for (let offset = 0; offset < bytes.length; offset += step) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + step));
    }
    return btoa(binary);
  }
  async function archiveRecording(meetingId, input, onProgress) {
    const start = await serviceRequest("POST", `/meetings/${encodeURIComponent(meetingId)}/recordings`, {
      recordingId: input.recordingId,
      name: input.name,
      kind: input.kind,
      mimeType: input.blob.type || "audio/webm",
      durationMs: input.durationMs,
      sizeBytes: input.blob.size
    });
    const uploadId = start.upload.uploadId;
    const chunkBytes = start.upload.chunkBytes;
    const total = input.blob.size;
    let uploaded = 0;
    try {
      const buffer = new Uint8Array(await input.blob.arrayBuffer());
      let seq = 0;
      for (let offset = 0; offset < buffer.length; offset += chunkBytes) {
        const slice = buffer.subarray(offset, Math.min(buffer.length, offset + chunkBytes));
        await serviceRequest(
          "PUT",
          `/uploads/${encodeURIComponent(uploadId)}`,
          { seq, data: toBase64(slice) }
        );
        seq += 1;
        uploaded = offset + slice.length;
        onProgress?.(uploaded, total);
      }
      const done = await serviceRequest(
        "POST",
        `/uploads/${encodeURIComponent(uploadId)}/finish`
      );
      onProgress?.(total, total);
      return done.recording;
    } catch (error) {
      await serviceRequest("DELETE", `/uploads/${encodeURIComponent(uploadId)}`, {
        reason: "\u4E0A\u4F20\u4E2D\u65AD"
      }).catch(() => void 0);
      throw error;
    }
  }
  var loadPicStatus = () => serviceRequest("GET", "/pic");
  async function deliverToPic(input) {
    const start = await serviceRequest("POST", "/pic/deliver", {
      name: input.name,
      meetingId: input.meetingId
    });
    const chunkBytes = Math.max(1, start.chunkBytes);
    let seq = 0;
    for (let offset = 0; offset < input.content.size; offset += chunkBytes) {
      const data = await blobToBase64(input.content.slice(offset, offset + chunkBytes));
      await serviceRequest(
        "PUT",
        `/pic/deliver/${encodeURIComponent(start.id)}/chunks`,
        { seq, data }
      );
      seq += 1;
    }
    return serviceRequest("POST", `/pic/deliver/${encodeURIComponent(start.id)}/finish`);
  }
  async function createExportDownload(name, mime, content) {
    const start = await serviceRequest("POST", "/exports", { name, mime });
    const chunkBytes = Math.max(1, start.chunkBytes);
    let seq = 0;
    for (let offset = 0; offset < content.size; offset += chunkBytes) {
      const data = await blobToBase64(content.slice(offset, offset + chunkBytes));
      await serviceRequest(
        "PUT",
        `/exports/${encodeURIComponent(start.id)}/chunks`,
        { seq, data }
      );
      seq += 1;
    }
    return serviceRequest("POST", `/exports/${encodeURIComponent(start.id)}/finish`);
  }
  var createRecordingDownload = (recordingId, name) => serviceRequest("POST", `/recordings/${encodeURIComponent(recordingId)}/export`, { name });
  var loadCaptureStatus = () => serviceRequest("GET", "/capture");
  var loadSystemAsr = (refresh = false) => serviceRequest("GET", "/asr/system", void 0, refresh ? { refresh: "1" } : void 0);
  var startHostCapture = (input) => serviceRequest("POST", "/capture/start", input);
  var pollHostCapture = (after, waitMs) => serviceRequest("GET", "/capture/poll", void 0, {
    after: String(after),
    wait: String(waitMs)
  });
  var pauseHostCapture = () => serviceRequest("POST", "/capture/pause");
  var resumeHostCapture = () => serviceRequest("POST", "/capture/resume");
  var stopHostCapture = () => serviceRequest(
    "POST",
    "/capture/stop"
  );
  var stopLiveAsr = () => serviceRequest("POST", "/asr/stop");
  var startTranscription = (target, recordingIds) => serviceRequest("POST", "/transcribe", {
    ...target,
    recordings: recordingIds.map((recordingId) => ({ recordingId }))
  });
  var loadTranscription = () => serviceRequest("GET", "/transcribe");
  var cancelTranscription = () => serviceRequest("POST", "/transcribe/cancel");
  var fetchRecordingAudioChunk = (recordingId, offset, length) => serviceRequest(
    "GET",
    `/recordings/${encodeURIComponent(recordingId)}/audio`,
    void 0,
    { offset: String(offset), length: String(length) }
  );

  // src/state/minutes-config.ts
  var DEFAULT_LLM_SETTINGS = {
    // 默认优先用 OpenChamber 自己体系的服务商：用户在 OpenChamber 里配好就无需再填一份
    source: "openchamber",
    providerId: "",
    baseUrl: "http://192.168.71.70:11434/v1",
    model: "frob/qwen3.5-instruct:9b",
    apiKey: "",
    temperature: 0.2,
    maxOutputTokens: 2e3,
    timeoutMs: 12e4
  };
  var DEFAULT_PROMPTS = {
    participants: {
      system: "\u4F60\u662F\u4F1A\u8BAE\u7EAA\u8981\u52A9\u624B\uFF0C\u53EA\u4F9D\u636E\u7ED9\u5B9A\u8F6C\u5199\u8F93\u51FA\u4E25\u683C JSON\uFF0C\u4E0D\u8F93\u51FA\u4EFB\u4F55\u89E3\u91CA\u3002",
      user: [
        "\u4E0B\u9762\u662F\u4E00\u573A\u4F1A\u8BAE\u7684\u9010\u5B57\u8F6C\u5199\u3002\u8BF7\u53EA\u4F9D\u636E\u8F6C\u5199\u91CC\u771F\u5B9E\u51FA\u73B0\u7684\u4FE1\u606F\uFF0C\u6574\u7406\u51FA\u53EF\u4EE5\u786E\u8BA4\u771F\u5B9E\u5728\u573A\u7684\u53D1\u8A00\u4EBA\u3002",
        "{{context}}",
        "",
        "\u89C4\u5219\uFF1A",
        "1. \u53EA\u8F93\u51FA\u8F6C\u5199\u4E2D\u80FD\u786E\u8BA4\u51FA\u73B0\u7684\u4EBA\uFF0C\u7981\u6B62\u7F16\u9020\u59D3\u540D\u3002",
        "2. {{speakerRule}}",
        "3. role \u53EA\u80FD\u662F\uFF1A\u4E3B\u6301\u4EBA\u3001\u8BB0\u5F55\u5458\u3001\u53C2\u4E0E\u8005\u3001\u5BA2\u6237 \u4E4B\u4E00\uFF1B\u65E0\u6CD5\u5224\u65AD\u65F6\u586B\u300C\u53C2\u4E0E\u8005\u300D\u3002",
        "4. title \u662F\u804C\u4F4D\u6216\u6240\u5C5E\uFF0C\u8F6C\u5199\u91CC\u6CA1\u6709\u63D0\u5230\u5C31\u586B\u7A7A\u5B57\u7B26\u4E32\u3002",
        '5. \u53EA\u8F93\u51FA JSON\uFF1A{"speakers":[{"name":"","title":"","role":""}]}',
        "",
        "\u9010\u5B57\u8F6C\u5199\uFF1A",
        "{{transcript}}"
      ].join("\n")
    },
    minutes: {
      system: "\u4F60\u662F\u4E13\u4E1A\u7684\u4F1A\u8BAE\u7EAA\u8981\u52A9\u624B\uFF0C\u53EA\u8F93\u51FA\u4E25\u683C JSON\uFF0C\u4E0D\u8F93\u51FA\u4EFB\u4F55\u89E3\u91CA\u3002",
      user: [
        "\u6839\u636E\u4E0B\u9762\u7684\u4F1A\u8BAE\u9010\u5B57\u8F6C\u5199\uFF0C\u6574\u7406\u8FD9\u573A\u4F1A\u8BAE\u7684\u57FA\u672C\u4FE1\u606F\u3002",
        "{{context}}",
        "",
        "\u53EA\u8F93\u51FA JSON\uFF1A",
        '{"title":"20 \u5B57\u4EE5\u5185\u7684\u4F1A\u8BAE\u6807\u9898","summary":"150 \u5B57\u4EE5\u5185\u7684\u4F1A\u8BAE\u6458\u8981\uFF0C\u8BF4\u660E\u8BA8\u8BBA\u4E86\u4EC0\u4E48\u3001\u5F97\u51FA\u4EC0\u4E48\u7ED3\u8BBA","process":"\u4F1A\u8BAE\u8FC7\u7A0B\uFF1A\u6309\u65F6\u95F4\u5148\u540E\u5206\u6210 3~7 \u4E2A\u5927\u7684\u8FC7\u7A0B\u6B65\u9AA4\uFF0C\u4E00\u884C\u4E00\u6B65\uFF0C\u5199\u6210\u300C1. \u73AF\u8282\u8BF4\u660E\u300D\uFF0C\u6BCF\u6B65 40 \u5B57\u4EE5\u5185","conclusion":"\u5173\u952E\u7ED3\u8BBA\uFF0C\u4E00\u884C\u4E00\u6761\uFF0C\u6700\u591A 4 \u6761\uFF1B\u5FC5\u987B\u662F\u5B57\u7B26\u4E32\uFF0C\u4E0D\u8981\u7528\u6570\u7EC4"}',
        "",
        "\u8981\u6C42\uFF1A\u5185\u5BB9\u5FC5\u987B\u6765\u81EA\u8F6C\u5199\uFF1B\u4E0D\u786E\u5B9A\u7684\u4E0D\u8981\u7F16\u9020\uFF1B\u4F7F\u7528\u7B80\u4F53\u4E2D\u6587\uFF1B\u56DB\u4E2A\u5B57\u6BB5\u90FD\u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u3002",
        // 会议过程是纪要的骨架：明确要求必须写出来，模型才不会省略这一项
        "summary \u4E0E process \u5FC5\u987B\u5199\u51FA\u6765\uFF1B\u5173\u952E\u7ED3\u8BBA\u786E\u5B9E\u6CA1\u6709\u5185\u5BB9\u65F6\u586B\u7A7A\u5B57\u7B26\u4E32\uFF0C\u4E0D\u8981\u7F16\u9020\u3002",
        "",
        "\u9010\u5B57\u8F6C\u5199\uFF1A",
        "{{transcript}}"
      ].join("\n")
    },
    process: {
      system: "\u4F60\u662F\u4E13\u4E1A\u7684\u4F1A\u8BAE\u7EAA\u8981\u52A9\u624B\uFF0C\u53EA\u8F93\u51FA\u4E25\u683C JSON\uFF0C\u4E0D\u8F93\u51FA\u4EFB\u4F55\u89E3\u91CA\u3002",
      user: [
        "\u6839\u636E\u4E0B\u9762\u7684\u4F1A\u8BAE\u9010\u5B57\u8F6C\u5199\uFF0C\u6309\u65F6\u95F4\u5148\u540E\u628A\u8FD9\u573A\u4F1A\u8BAE\u5206\u6210 3~7 \u4E2A\u5927\u7684\u8FC7\u7A0B\u6B65\u9AA4\u3002",
        "{{context}}",
        "",
        "\u53EA\u8F93\u51FA JSON\uFF1A",
        '{"process":"\u4F1A\u8BAE\u8FC7\u7A0B\uFF1A\u4E00\u884C\u4E00\u6B65\uFF0C\u5199\u6210\u300C1. \u73AF\u8282\u8BF4\u660E\u300D\uFF0C3~7 \u6B65\uFF0C\u6BCF\u6B65 40 \u5B57\u4EE5\u5185"}',
        "",
        "\u8981\u6C42\uFF1A\u6B65\u9AA4\u8981\u8986\u76D6\u6574\u573A\u4F1A\u8BAE\u4ECE\u5934\u5230\u5C3E\u7684\u65F6\u95F4\u5148\u540E\u987A\u5E8F\uFF1B\u5185\u5BB9\u5FC5\u987B\u6765\u81EA\u8F6C\u5199\uFF0C\u4E0D\u8981\u7F16\u9020\uFF1B\u4F7F\u7528\u7B80\u4F53\u4E2D\u6587\u3002",
        "\u6709\u8F6C\u5199\u5185\u5BB9\u65F6 process \u4E0D\u80FD\u4E3A\u7A7A\u3002",
        "",
        "\u9010\u5B57\u8F6C\u5199\uFF1A",
        "{{transcript}}"
      ].join("\n")
    },
    todos: {
      system: "\u4F60\u662F\u4F1A\u8BAE\u7EAA\u8981\u52A9\u624B\uFF0C\u53EA\u4F9D\u636E\u7ED9\u5B9A\u8F6C\u5199\u8F93\u51FA\u4E25\u683C JSON\uFF0C\u4E0D\u8F93\u51FA\u4EFB\u4F55\u89E3\u91CA\u3002",
      user: [
        "\u6839\u636E\u4E0B\u9762\u7684\u4F1A\u8BAE\u9010\u5B57\u8F6C\u5199\uFF0C\u5217\u51FA\u4F1A\u4E0A\u9700\u8981\u540E\u7EED\u5904\u7406\u7684\u4E8B\u9879\uFF08\u5F85\u529E\uFF09\u3002",
        "{{context}}",
        "",
        "\u53EA\u8F93\u51FA JSON\uFF1A",
        '{"todos":[{"title":"\u5F85\u529E\u4E8B\u9879\u5185\u5BB9","owner":"\u5F85\u529E\u4EBA\u59D3\u540D\uFF0C\u672A\u63D0\u5230\u5219\u586B\u7A7A\u5B57\u7B26\u4E32","dueAt":"\u9884\u671F\u5B8C\u6210\u65F6\u95F4\uFF0C\u672A\u63D0\u5230\u5219\u586B\u7A7A\u5B57\u7B26\u4E32"}]}',
        "",
        "\u8981\u6C42\uFF1A\u6700\u591A 8 \u6761\uFF1Bowner \u65E0\u6CD5\u786E\u5B9A\u5C31\u7559\u7A7A\uFF1BdueAt \u7528\u8F6C\u5199\u91CC\u7684\u8BF4\u6CD5\uFF08\u5982\u300C\u672C\u5468\u4E94\u300D\u300C\u4E0B\u5468\u4E00\u300D\uFF09\uFF0C\u6CA1\u63D0\u5230\u5C31\u7559\u7A7A\uFF1B\u4F7F\u7528\u7B80\u4F53\u4E2D\u6587\u3002",
        "{{ownerRule}}",
        "",
        "\u9010\u5B57\u8F6C\u5199\uFF1A",
        "{{transcript}}"
      ].join("\n")
    }
  };
  var clonePrompts = (prompts2) => ({
    participants: { ...prompts2.participants },
    minutes: { ...prompts2.minutes },
    process: { ...prompts2.process },
    todos: { ...prompts2.todos }
  });
  var text = (value, fallback) => typeof value === "string" ? value : fallback;
  var num = (value, fallback) => typeof value === "number" && Number.isFinite(value) ? value : fallback;
  function normalizeLlm(raw) {
    const source2 = typeof raw === "object" && raw !== null ? raw : {};
    const rawSource = source2.source;
    return {
      source: typeof rawSource === "string" && LLM_SOURCES.includes(rawSource) ? rawSource : DEFAULT_LLM_SETTINGS.source,
      providerId: text(source2.providerId, ""),
      baseUrl: text(source2.baseUrl, DEFAULT_LLM_SETTINGS.baseUrl),
      model: text(source2.model, DEFAULT_LLM_SETTINGS.model),
      apiKey: text(source2.apiKey, ""),
      temperature: num(source2.temperature, DEFAULT_LLM_SETTINGS.temperature),
      maxOutputTokens: num(source2.maxOutputTokens, DEFAULT_LLM_SETTINGS.maxOutputTokens),
      timeoutMs: num(source2.timeoutMs, DEFAULT_LLM_SETTINGS.timeoutMs)
    };
  }
  var isLegacyMinutesPrompt = (user) => user.trim().length > 0 && !/process|过程/i.test(user);
  function normalizePrompts(raw) {
    const source2 = typeof raw === "object" && raw !== null ? raw : {};
    const pick3 = (kind) => {
      const entry = typeof source2[kind] === "object" && source2[kind] !== null ? source2[kind] : {};
      const fallback = DEFAULT_PROMPTS[kind];
      const user = text(entry.user, fallback.user);
      return {
        system: text(entry.system, fallback.system),
        user: kind === "minutes" && isLegacyMinutesPrompt(user) ? fallback.user : user
      };
    };
    return { participants: pick3("participants"), minutes: pick3("minutes"), process: pick3("process"), todos: pick3("todos") };
  }
  var llm = { ...DEFAULT_LLM_SETTINGS };
  var prompts = clonePrompts(DEFAULT_PROMPTS);
  var listeners2 = /* @__PURE__ */ new Set();
  var minutesLlm = () => ({ ...llm });
  var minutesPrompts = () => clonePrompts(prompts);
  function subscribeMinutesConfig(listener) {
    listeners2.add(listener);
    return () => {
      listeners2.delete(listener);
    };
  }
  function notify2() {
    for (const listener of listeners2) listener();
  }
  var minutesLlmReady = () => {
    if (llm.source === "openchamber") {
      if (llm.providerId.trim() && llm.model.trim()) return true;
      return isHostReady();
    }
    if (llm.source === "host") return isHostReady();
    return Boolean(llm.baseUrl.trim() && llm.model.trim());
  };
  var minutesLlmSummary = () => {
    if (llm.source === "host") return "OpenChamber \u5185\u7F6E\u6A21\u578B";
    if (llm.source === "openchamber") {
      const provider = llm.providerId.trim();
      return provider ? `${llm.model.trim() || "\u672A\u9009\u6A21\u578B"} \xB7 ${provider}` : "";
    }
    return llm.model.trim() ? `${llm.model} \xB7 ${llm.baseUrl}` : "";
  };
  async function loadMinutesConfig() {
    try {
      const settings = await loadServiceSettings();
      llm = normalizeLlm(settings.llm);
      prompts = normalizePrompts(settings.prompts);
      notify2();
      return true;
    } catch {
      return false;
    }
  }
  async function saveMinutesConfig(patch) {
    try {
      const settings = await saveServiceSettings(patch);
      llm = normalizeLlm(settings.llm);
      prompts = normalizePrompts(settings.prompts);
      notify2();
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: error };
    }
  }

  // src/openchamber/storage.ts
  var PREVIEW_PREFIX = "cm-preview:";
  async function storageGet(key) {
    if (host && isHostReady()) {
      try {
        return await host.storage.get(key);
      } catch {
        return void 0;
      }
    }
    try {
      const raw = window.localStorage.getItem(PREVIEW_PREFIX + key);
      return raw === null ? void 0 : JSON.parse(raw);
    } catch {
      return void 0;
    }
  }
  async function storageSet(key, value) {
    if (host && isHostReady()) {
      try {
        await host.storage.set(key, value);
        return true;
      } catch {
        return false;
      }
    }
    try {
      window.localStorage.setItem(PREVIEW_PREFIX + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  // src/state/model-config.ts
  var MODEL_CONFIG_LOCATION = "\u9876\u680F\u300C\u540E\u53F0\u7BA1\u7406\u300D\u6309\u94AE\uFF08\u5F55\u97F3\u8BBE\u7F6E / \u7EAA\u8981\u6574\u7406\u8BBE\u7F6E\uFF09";
  var MODEL_SECRET_LOCATION = "OpenChamber \u8BBE\u7F6E \u2192 \u96C6\u6210 \u2192 \u5F55\u97F3\u8F6C\u5199\u6A21\u578B\u5BC6\u94A5";
  var ASR_SOURCES = [
    {
      id: "system",
      label: "OpenChamber \u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165",
      hint: "\u8BFB\u53D6 OpenChamber\u300C\u8BBE\u7F6E \u2192 \u8BED\u97F3\u300D\u91CC\u9009\u597D\u7684\u6A21\u578B\uFF0C\u65E0\u9700\u586B\u5199\u6A21\u578B\u5730\u5740"
    },
    { id: "custom", label: "\u81EA\u5B9A\u4E49\u8BC6\u522B\u670D\u52A1", hint: "\u624B\u52A8\u586B\u5199 vLLM Realtime \u5730\u5740\u4E0E\u6A21\u578B" }
  ];
  var ASR_MODES = [
    { id: "incremental", label: "\u5B9E\u65F6\u589E\u91CF\uFF08Whisper\uFF09", hint: "\u8FB9\u8BF4\u8FB9\u51FA\u5B57\uFF0C\u9002\u5408\u5B9E\u65F6\u5B57\u5E55" },
    { id: "streaming", label: "\u771F\u6D41\u5F0F\uFF08WebSocket\uFF09", hint: "\u957F\u8FDE\u63A5\u6D41\u5F0F\u8BC6\u522B\uFF0C\u8FB9\u8BF4\u8FB9\u51FA\u5B57" }
  ];
  var ASR_DRIVERS = {
    incremental: [
      { id: "whisper-cpp", label: "whisper.cpp", hint: "\u672C\u5730 ggml \u6A21\u578B\uFF0C\u589E\u91CF\u89E3\u7801" },
      { id: "audio-cpp", label: "audio.cpp", hint: "\u672C\u5730\u63A8\u7406\uFF0C\u652F\u6301\u97F3\u9891\u7F13\u51B2" }
    ],
    streaming: [
      { id: "crispasr", label: "crispasr\uFF08vLLM Realtime\uFF09", hint: "JSON WebSocket\uFF0C\u4E8C\u8FDB\u5236 PCM \u8D70 base64" },
      { id: "llama-cpp", label: "llama.cpp", hint: "\u672C\u5730\u6D41\u5F0F\u670D\u52A1\uFF0C\u4F4E\u5EF6\u8FDF" }
    ]
  };
  var ASR_LOCAL_DRIVERS = ["whisper-cpp", "audio-cpp", "llama-cpp"];
  var ASR_LANGUAGES = [
    { id: "zh", label: "\u4E2D\u6587\uFF08zh\uFF09" },
    { id: "en", label: "English\uFF08en\uFF09" },
    { id: "ja", label: "\u65E5\u672C\u8A9E\uFF08ja\uFF09" },
    { id: "auto", label: "\u81EA\u52A8\u68C0\u6D4B" }
  ];
  var asrDriverOptions = (mode) => ASR_DRIVERS[mode] ?? [];
  var isLocalDriver = (driver) => ASR_LOCAL_DRIVERS.includes(driver);
  var labelOf = (choices, id) => choices.find((choice) => choice.id === id)?.label ?? id;
  var asrModeLabel = (id) => labelOf(ASR_MODES, id);
  var DEFAULT_MODEL_CONFIG = {
    asr: {
      // 新装默认跟随 OpenChamber 的系统语音录入：模型与地址都由系统配置提供
      source: "system",
      mode: "streaming",
      driver: "crispasr",
      // 系统来源下不读这里；保留默认地址让切回「自定义」时仍有参照
      endpoint: "ws://192.168.71.71:8082/v1/realtime",
      modelPath: "",
      modelName: "",
      language: "zh",
      diarization: true,
      diarizeEndpoint: "http://192.168.71.71:8080",
      embedEndpoint: "http://192.168.71.81:8090",
      // CAM++ 是另一套模型：同人通常 0.6 以上、不同人 0.1~0.3，
      // 阈值因此与 titanet 时代（0.75 / 0.3）不同，换模型务必重新标定
      voiceprintAccept: 0.5,
      voiceprintPossible: 0.25
    },
    llm: {
      autoMinutes: true
    }
  };
  var cloneModelConfig = (config) => ({
    asr: { ...config.asr },
    llm: { ...config.llm }
  });
  var current = cloneModelConfig(DEFAULT_MODEL_CONFIG);
  var listeners3 = /* @__PURE__ */ new Set();
  var recordingModelConfig = () => cloneModelConfig(current);
  function subscribeModelConfig(listener) {
    listeners3.add(listener);
    return () => {
      listeners3.delete(listener);
    };
  }
  function notify3() {
    for (const listener of listeners3) listener();
  }
  var asrReady = (config = current) => config.asr.source === "system" ? true : Boolean(config.asr.endpoint || config.asr.modelName || config.asr.modelPath);
  var llmReady = () => minutesLlmReady();
  var STORAGE_KEY = "recording-model-config";
  var CONFIG_VERSION = 7;
  var text2 = (value, fallback = "") => typeof value === "string" ? value.trim() : fallback;
  var bool = (value, fallback) => typeof value === "boolean" ? value : fallback;
  var num2 = (value, fallback) => typeof value === "number" && Number.isFinite(value) ? value : fallback;
  var ratio = (value, fallback) => Math.min(1, Math.max(0, num2(value, fallback)));
  function pick(value, choices, fallback) {
    return typeof value === "string" && choices.some((choice) => choice.id === value) ? value : fallback;
  }
  function normalizeModelConfig(raw) {
    const source2 = raw ?? {};
    const asr = source2.asr ?? {};
    const llm2 = source2.llm ?? {};
    const mode = pick(asr.mode, ASR_MODES, DEFAULT_MODEL_CONFIG.asr.mode);
    const drivers = asrDriverOptions(mode);
    return {
      asr: {
        source: pick(asr.source, ASR_SOURCES, DEFAULT_MODEL_CONFIG.asr.source),
        mode,
        driver: pick(asr.driver, drivers, drivers[0]?.id ?? DEFAULT_MODEL_CONFIG.asr.driver),
        endpoint: text2(asr.endpoint),
        modelPath: text2(asr.modelPath),
        modelName: text2(asr.modelName),
        language: pick(asr.language, ASR_LANGUAGES, DEFAULT_MODEL_CONFIG.asr.language),
        diarization: bool(asr.diarization, DEFAULT_MODEL_CONFIG.asr.diarization),
        // 老配置里没有这个字段：用默认地址补齐；显式清空则尊重用户的清空
        diarizeEndpoint: asr.diarizeEndpoint === void 0 ? DEFAULT_MODEL_CONFIG.asr.diarizeEndpoint : text2(asr.diarizeEndpoint),
        // 同上：老配置里没有这个字段，用默认地址补齐；显式清空则尊重用户的清空
        embedEndpoint: asr.embedEndpoint === void 0 ? DEFAULT_MODEL_CONFIG.asr.embedEndpoint : text2(asr.embedEndpoint),
        // 声纹阈值是 0 - 1 的相似度：非法值回落默认，越界夹回区间
        voiceprintAccept: ratio(asr.voiceprintAccept, DEFAULT_MODEL_CONFIG.asr.voiceprintAccept),
        voiceprintPossible: ratio(asr.voiceprintPossible, DEFAULT_MODEL_CONFIG.asr.voiceprintPossible)
      },
      llm: {
        // 旧配置里的 provider / endpoint / model / temperature 到此失效，读入时忽略
        autoMinutes: bool(llm2.autoMinutes, DEFAULT_MODEL_CONFIG.llm.autoMinutes)
      }
    };
  }
  var LEGACY_VOICEPRINT = { accept: 0.75, possible: 0.3 };
  function upgradeConfig(raw) {
    let stored = normalizeModelConfig(raw);
    const version = num2(raw?.version, 1);
    if (version >= CONFIG_VERSION) return stored;
    const untouched = !stored.asr.endpoint && !stored.asr.modelName && !stored.asr.modelPath;
    if (untouched) return cloneModelConfig(DEFAULT_MODEL_CONFIG);
    if (version < 7) {
      stored = {
        asr: { ...stored.asr, source: "custom" },
        llm: { ...stored.llm }
      };
    }
    const legacy = stored.asr.voiceprintAccept === LEGACY_VOICEPRINT.accept && stored.asr.voiceprintPossible === LEGACY_VOICEPRINT.possible;
    if (!legacy) return stored;
    return {
      asr: {
        ...stored.asr,
        voiceprintAccept: DEFAULT_MODEL_CONFIG.asr.voiceprintAccept,
        voiceprintPossible: DEFAULT_MODEL_CONFIG.asr.voiceprintPossible
      },
      llm: { ...stored.llm }
    };
  }
  async function loadModelConfig() {
    const raw = await storageGet(STORAGE_KEY);
    current = raw === void 0 ? cloneModelConfig(DEFAULT_MODEL_CONFIG) : upgradeConfig(raw);
    notify3();
  }
  async function saveModelConfig(next) {
    const normalized = normalizeModelConfig(next);
    const ok = await storageSet(STORAGE_KEY, { version: CONFIG_VERSION, ...normalized });
    current = normalized;
    notify3();
    return ok;
  }

  // src/state/meeting.ts
  var ROLES = ["\u4E3B\u6301\u4EBA", "\u8BB0\u5F55\u5458", "\u53C2\u4E0E\u8005", "\u5BA2\u6237"];
  var isRole = (value) => typeof value === "string" && ROLES.includes(value);
  var UNTITLED_TITLE = "\u672A\u547D\u540D\u4F1A\u8BAE";
  var DEFAULT_LOCATION = "\u7F51\u7EDC\u4F1A\u8BAE";
  var TINTS = 5;
  function blankState() {
    return {
      // 新会议带一个独立的数据库主键，避免把上一场的记录继续写在一起
      id: uid("m"),
      title: "",
      titleConfirmed: false,
      processed: false,
      saved: false,
      // 还没点过「下一步」：向导位置从录音这一步开始
      progress: "",
      // 还没录音时先按今天占位；录完音会用真实录音时间窗覆盖（见 applyRecordingTimeDefault）
      date: dateLine(),
      dateConfirmed: false,
      transcriptSource: "none",
      demo: false,
      // 地点默认「网络会议」：线上会是常态，线下会由用户改成具体地点
      location: DEFAULT_LOCATION,
      summary: "",
      process: "",
      conclusion: "",
      participants: [],
      todos: [],
      recordings: [],
      segments: [],
      speakers: [],
      anomalies: []
    };
  }
  var state = blankState();
  function startNewMeeting() {
    Object.assign(state, blankState());
  }
  var PLACEHOLDER_NAME = /^(发言人|说话人|speaker|spk)[\s_-]*\d+$/i;
  var isPlaceholderSpeakerName = (name) => PLACEHOLDER_NAME.test(name.trim());
  var isTitlePending = () => !state.titleConfirmed || !state.title.trim();
  var meetingTitle = () => isTitlePending() ? UNTITLED_TITLE : state.title.trim();
  function setMeetingTitle(title) {
    state.title = title;
    state.titleConfirmed = title.trim().length > 0;
  }
  var UNKNOWN_TITLE = "\u672A\u8BC6\u522B";
  var titleOf = (person) => {
    const title = person.title.trim();
    return title && title !== UNKNOWN_TITLE ? title : "";
  };
  var participantLine = (person) => {
    const title = titleOf(person);
    return `${person.name}\uFF08${title ? `${title} \xB7 ${person.role}` : person.role}\uFF09`;
  };
  var nameOf = (id) => state.participants.find((p) => p.id === id)?.name ?? "\u5F85\u5B9A";
  var participantOf = (id) => state.participants.find((p) => p.id === id);
  var totalDuration = () => state.recordings.reduce((sum, r) => sum + r.durationMs, 0);
  function recordingWindow() {
    const recorded = state.recordings.filter((item) => item.kind === "recorded");
    if (!recorded.length) return null;
    let startMs = Number.POSITIVE_INFINITY;
    let endMs = 0;
    for (const item of recorded) {
      const end = item.createdAt;
      const start = end - item.durationMs;
      if (start < startMs) startMs = start;
      if (end > endMs) endMs = end;
    }
    return { startMs, endMs };
  }
  function applyRecordingTimeDefault() {
    if (state.dateConfirmed) return;
    const span = recordingWindow();
    if (!span) return;
    state.date = formatWindow(span.startMs, span.endMs);
  }
  function applyMeetingDefaults() {
    applyRecordingTimeDefault();
    if (!state.location.trim()) state.location = DEFAULT_LOCATION;
  }
  var speakerOf = (participantId) => state.speakers.find((item) => item.participantId === participantId);
  var speakerNameOf = (participantId) => {
    const name = state.participants.find((person) => person.id === participantId)?.name.trim();
    return name || speakerOf(participantId)?.displayName || "";
  };
  var hasSpeakers = () => state.speakers.length > 0;
  var speakerStats = () => ({
    total: state.speakers.length,
    assigned: state.speakers.filter((item) => item.participantId).length,
    withVoiceprint: state.speakers.filter((item) => item.hasEmbedding).length,
    speakingMs: state.speakers.reduce((sum, item) => sum + item.durationMs, 0)
  });
  function addRecording(input) {
    const recording = { id: uid("r"), createdAt: Date.now(), kind: "uploaded", archived: false, ...input };
    state.recordings = [recording, ...state.recordings];
    state.processed = false;
    state.saved = false;
    if (state.transcriptSource === "asr" || state.transcriptSource === "offline") {
      state.segments = [];
      state.transcriptSource = "none";
    }
    return recording;
  }
  var confirmedCount = () => state.participants.filter((p) => p.confirmed).length;
  function mergeIdentifiedParticipants(people) {
    const known = new Set(state.participants.map((person) => person.name.trim()));
    let added = 0;
    for (const person of people) {
      const name = person.name.trim();
      if (!name || known.has(name)) continue;
      known.add(name);
      state.participants.push({
        id: uid("p"),
        name,
        title: (person.title ?? "").trim() || "\u672A\u8BC6\u522B",
        email: "",
        role: isRole(person.role) ? person.role : "\u53C2\u4E0E\u8005",
        confirmed: false,
        source: "\u5F55\u97F3\u8BC6\u522B"
      });
      added += 1;
    }
    return added;
  }
  var identifiedCount = () => state.participants.filter((p) => p.source === "\u5F55\u97F3\u8BC6\u522B").length;
  function tintOf(id) {
    const index = state.participants.findIndex((p) => p.id === id);
    return (index < 0 ? 0 : index) % TINTS;
  }
  function avatarChar(person) {
    if (!person) return "?";
    if (person.role === "\u4E3B\u6301\u4EBA") return "\u4E3B";
    const name = person.name.trim();
    if (!name) return "?";
    return /[\u3400-\u9fff]/.test(name) ? name[0] : name[0].toUpperCase();
  }
  function speakerLabel(person) {
    if (!person) return { name: "\u672A\u77E5\u53D1\u8A00\u4EBA", role: "" };
    if (person.role === "\u4E3B\u6301\u4EBA") return { name: "\u4E3B\u6301\u4EBA", role: "" };
    return { name: person.name, role: titleOf(person) };
  }

  // src/types/index.ts
  var STEP_IDS = ["record", "people", "content", "files"];
  var isStepId = (value) => typeof value === "string" && STEP_IDS.includes(value);
  var AI_STAGE_LABELS = {
    audio: "AI\u5904\u7406\u58F0\u97F3",
    minutes: "AI\u6574\u7406\u7EAA\u8981",
    output: "AI\u751F\u6210\u6587\u4EF6"
  };
  var AI_STAGE_ORDER = ["audio", "minutes", "output"];
  var HISTORY_STEP_LABELS = {
    record: "\u5F55\u97F3",
    people: "\u786E\u8BA4\u53C2\u4E0E\u4EBA",
    content: "\u786E\u8BA4\u4F1A\u8BAE\u5185\u5BB9",
    files: "\u83B7\u53D6\u4F1A\u8BAE\u6587\u4EF6"
  };

  // src/services/audio-analysis.ts
  var TARGET_SAMPLE_RATE = 16e3;
  var MAX_DECODE_MS = 30 * 60 * 1e3;
  function describeDecodeError(error) {
    if (typeof DOMException !== "undefined" && error instanceof DOMException) {
      if (error.name === "EncodingError") return "\u6D4F\u89C8\u5668\u65E0\u6CD5\u89E3\u7801\u8BE5\u97F3\u9891\u683C\u5F0F";
      if (error.name === "NotSupportedError") return "\u5F53\u524D\u6D4F\u89C8\u5668\u4E0D\u652F\u6301\u8BE5\u97F3\u9891\u683C\u5F0F";
    }
    return error instanceof Error && error.message ? error.message : "\u97F3\u9891\u89E3\u7801\u5931\u8D25";
  }
  async function loadRecordings(sources, onProgress) {
    const clips = [];
    const failures = [];
    const usable = sources.filter((source2) => source2.url !== null);
    for (let index = 0; index < usable.length; index += 1) {
      const source2 = usable[index];
      onProgress(index / usable.length, `\u6B63\u5728\u8BFB\u53D6 ${source2.name}`);
      try {
        const response = await fetch(source2.url);
        const buffer = await response.arrayBuffer();
        clips.push({
          id: source2.id,
          name: source2.name,
          bytes: buffer.byteLength,
          buffer,
          durationMs: source2.durationMs
        });
      } catch (error) {
        failures.push(`${source2.name}\uFF1A${error instanceof Error ? error.message : "\u8BFB\u53D6\u5931\u8D25"}`);
      }
      await yieldToUi();
    }
    onProgress(1, clips.length ? `\u5DF2\u8BFB\u53D6 ${clips.length} \u6BB5\u97F3\u9891\u6587\u4EF6` : "\u6CA1\u6709\u53EF\u8BFB\u53D6\u7684\u97F3\u9891\u6587\u4EF6");
    return { clips, failures };
  }
  async function decodeClips(clips, onProgress) {
    const decoded = [];
    const failures = [];
    const skipped = [];
    if (!clips.length) return { decoded, failures, skipped };
    const context = new AudioContext();
    try {
      for (let index = 0; index < clips.length; index += 1) {
        const clip = clips[index];
        onProgress(index / clips.length, `\u6B63\u5728\u89E3\u7801 ${clip.name}`);
        if (clip.durationMs > MAX_DECODE_MS) {
          skipped.push(`${clip.name}\uFF08${Math.round(clip.durationMs / 6e4)} \u5206\u949F\uFF0C\u8D85\u8FC7\u6D4F\u89C8\u5668\u7AEF\u89E3\u7801\u4E0A\u9650\uFF09`);
          continue;
        }
        try {
          const audio = await context.decodeAudioData(clip.buffer.slice(0));
          const mono2 = mixToMono(audio);
          decoded.push({
            id: clip.id,
            name: clip.name,
            bytes: clip.bytes,
            durationMs: Math.round(audio.duration * 1e3),
            sampleRate: audio.sampleRate,
            channels: audio.numberOfChannels,
            pcm: toInt16(downsample(mono2, audio.sampleRate, TARGET_SAMPLE_RATE))
          });
        } catch (error) {
          failures.push(`${clip.name}\uFF1A${describeDecodeError(error)}`);
        }
        await yieldToUi();
      }
    } finally {
      void context.close().catch(() => void 0);
    }
    onProgress(1, decoded.length ? `\u5DF2\u89E3\u7801 ${decoded.length} \u6BB5\u97F3\u9891` : "\u6CA1\u6709\u89E3\u7801\u6210\u529F\u7684\u97F3\u9891");
    return { decoded, failures, skipped };
  }
  var FRAME_MS = 20;
  var MIN_SPEECH_MS = 320;
  var HANG_MS = 320;
  var MIN_GAP_MS = 240;
  var MIN_RMS = 5e-3;
  var SILENCE_RMS = 4e-3;
  var clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  async function detectSpeech(pcm, onProgress) {
    const samplesPerFrame = Math.round(TARGET_SAMPLE_RATE * FRAME_MS / 1e3);
    const totalMs = pcm.length / TARGET_SAMPLE_RATE * 1e3;
    const frames = Math.floor(pcm.length / samplesPerFrame);
    if (!frames) return { speechMs: 0, silenceMs: Math.round(totalMs), regions: [], peak: 0, rms: 0 };
    const energies = new Float32Array(frames);
    let peak = 0;
    let sumSquares = 0;
    for (let frame = 0; frame < frames; frame += 1) {
      const start = frame * samplesPerFrame;
      let sum = 0;
      for (let index = start; index < start + samplesPerFrame; index += 1) {
        const sample = pcm[index] / 32768;
        const abs = sample < 0 ? -sample : sample;
        if (abs > peak) peak = abs;
        sum += sample * sample;
      }
      const rms = Math.sqrt(sum / samplesPerFrame);
      energies[frame] = rms;
      sumSquares += rms * rms;
      if (frame % 2500 === 0) {
        onProgress(frame / frames);
        await yieldToUi();
      }
    }
    const overallRms = Math.sqrt(sumSquares / frames);
    const sorted = Float32Array.from(energies).sort();
    const noiseFloor = sorted[Math.floor(sorted.length * 0.2)] ?? 0;
    const loudestFrame = sorted[sorted.length - 1] ?? 0;
    if (loudestFrame < SILENCE_RMS) {
      onProgress(1);
      return { speechMs: 0, silenceMs: Math.round(totalMs), regions: [], peak, rms: overallRms };
    }
    const threshold = clamp(Math.max(noiseFloor * 3, overallRms * 0.25, MIN_RMS), 0, loudestFrame * 0.6);
    const hangFrames = Math.max(1, Math.round(HANG_MS / FRAME_MS));
    const raw = [];
    let openFrame = -1;
    let quietFrames = 0;
    for (let frame = 0; frame < frames; frame += 1) {
      if (energies[frame] >= threshold) {
        if (openFrame < 0) openFrame = frame;
        quietFrames = 0;
        continue;
      }
      if (openFrame < 0) continue;
      quietFrames += 1;
      if (quietFrames >= hangFrames) {
        raw.push({ startMs: openFrame * FRAME_MS, endMs: (frame - quietFrames + 1) * FRAME_MS });
        openFrame = -1;
        quietFrames = 0;
      }
    }
    if (openFrame >= 0) raw.push({ startMs: openFrame * FRAME_MS, endMs: frames * FRAME_MS });
    const regions = [];
    for (const region of raw) {
      if (region.endMs - region.startMs < MIN_SPEECH_MS) continue;
      const last = regions[regions.length - 1];
      if (last && region.startMs - last.endMs < MIN_GAP_MS) last.endMs = region.endMs;
      else regions.push({ ...region });
    }
    let speechMs = 0;
    for (const region of regions) {
      region.endMs = Math.min(region.endMs, Math.round(totalMs));
      speechMs += region.endMs - region.startMs;
    }
    onProgress(1);
    return {
      speechMs: Math.round(speechMs),
      silenceMs: Math.max(0, Math.round(totalMs) - Math.round(speechMs)),
      regions,
      peak,
      rms: overallRms
    };
  }

  // src/services/meeting-data.ts
  var toParticipantPatches = () => (
    // 还没填姓名的行不入库：服务端按姓名建人，空名字只会造出一条无名记录
    state.participants.filter((person) => person.name.trim().length > 0).map((person) => ({
      participantId: person.id,
      name: person.name,
      title: person.title,
      email: person.email,
      role: person.role,
      source: person.source,
      confirmed: person.confirmed
    }))
  );
  var toTodoPatches = (source2) => state.todos.filter((item) => item.title.trim().length > 0).map((item) => ({
    title: item.title,
    ownerName: nameOf(item.ownerId) === "\u5F85\u5B9A" ? "" : nameOf(item.ownerId),
    dueAt: item.dueAt,
    confirmed: item.confirmed,
    source: source2
  }));
  var toSegmentPatches = () => state.segments.filter((segment) => segment.text.trim().length > 0 || segment.speakerId).map((segment) => ({
    id: segment.id,
    startMs: segment.at,
    durationMs: segment.durationMs ?? 0,
    speakerId: segment.speakerId || null,
    text: segment.text,
    source: state.transcriptSource === "none" ? "asr" : state.transcriptSource
  }));
  var toMeetingPatch = (processedAt = null) => ({
    title: state.title,
    titleConfirmed: state.titleConfirmed,
    location: state.location,
    meetingDate: state.date,
    progressStep: state.progress,
    durationMs: state.recordings.reduce((sum, item) => sum + item.durationMs, 0),
    status: state.processed ? "review" : "draft",
    transcriptSource: state.transcriptSource,
    summary: state.summary,
    process: state.process,
    conclusion: state.conclusion,
    processedAt
  });
  var toSource = (value) => value === "\u5F55\u97F3\u8BC6\u522B" || value === "\u624B\u52A8\u6DFB\u52A0" || value === "\u9080\u8BF7" ? value : "\u9080\u8BF7";
  var participantFromRecord = (record) => ({
    id: record.participantId,
    name: record.name,
    title: record.title || "\u672A\u8BC6\u522B",
    email: record.email,
    role: isRole(record.role) ? record.role : "\u53C2\u4E0E\u8005",
    confirmed: record.confirmed,
    source: toSource(record.source)
  });
  var todoFromRecord = (record) => ({
    id: record.id,
    title: record.title,
    confirmed: record.confirmed,
    ownerId: record.ownerParticipantId ?? "",
    dueAt: record.dueAt
  });
  var segmentFromRecord = (record) => ({
    id: record.id,
    at: record.startMs,
    speakerId: record.speakerId ?? "",
    text: record.text,
    durationMs: record.durationMs
  });
  var recordingFromRecord = (record) => ({
    // 音频本体在文件系统里，界面这一侧没有可播放的本地地址
    id: record.id,
    name: record.name,
    durationMs: record.durationMs,
    sizeBytes: record.sizeBytes,
    createdAt: Date.parse(record.createdAt) || Date.now(),
    url: null,
    kind: record.kind,
    archived: record.status === "ready"
  });
  var stepAfterProgress = (progress) => {
    switch (progress) {
      case "record":
        return HISTORY_STEP_LABELS.people;
      case "people":
        return HISTORY_STEP_LABELS.content;
      case "content":
      case "files":
        return HISTORY_STEP_LABELS.files;
      default:
        return null;
    }
  };
  var currentStep = (item) => {
    const fromProgress = stepAfterProgress(item.progressStep);
    if (fromProgress) return fromProgress;
    if (item.recordingCount === 0) return HISTORY_STEP_LABELS.record;
    if (item.participantCount === 0) return HISTORY_STEP_LABELS.people;
    if (item.todoCount === 0) return HISTORY_STEP_LABELS.content;
    return HISTORY_STEP_LABELS.files;
  };
  var historyStatus = (item) => {
    if (item.status === "archived") return "\u5DF2\u5F52\u6863";
    if (item.status === "confirmed") return "\u5DF2\u5B8C\u6210";
    if (item.status === "review") return "\u5F85\u786E\u8BA4";
    return currentStep(item);
  };
  function historyDate(item) {
    const created = new Date(item.createdAt);
    const hasCreated = !Number.isNaN(created.getTime());
    const day = item.meetingDate.match(/\d{1,2}月\d{1,2}日/)?.[0] ?? (hasCreated ? `${created.getMonth() + 1}\u6708${created.getDate()}\u65E5` : item.meetingDate);
    const clock = item.meetingDate.match(/\d{1,2}:\d{2}/)?.[0] ?? (hasCreated ? `${pad2(created.getHours())}:${pad2(created.getMinutes())}` : "");
    return clock ? `${day} ${clock}` : day;
  }
  var toHistoryEntry = (item) => ({
    id: item.id,
    title: item.title || "\u672A\u547D\u540D\u4F1A\u8BAE",
    date: historyDate(item),
    location: item.location || "\u672A\u586B\u5199",
    durationMs: item.durationMs,
    participantCount: item.participantCount,
    todoCount: item.todoCount,
    status: historyStatus(item)
  });
  function applyParticipantRecords(records) {
    const previous = state.participants;
    const nameOfOldId = new Map(previous.map((person) => [person.id, person.name]));
    const byName = new Map(previous.map((person) => [person.name, person]));
    state.participants = records.map((record) => {
      const existing = byName.get(record.name);
      if (!existing) return participantFromRecord(record);
      const next = participantFromRecord(record);
      existing.id = next.id;
      existing.name = next.name;
      existing.title = next.title;
      existing.email = next.email;
      existing.role = next.role;
      existing.confirmed = next.confirmed;
      existing.source = next.source;
      return existing;
    });
    const idByName = new Map(state.participants.map((person) => [person.name, person.id]));
    for (const item of state.todos) {
      const ownerName = nameOfOldId.get(item.ownerId);
      item.ownerId = (ownerName ? idByName.get(ownerName) : void 0) ?? "";
    }
    state.participants.push(...previous.filter((person) => !person.name.trim()));
  }
  function applyTodoRecords(records) {
    state.todos = records.map(todoFromRecord);
  }
  function applyMeetingDetail(detail, segments) {
    const { meeting } = detail;
    state.id = meeting.id;
    state.title = meeting.title;
    state.titleConfirmed = meeting.titleConfirmed;
    state.processed = meeting.processedAt !== null || segments.length > 0;
    state.saved = meeting.processedAt !== null;
    state.date = meeting.meetingDate;
    state.dateConfirmed = meeting.meetingDate.trim().length > 0;
    state.location = meeting.location;
    state.summary = meeting.summary;
    state.process = meeting.process;
    state.conclusion = meeting.conclusion;
    state.participants = detail.participants.map(participantFromRecord);
    state.todos = detail.todos.map(todoFromRecord);
    state.recordings = detail.recordings.map(recordingFromRecord);
    state.segments = segments.map(segmentFromRecord);
    state.transcriptSource = meeting.transcriptSource;
    state.progress = isStepId(meeting.progressStep) ? meeting.progressStep : "";
    state.demo = false;
    state.anomalies = [];
    applyMeetingDefaults();
  }

  // src/services/minutes-ai.ts
  var MAX_PROMPT_CHARS = 12e3;
  function transcriptText(maxChars = MAX_PROMPT_CHARS) {
    const text3 = state.segments.map((segment) => segment.text.trim()).filter(Boolean).join("\n");
    if (text3.length <= maxChars) return text3;
    const head = Math.floor(maxChars * 0.6);
    const tail = maxChars - head;
    return `${text3.slice(0, head)}
\u2026\u2026\uFF08\u4E2D\u95F4\u7701\u7565\uFF09\u2026\u2026
${text3.slice(-tail)}`;
  }
  function modelUnavailableReason() {
    const llm2 = minutesLlm();
    const serviceOk = isServiceUsable();
    const hostReason = () => {
      if (!isHostReady()) return "\u8FD8\u6CA1\u6709\u8FDE\u63A5 OpenChamber \u5BBF\u4E3B\uFF0C\u5185\u7F6E\u6A21\u578B\u4E0D\u53EF\u7528";
      if (!serviceOk) return "\u5185\u7F6E\u6A21\u578B\u7684\u63D0\u793A\u8BCD\u7531\u672C\u5730\u670D\u52A1\u6E32\u67D3\uFF0C\u8BF7\u5148\u5728\u300C\u8BBE\u7F6E \u2192 \u6269\u5C55\u300D\u91CC\u5141\u8BB8\u300C\u4F1A\u8BAE\u300D\u4F7F\u7528\u672C\u5730\u670D\u52A1";
      return null;
    };
    if (llm2.source === "host") return hostReason();
    if (llm2.source === "openchamber") {
      if (llm2.providerId.trim() && llm2.model.trim()) {
        return serviceOk ? null : "\u672A\u8FDE\u63A5\u672C\u5730\u670D\u52A1\uFF0C\u7EAA\u8981\u6A21\u578B\u4E0D\u53EF\u7528\uFF1A\u8BF7\u5148\u5728\u300C\u8BBE\u7F6E \u2192 \u6269\u5C55\u300D\u91CC\u5141\u8BB8\u300C\u4F1A\u8BAE\u300D\u4F7F\u7528\u672C\u5730\u670D\u52A1";
      }
      if (!hostReason()) return null;
      return `\u8FD8\u6CA1\u6709\u9009\u62E9 OpenChamber \u670D\u52A1\u5546\u4E0E\u6A21\u578B \xB7 \u914D\u7F6E\u5165\u53E3\uFF1A${MODEL_CONFIG_LOCATION}`;
    }
    if (!serviceOk) return "\u672A\u8FDE\u63A5\u672C\u5730\u670D\u52A1\uFF0C\u7EAA\u8981\u6A21\u578B\u4E0D\u53EF\u7528\uFF1A\u8BF7\u5148\u5728\u300C\u8BBE\u7F6E \u2192 \u6269\u5C55\u300D\u91CC\u5141\u8BB8\u300C\u4F1A\u8BAE\u300D\u4F7F\u7528\u672C\u5730\u670D\u52A1";
    if (!llm2.baseUrl.trim() || !llm2.model.trim()) return `\u672A\u914D\u7F6E\u7EAA\u8981\u6A21\u578B \xB7 \u914D\u7F6E\u5165\u53E3\uFF1A${MODEL_CONFIG_LOCATION}`;
    return null;
  }
  var transcriptChars = () => state.segments.reduce((sum, segment) => sum + segment.text.trim().length, 0);
  var providersCache = null;
  function openchamberProviders() {
    if (!providersCache) {
      providersCache = loadLlmProviders().then(
        (list) => list.providers,
        () => []
      );
    }
    return providersCache;
  }
  var resetProviderCache = () => {
    providersCache = null;
  };
  async function selectedProviderUsable(llm2) {
    const id = llm2.providerId.trim();
    if (!id || !llm2.model.trim()) return false;
    const providers = await openchamberProviders();
    return providers.some((provider) => provider.id === id && Boolean(provider.baseUrl));
  }
  async function prefersHost(llm2) {
    if (!isHostReady()) return false;
    if (llm2.source === "host") return true;
    if (llm2.source === "custom") return false;
    return !await selectedProviderUsable(llm2);
  }
  var HOST_MAX_OUTPUT_TOKENS = 4e3;
  async function generateViaHost(llm2, kind, vars) {
    if (!host) throw new Error("\u672A\u8FDE\u63A5 OpenChamber \u5BBF\u4E3B");
    const rendered = await renderMinutesPrompt(kind, vars);
    const result = await host.generate({
      prompt: rendered.user,
      system: rendered.system || void 0,
      maxOutputTokens: Math.min(HOST_MAX_OUTPUT_TOKENS, Math.max(1, Math.round(llm2.maxOutputTokens || 2e3)))
    });
    return result?.text ?? "";
  }
  function describeHostError(error) {
    if (error instanceof HostRequestError) {
      if (error.code === "NO_MODEL") {
        return "OpenChamber \u8FD8\u6CA1\u6709\u53EF\u7528\u7684 Small Model\uFF1A\u8BF7\u5728 OpenChamber \u8BBE\u7F6E\u91CC\u914D\u7F6E\uFF0C\u6216\u628A\u6A21\u578B\u6765\u6E90\u6539\u6210 OpenChamber \u670D\u52A1\u5546 / \u81EA\u5B9A\u4E49\u7AEF\u70B9";
      }
      if (error.code === "MODEL_FAILED") return "OpenChamber \u5185\u7F6E\u6A21\u578B\u8C03\u7528\u5931\u8D25\uFF0C\u53EF\u7A0D\u540E\u91CD\u8BD5\u6216\u6362\u7528\u670D\u52A1\u5546";
      return `${error.code}: ${error.message}`;
    }
    return error instanceof Error && error.message ? error.message : String(error);
  }
  async function generateViaService(kind, vars) {
    const result = await generateMinutesText(kind, vars);
    return result?.text ?? "";
  }
  function asRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value) ? value : null;
  }
  var asText = (value) => typeof value === "string" ? value.trim() : "";
  var asLines = (value) => Array.isArray(value) ? value.map(asText).filter(Boolean).join("\n") : asText(value);
  function parseJsonReply(text3) {
    let best = null;
    let bestLength = 0;
    for (let start = 0; start < text3.length; start += 1) {
      const open = text3[start];
      if (open !== "{" && open !== "[") continue;
      const end = matchBracket(text3, start);
      if (end < 0) continue;
      const slice = text3.slice(start, end + 1);
      if (slice.length <= bestLength) continue;
      try {
        const value = JSON.parse(slice);
        if (typeof value === "object" && value !== null) {
          best = value;
          bestLength = slice.length;
        }
      } catch {
      }
    }
    return best;
  }
  function matchBracket(text3, start) {
    const stack = [];
    let inString = false;
    let escaped = false;
    for (let index = start; index < text3.length; index += 1) {
      const char = text3[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') {
        inString = true;
        continue;
      }
      if (char === "{" || char === "[") {
        stack.push(char);
        continue;
      }
      if (char !== "}" && char !== "]") continue;
      stack.pop();
      if (!stack.length) return index;
    }
    return -1;
  }
  var knownParticipants = () => state.participants.filter((person) => person.source !== "\u5F55\u97F3\u8BC6\u522B").map((person) => person.name).filter(Boolean);
  function variables(ownerNames = []) {
    return {
      transcript: transcriptText(),
      title: state.title,
      date: state.date,
      location: state.location,
      participants: knownParticipants(),
      ownerNames,
      separated: state.speakers.length > 0
    };
  }
  async function generateJson(kind, vars) {
    const llm2 = minutesLlm();
    const useHost = await prefersHost(llm2);
    let text3 = "";
    try {
      text3 = useHost ? await generateViaHost(llm2, kind, vars) : await generateViaService(kind, vars);
    } catch (error) {
      const canFallback = useHost && llm2.source !== "host" && isServiceUsable();
      if (!canFallback) {
        throw new Error(`\u7EAA\u8981\u6A21\u578B\u8C03\u7528\u5931\u8D25\uFF1A${useHost ? describeHostError(error) : describeServiceError(error)}`);
      }
      try {
        text3 = await generateViaService(kind, vars);
      } catch (fallbackError) {
        throw new Error(
          `\u7EAA\u8981\u6A21\u578B\u8C03\u7528\u5931\u8D25\uFF1A${describeHostError(error)}\uFF1B\u9000\u56DE\u672C\u5730\u670D\u52A1\u4E5F\u5931\u8D25\uFF1A${describeServiceError(fallbackError)}`
        );
      }
    }
    const payload = parseJsonReply(text3);
    if (payload === null) {
      const hint = /[{[]/.test(text3) ? "\u7EAA\u8981\u6A21\u578B\u8FD4\u56DE\u7684\u5185\u5BB9\u91CC\u6CA1\u6709\u53EF\u89E3\u6790\u7684 JSON\uFF0C\u53EF\u5728\u8BBE\u7F6E\u91CC\u628A\u63D0\u793A\u8BCD\u7684\u8981\u6C42\u5199\u5F97\u66F4\u660E\u786E\u540E\u91CD\u8BD5" : "\u7EAA\u8981\u6A21\u578B\u6CA1\u6709\u6309 JSON \u8FD4\u56DE\u5185\u5BB9";
      throw new Error(`${hint}\uFF1A${text3.slice(0, 120) || "\uFF08\u7A7A\u56DE\u590D\uFF09"}`);
    }
    return payload;
  }
  function listFrom(payload, keys) {
    if (Array.isArray(payload)) return payload;
    const record = asRecord(payload);
    if (!record) return null;
    for (const key of keys) {
      const value = record[key];
      if (Array.isArray(value)) return value;
    }
    return null;
  }
  var SPEAKER_KEYS = ["speakers", "participants", "people", "attendees", "members", "list"];
  var TODO_KEYS = ["todos", "items", "list"];
  async function extractParticipants() {
    const vars = variables();
    if (!vars.transcript) return null;
    const payload = await generateJson("participants", vars);
    const list = listFrom(payload, SPEAKER_KEYS);
    if (!list) {
      throw new Error(`\u7EAA\u8981\u6A21\u578B\u6CA1\u6709\u6309\u7EA6\u5B9A\u8FD4\u56DE\u53D1\u8A00\u4EBA\u5217\u8868\uFF1A${JSON.stringify(payload).slice(0, 120)}`);
    }
    const people = [];
    const seen = /* @__PURE__ */ new Set();
    for (const item of list) {
      const person = asPerson(item);
      if (!person || seen.has(person.name)) continue;
      seen.add(person.name);
      people.push(person);
    }
    return people;
  }
  function asPerson(item) {
    if (typeof item === "string") {
      const name2 = item.trim();
      return name2 ? { name: name2, title: "", role: "" } : null;
    }
    const entry = asRecord(item);
    if (!entry) return null;
    const name = asText(entry.name) || asText(entry.speaker) || asText(entry.person);
    if (!name) return null;
    return { name, title: asText(entry.title), role: asText(entry.role) };
  }
  async function generateMinutes() {
    const vars = variables();
    if (!vars.transcript) return null;
    const payload = await generateJson("minutes", vars);
    const record = asRecord(payload);
    if (!record) return null;
    const title = asText(record.title);
    const summary = asText(record.summary);
    let process = asLines(record.process);
    const conclusion = asLines(record.conclusion);
    if (!title && !summary && !process && !conclusion) return null;
    if (!process) process = await generateProcess(vars).catch(() => "");
    return { title, summary, process, conclusion };
  }
  async function generateProcess(vars) {
    const payload = await generateJson("process", vars);
    const record = asRecord(payload);
    return record ? asLines(record.process) : "";
  }
  async function extractTodos() {
    const names = state.participants.map((person) => person.name).filter(Boolean);
    const vars = variables(names);
    if (!vars.transcript) return null;
    const payload = await generateJson("todos", vars);
    const todos = [];
    for (const item of listFrom(payload, TODO_KEYS) ?? []) {
      if (typeof item === "string") {
        const title2 = item.trim();
        if (title2) todos.push({ title: title2, owner: "", dueAt: "" });
        continue;
      }
      const entry = asRecord(item);
      if (!entry) continue;
      const title = asText(entry.title);
      if (!title) continue;
      todos.push({ title, owner: asText(entry.owner), dueAt: asText(entry.dueAt) });
    }
    return todos;
  }

  // src/services/asr-stream.ts
  var SAMPLE_RATE = 16e3;
  var SAMPLES_PER_MS = SAMPLE_RATE / 1e3;
  var BASE64_CHUNK = 4096;
  var clamp2 = (value, min, max) => Math.min(max, Math.max(min, value));
  function realtimeUrl(endpoint) {
    const raw = endpoint.trim();
    if (!raw) return "";
    if (/^wss?:\/\//i.test(raw)) return raw;
    const withScheme = /^https?:\/\//i.test(raw) ? raw.replace(/^http/i, "ws") : `ws://${raw}`;
    try {
      const url = new URL(withScheme);
      if (!url.pathname || url.pathname === "/") url.pathname = "/v1/realtime";
      return url.toString();
    } catch {
      return "";
    }
  }
  function encodePcm(pcm) {
    const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK));
    }
    return btoa(binary);
  }
  var AsrStream = class {
    constructor(options) {
      this.state = "connecting";
      this.detail = "";
      this.socket = null;
      /** 主动收尾中：此时连接关闭属于正常，不算错误。 */
      this.closing = false;
      /** 已释放：忽略其后的连接事件。 */
      this.disposed = false;
      /** 放行 open() 的等待；提前收尾时由 dispose 调用。 */
      this.settleOpen = null;
      /** 本轮已经送入模型的音频时长（毫秒）。 */
      this.turnMs = 0;
      /** 本轮是否有未提交的音频。 */
      this.turnOpen = false;
      /** 已提交但还没收到 completed 的轮数。 */
      this.pending = 0;
      this.settle = [];
      this.url = realtimeUrl(options.endpoint);
      this.handlers = options.handlers ?? {};
      this.targetTurnMs = clamp2(options.turnMs ?? 5e3, 2e3, 2e4);
      this.commitMs = this.targetTurnMs;
    }
    /** 本轮已送入模型的音频时长：用于把段落时间轴对齐到「说话开始」的时刻。 */
    get turnAudioMs() {
      return this.turnMs;
    }
    /** 建立连接；`session.created` 到达即视为就绪。 */
    open(timeoutMs = 8e3) {
      if (!this.url) {
        this.setState("error", "\u672A\u586B\u5199\u6A21\u578B\u5730\u5740");
        return Promise.reject(new Error("asr endpoint is empty"));
      }
      return new Promise((resolve, reject) => {
        let settled = false;
        this.settleOpen = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer2);
          resolve();
        };
        const timer2 = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          this.setState("error", "\u8FDE\u63A5\u8D85\u65F6");
          this.dispose();
          reject(new Error("asr connect timeout"));
        }, timeoutMs);
        let socket;
        try {
          socket = new WebSocket(this.url);
        } catch (error) {
          window.clearTimeout(timer2);
          this.setState("error", "\u5730\u5740\u65E0\u6548");
          reject(error instanceof Error ? error : new Error(String(error)));
          return;
        }
        this.socket = socket;
        this.setState("connecting", "\u6B63\u5728\u8FDE\u63A5\u8BC6\u522B\u670D\u52A1\u2026");
        socket.addEventListener("message", (event) => {
          if (this.disposed || typeof event.data !== "string") return;
          let frame;
          try {
            frame = JSON.parse(event.data);
          } catch {
            return;
          }
          const type = String(frame.type ?? "");
          if (type === "session.created") {
            const maxTurnMs = Number(frame.max_turn_seconds ?? 0) * 1e3;
            if (Number.isFinite(maxTurnMs) && maxTurnMs > 0) {
              this.commitMs = clamp2(Math.min(this.targetTurnMs, maxTurnMs * 0.6), 2e3, this.targetTurnMs);
            }
            this.setState("live", `\u5DF2\u8FDE\u63A5 \xB7 \u6BCF ${Math.round(this.commitMs / 100) / 10} \u79D2\u81EA\u52A8\u63D0\u4EA4\u4E00\u8F6E`);
            if (!settled) {
              settled = true;
              window.clearTimeout(timer2);
              resolve();
            }
            return;
          }
          if (type === "conversation.item.input_audio_transcription.delta") {
            const delta = String(frame.delta ?? "");
            if (delta) this.handlers.onDelta?.(delta);
            return;
          }
          if (type === "conversation.item.input_audio_transcription.completed") {
            const text3 = String(frame.transcript ?? "");
            const audioMs = Number(frame.audio_duration_ms ?? 0);
            const factor = Number(frame.realtime_factor ?? 0);
            this.pending = Math.max(0, this.pending - 1);
            this.handlers.onTurnDone?.(text3, { audioMs, realtimeFactor: factor });
            this.settle = this.settle.filter((fn) => {
              if (this.pending > 0) return true;
              fn();
              return false;
            });
            return;
          }
          if (type === "error") {
            const error = frame.error;
            this.setState("error", error?.message ?? "\u8BC6\u522B\u670D\u52A1\u8FD4\u56DE\u9519\u8BEF");
            return;
          }
        });
        socket.addEventListener("error", () => {
          if (this.disposed) return;
          if (!settled) {
            settled = true;
            window.clearTimeout(timer2);
            this.setState("error", "\u65E0\u6CD5\u8FDE\u63A5\u8BC6\u522B\u670D\u52A1");
            reject(new Error("asr socket error"));
            return;
          }
          this.setState("error", "\u8BC6\u522B\u670D\u52A1\u8FDE\u63A5\u4E2D\u65AD");
        });
        socket.addEventListener("close", () => {
          window.clearTimeout(timer2);
          if (this.disposed) return;
          if (!settled) {
            settled = true;
            if (this.closing) {
              this.setState("closed", "\u8BC6\u522B\u670D\u52A1\u5DF2\u5173\u95ED");
              resolve();
              return;
            }
            this.setState("error", "\u8BC6\u522B\u670D\u52A1\u62D2\u7EDD\u8FDE\u63A5");
            reject(new Error("asr socket closed"));
            return;
          }
          if (this.state === "live") this.setState("error", "\u8BC6\u522B\u670D\u52A1\u5DF2\u65AD\u5F00");
        });
      });
    }
    /** 送入一段 16kHz 单声道 PCM；未就绪时直接丢弃。 */
    append(pcm) {
      if (this.state !== "live" || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
      if (!pcm.length) return;
      this.socket.send(JSON.stringify({ type: "input_audio_buffer.append", audio: encodePcm(pcm) }));
      this.turnMs += pcm.length / SAMPLES_PER_MS;
      this.turnOpen = true;
      if (this.turnMs >= this.commitMs) this.commit();
    }
    /** 提交当前轮，触发服务端输出该轮完整转写。 */
    commit() {
      if (!this.turnOpen || this.state !== "live" || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
      this.socket.send(JSON.stringify({ type: "input_audio_buffer.commit" }));
      this.turnOpen = false;
      this.turnMs = 0;
      this.pending += 1;
    }
    /** 已提交但尚未返回完整结果的轮数：离线转写据此做背压，避免把服务压垮。 */
    get pendingTurns() {
      return this.pending;
    }
    /**
     * 等待已提交的轮全部返回结果。
     *
     * 返回 `true` 表示已排空，`false` 表示等待超时（用于判断服务是否已经卡住）。
     */
    whenIdle(timeoutMs) {
      if (this.pending === 0) return Promise.resolve(true);
      return new Promise((resolve) => {
        let settled = false;
        let timer2 = 0;
        const finish = (drained) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer2);
          this.settle = this.settle.filter((fn) => fn !== done);
          resolve(drained);
        };
        const done = () => finish(true);
        timer2 = window.setTimeout(() => finish(false), timeoutMs);
        this.settle.push(done);
      });
    }
    /** 收尾：提交最后一轮，等结果回来后关闭连接。 */
    async close(graceMs = 6e3) {
      if (this.state === "closed" || this.state === "error") {
        this.dispose();
        return;
      }
      this.closing = true;
      this.commit();
      await this.whenIdle(graceMs);
      this.setState("closed", "\u8BC6\u522B\u670D\u52A1\u5DF2\u5173\u95ED");
      this.dispose();
    }
    /** 立即断开，不再等待结果。 */
    dispose() {
      this.disposed = true;
      this.settleOpen?.();
      this.settleOpen = null;
      for (const fn of this.settle.splice(0)) fn();
      const socket = this.socket;
      this.socket = null;
      if (!socket) return;
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close();
    }
    setState(state2, detail) {
      if (this.state === state2 && this.detail === detail) return;
      this.state = state2;
      this.detail = detail;
      this.handlers.onState?.(state2, detail);
    }
  };

  // src/services/host-capture.ts
  var POLL_MIN_INTERVAL_MS = 250;
  var POLL_WAIT_MS = 1e3;
  var DRAIN_TIMEOUT_MS = 8e3;
  var MAX_POLL_FAILURES = 5;
  var AUDIO_CHUNK_BYTES = 32 * 1024;
  var AUDIO_MAX_CHUNKS = 16 * 1024;
  var LEVEL_SAMPLE_MS = 50;
  var LEVEL_QUEUE_MAX = 12;
  var HostCapture = class {
    constructor(input) {
      this.timer = null;
      this.cursor = 0;
      /**
       * 波形回放：轮询间隔是 250ms 起步、静音时能到 1 秒多，直接拿轮询到的单个电平
       * 画波形就会一跳一跳。服务端按 50ms 采样并保留最近几秒，这里按真实时间把它
       * 一帧一帧放出来，扩展方式的波形才和独立访问（60fps 的 AnalyserNode）一致。
       */
      this.levelQueue = [];
      /** 下一个待回放采样的绝对序号（服务端的采样总数是同一坐标系）。 */
      this.levelSeq = 0;
      /** 回放位置（单位：采样点，带小数用于插值）。 */
      this.playPos = 0;
      this.playAt = 0;
      /** 队列里最后一个电平，用于两次轮询之间保持波形。 */
      this.heldLevel = 0;
      this.durationMs = 0;
      /** 已采集的音频字节数：界面用它算出「音频是不是按实时速率进来的」。 */
      this.bytes = 0;
      /** 送识别前被跳过的静音时长，以及当前静音底噪。 */
      this.gated = 0;
      this.floor = 0;
      this.error = "";
      /** 连续请求失败次数。 */
      this.failures = 0;
      /** 已请求结束：其后不再排新的轮询。 */
      this.stopping = false;
      /** 已释放：页面卸载后不再发起任何请求。 */
      this.disposed = false;
      this.id = input.id;
      this.name = input.name;
      this.label = input.label;
      this.asr = input.asr;
      this.handlers = input.handlers;
      this.schedule(0);
    }
    /** 麦克风电平（0-100），与浏览器采集的 `meterLevel()` 同一量纲。 */
    level() {
      const now = performance.now();
      const elapsed = this.playAt ? Math.min(250, now - this.playAt) : LEVEL_SAMPLE_MS;
      this.playAt = now;
      const queue = this.levelQueue;
      if (!queue.length) {
        this.playPos = 0;
        return this.heldLevel;
      }
      this.playPos += elapsed / LEVEL_SAMPLE_MS;
      if (this.playPos >= queue.length) {
        this.heldLevel = queue[queue.length - 1];
        this.levelQueue = [];
        this.playPos = 0;
        return this.heldLevel;
      }
      const index = Math.floor(this.playPos);
      const next = queue[Math.min(queue.length - 1, index + 1)];
      const value = queue[index] + (next - queue[index]) * (this.playPos - index);
      if (index > 0) {
        queue.splice(0, index);
        this.playPos -= index;
      }
      this.heldLevel = value;
      return value;
    }
    /** 把轮询到的新采样接进回放队列；首次或落后太多时只留最近一小段，保证波形跟手。 */
    applyLevels(snapshot) {
      const levels = snapshot.levels ?? [];
      const start = snapshot.levelSeq - levels.length;
      if (this.levelSeq < start || this.levelSeq > snapshot.levelSeq) {
        this.levelSeq = Math.max(start, snapshot.levelSeq - LEVEL_QUEUE_MAX);
      }
      const fresh = levels.slice(this.levelSeq - start);
      if (!fresh.length) return;
      this.levelSeq = snapshot.levelSeq;
      this.levelQueue.push(...fresh);
      const overflow = this.levelQueue.length - LEVEL_QUEUE_MAX;
      if (overflow > 0) {
        this.levelQueue.splice(0, overflow);
        this.playPos = Math.max(0, this.playPos - overflow);
      }
    }
    resetLevel() {
      this.levelQueue = [];
      this.levelSeq = 0;
      this.playPos = 0;
      this.playAt = 0;
      this.heldLevel = 0;
    }
    /** 本轮已送入识别服务、尚未提交的音频时长（毫秒）。 */
    get turnAudioMs() {
      return this.asr.turnMs;
    }
    /** 已采集的音频字节数（16kHz 单声道 PCM16 下每毫秒 32 字节）。 */
    get audioBytes() {
      return this.bytes;
    }
    /** 已跳过的静音时长（毫秒）：这部分音频没有送给识别服务。 */
    get silenceMs() {
      return this.gated;
    }
    /** 最近的静音底噪（0-100）。 */
    get noiseFloor() {
      return this.floor;
    }
    /** 服务端记录的采集时长（毫秒）：与 `audioBytes` 相除即音频速率。 */
    get capturedMs() {
      return this.durationMs;
    }
    /** 采集失败的说明；正常时为空。 */
    get failure() {
      return this.error;
    }
    pause() {
      if (this.stopping) return;
      this.resetLevel();
      void pauseHostCapture().catch((error) => this.fail(describeServiceError(error)));
    }
    resume() {
      if (this.stopping) return;
      void resumeHostCapture().catch((error) => this.fail(describeServiceError(error)));
    }
    /**
     * 结束采集：先停录音与实时识别，再把最后一段转写取回来。
     *
     * 音频与记录都已经在服务侧落定，这里只负责收尾与回报真实结果。
     */
    async stop() {
      this.stopping = true;
      this.clearTimer();
      if (this.disposed) {
        return { id: this.id, name: this.name, durationMs: this.durationMs, sizeBytes: 0, failed: false, error: "" };
      }
      let failed = false;
      let durationMs = this.durationMs;
      let sizeBytes = 0;
      try {
        const result = await stopHostCapture();
        if (result.recording) {
          durationMs = result.recording.durationMs;
          sizeBytes = result.recording.sizeBytes;
        }
        if (result.capture.state === "failed") {
          failed = true;
          this.error = result.capture.error || "\u672C\u5730\u670D\u52A1\u5F55\u97F3\u4E2D\u65AD";
        }
      } catch (error) {
        this.error = describeServiceError(error);
        failed = true;
      }
      if (!failed) {
        try {
          await stopLiveAsr();
          await this.drainTranscript();
        } catch (error) {
          this.handlers.onAsrState("error", describeServiceError(error));
        }
      }
      return { id: this.id, name: this.name, durationMs, sizeBytes, failed, error: this.error };
    }
    /** 只停止轮询：录音属于长生命周期资源，页面切换/卸载不停止它。 */
    dispose() {
      this.stopping = true;
      this.disposed = true;
      this.clearTimer();
    }
    /** 收尾阶段继续取事件，直到服务报告识别已关闭或超时。 */
    async drainTranscript() {
      const deadline = Date.now() + DRAIN_TIMEOUT_MS;
      while (Date.now() < deadline && !this.disposed) {
        const result = await pollHostCapture(this.cursor, 400);
        this.cursor = result.transcript.cursor;
        this.accept(result.transcript.events);
        this.applyAsr(result.asr);
        if (result.asr.state === "closed" || result.asr.state === "off") return;
      }
    }
    clearTimer() {
      if (this.timer === null) return;
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    schedule(delayMs) {
      if (this.stopping || this.disposed) return;
      this.timer = window.setTimeout(() => void this.tick(), delayMs);
    }
    /** 取一次状态与增量文本；成功后按最小间隔继续排下一轮。 */
    async tick() {
      this.timer = null;
      if (this.stopping || this.disposed) return;
      try {
        const result = await pollHostCapture(this.cursor, POLL_WAIT_MS);
        this.failures = 0;
        this.cursor = result.transcript.cursor;
        this.accept(result.transcript.events);
        this.applyAsr(result.asr);
        if (result.capture.state === "recording") this.applyLevels(result.capture);
        else this.resetLevel();
        this.durationMs = result.capture.elapsedMs;
        this.bytes = result.capture.pcmBytes;
        this.gated = result.capture.silenceMs;
        this.floor = result.capture.noiseFloor;
        if (result.capture.state === "failed") {
          this.fail(result.capture.error || "\u672C\u5730\u670D\u52A1\u5F55\u97F3\u4E2D\u65AD");
          return;
        }
        this.schedule(POLL_MIN_INTERVAL_MS);
      } catch (error) {
        this.failures += 1;
        if (this.failures >= MAX_POLL_FAILURES) {
          this.fail(`${describeServiceError(error)}\uFF08\u8FDE\u7EED ${this.failures} \u6B21\uFF09`);
          return;
        }
        this.schedule(POLL_MIN_INTERVAL_MS);
      }
    }
    /** 把一批事件交给业务层；顺序即服务端的顺序。 */
    accept(events) {
      for (const event of events) {
        if (event.kind === "delta") {
          this.handlers.onDelta(event.text);
          continue;
        }
        if (event.kind === "turn") {
          this.handlers.onTurn(event.text, event.audioMs);
          continue;
        }
        this.applyAsrState(event.state, event.detail);
      }
    }
    /** 事件里的状态与快照里的状态是同一份事实，只在真的变化时通知界面。 */
    applyAsrState(state2, detail) {
      const changed = this.asr.state !== state2 || this.asr.detail !== detail;
      this.asr = { ...this.asr, state: state2, detail };
      if (changed) this.handlers.onAsrState(state2, detail);
    }
    applyAsr(next) {
      this.applyAsrState(next.state, next.detail);
      this.asr = next;
    }
    fail(reason) {
      if (this.stopping || this.error) return;
      this.error = reason;
      this.resetLevel();
      this.clearTimer();
      this.handlers.onFailure(reason);
    }
  };
  async function openHostCapture(options) {
    const started = await startHostCapture({
      meetingId: options.meetingId,
      recordingId: options.recordingId,
      name: options.name,
      asr: options.asr
    });
    if (started.capture.state === "failed") {
      throw new Error(started.capture.error || "\u672C\u5730\u670D\u52A1\u65E0\u6CD5\u5F00\u59CB\u5F55\u97F3");
    }
    return new HostCapture({
      id: options.recordingId,
      name: options.name,
      label: started.capture.recorder?.label ?? "\u672C\u5730\u670D\u52A1",
      asr: started.asr,
      handlers: options.handlers
    });
  }
  function adoptHostCapture(snapshot, asr, options) {
    return new HostCapture({
      id: options.recordingId,
      name: options.name || snapshot.name,
      label: snapshot.recorder?.label ?? "\u672C\u5730\u670D\u52A1",
      asr,
      handlers: options.handlers
    });
  }
  var audioUrls = /* @__PURE__ */ new Map();
  function ensureStoredAudioUrl(recordingId) {
    const cached = audioUrls.get(recordingId);
    if (cached) return cached;
    const pending = fetchStoredAudio(recordingId).catch(() => null);
    audioUrls.set(recordingId, pending);
    return pending;
  }
  async function fetchStoredAudio(recordingId) {
    const parts = [];
    let offset = 0;
    for (let round = 0; round < AUDIO_MAX_CHUNKS; round += 1) {
      const chunk = await fetchRecordingAudioChunk(recordingId, offset, AUDIO_CHUNK_BYTES);
      const bytes = base64ToBytes(chunk.data);
      if (bytes.length) parts.push(bytes);
      offset = chunk.next;
      if (chunk.eof || offset >= chunk.total) break;
    }
    if (!parts.length) return null;
    return URL.createObjectURL(new Blob(parts, { type: "audio/wav" }));
  }

  // src/services/meeting.ts
  var STORAGE_KEY2 = "meeting-draft";
  async function persistMeeting() {
    state.saved = true;
    if (!host) return;
    const payload = {
      title: state.title,
      participants: state.participants.map((p) => `${p.name}(${p.role})`),
      todos: state.todos.map((todo) => todo.title),
      summary: state.summary,
      concludedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await hostCall("\u4FDD\u5B58\u4F1A\u8BAE\u8D44\u6599", (client2) => client2.storage.set(STORAGE_KEY2, payload));
  }
  async function persistProgress(step) {
    if (!serviceReady()) return;
    try {
      await saveMeeting(state.id, { progressStep: step });
    } catch {
    }
  }

  // src/services/meeting-text.ts
  function transcriptSourceLabel(source2) {
    switch (source2) {
      case "asr":
        return "\u5F55\u97F3\u671F\u5B9E\u65F6\u8BC6\u522B";
      case "offline":
        return "\u97F3\u9891\u79BB\u7EBF\u8F6C\u5199";
      case "demo":
        return "\u754C\u9762\u6F14\u793A\u6587\u672C";
      default:
        return "\u5C1A\u672A\u751F\u6210";
    }
  }
  function dateTag() {
    const now = /* @__PURE__ */ new Date();
    return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  }
  function transcriptText2() {
    const lines = [];
    for (const segment of state.segments) {
      const label = speakerLabel(participantOf(segment.speakerId));
      lines.push(`[${formatSegTime(segment.at)}] ${label.name}${label.role ? `\uFF08${label.role}\uFF09` : ""}\uFF1A${segment.text}`);
    }
    return lines.join("\n") || "\uFF08\u672C\u6B21\u4F1A\u8BAE\u6CA1\u6709\u8F6C\u5199\u5185\u5BB9\uFF09";
  }
  function pushLines(target, text3, fallback) {
    for (const part of (text3.trim() ? text3 : fallback).split("\n")) target.push(part);
  }
  function pushMinutesBody(lines) {
    lines.push(`\u65F6\u95F4\uFF1A${state.date || "\u672A\u586B\u5199"}`);
    lines.push(`\u5730\u70B9\uFF1A${state.location || "\u672A\u586B\u5199"}`);
    lines.push(`\u65F6\u957F\uFF1A${formatTimer(totalDuration())}`);
    lines.push("");
    lines.push("\u53C2\u4F1A\u4EBA");
    if (!state.participants.length) lines.push("\uFF08\u672A\u586B\u5199\uFF09");
    for (const person of state.participants) lines.push(`\xB7 ${participantLine(person)}`);
    lines.push("");
    lines.push("\u4F1A\u8BAE\u6458\u8981");
    pushLines(lines, state.summary, "\uFF08\u672A\u586B\u5199\uFF09");
    lines.push("");
    lines.push("\u4F1A\u8BAE\u8FC7\u7A0B");
    pushLines(lines, state.process, "\uFF08\u672A\u586B\u5199\uFF09");
    lines.push("");
    lines.push("\u5F85\u529E\u4E8B\u9879");
    if (!state.todos.length) lines.push("\uFF08\u65E0\u5F85\u529E\uFF09");
    for (const item of state.todos) {
      lines.push(
        `\xB7 ${item.title || "\u672A\u586B\u5199"} \xB7 \u5F85\u529E\u4EBA\uFF1A${nameOf(item.ownerId)} \xB7 \u9884\u671F\u65F6\u95F4\uFF1A${item.dueAt || "\u672A\u586B\u5199"}`
      );
    }
    lines.push("");
    lines.push("\u5173\u952E\u7ED3\u8BBA");
    pushLines(lines, state.conclusion, "\uFF08\u672A\u586B\u5199\uFF09");
  }
  function minutesText() {
    const lines = [];
    lines.push(meetingTitle());
    lines.push("");
    pushMinutesBody(lines);
    return lines.join("\n");
  }
  function minutesBodyText() {
    const lines = [];
    pushMinutesBody(lines);
    return lines.join("\n");
  }
  function picFileName() {
    return `${safeFileName(meetingTitle())}-\u4F1A\u8BAE\u8BB0\u5F55-${dateTag()}-${state.id}.md`;
  }
  function picConversationText() {
    const lines = [];
    lines.push(`# ${meetingTitle()}`);
    lines.push("");
    lines.push(
      `> \u4F1A\u8BAE\u8BB0\u5F55 \xB7 \u7531 OpenChamber\u300C\u4F1A\u8BAE\u300D\u6269\u5C55\u6295\u9012 \xB7 \u4F1A\u8BAE id ${state.id} \xB7 \u8F6C\u5199\u6765\u6E90\uFF1A${transcriptSourceLabel(
        state.transcriptSource
      )}`
    );
    lines.push("");
    lines.push("## \u4F1A\u8BAE\u7EAA\u8981");
    lines.push("");
    pushLines(lines, minutesBodyText(), "\uFF08\u672A\u751F\u6210\uFF09");
    lines.push("");
    lines.push("## \u9010\u5B57\u8BB0\u5F55");
    lines.push("");
    pushLines(lines, transcriptText2(), "\uFF08\u672C\u6B21\u4F1A\u8BAE\u6CA1\u6709\u8F6C\u5199\u5185\u5BB9\uFF09");
    lines.push("");
    return lines.join("\n");
  }

  // src/services/pic-delivery.ts
  async function autoDeliverToPic() {
    if (!serviceReady()) return;
    const text3 = picConversationText();
    if (!text3.trim()) return;
    let status;
    try {
      status = await loadPicStatus();
    } catch {
      return;
    }
    if (!status.resolved.ready) {
      notify("info", `\u4F1A\u8BAE\u6CA1\u6709\u6295\u9012\u5230 PIC\uFF1A${status.resolved.reason}`);
      return;
    }
    if (!status.autoDeliver) return;
    try {
      const record = await deliverToPic({
        name: picFileName(),
        meetingId: state.id,
        content: new Blob([text3], { type: "text/markdown;charset=utf-8" })
      });
      notify(
        record.written ? "success" : "info",
        record.written ? `\u5DF2\u6295\u9012\u7ED9 PIC\uFF1A${record.name}` : "PIC \u91CC\u5DF2\u6709\u8FD9\u573A\u4F1A\u8BAE\u7684\u6750\u6599\uFF0C\u672A\u91CD\u590D\u5199\u5165"
      );
    } catch (error) {
      notify("error", `\u6295\u9012\u7ED9 PIC \u5931\u8D25 \xB7 ${describeServiceError(error)}\uFF1B\u53EF\u5728\u300C\u83B7\u53D6\u4F1A\u8BAE\u6587\u4EF6\u300D\u9875\u91CD\u6295`);
    }
  }

  // src/services/speakers.ts
  var toSpeaker = (record) => ({
    id: record.id,
    label: record.label,
    displayName: record.displayName,
    participantId: record.participantId,
    similarity: record.similarity,
    matchedBy: record.matchedBy,
    model: record.model,
    dim: record.dim,
    hasEmbedding: record.hasEmbedding,
    segmentCount: record.segmentCount,
    durationMs: record.durationMs
  });
  var toVoiceprint = (record) => ({
    id: record.id,
    participantId: record.participantId,
    name: record.name,
    model: record.model,
    dim: record.dim,
    samples: record.samples,
    updatedAt: record.updatedAt
  });
  var speakerThresholds = () => {
    const { asr } = recordingModelConfig();
    return { accept: asr.voiceprintAccept, possible: asr.voiceprintPossible };
  };
  function speakerLevel(speaker) {
    const { accept, possible } = speakerThresholds();
    const score = speaker.similarity ?? 0;
    if (score >= accept) return "matched";
    if (score >= possible) return "pending";
    return "unknown";
  }
  function speakerLevelCounts() {
    const counts = { total: state.speakers.length, matched: 0, pending: 0, unknown: 0 };
    for (const speaker of state.speakers) counts[speakerLevel(speaker)] += 1;
    return counts;
  }
  async function loadMeetingSpeakerList(meetingId) {
    const speakers = (await loadMeetingSpeakers(meetingId)).map(toSpeaker);
    state.speakers = speakers;
    return speakers;
  }
  function applySpeakers(saved, segments) {
    const previous = new Map(state.speakers.map((item) => [item.participantId ?? "", item.label]));
    state.speakers = saved.map(toSpeaker);
    const byLabel = new Map(state.speakers.map((item) => [item.label, item]));
    const matched = state.speakers.filter((item) => item.matchedBy === "auto").length;
    let unmapped = 0;
    if (segments) {
      state.segments = segments.map((segment) => {
        const speaker = segment.speaker ? byLabel.get(segment.speaker) : void 0;
        if (segment.speaker && !speaker) unmapped += 1;
        return {
          id: uid("s"),
          at: segment.startMs,
          durationMs: segment.durationMs,
          speakerId: speaker?.participantId ?? "",
          text: segment.text
        };
      });
      return { matched, unmapped };
    }
    for (const segment of state.segments) {
      const label = previous.get(segment.speakerId);
      const speaker = label ? byLabel.get(label) : void 0;
      if (speaker?.participantId) segment.speakerId = speaker.participantId;
    }
    return { matched, unmapped };
  }
  async function applyDiarization(input) {
    const saved = await saveMeetingSpeakers(input.meetingId, {
      fromDiarization: true,
      model: input.model,
      threshold: speakerThresholds().accept,
      possible: speakerThresholds().possible
    });
    const participants = await loadParticipants(input.meetingId);
    applyParticipantRecords(participants);
    const { matched, unmapped } = applySpeakers(saved.speakers, input.segments);
    state.transcriptSource = "offline";
    return { speakers: state.speakers, matched, unmapped };
  }
  async function assignSpeaker(meetingId, speaker, next) {
    await saveMeetingSpeakers(meetingId, {
      threshold: speakerThresholds().accept,
      possible: speakerThresholds().possible,
      speakers: [
        {
          label: speaker.label,
          participantId: next.participantId,
          displayName: next.displayName,
          matchedBy: next.participantId ? "manual" : "none",
          // 相似度、段数与时长是识别结果：改名时原样带回去，否则写一次姓名就把
          // 分档分数和「几段 / 多久」抹掉了
          similarity: speaker.similarity,
          model: speaker.model,
          segmentCount: speaker.segmentCount,
          durationMs: speaker.durationMs
        }
      ]
    });
    applySpeakers(await loadMeetingSpeakers(meetingId), null);
    return state.speakers;
  }
  function repairSpeakerLinks() {
    for (const speaker of state.speakers) {
      if (speaker.participantId && participantOf(speaker.participantId)) continue;
      const name = speaker.displayName.trim();
      if (!name || isPlaceholderSpeakerName(name)) continue;
      const person = state.participants.find((entry) => entry.name.trim() === name);
      if (!person) continue;
      const stale = speaker.participantId;
      speaker.participantId = person.id;
      if (!stale || stale === person.id) continue;
      for (const segment of state.segments) {
        if (segment.speakerId === stale) segment.speakerId = person.id;
      }
    }
  }
  async function learnSpeakerVoiceprint(speaker, participantId, name) {
    const result = await learnVoiceprint({
      speakerId: speaker.id,
      participantId,
      name,
      model: speaker.model
    });
    return { samples: result.samples, merged: result.samples > 1 };
  }
  var loadVoiceprintLibrary = async () => (await loadVoiceprints()).map(toVoiceprint);
  var removeVoiceprint = async (id) => {
    await deleteVoiceprint(id);
  };

  // src/services/transcribe.ts
  var PUSH_MS = 400;
  var TURN_TIMEOUT_MS = 3e4;
  var MAX_TIMEOUTS = 3;
  var DRAIN_TIMEOUT_MS2 = 6e4;
  async function transcribePcm(pcm, options) {
    const segments = [];
    const totalMs = pcm.length / (TARGET_SAMPLE_RATE / 1e3);
    let cursorMs = 0;
    let factorSum = 0;
    let factorCount = 0;
    let error = "";
    const stream = new AsrStream({
      endpoint: options.endpoint,
      turnMs: options.turnMs,
      handlers: {
        onTurnDone: (text3, info) => {
          const durationMs = info.audioMs > 0 ? info.audioMs : 0;
          const trimmed = text3.trim();
          if (trimmed) segments.push({ atMs: Math.round(cursorMs), durationMs: Math.round(durationMs), text: trimmed });
          cursorMs += durationMs;
          if (info.realtimeFactor > 0) {
            factorSum += info.realtimeFactor;
            factorCount += 1;
          }
          options.onProgress(
            totalMs ? Math.min(1, cursorMs / totalMs) : 1,
            `\u5DF2\u8F6C\u5199 ${formatTimer(cursorMs)} / ${formatTimer(totalMs)}`
          );
        },
        onState: (state2, detail) => {
          if (state2 === "error" && !error) error = detail;
          options.onState?.(state2, detail);
        }
      }
    });
    try {
      await stream.open(2e4);
    } catch {
      const reason = stream.detail || error || "\u65E0\u6CD5\u8FDE\u63A5\u8BC6\u522B\u670D\u52A1";
      stream.dispose();
      return { segments, audioMs: 0, realtimeFactor: 0, error: reason };
    }
    const chunkSamples = Math.round(TARGET_SAMPLE_RATE * PUSH_MS / 1e3);
    let timeouts = 0;
    for (let offset = 0; offset < pcm.length; offset += chunkSamples) {
      if (options.shouldStop?.()) break;
      while (stream.pendingTurns > 0) {
        const drained = await stream.whenIdle(TURN_TIMEOUT_MS);
        if (drained) {
          timeouts = 0;
          continue;
        }
        timeouts += 1;
        if (timeouts >= MAX_TIMEOUTS) {
          error = error || "\u8BC6\u522B\u670D\u52A1\u5904\u7406\u8D85\u65F6";
          stream.dispose();
          return { segments, audioMs: Math.round(cursorMs), realtimeFactor: factorCount ? factorSum / factorCount : 0, error };
        }
      }
      if (stream.state !== "live") break;
      stream.append(pcm.subarray(offset, Math.min(pcm.length, offset + chunkSamples)));
    }
    stream.commit();
    await stream.whenIdle(DRAIN_TIMEOUT_MS2);
    await stream.close(6e3);
    return {
      segments,
      audioMs: Math.round(cursorMs),
      realtimeFactor: factorCount ? factorSum / factorCount : 0,
      error
    };
  }

  // src/services/ai-pipeline.ts
  var AI_STAGE_TASKS = {
    audio: ["collect", "archive", "decode", "vad", "asr", "diarize", "speakers"],
    minutes: ["minutes", "todos"],
    output: ["store"]
  };
  var emptyAudio = () => ({
    clipCount: 0,
    bytes: 0,
    durationMs: 0,
    decodedMs: 0,
    sampleRates: [],
    channels: 0,
    speechMs: 0,
    silenceMs: 0,
    speechRegions: 0,
    peak: 0,
    rms: 0
  });
  var pipeline = {
    defs: [],
    tasks: [],
    activeStage: null,
    failedStage: null,
    completed: /* @__PURE__ */ new Set(),
    index: 0,
    runId: 0,
    runKey: "",
    stageStartedAt: 0,
    stageElapsedMs: 0,
    finishedElapsedMs: 0,
    wallStartedAt: 0,
    taskStartedAt: 0,
    ticker: null,
    listeners: /* @__PURE__ */ new Set(),
    audio: emptyAudio(),
    clips: [],
    pcm: null
  };
  var clamp3 = (value, min, max) => Math.min(max, Math.max(min, value));
  var lastPaint = 0;
  function notifyListeners(force = false) {
    if (!force) {
      const now = performance.now();
      if (now - lastPaint < 80) return;
      lastPaint = now;
    }
    for (const listener of pipeline.listeners) listener();
  }
  function stopTicker() {
    if (pipeline.ticker === null) return;
    window.clearInterval(pipeline.ticker);
    pipeline.ticker = null;
  }
  function startTicker() {
    if (pipeline.ticker !== null) return;
    pipeline.ticker = window.setInterval(() => {
      if (!pipeline.activeStage) return;
      const now = performance.now();
      pipeline.stageElapsedMs = now - pipeline.stageStartedAt;
      const task = pipeline.tasks[pipeline.index];
      if (task) task.elapsedMs = now - pipeline.taskStartedAt;
      notifyListeners(true);
    }, 200);
  }
  function releaseAudio() {
    pipeline.clips = [];
    pipeline.pcm = null;
  }
  function applyOfflineSegments(segments) {
    state.segments = segments.map((segment) => ({
      id: uid("s"),
      at: segment.atMs,
      speakerId: "",
      text: segment.text
    }));
    state.transcriptSource = "offline";
  }
  var TRANSCRIBE_POLL_MS = 700;
  var DIARIZE_POLL_MS = 1500;
  async function transcribeViaService(target, recordingIds, report, active2) {
    let status;
    try {
      status = (await startTranscription(target, recordingIds)).transcription;
    } catch (error) {
      return {
        state: "failed",
        progress: 0,
        detail: "",
        segments: [],
        processedMs: 0,
        totalMs: 0,
        realtimeFactor: 0,
        error: `\u79BB\u7EBF\u8F6C\u5199\u65E0\u6CD5\u5F00\u59CB \xB7 ${describeServiceError(error)}`
      };
    }
    while (status.state === "running") {
      if (!active2()) {
        await cancelTranscription().catch(() => void 0);
        break;
      }
      report.detail(status.detail || "\u6B63\u5728\u8F6C\u5199");
      report.progress(status.progress > 0 ? status.progress : null);
      await new Promise((resolve) => window.setTimeout(resolve, TRANSCRIBE_POLL_MS));
      try {
        status = (await loadTranscription()).transcription;
      } catch (error) {
        return { ...status, state: "failed", error: describeServiceError(error) };
      }
    }
    report.detail(status.detail || "\u79BB\u7EBF\u8F6C\u5199\u5DF2\u7ED3\u675F");
    report.progress(status.progress > 0 ? status.progress : null);
    return status;
  }
  var TRANSCRIPT_COVERAGE = 0.9;
  function liveTranscriptCoversAudio() {
    if (state.recordings.some((item) => (item.liveGapMs ?? 0) > 0)) return false;
    const total = totalDuration();
    if (total <= 0) return true;
    let covered = 0;
    for (const segment of state.segments) {
      const end = segment.at + (segment.durationMs ?? 0);
      if (end > covered) covered = end;
    }
    return covered >= total * TRANSCRIPT_COVERAGE;
  }
  function taskDefs() {
    const config = recordingModelConfig();
    const recordings = state.recordings;
    return [
      {
        id: "collect",
        title: "\u6574\u7406\u5F55\u97F3\u6587\u4EF6",
        output: "\u4F1A\u8BAE\u97F3\u9891.wav",
        progress: 0,
        detail: `${recordings.length} \u6BB5\u5F55\u97F3\u6309\u65F6\u95F4\u987A\u5E8F\u6C47\u603B`,
        run: async (report) => {
          if (!recordings.length) return { kind: "skipped", result: "\u672C\u6B21\u4F1A\u8BAE\u6CA1\u6709\u5F55\u97F3\u6587\u4EF6\uFF0C\u8BF7\u5148\u5728\u5F55\u97F3\u9875\u5B8C\u6210\u5F55\u97F3\u6216\u4E0A\u4F20\u97F3\u9891" };
          const sources = await Promise.all(
            recordings.map(async (item) => ({
              id: item.id,
              name: item.name,
              url: item.url ?? (item.archived ? await ensureStoredAudioUrl(item.id) : null),
              durationMs: item.durationMs
            }))
          );
          const missing = sources.filter((source2) => !source2.url).length;
          const { clips, failures } = await loadRecordings(sources, (ratio2, detail) => {
            report.detail(detail);
            report.progress(ratio2);
          });
          pipeline.clips = clips;
          pipeline.audio.clipCount = clips.length;
          pipeline.audio.bytes = clips.reduce((sum, clip) => sum + clip.bytes, 0);
          pipeline.audio.durationMs = totalDuration();
          if (!clips.length) {
            const reason = failures.length ? `\u5F55\u97F3\u6587\u4EF6\u4E0D\u53EF\u8BFB\u53D6\uFF1A${failures.join("\uFF1B")}` : missing ? `\u5DF2\u6709 ${missing} \u6BB5\u5F55\u97F3\u6CA1\u6709\u53EF\u8BFB\u53D6\u7684\u97F3\u9891\u6587\u4EF6\uFF0C\u65E0\u6CD5\u5904\u7406` : "\u6CA1\u6709\u53EF\u8BFB\u53D6\u7684\u5F55\u97F3\u6587\u4EF6";
            return { kind: "skipped", result: reason };
          }
          report.output(`\u4F1A\u8BAE\u97F3\u9891.wav \xB7 ${formatBytes(pipeline.audio.bytes)}`);
          return {
            kind: "done",
            result: `${clips.length} \u6BB5 \xB7 ${formatBytes(pipeline.audio.bytes)} \xB7 \u5171 ${formatTimer(pipeline.audio.durationMs)}${failures.length ? ` \xB7 ${failures.length} \u6BB5\u8BFB\u53D6\u5931\u8D25` : ""}`
          };
        }
      },
      {
        id: "archive",
        title: "\u5F52\u6863\u5F55\u97F3\u6587\u4EF6",
        output: "data/audio/",
        progress: 0,
        detail: "\u628A\u5F55\u97F3\u5199\u5165\u672C\u5730\u6570\u636E\u76EE\u5F55\uFF0C\u5E76\u5728\u6570\u636E\u5E93\u4E2D\u767B\u8BB0\u6587\u4EF6\u4FE1\u606F",
        run: async (report) => {
          const pending = state.recordings.filter((item) => item.url !== null && !item.archived);
          if (!pending.length) {
            return {
              kind: "skipped",
              result: state.recordings.length ? "\u6CA1\u6709\u5F85\u5F52\u6863\u7684\u5F55\u97F3\uFF08\u97F3\u9891\u5DF2\u5728\u6570\u636E\u76EE\u5F55\u4E2D\uFF09" : "\u672C\u6B21\u4F1A\u8BAE\u6CA1\u6709\u5F55\u97F3\u6587\u4EF6"
            };
          }
          if (!serviceReady()) {
            return { kind: "skipped", result: `\u672C\u5730\u6570\u636E\u5E93\u4E0D\u53EF\u7528 \xB7 ${await describeServiceUnavailable()}` };
          }
          report.detail("\u767B\u8BB0\u4F1A\u8BAE\u4FE1\u606F\u2026");
          await saveMeeting(state.id, toMeetingPatch());
          const totalBytes = Math.max(
            1,
            pending.reduce((sum, item) => sum + item.sizeBytes, 0)
          );
          let uploaded = 0;
          for (const item of pending) {
            const url = item.url;
            if (!url) continue;
            report.detail(`\u6B63\u5728\u5F52\u6863 ${item.name}`);
            const blob = await fetch(url).then((response) => response.blob());
            const record = await archiveRecording(
              state.id,
              {
                recordingId: item.id,
                name: item.name,
                kind: item.kind === "uploaded" ? "uploaded" : "recorded",
                durationMs: item.durationMs,
                blob
              },
              (done) => report.progress(Math.min(1, (uploaded + done) / totalBytes))
            );
            uploaded += record.sizeBytes || blob.size;
            item.archived = true;
            item.sizeBytes = record.sizeBytes || item.sizeBytes;
          }
          report.output(`data/audio/ \xB7 ${formatBytes(uploaded)}`);
          return {
            kind: "done",
            result: `${pending.length} \u6BB5 \xB7 ${formatBytes(uploaded)} \xB7 \u5DF2\u767B\u8BB0\u6570\u636E\u5E93\u8DEF\u5F84`
          };
        }
      },
      {
        id: "decode",
        title: "\u89E3\u7801\u4E0E\u91CD\u91C7\u6837",
        output: "clean-16k.wav",
        progress: 0,
        detail: "\u7EDF\u4E00\u89E3\u7801\u4E3A 16kHz \u5355\u58F0\u9053\uFF0C\u6838\u5BF9\u771F\u5B9E\u65F6\u957F\u4E0E\u91C7\u6837\u7387",
        run: async (report) => {
          if (!pipeline.clips.length) return { kind: "skipped", result: "\u6CA1\u6709\u53EF\u89E3\u7801\u7684\u97F3\u9891\u6587\u4EF6" };
          const { decoded, failures, skipped } = await decodeClips(pipeline.clips, (ratio2, detail) => {
            report.detail(detail);
            report.progress(ratio2);
          });
          pipeline.clips = [];
          if (!decoded.length) {
            const reason = skipped.length ? `\u97F3\u9891\u8D85\u51FA\u6D4F\u89C8\u5668\u7AEF\u89E3\u7801\u4E0A\u9650\uFF1A${skipped.join("\uFF1B")}` : failures.join("\uFF1B") || "\u97F3\u9891\u89E3\u7801\u5931\u8D25";
            return { kind: "skipped", result: reason };
          }
          let samples = 0;
          for (const clip of decoded) samples += clip.pcm.length;
          const merged = new Int16Array(samples);
          let offset = 0;
          for (const clip of decoded) {
            merged.set(clip.pcm, offset);
            offset += clip.pcm.length;
            clip.pcm = new Int16Array(0);
          }
          pipeline.pcm = merged;
          pipeline.audio.decodedMs = decoded.reduce((sum, clip) => sum + clip.durationMs, 0);
          pipeline.audio.sampleRates = [...new Set(decoded.map((clip) => clip.sampleRate))].sort((a, b) => a - b);
          pipeline.audio.channels = decoded[0].channels;
          report.output(`clean-16k.wav \xB7 ${formatBytes(merged.byteLength)}`);
          return {
            kind: "done",
            result: `${decoded.length} \u6BB5 \xB7 ${formatTimer(pipeline.audio.decodedMs)} \xB7 \u6E90\u91C7\u6837\u7387 ${pipeline.audio.sampleRates.join(
              "/"
            )}Hz \xB7 ${pipeline.audio.channels} \u58F0\u9053${skipped.length ? ` \xB7 \u8DF3\u8FC7 ${skipped.length} \u6BB5\u8D85\u957F\u97F3\u9891` : ""}`
          };
        }
      },
      {
        id: "vad",
        title: "\u8BED\u97F3\u6D3B\u52A8\u68C0\u6D4B\uFF08VAD\uFF09",
        output: "segments.json",
        progress: 0,
        detail: "\u6309\u80FD\u91CF\u8D77\u4F0F\u5207\u5206\u8BED\u97F3\u7247\u6BB5\uFF0C\u6838\u5BF9\u6709\u6548\u8BED\u97F3\u4E0E\u9759\u97F3\u65F6\u957F",
        run: async (report) => {
          const pcm = pipeline.pcm;
          if (!pcm || !pcm.length) return { kind: "skipped", result: "\u6CA1\u6709\u53EF\u7528\u4E8E\u68C0\u6D4B\u7684\u97F3\u9891\u91C7\u6837" };
          const stats = await detectSpeech(pcm, (ratio2) => report.progress(ratio2));
          pipeline.audio.speechMs = stats.speechMs;
          pipeline.audio.silenceMs = stats.silenceMs;
          pipeline.audio.speechRegions = stats.regions.length;
          pipeline.audio.peak = stats.peak;
          pipeline.audio.rms = stats.rms;
          const total = stats.speechMs + stats.silenceMs;
          const speechRatio = total ? Math.round(stats.speechMs / total * 100) : 0;
          report.output(`segments.json \xB7 ${stats.regions.length} \u4E2A\u8BED\u97F3\u7247\u6BB5`);
          return {
            kind: "done",
            result: `\u6709\u6548\u8BED\u97F3 ${formatTimer(stats.speechMs)}\uFF08${speechRatio}%\uFF09\xB7 \u9759\u97F3 ${formatTimer(
              stats.silenceMs
            )} \xB7 \u5CF0\u503C ${Math.round(stats.peak * 100)}%`
          };
        }
      },
      {
        id: "asr",
        title: "\u8BED\u97F3\u8F6C\u6587\u5B57",
        output: "\u9010\u5B57\u8BB0\u5F55.txt",
        progress: 0,
        detail: "\u6574\u7406\u4F1A\u8BAE\u9010\u5B57\u8BB0\u5F55\uFF0C\u5FC5\u8981\u65F6\u5BF9\u97F3\u9891\u8865\u505A\u8F6C\u5199",
        run: async (report, active2) => {
          if (state.segments.length && state.transcriptSource !== "demo" && state.transcriptSource !== "none" && liveTranscriptCoversAudio()) {
            const segments = state.segments.length;
            const chars = transcriptChars();
            report.progress(1);
            report.output(`\u9010\u5B57\u8BB0\u5F55.txt \xB7 ${segments} \u6BB5`);
            return {
              kind: "done",
              result: `${segments} \u6BB5 \xB7 ${chars} \u5B57 \xB7 ${transcriptSourceLabel(state.transcriptSource)}${hasSpeakers() ? ` \xB7 ${state.speakers.length} \u4F4D\u53D1\u8A00\u4EBA` : ""}`
            };
          }
          const pcm = pipeline.pcm;
          const systemAsr = config.asr.source === "system";
          const endpoint = systemAsr ? "" : realtimeUrl(config.asr.endpoint);
          const asrTarget = {
            source: config.asr.source,
            endpoint,
            modelName: config.asr.modelName,
            language: config.asr.language
          };
          const demo = state.transcriptSource === "demo" && state.segments.length > 0;
          const onDisk = state.recordings.filter((item) => item.archived === true);
          if ((systemAsr || endpoint) && onDisk.length && serviceReady()) {
            report.detail(`\u6B63\u5728\u8FDE\u63A5\u8BC6\u522B\u670D\u52A1 \xB7 ${asrModeLabel(config.asr.mode)}`);
            const status = await transcribeViaService(
              asrTarget,
              onDisk.map((item) => item.id),
              report,
              active2
            );
            if (status.segments.length) {
              applyOfflineSegments(status.segments);
              const chars = transcriptChars();
              const factor = status.realtimeFactor ? ` \xB7 \u5B9E\u65F6\u7387 ${status.realtimeFactor.toFixed(2)}` : "";
              report.output(`\u9010\u5B57\u8BB0\u5F55.txt \xB7 ${state.segments.length} \u6BB5`);
              return {
                kind: "done",
                result: `${state.segments.length} \u6BB5 \xB7 ${chars} \u5B57 \xB7 \u79BB\u7EBF\u8F6C\u5199 ${formatTimer(status.totalMs)} \u97F3\u9891${factor}`
              };
            }
            const reason = status.error || status.detail || "\u8BC6\u522B\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u53EF\u7528\u7684\u8F6C\u5199\u5185\u5BB9";
            if (status.state !== "cancelled") {
              return { kind: "skipped", result: demo ? `${reason}\uFF1B\u9010\u5B57\u8BB0\u5F55\u4ECD\u4E3A\u6F14\u793A\u6587\u672C` : reason };
            }
            return { kind: "skipped", result: `${reason}\uFF08\u5DF2\u4E2D\u6B62\uFF0C\u5DF2\u8F6C\u5199\u7684\u6BB5\u843D\u4FDD\u7559\uFF09` };
          }
          if (pcm && pcm.length && endpoint) {
            report.detail(`\u6B63\u5728\u8FDE\u63A5\u8BC6\u522B\u670D\u52A1 \xB7 ${asrModeLabel(config.asr.mode)}`);
            const result = await transcribePcm(pcm, {
              endpoint,
              onProgress: (ratio2, detail) => {
                report.detail(detail);
                report.progress(ratio2);
              },
              onState: (asrState, detail) => {
                if (asrState === "connecting") report.detail(detail);
              },
              shouldStop: () => !active2()
            });
            if (result.segments.length) {
              applyOfflineSegments(result.segments);
              const chars = transcriptChars();
              const factor = result.realtimeFactor ? ` \xB7 \u5B9E\u65F6\u7387 ${result.realtimeFactor.toFixed(2)}` : "";
              report.output(`\u9010\u5B57\u8BB0\u5F55.txt \xB7 ${state.segments.length} \u6BB5`);
              return {
                kind: "done",
                result: `${state.segments.length} \u6BB5 \xB7 ${chars} \u5B57 \xB7 \u79BB\u7EBF\u8F6C\u5199 ${formatTimer(result.audioMs)} \u97F3\u9891${factor}`
              };
            }
            const reason = result.error || "\u8BC6\u522B\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u53EF\u7528\u7684\u8F6C\u5199\u5185\u5BB9";
            return { kind: "skipped", result: demo ? `${reason}\uFF1B\u9010\u5B57\u8BB0\u5F55\u4ECD\u4E3A\u6F14\u793A\u6587\u672C` : reason };
          }
          if (demo) {
            return {
              kind: "skipped",
              result: "\u9010\u5B57\u8BB0\u5F55\u6765\u81EA\u754C\u9762\u6F14\u793A\u6587\u672C\uFF0C\u4E0D\u662F\u8BC6\u522B\u7ED3\u679C\uFF1B\u8BF7\u68C0\u67E5\u8BC6\u522B\u670D\u52A1\u914D\u7F6E\u540E\u91CD\u65B0\u5F55\u97F3\u6216\u4E0A\u4F20\u97F3\u9891"
            };
          }
          if (!pcm || !pcm.length) return { kind: "skipped", result: "\u6CA1\u6709\u53EF\u8F6C\u5199\u7684\u97F3\u9891\u91C7\u6837" };
          return {
            kind: "skipped",
            result: config.asr.source === "system" ? "\u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165\u4E0D\u53EF\u7528\uFF0C\u6216\u97F3\u9891\u8FD8\u4E0D\u5728\u672C\u5730\u6570\u636E\u76EE\u5F55\uFF1A\u8BF7\u786E\u8BA4 OpenChamber \u6B63\u5728\u8FD0\u884C\uFF0C\u4E14\u300C\u8BBE\u7F6E \u2192 \u8BED\u97F3\u300D\u91CC\u5DF2\u542F\u7528\u8BED\u97F3\u5F55\u5165" : asrReady(config) ? "\u8BC6\u522B\u670D\u52A1\u5730\u5740\u65E0\u6CD5\u89E3\u6790\u6210 WebSocket \u7AEF\u70B9\uFF0C\u8BF7\u68C0\u67E5\u300C\u540E\u53F0\u7BA1\u7406 \u2192 \u5F55\u97F3\u8BBE\u7F6E\u300D" : `\u8BED\u97F3\u8F6C\u6587\u5B57\u5C1A\u672A\u914D\u7F6E \xB7 \u914D\u7F6E\u5165\u53E3\uFF1A${MODEL_CONFIG_LOCATION}`
          };
        }
      },
      {
        id: "diarize",
        // 必须排在「语音转文字」之后：这一步返回的是带发言人归属的逐轮转写，
        // 它就是逐字记录的最终形态。排在前面时，asr 的离线转写会整体重建
        // state.segments（speakerId 一律清空），刚拿到的发言人就被抹掉了。
        title: "\u8BF4\u8BDD\u4EBA\u5206\u79BB\uFF08\u58F0\u7EB9\uFF09",
        output: "\u53D1\u8A00\u4EBA.json",
        progress: 0,
        detail: "\u6309\u58F0\u7EB9\u5207\u5206\u8BF4\u8BDD\u4EBA\u3001\u9010\u8F6E\u8F6C\u5199\uFF0C\u5E76\u5BF9\u58F0\u7EB9\u5E93\u81EA\u52A8\u8BA4\u4EBA",
        run: async (report, active2) => {
          const config2 = recordingModelConfig();
          if (!config2.asr.diarization) {
            return { kind: "skipped", result: "\u672A\u542F\u7528\u8BF4\u8BDD\u4EBA\u5206\u79BB\uFF08\u540E\u53F0\u7BA1\u7406 \u2192 \u5F55\u97F3\u8BBE\u7F6E \u2192 \u533A\u5206\u8BF4\u8BDD\u4EBA\uFF09" };
          }
          const endpoint = config2.asr.diarizeEndpoint.trim();
          if (!endpoint) {
            return { kind: "skipped", result: "\u6CA1\u6709\u586B\u5199\u8BF4\u8BDD\u4EBA\u5206\u79BB\u63A5\u53E3\u5730\u5740\uFF08\u540E\u53F0\u7BA1\u7406 \u2192 \u5F55\u97F3\u8BBE\u7F6E \u2192 \u8BF4\u8BDD\u4EBA\u5206\u79BB\u63A5\u53E3\uFF09" };
          }
          if (!serviceReady()) {
            return { kind: "skipped", result: "\u672C\u5730\u670D\u52A1\u4E0D\u53EF\u7528\uFF1A\u8BF4\u8BDD\u4EBA\u5206\u79BB\u7531\u670D\u52A1\u4FA7\u4E0A\u4F20\u97F3\u9891\u5B8C\u6210" };
          }
          const onDisk = state.recordings.filter((item) => item.archived === true);
          if (!onDisk.length) {
            return { kind: "skipped", result: "\u97F3\u9891\u8FD8\u6CA1\u6709\u843D\u5230\u672C\u5730\u6570\u636E\u76EE\u5F55\uFF0C\u65E0\u6CD5\u505A\u8BF4\u8BDD\u4EBA\u5206\u79BB" };
          }
          const embedEndpoint = config2.asr.embedEndpoint.trim();
          report.detail(
            embedEndpoint ? "\u6B63\u5728\u6309\u58F0\u7EB9\u5207\u5206\u8BF4\u8BDD\u4EBA\uFF08\u9010\u7A97\u53E3\u53D6\u5411\u91CF \u2192 \u805A\u7C7B \u2192 \u9010\u8F6E\u8F6C\u5199\uFF0C\u51E0\u5206\u949F\u8D77\u6B65\uFF09\u2026" : "\u6B63\u5728\u8BF7\u6C42\u8BC6\u522B\u670D\u52A1\u5206\u79BB\u8BF4\u8BDD\u4EBA\uFF08\u4E00\u6B21\u8BF7\u6C42\u8981\u5904\u7406\u6574\u6BB5\u97F3\u9891\uFF0C\u53EF\u80FD\u8F83\u6162\uFF09\u2026"
          );
          let status = (await startDiarization({
            meetingId: state.id,
            endpoint,
            // 声纹向量交给独立的向量化服务；留空则用识别服务自带的声纹与说话人标签
            embedEndpoint,
            // 配了向量化服务时，说话人由服务侧按声纹自己聚类（识别服务的 speaker 不可靠），
            // 门限沿用「声纹规范值」——同一个模型、同一套口径
            threshold: speakerThresholds().accept,
            model: config2.asr.modelName,
            language: config2.asr.language,
            recordingIds: onDisk.map((item) => item.id)
          })).diarization;
          const startedAt = Date.now();
          while (status.state === "running") {
            if (!active2()) {
              await cancelDiarization().catch(() => void 0);
              break;
            }
            const waited = Math.round((Date.now() - startedAt) / 1e3);
            report.detail(`${status.detail || "\u6B63\u5728\u5206\u79BB\u8BF4\u8BDD\u4EBA"} \xB7 \u5DF2\u7528 ${waited} \u79D2`);
            report.progress(status.progress > 0 ? status.progress : null);
            await new Promise((resolve) => window.setTimeout(resolve, DIARIZE_POLL_MS));
            status = (await loadDiarization()).diarization;
          }
          if (status.state === "failed") {
            return { kind: "skipped", result: `\u8BF4\u8BDD\u4EBA\u5206\u79BB\u5931\u8D25\uFF1A${status.error || "\u8BC6\u522B\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u7ED3\u679C"}` };
          }
          if (status.state === "cancelled" && !status.segments.length) {
            return { kind: "skipped", result: "\u5DF2\u4E2D\u6B62\u8BF4\u8BDD\u4EBA\u5206\u79BB" };
          }
          if (!status.segments.length) {
            return { kind: "skipped", result: "\u8BC6\u522B\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u53EF\u7528\u7684\u8F6C\u5199\u5185\u5BB9" };
          }
          if (!status.speakers.length) {
            return {
              kind: "skipped",
              result: `\u8BC6\u522B\u670D\u52A1\u8FD4\u56DE\u4E86\u8F6C\u5199\u4F46\u6CA1\u6709\u8BF4\u8BDD\u4EBA\u5B57\u6BB5\uFF0C\u65E0\u6CD5\u6309\u53D1\u8A00\u4EBA\u6574\u7406${status.shape ? `\uFF08${status.shape}\uFF09` : ""}\uFF1B\u586B\u4E0A\u300C\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3\u300D\u540E\uFF0C\u670D\u52A1\u4FA7\u4F1A\u6539\u7528 CAM++ \u58F0\u7EB9\u81EA\u5DF1\u5207\u5206\u8BF4\u8BDD\u4EBA\uFF0C\u4E0D\u4F9D\u8D56\u8BC6\u522B\u670D\u52A1\u7684\u5206\u79BB\u80FD\u529B`
            };
          }
          const applied = await applyDiarization({
            meetingId: state.id,
            segments: status.segments,
            // 声纹的模型名以向量化服务为准：声纹库按模型归档，两边的向量不能混着比
            model: status.embedModel || status.model || config2.asr.modelName
          });
          const unmapped = applied.unmapped ? ` \xB7 ${applied.unmapped} \u6BB5\u6CA1\u6709\u5BF9\u5E94\u53D1\u8A00\u4EBA` : "";
          const vectorSource = status.embedModel ? `\u58F0\u7EB9 ${status.embedModel}` : embedEndpoint ? "\u58F0\u7EB9\u5411\u91CF\u5316\u6CA1\u6709\u8FD4\u56DE\u5411\u91CF" : "\u58F0\u7EB9\u6765\u81EA\u8BC6\u522B\u670D\u52A1";
          report.output(`\u53D1\u8A00\u4EBA.json \xB7 ${applied.speakers.length} \u4F4D\u53D1\u8A00\u4EBA`);
          return {
            kind: "done",
            result: `${applied.speakers.length} \u4F4D\u53D1\u8A00\u4EBA \xB7 \u58F0\u7EB9\u81EA\u52A8\u5339\u914D ${applied.matched} \u4F4D \xB7 ${vectorSource}${unmapped}${status.shape ? ` \xB7 ${status.shape}` : ""}`
          };
        }
      },
      {
        id: "speakers",
        title: "\u8BC6\u522B\u5230\u4F1A\u4EBA\u5458",
        output: "\u8BF4\u8BDD\u4EBA\u6807\u6CE8.json",
        progress: null,
        detail: "\u4F9D\u636E\u9010\u5B57\u8BB0\u5F55\u5224\u65AD\u771F\u5B9E\u5230\u4F1A\u4EBA\u5458\uFF0C\u4F9B\u7B2C\u4E8C\u6B65\u786E\u8BA4",
        run: async (report) => {
          if (!state.segments.length) return { kind: "skipped", result: "\u6CA1\u6709\u53EF\u7528\u7684\u9010\u5B57\u8BB0\u5F55" };
          if (state.transcriptSource === "demo") return { kind: "skipped", result: "\u9010\u5B57\u8BB0\u5F55\u4E3A\u6F14\u793A\u6587\u672C\uFF0C\u4E0D\u505A\u4EBA\u5458\u8BC6\u522B" };
          const unavailable = modelUnavailableReason();
          if (unavailable) throw new Error(`${unavailable}\uFF0C\u65E0\u6CD5\u4ECE\u5F55\u97F3\u8BC6\u522B\u53C2\u4E0E\u4EBA`);
          report.detail("\u6B63\u5728\u4F9D\u636E\u9010\u5B57\u8BB0\u5F55\u8BC6\u522B\u53D1\u8A00\u4EBA\u2026");
          const people = await extractParticipants();
          if (!people) throw new Error("\u9010\u5B57\u8BB0\u5F55\u91CC\u6CA1\u6709\u53EF\u7528\u7684\u6587\u5B57\uFF0C\u65E0\u6CD5\u8BC6\u522B\u5230\u4F1A\u4EBA\u5458");
          if (!people.length) {
            return {
              kind: "done",
              result: "\u6A21\u578B\u6CA1\u6709\u4ECE\u9010\u5B57\u8BB0\u5F55\u91CC\u786E\u8BA4\u51FA\u59D3\u540D\uFF0C\u8BF7\u5728\u7B2C\u4E8C\u6B65\u624B\u52A8\u8865\u5145\u53C2\u4E0E\u4EBA\uFF0C\u6216\u6838\u5BF9\u9010\u5B57\u8BB0\u5F55\u662F\u5426\u5B8C\u6574"
            };
          }
          const added = mergeIdentifiedParticipants(people);
          report.output(`\u8BF4\u8BDD\u4EBA\u6807\u6CE8.json \xB7 ${people.length} \u4F4D\u53D1\u8A00\u4EBA`);
          return {
            kind: "done",
            result: `\u8BC6\u522B\u5230 ${people.length} \u4F4D\u53D1\u8A00\u4EBA${added ? `\uFF0C\u65B0\u589E ${added} \u4F4D\u5F85\u786E\u8BA4` : "\uFF08\u540D\u5355\u4E2D\u5DF2\u5B58\u5728\uFF09"}`
          };
        }
      },
      {
        id: "minutes",
        title: "\u751F\u6210\u4F1A\u8BAE\u6458\u8981\u4E0E\u7ED3\u8BBA",
        output: "\u4F1A\u8BAE\u6458\u8981.md",
        progress: null,
        detail: "\u6309\u9010\u5B57\u8BB0\u5F55\u5F52\u7EB3\u6458\u8981\u3001\u4F1A\u8BAE\u8FC7\u7A0B\u4E0E\u5173\u952E\u7ED3\u8BBA\uFF0C\u5E76\u786E\u8BA4\u4F1A\u8BAE\u6807\u9898",
        run: async (report) => {
          if (!state.segments.length) return { kind: "skipped", result: "\u6CA1\u6709\u53EF\u7528\u7684\u9010\u5B57\u8BB0\u5F55" };
          if (state.transcriptSource === "demo") return { kind: "skipped", result: "\u9010\u5B57\u8BB0\u5F55\u4E3A\u6F14\u793A\u6587\u672C\uFF0C\u4E0D\u751F\u6210\u771F\u5B9E\u7EAA\u8981" };
          const unavailable = modelUnavailableReason();
          if (unavailable) throw new Error(`${unavailable}\uFF0C\u65E0\u6CD5\u751F\u6210\u6458\u8981`);
          report.detail("\u6B63\u5728\u751F\u6210\u6458\u8981\u4E0E\u7ED3\u8BBA\u2026");
          const minutes = await generateMinutes();
          if (!minutes) throw new Error("\u6A21\u578B\u6CA1\u6709\u8FD4\u56DE\u4EFB\u4F55\u53EF\u7528\u7684\u7EAA\u8981\u5185\u5BB9\uFF0C\u53EF\u7A0D\u540E\u91CD\u8BD5");
          if (minutes.summary) state.summary = minutes.summary;
          if (minutes.process) state.process = minutes.process;
          if (minutes.conclusion) state.conclusion = minutes.conclusion;
          if (minutes.title && isTitlePending()) setMeetingTitle(minutes.title);
          const conclusions = state.conclusion.split("\n").filter((line) => line.trim()).length;
          report.output(`\u4F1A\u8BAE\u6458\u8981.md \xB7 ${state.summary.length} \u5B57`);
          return {
            kind: "done",
            result: `\u6458\u8981 ${state.summary.length} \u5B57 \xB7 \u8FC7\u7A0B ${state.process.length} \u5B57 \xB7 \u7ED3\u8BBA ${conclusions} \u6761`
          };
        }
      },
      {
        id: "todos",
        title: "\u63D0\u53D6\u5F85\u529E\u4E8B\u9879",
        output: "\u5F85\u529E\u6E05\u5355.md",
        progress: null,
        detail: "\u6574\u7406\u4F1A\u4E0A\u9700\u8981\u540E\u7EED\u5904\u7406\u7684\u4E8B\u9879\uFF0C\u8BC6\u522B\u5F85\u529E\u4EBA\u4E0E\u9884\u671F\u65F6\u95F4",
        run: async (report) => {
          if (!state.segments.length) return { kind: "skipped", result: "\u6CA1\u6709\u53EF\u7528\u7684\u9010\u5B57\u8BB0\u5F55" };
          if (state.transcriptSource === "demo") return { kind: "skipped", result: "\u9010\u5B57\u8BB0\u5F55\u4E3A\u6F14\u793A\u6587\u672C\uFF0C\u4E0D\u63D0\u53D6\u771F\u5B9E\u5F85\u529E" };
          const unavailable = modelUnavailableReason();
          if (unavailable) throw new Error(`${unavailable}\uFF0C\u65E0\u6CD5\u63D0\u53D6\u5F85\u529E`);
          report.detail("\u6B63\u5728\u63D0\u53D6\u5F85\u529E\u4E8B\u9879\u2026");
          const todos = await extractTodos();
          if (!todos) throw new Error("\u9010\u5B57\u8BB0\u5F55\u91CC\u6CA1\u6709\u53EF\u7528\u7684\u6587\u5B57\uFF0C\u65E0\u6CD5\u63D0\u53D6\u5F85\u529E");
          if (!todos.length) {
            report.output("\u5F85\u529E\u6E05\u5355.md \xB7 0 \u6761");
            return { kind: "done", result: "\u6A21\u578B\u6CA1\u6709\u4ECE\u9010\u5B57\u8BB0\u5F55\u91CC\u627E\u51FA\u9700\u8981\u540E\u7EED\u5904\u7406\u7684\u4E8B\u9879\uFF0C\u5F85\u529E\u53EF\u4EE5\u4E3A\u7A7A" };
          }
          state.todos = todos.map((todo) => {
            const owner = state.participants.find((person) => person.name === todo.owner);
            return { id: uid("t"), title: todo.title, confirmed: false, ownerId: owner?.id ?? "", dueAt: todo.dueAt };
          });
          const withOwner = state.todos.filter((item) => item.ownerId).length;
          const withDue = state.todos.filter((item) => item.dueAt.trim()).length;
          report.output(`\u5F85\u529E\u6E05\u5355.md \xB7 ${state.todos.length} \u6761`);
          return {
            kind: "done",
            result: `${state.todos.length} \u6761\u5F85\u529E \xB7 \u8BC6\u522B\u5230\u5F85\u529E\u4EBA ${withOwner} \u6761 \xB7 \u9884\u671F\u65F6\u95F4 ${withDue} \u6761`
          };
        }
      },
      {
        id: "store",
        title: "\u5199\u5165\u4F1A\u8BAE\u8BB0\u5F55\u5E93",
        output: "meeting.db",
        progress: 0,
        detail: "\u628A\u4F1A\u8BAE\u4FE1\u606F\u3001\u5230\u4F1A\u540D\u5355\u3001\u9010\u5B57\u8BB0\u5F55\u3001\u5F85\u529E\u4E0E\u5904\u7406\u7ED3\u679C\u5199\u5165\u6570\u636E\u5E93",
        run: async (report) => {
          if (state.transcriptSource === "demo") {
            return { kind: "skipped", result: "\u9010\u5B57\u8BB0\u5F55\u4E3A\u6F14\u793A\u6587\u672C\uFF0C\u4E0D\u5199\u5165\u4F1A\u8BAE\u8BB0\u5F55\u5E93" };
          }
          if (!state.segments.length && !state.participants.length && !state.summary && !state.todos.length) {
            return { kind: "skipped", result: "\u672C\u6B21\u4F1A\u8BAE\u8FD8\u6CA1\u6709\u8F6C\u5199\u3001\u53C2\u4E0E\u4EBA\u6216\u6458\u8981\uFF0C\u6682\u4E0D\u5199\u5165\u4F1A\u8BAE\u8BB0\u5F55\u5E93" };
          }
          if (!serviceReady()) {
            return { kind: "skipped", result: `\u672C\u5730\u6570\u636E\u5E93\u4E0D\u53EF\u7528 \xB7 ${await describeServiceUnavailable()}` };
          }
          const segments = toSegmentPatches();
          const batches = Math.max(1, Math.ceil(segments.length / SEGMENT_BATCH_SIZE));
          const totalUnits = 4 + batches;
          let done = 0;
          const advance = (partial = 1) => {
            report.progress(Math.min(1, (done + partial) / totalUnits));
          };
          report.detail("\u5199\u5165\u4F1A\u8BAE\u4FE1\u606F\u4E0E\u6458\u8981\u2026");
          await saveMeeting(state.id, toMeetingPatch((/* @__PURE__ */ new Date()).toISOString()));
          done += 1;
          advance();
          report.detail(`\u5199\u5165\u5230\u4F1A\u540D\u5355\uFF08${state.participants.length} \u4F4D\uFF09\u2026`);
          const participants = await saveParticipants(state.id, toParticipantPatches());
          applyParticipantRecords(participants);
          done += 1;
          advance();
          report.detail(`\u5199\u5165\u9010\u5B57\u8BB0\u5F55\uFF08${segments.length} \u6BB5\uFF09\u2026`);
          const written = await replaceSegments(state.id, segments, (count) => {
            advance(segments.length ? batches * count / segments.length : 0);
          });
          done += batches;
          advance();
          report.detail(`\u5199\u5165\u5F85\u529E\uFF08${state.todos.length} \u6761\uFF09\u2026`);
          const todos = await saveTodos(state.id, toTodoPatches("ai"));
          applyTodoRecords(todos);
          done += 1;
          advance();
          report.detail("\u5199\u5165\u672C\u6B21 AI \u5904\u7406\u7ED3\u679C\u2026");
          await saveProcessingRun(state.id, {
            runId: pipeline.runKey,
            status: "done",
            engine: engineLabel(config),
            elapsedMs: Math.round(pipeline.finishedElapsedMs + pipeline.stageElapsedMs),
            startedAt: new Date(pipeline.wallStartedAt).toISOString(),
            finishedAt: (/* @__PURE__ */ new Date()).toISOString(),
            steps: pipeline.tasks.filter((task) => task.id !== "store").map((task) => ({
              stepId: task.id,
              title: task.title,
              status: task.status,
              progress: task.progress,
              elapsedMs: Math.round(task.elapsedMs),
              output: task.output,
              result: task.result
            }))
          });
          done += 1;
          advance();
          await persistMeeting();
          report.detail("\u6295\u9012\u5230 PIC\u2026");
          await autoDeliverToPic();
          report.output(`meeting.db \xB7 \u53C2\u4E0E\u4EBA ${participants.length} \xB7 \u5F85\u529E ${todos.length}`);
          return {
            kind: "done",
            result: `${state.segments.length} \u6BB5\u8F6C\u5199\u5DF2\u5199\u5165\u672C\u5730\u6570\u636E\u5E93\uFF08\u5B9E\u9645\u5199\u5165 ${written} \u6BB5\uFF09\xB7 \u53C2\u4E0E\u4EBA ${participants.length} \u4F4D \xB7 \u5F85\u529E ${todos.length} \u6761`
          };
        }
      }
    ];
  }
  function engineLabel(config) {
    const parts = [config.asr.source === "system" ? "OpenChamber \u8BED\u97F3\u5F55\u5165" : asrModeLabel(config.asr.mode)];
    if (config.asr.modelName) parts.push(config.asr.modelName);
    const llm2 = minutesLlmSummary();
    if (llm2) parts.push(llm2);
    return parts.join(" \xB7 ");
  }
  function buildTasks(defs) {
    return defs.map((def) => ({
      id: def.id,
      title: def.title,
      detail: def.detail,
      output: def.output,
      status: "pending",
      progress: def.progress,
      elapsedMs: 0,
      result: ""
    }));
  }
  async function execute(def, task, runId) {
    const active2 = () => pipeline.runId === runId;
    task.status = "running";
    task.elapsedMs = 0;
    pipeline.taskStartedAt = performance.now();
    notifyListeners(true);
    const report = {
      detail: (text3) => {
        task.detail = text3;
        notifyListeners(true);
      },
      output: (text3) => {
        task.output = text3;
        notifyListeners(true);
      },
      progress: (ratio2) => {
        task.progress = ratio2;
        notifyListeners();
      }
    };
    try {
      const outcome = await def.run(report, active2);
      if (!active2()) return;
      task.status = outcome.kind;
      task.result = outcome.result;
      if (outcome.kind === "done") task.progress = 1;
    } catch (error) {
      if (!active2()) return;
      task.status = "failed";
      task.result = error instanceof Error && error.message ? error.message : String(error);
    }
    task.elapsedMs = performance.now() - pipeline.taskStartedAt;
    notifyListeners(true);
  }
  function stageIndices(stage) {
    const ids = new Set(AI_STAGE_TASKS[stage]);
    const indices = [];
    pipeline.defs.forEach((def, index) => {
      if (ids.has(def.id)) indices.push(index);
    });
    return indices;
  }
  async function runStage(stage, runId, from = 0) {
    const indices = stageIndices(stage);
    for (let i = from; i < indices.length; i += 1) {
      const index = indices[i];
      if (pipeline.runId !== runId) return;
      pipeline.index = index;
      await execute(pipeline.defs[index], pipeline.tasks[index], runId);
      if (pipeline.runId !== runId) return;
      if (pipeline.tasks[index].status === "failed") {
        failStage(stage);
        return;
      }
    }
    if (pipeline.runId !== runId) return;
    finishStage(stage);
  }
  function failStage(stage) {
    pipeline.stageElapsedMs = performance.now() - pipeline.stageStartedAt;
    pipeline.failedStage = stage;
    pipeline.activeStage = null;
    stopTicker();
    announce(stage);
    notifyListeners(true);
  }
  function finishStage(stage) {
    pipeline.stageElapsedMs = performance.now() - pipeline.stageStartedAt;
    pipeline.finishedElapsedMs += pipeline.stageElapsedMs;
    pipeline.completed.add(stage);
    pipeline.activeStage = null;
    pipeline.failedStage = null;
    stopTicker();
    if (stage === "audio") {
      releaseAudio();
      void persistTranscript();
    }
    if (stage === "minutes") void persistMinutes();
    const transcriptTask = pipeline.tasks.find((task) => task.id === "asr");
    if (transcriptTask?.status === "done") state.processed = true;
    else if (transcriptTask?.status === "failed") state.processed = false;
    notifyListeners(true);
    announce(stage);
  }
  async function persistTranscript() {
    if (state.transcriptSource === "demo" || !state.segments.length) return;
    if (!serviceReady()) return;
    try {
      await replaceSegments(state.id, toSegmentPatches());
    } catch {
    }
  }
  async function persistMinutes() {
    if (state.transcriptSource === "demo") return;
    if (!state.summary.trim() && !state.process.trim() && !state.conclusion.trim() && !state.todos.length) return;
    if (!serviceReady()) return;
    try {
      await saveMeeting(state.id, toMeetingPatch());
      const todos = await saveTodos(state.id, toTodoPatches("ai"));
      applyTodoRecords(todos);
    } catch {
    }
  }
  function announce(stage) {
    const tasks = stageTasks(stage);
    const label = AI_STAGE_LABELS[stage];
    const failed = tasks.filter((task) => task.status === "failed");
    const done = tasks.filter((task) => task.status === "done").length;
    if (failed.length) {
      const reason = failed[0].result ? `\uFF1A${failed[0].result}` : "";
      notify("error", `${label}\u5931\u8D25\uFF0C\u5DF2\u505C\u5728\u5F53\u524D\u6B65\u9AA4${reason}\uFF08${failed.map((task) => task.title).join("\u3001")}\uFF09`);
      return;
    }
    if (!done) {
      notify("info", `${label}\u6CA1\u6709\u53EF\u5904\u7406\u7684\u771F\u5B9E\u6570\u636E\uFF0C\u5DF2\u8DF3\u8FC7`);
      return;
    }
    if (stage === "audio") {
      const people = identifiedCount();
      notify(
        "success",
        `${label}\u5B8C\u6210 \xB7 \u9010\u5B57\u8BB0\u5F55 ${state.segments.length} \u6BB5${people ? ` \xB7 \u8BC6\u522B\u5230 ${people} \u4F4D\u53C2\u4E0E\u4EBA` : ""}`
      );
      return;
    }
    if (stage === "minutes") {
      notify("success", `${label}\u5B8C\u6210 \xB7 \u6458\u8981 ${state.summary.length} \u5B57 \xB7 \u5F85\u529E ${state.todos.length} \u6761`);
      return;
    }
    const stored = tasks.some((task) => task.id === "store" && task.status === "done");
    notify("success", `${label}\u5B8C\u6210${stored ? " \xB7 \u5DF2\u5199\u5165\u672C\u5730\u6570\u636E\u5E93" : ""}`);
  }
  function markPipelineSatisfied(stages = AI_STAGE_ORDER, steps = []) {
    resetPipeline();
    if (!stages.length) {
      notifyListeners(true);
      return;
    }
    if (!pipeline.defs.length) {
      pipeline.defs = taskDefs();
      pipeline.tasks = buildTasks(pipeline.defs);
    }
    const byId = new Map(steps.map((step) => [step.stepId, step]));
    for (const stage of stages) {
      pipeline.completed.add(stage);
      for (const index of stageIndices(stage)) {
        const task = pipeline.tasks[index];
        if (!task) continue;
        const step = byId.get(task.id);
        task.status = step?.status === "skipped" ? "skipped" : "done";
        if (task.status === "done") task.progress = 1;
        task.elapsedMs = step?.elapsedMs ?? 0;
        task.output = step?.output || task.output;
        task.result = step?.result || "";
      }
    }
    if (pipeline.completed.has("audio")) {
      pipeline.audio.clipCount = state.recordings.length;
      pipeline.audio.bytes = state.recordings.reduce((sum, item) => sum + item.sizeBytes, 0);
      pipeline.audio.durationMs = totalDuration();
    }
    notifyListeners(true);
  }
  function storedStageCompletion(detail) {
    if (detail.processedAt !== null) return [...AI_STAGE_ORDER];
    const done = [];
    if (detail.segmentCount > 0 || detail.speakerCount > 0) done.push("audio");
    if (detail.summary.trim().length > 0) done.push("minutes");
    return done;
  }
  function resetStageTasks(stage, from) {
    const indices = stageIndices(stage).slice(from);
    for (const index of indices) {
      const task = pipeline.tasks[index];
      const def = pipeline.defs[index];
      if (!task || !def) continue;
      task.status = "pending";
      task.progress = def.progress;
      task.detail = def.detail;
      task.output = def.output;
      task.elapsedMs = 0;
      task.result = "";
    }
  }
  function startStage(stage) {
    if (pipeline.completed.has(stage) || pipeline.activeStage !== null) return;
    const retry = pipeline.failedStage === stage;
    if (!pipeline.defs.length) {
      pipeline.defs = taskDefs();
      pipeline.tasks = buildTasks(pipeline.defs);
    }
    if (!pipeline.runKey) {
      pipeline.runKey = `run_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      pipeline.wallStartedAt = Date.now();
    }
    const indices = stageIndices(stage);
    let from = 0;
    if (retry) {
      const failed = indices.findIndex((index) => pipeline.tasks[index]?.status === "failed");
      from = failed >= 0 ? failed : 0;
      resetStageTasks(stage, from);
    }
    pipeline.failedStage = null;
    pipeline.runId += 1;
    const runId = pipeline.runId;
    pipeline.activeStage = stage;
    pipeline.index = indices[from] ?? 0;
    pipeline.stageStartedAt = performance.now();
    pipeline.stageElapsedMs = 0;
    notifyListeners(true);
    startTicker();
    void runStage(stage, runId, from);
  }
  function resetPipeline() {
    pipeline.runId += 1;
    pipeline.activeStage = null;
    pipeline.failedStage = null;
    pipeline.completed = /* @__PURE__ */ new Set();
    pipeline.defs = [];
    pipeline.tasks = [];
    pipeline.index = 0;
    pipeline.runKey = "";
    pipeline.stageStartedAt = 0;
    pipeline.stageElapsedMs = 0;
    pipeline.finishedElapsedMs = 0;
    pipeline.wallStartedAt = 0;
    pipeline.audio = emptyAudio();
    stopTicker();
    releaseAudio();
    notifyListeners(true);
  }
  var pipelineState = () => pipeline.activeStage ? "running" : AI_STAGE_ORDER.every((stage) => pipeline.completed.has(stage)) ? "done" : "idle";
  function stageStatus(stage) {
    if (pipeline.completed.has(stage)) return "done";
    if (pipeline.activeStage === stage) return "running";
    return pipeline.failedStage === stage ? "failed" : "idle";
  }
  function stageTasks(stage) {
    const ids = new Set(AI_STAGE_TASKS[stage]);
    return pipeline.tasks.filter((task) => ids.has(task.id));
  }
  function stageRunningTask(stage) {
    return stageTasks(stage).find((task) => task.status === "running");
  }
  function stageFailedTask(stage) {
    return stageTasks(stage).find((task) => task.status === "failed");
  }
  function stageElapsedMs(stage) {
    return stageTasks(stage).reduce((sum, task) => sum + task.elapsedMs, 0);
  }
  function pipelineAudio() {
    return {
      ...pipeline.audio,
      segments: state.segments.length,
      chars: transcriptChars(),
      transcriptSource: state.transcriptSource
    };
  }
  function subscribePipeline(listener) {
    pipeline.listeners.add(listener);
    return () => {
      pipeline.listeners.delete(listener);
    };
  }
  function summarize(tasks) {
    const total = tasks.length;
    let done = 0;
    let settled = 0;
    let running = 0;
    let failed = 0;
    let credit = 0;
    for (const task of tasks) {
      if (task.status === "done") {
        done += 1;
        settled += 1;
        credit += 1;
      } else if (task.status === "skipped") {
        settled += 1;
        credit += 1;
      } else if (task.status === "failed") {
        settled += 1;
        failed += 1;
        credit += task.progress ?? 0;
      } else if (task.status === "running") {
        running += 1;
        credit += task.progress ?? 0;
      }
    }
    return {
      total,
      done,
      settled,
      running,
      failed,
      pending: total - settled - running,
      percent: total ? clamp3(credit / total * 100, 0, 100) : 0
    };
  }
  function stageSummary(stage) {
    return summarize(stageTasks(stage));
  }

  // src/services/mic-pcm.ts
  var TARGET_RATE = 16e3;
  var FRAME_SIZE = 4096;
  function describeMicError(error) {
    if (typeof DOMException !== "undefined" && error instanceof DOMException) {
      switch (error.name) {
        case "NotAllowedError":
          return "\u9EA6\u514B\u98CE\u6743\u9650\u88AB\u62D2\u7EDD";
        case "SecurityError":
          return "\u5F53\u524D\u9875\u9762\u88AB\u6D4F\u89C8\u5668\u5B89\u5168\u7B56\u7565\u7981\u6B62\u4F7F\u7528\u9EA6\u514B\u98CE";
        case "NotFoundError":
          return "\u672A\u68C0\u6D4B\u5230\u9EA6\u514B\u98CE\u8BBE\u5907";
        case "NotReadableError":
          return "\u9EA6\u514B\u98CE\u88AB\u5176\u4ED6\u7A0B\u5E8F\u5360\u7528";
        case "OverconstrainedError":
          return "\u5F53\u524D\u9EA6\u514B\u98CE\u4E0D\u652F\u6301\u6240\u8BF7\u6C42\u7684\u91C7\u96C6\u53C2\u6570";
        case "AbortError":
          return "\u97F3\u9891\u91C7\u96C6\u88AB\u7CFB\u7EDF\u4E2D\u65AD";
        default:
          return `\u97F3\u9891\u91C7\u96C6\u5931\u8D25\uFF08${error.name}\uFF09`;
      }
    }
    return error instanceof Error && error.message ? error.message : "\u97F3\u9891\u91C7\u96C6\u5931\u8D25";
  }
  async function requestStream(media) {
    try {
      return await media.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
    } catch (error) {
      const name = typeof DOMException !== "undefined" && error instanceof DOMException ? error.name : "";
      if (name !== "OverconstrainedError" && name !== "TypeError" && name !== "NotSupportedError") {
        throw new Error(describeMicError(error));
      }
      try {
        return await media.getUserMedia({ audio: true });
      } catch (retry) {
        throw new Error(describeMicError(retry));
      }
    }
  }
  async function openMicPcm(onChunk) {
    const media = navigator.mediaDevices;
    if (!media || typeof media.getUserMedia !== "function") {
      throw new Error(
        window.isSecureContext ? "\u5F53\u524D\u6D4F\u89C8\u5668\u4E0D\u652F\u6301\u97F3\u9891\u91C7\u96C6" : "\u5F53\u524D\u9875\u9762\u4E0D\u662F\u5B89\u5168\u4E0A\u4E0B\u6587\uFF08\u6216\u88AB sandbox iframe \u9650\u5236\uFF09\uFF0C\u6D4F\u89C8\u5668\u4E0D\u63D0\u4F9B\u9EA6\u514B\u98CE"
      );
    }
    const stream = await requestStream(media);
    const context = new AudioContext();
    const source2 = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    source2.connect(analyser);
    const processor = context.createScriptProcessor(FRAME_SIZE, 1, 1);
    const sink = context.createGain();
    sink.gain.value = 0;
    source2.connect(processor);
    processor.connect(sink);
    sink.connect(context.destination);
    processor.onaudioprocess = (event) => {
      const channel = event.inputBuffer.getChannelData(0);
      onChunk(toInt16(downsample(channel, event.inputBuffer.sampleRate, TARGET_RATE)));
    };
    let disposed = false;
    return {
      stream,
      analyser,
      frequency: new Uint8Array(analyser.frequencyBinCount),
      dispose: () => {
        if (disposed) return;
        disposed = true;
        processor.onaudioprocess = null;
        try {
          processor.disconnect();
          sink.disconnect();
          source2.disconnect();
          analyser.disconnect();
        } catch {
        }
        stream.getTracks().forEach((track2) => track2.stop());
        void context.close().catch(() => void 0);
      }
    };
  }

  // src/services/recorder.ts
  var LIVE_LINES = [
    "\u8FD9\u4E00\u5757\u6211\u8865\u5145\u4E00\u70B9\uFF0C\u63A5\u53E3\u7684\u5E42\u7B49\u8BBE\u8BA1\u8981\u4E00\u8D77\u8BC4\u5BA1\uFF0C\u907F\u514D\u91CD\u590D\u63D0\u4EA4\u3002",
    "\u4ECE\u57CB\u70B9\u770B\uFF0C\u9996\u5C4F\u8017\u65F6\u4E3B\u8981\u5361\u5728\u7D22\u5F15\u52A0\u8F7D\uFF0C\u4F18\u5316\u540E\u8FD8\u80FD\u518D\u964D\u4E09\u767E\u6BEB\u79D2\u5DE6\u53F3\u3002",
    "\u7070\u5EA6\u671F\u95F4\u5B89\u6392\u6BCF\u5929\u4E00\u6B21\u56DE\u6EDA\u6F14\u7EC3\uFF0C\u786E\u4FDD\u5F02\u5E38\u65F6\u4E94\u5206\u949F\u5185\u53EF\u4EE5\u5207\u56DE\u3002",
    "\u6587\u6863\u6211\u4ECA\u5929\u4E0B\u73ED\u524D\u8865\u9F50\uFF0C\u5305\u62EC\u8C03\u7528\u793A\u4F8B\u548C\u9519\u8BEF\u7801\u8BF4\u660E\u3002",
    "\u5982\u679C\u98CE\u9669\u504F\u9AD8\uFF0C\u53EF\u4EE5\u5148\u5728\u5185\u90E8\u73AF\u5883\u8DD1\u4E00\u5468\u518D\u51B3\u5B9A\u662F\u5426\u5168\u91CF\u3002",
    "\u90A3\u6211\u4EEC\u628A\u8FD9\u4E00\u9879\u8BB0\u6210\u5F85\u529E\uFF0C\u4E0B\u5468\u4F8B\u4F1A\u524D\u7ED9\u51FA\u7ED3\u8BBA\u3002"
  ];
  var recorder = {
    state: "idle",
    accumulated: 0,
    resumedAt: 0,
    ticker: null,
    media: null,
    chunks: [],
    /** 浏览器麦克风采集会话：同时提供电平分析与 16kHz PCM。 */
    mic: null,
    /** 本地服务采集会话（扩展方式）：面板 iframe 拿不到麦克风时走这条路。 */
    host: null,
    /** 本次采集的来源；未录音时为空。 */
    micSource: "",
    /** 本地服务使用的录音后端名，界面直接展示。 */
    captureLabel: "",
    /** 流式识别连接（仅浏览器采集这条路径用；本地服务采集时连接在服务侧）。 */
    asr: null,
    /** 识别服务状态；`off` 表示本次录音未接入识别服务。 */
    asrState: "off",
    asrDetail: "",
    /** 是否使用演示文本（未配置或连接失败）。 */
    demo: false,
    /** 当前正在增量写入的转写段落。 */
    liveSegmentId: null,
    /** 已送入识别服务的音频时长（毫秒）。 */
    pushedMs: 0,
    /** 已返回完整结果的音频时长（毫秒）。 */
    finalizedMs: 0,
    /** 推给识别服务的 PCM 块数（诊断用：块越碎，服务端每秒的开销越大）。 */
    pcmChunks: 0,
    /** 服务端上报的上一次实时率（处理耗时 / 音频时长）。 */
    realtimeFactor: 0,
    /** 段落通知的合并帧。 */
    frame: null,
    lastSegmentAt: 0,
    /** 本次录音的开始时刻，录音页按它显示「… 开始录音」。 */
    startedAt: 0,
    baseMs: 0,
    lineIndex: 0,
    listeners: /* @__PURE__ */ new Set(),
    segmentListeners: /* @__PURE__ */ new Set()
  };
  function elapsedMs() {
    return recorder.accumulated + (recorder.state === "recording" ? performance.now() - recorder.resumedAt : 0);
  }
  var asrSnapshot = () => {
    const host2 = recorder.host;
    if (host2) {
      return {
        state: host2.asr.state,
        detail: host2.asr.detail,
        pushedMs: host2.asr.pushedMs,
        finalizedMs: host2.asr.finalizedMs,
        pendingTurns: host2.asr.pendingTurns,
        realtimeFactor: host2.asr.realtimeFactor,
        framesPerSecond: host2.asr.framesPerSecond,
        chunksPerSecond: host2.asr.chunksPerSecond,
        held: host2.asr.held,
        skippedMs: host2.asr.skippedMs,
        sourceMs: host2.asr.sourceMs,
        silenceMs: host2.asr.silenceMs
      };
    }
    const seconds = Math.max(0.5, elapsedMs() / 1e3);
    const rate = (count) => Math.round(count / seconds * 10) / 10;
    return {
      state: recorder.asrState,
      detail: recorder.asrDetail,
      pushedMs: recorder.pushedMs,
      finalizedMs: recorder.finalizedMs,
      pendingTurns: recorder.asr?.pendingTurns ?? 0,
      realtimeFactor: recorder.realtimeFactor,
      // 面板侧不做批量发送：送进去多少块就是多少帧；音频也不经过服务端门限
      framesPerSecond: rate(recorder.pcmChunks),
      chunksPerSecond: rate(recorder.pcmChunks),
      held: false,
      skippedMs: 0,
      sourceMs: recorder.pushedMs,
      silenceMs: 0
    };
  };
  function notifyRecorder() {
    for (const listener of recorder.listeners) listener();
  }
  function notifySegments() {
    for (const listener of recorder.segmentListeners) listener();
  }
  function scheduleSegments() {
    if (recorder.frame !== null) return;
    if (typeof document !== "undefined" && document.hidden) {
      notifySegments();
      return;
    }
    recorder.frame = window.requestAnimationFrame(() => {
      recorder.frame = null;
      notifySegments();
    });
  }
  function subscribeRecorder(listener) {
    recorder.listeners.add(listener);
    return () => {
      recorder.listeners.delete(listener);
    };
  }
  function subscribeSegments(listener) {
    recorder.segmentListeners.add(listener);
    return () => {
      recorder.segmentListeners.delete(listener);
    };
  }
  function startTicker2() {
    if (recorder.ticker !== null) return;
    recorder.ticker = window.setInterval(() => {
      if (recorder.demo && recorder.state === "recording" && elapsedMs() - recorder.lastSegmentAt >= 5200) {
        recorder.lastSegmentAt = elapsedMs();
        appendDemoSegment();
      }
      notifyRecorder();
    }, 200);
  }
  function stopTicker2() {
    if (recorder.ticker === null) return;
    window.clearInterval(recorder.ticker);
    recorder.ticker = null;
  }
  function appendDemoSegment() {
    state.transcriptSource = "demo";
    state.segments.push({
      id: uid("s"),
      at: recorder.baseMs + Math.max(0, elapsedMs() - 2e3),
      speakerId: "",
      text: LIVE_LINES[recorder.lineIndex % LIVE_LINES.length]
    });
    recorder.lineIndex += 1;
    scheduleSegments();
  }
  function openLiveSegment() {
    const spokenMs = recorder.host?.turnAudioMs ?? recorder.asr?.turnAudioMs ?? 0;
    const segment = {
      id: uid("s"),
      at: recorder.baseMs + Math.max(0, elapsedMs() - spokenMs),
      speakerId: "",
      text: ""
    };
    recorder.liveSegmentId = segment.id;
    state.segments.push(segment);
  }
  function appendDelta(delta) {
    if (recorder.liveSegmentId === null) openLiveSegment();
    const segment = state.segments.find((entry) => entry.id === recorder.liveSegmentId);
    if (!segment) return;
    segment.text += delta;
    state.transcriptSource = "asr";
    scheduleSegments();
  }
  function finishTurn(text3, audioMs, realtimeFactor = 0) {
    if (realtimeFactor > 0) recorder.realtimeFactor = realtimeFactor;
    const segment = state.segments.find((entry) => entry.id === recorder.liveSegmentId);
    if (segment && text3) segment.text = text3;
    if (segment && audioMs > 0) segment.durationMs = audioMs;
    if (text3.trim()) state.transcriptSource = "asr";
    recorder.liveSegmentId = null;
    recorder.finalizedMs += audioMs;
    notifySegments();
  }
  function pushAnomaly(title, body) {
    state.anomalies = [{ id: uid("an"), title, body }, ...state.anomalies.filter((item) => item.title !== title)];
  }
  function streamingPlan(config) {
    if (config.asr.source === "system") {
      return {
        asr: {
          source: "system",
          endpoint: "",
          modelName: config.asr.modelName,
          language: config.asr.language
        },
        reason: ""
      };
    }
    const endpoint = realtimeUrl(config.asr.endpoint);
    if (!endpoint) {
      return {
        asr: null,
        reason: asrReady(config) ? "\u8BC6\u522B\u670D\u52A1\u5730\u5740\u65E0\u6CD5\u89E3\u6790\u6210 WebSocket \u7AEF\u70B9" : "\u8BED\u97F3\u8F6C\u6587\u5B57\u5C1A\u672A\u914D\u7F6E"
      };
    }
    if (config.asr.mode !== "streaming" && /^https?:\/\//i.test(config.asr.endpoint)) {
      return {
        asr: null,
        reason: `\u5F53\u524D\u8F6C\u5199\u6A21\u5F0F\u4E3A\u300C${asrModeLabel(config.asr.mode)}\u300D\uFF0C\u8BE5\u6A21\u5F0F\u5C1A\u672A\u63A5\u5165`
      };
    }
    return {
      asr: { source: "custom", endpoint, modelName: config.asr.modelName, language: config.asr.language },
      reason: ""
    };
  }
  function fallbackToDemo(detail) {
    recorder.demo = true;
    recorder.asrState = "error";
    recorder.asrDetail = detail;
    recorder.asr?.dispose();
    recorder.asr = null;
    notify("info", `${detail}\uFF0C\u5DF2\u5207\u6362\u4E3A\u754C\u9762\u6F14\u793A\u8F6C\u5199`);
    pushAnomaly("\u8BED\u97F3\u8BC6\u522B\u672A\u63A5\u5165", `${detail}\u3002\u5F53\u524D\u8BB0\u5F55\u5185\u5BB9\u4E3A\u6F14\u793A\u6587\u672C\u3002`);
    notifyRecorder();
  }
  async function connectAsr(endpoint) {
    const stream = new AsrStream({
      endpoint,
      handlers: {
        onDelta: (delta) => appendDelta(delta),
        onTurnDone: (text3, info) => finishTurn(text3, info.audioMs, info.realtimeFactor),
        onState: (asrState, detail) => {
          if (recorder.asr !== stream) return;
          recorder.asrState = asrState;
          recorder.asrDetail = detail;
          notifyRecorder();
        }
      }
    });
    recorder.asr = stream;
    try {
      await stream.open();
    } catch {
      if (recorder.asr === stream) fallbackToDemo(stream.detail || "\u65E0\u6CD5\u8FDE\u63A5\u8BC6\u522B\u670D\u52A1");
    }
  }
  function releaseCapture() {
    recorder.mic?.dispose();
    recorder.mic = null;
  }
  function finalizeAsr(graceMs) {
    const stream = recorder.asr;
    recorder.asr = null;
    if (!stream) return;
    void stream.close(graceMs);
  }
  function pushPcm(pcm) {
    if (recorder.state !== "recording") return;
    recorder.pcmChunks += 1;
    recorder.pushedMs += pcm.length / 16;
    recorder.asr?.append(pcm);
  }
  async function openBrowserCapture() {
    try {
      recorder.mic = await openMicPcm(pushPcm);
      recorder.media = new MediaRecorder(recorder.mic.stream);
      recorder.media.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) recorder.chunks.push(event.data);
      });
      recorder.media.start(1e3);
      recorder.micSource = "browser";
      recorder.captureLabel = "\u6D4F\u89C8\u5668\u9EA6\u514B\u98CE";
      return null;
    } catch (error) {
      recorder.media = null;
      recorder.mic = null;
      return error instanceof Error && error.message ? error.message : "\u9EA6\u514B\u98CE\u4E0D\u53EF\u7528";
    }
  }
  async function openHostCaptureSession(asr) {
    const name = `${meetingTitle()} \xB7 \u5F55\u97F3 ${state.recordings.length + 1}`;
    try {
      const session = await openHostCapture({
        meetingId: state.id,
        recordingId: uid("r"),
        name,
        // 没配识别服务时只录音：转写回落到演示文本，界面上会写清原因
        asr,
        handlers: {
          onDelta: appendDelta,
          onTurn: (text3, audioMs) => finishTurn(text3, audioMs),
          onAsrState: (asrState, detail) => {
            recorder.asrState = asrState;
            recorder.asrDetail = detail;
            notifyRecorder();
          },
          onFailure: (reason) => {
            pushAnomaly("\u672C\u5730\u5F55\u97F3\u4E2D\u65AD", `${reason}\u3002\u53EF\u70B9\u300C\u7ED3\u675F\u4F1A\u8BAE\u300D\u4FDD\u5B58\u5DF2\u5F55\u5230\u7684\u90E8\u5206\uFF0C\u518D\u91CD\u65B0\u5F00\u59CB\u5F55\u97F3\u3002`);
            notify("error", `\u5F55\u97F3\u4E2D\u65AD \xB7 ${reason}`);
            notifyRecorder();
          }
        }
      });
      recorder.host = session;
      recorder.micSource = "host";
      recorder.captureLabel = session.label;
      notify("info", `\u9EA6\u514B\u98CE\u7531\u672C\u5730\u670D\u52A1\u91C7\u96C6\uFF08${session.label}\uFF09`);
      return null;
    } catch (error) {
      return describeServiceError(error);
    }
  }
  function noCaptureAvailable(title, body) {
    markMicBlocked();
    recorder.demo = true;
    notify("error", `${title}\uFF1A${body}`);
    pushAnomaly(title, body);
    notifyRecorder();
    return false;
  }
  async function openCapture(asr) {
    const info = runtimeInfo();
    const hostFirst = info.mode === "extension" && info.hostCapture;
    if (hostFirst) {
      const hostReason = await openHostCaptureSession(asr);
      if (hostReason === null) return "host";
      noCaptureAvailable("\u672C\u5730\u5F55\u97F3\u4E0D\u53EF\u7528", hostReason);
      return "none";
    }
    const browserReason = await openBrowserCapture();
    if (browserReason === null) return "browser";
    if (info.hostCapture) {
      const hostReason = await openHostCaptureSession(asr);
      if (hostReason === null) return "host";
      noCaptureAvailable("\u5F55\u97F3\u4E0D\u53EF\u7528", `${browserReason}\uFF1B\u672C\u5730\u670D\u52A1\u91C7\u96C6\u4E5F\u5931\u8D25\uFF1A${hostReason}`);
      return "none";
    }
    noCaptureAvailable("\u9EA6\u514B\u98CE\u4E0D\u53EF\u7528", micAdvice(browserReason));
    return "none";
  }
  async function startRecording() {
    if (recorder.state !== "idle") return;
    recorder.state = "recording";
    recorder.accumulated = 0;
    recorder.resumedAt = performance.now();
    recorder.lastSegmentAt = 0;
    recorder.startedAt = Date.now();
    recorder.baseMs = 0;
    setMeetingTitle("");
    state.segments = [];
    state.transcriptSource = "none";
    state.demo = false;
    state.anomalies = [];
    recorder.chunks = [];
    recorder.demo = false;
    recorder.asrState = "off";
    recorder.asrDetail = "";
    recorder.liveSegmentId = null;
    recorder.pushedMs = 0;
    recorder.finalizedMs = 0;
    recorder.pcmChunks = 0;
    recorder.realtimeFactor = 0;
    recorder.lineIndex = 0;
    recorder.host = null;
    recorder.micSource = "";
    recorder.captureLabel = "";
    startTicker2();
    notifyRecorder();
    notifySegments();
    const plan = streamingPlan(recordingModelConfig());
    if (!plan.asr) {
      recorder.demo = true;
      recorder.asrDetail = plan.reason;
      notify("info", `${plan.reason}\uFF0C\u8F6C\u5199\u6682\u7528\u6F14\u793A\u6570\u636E \xB7 \u914D\u7F6E\u5165\u53E3\uFF1A${MODEL_CONFIG_LOCATION}`);
      pushAnomaly(
        "\u5B9E\u65F6\u8F6C\u5199\u672A\u542F\u7528",
        `${plan.reason}\u3002\u5F53\u524D\u8BB0\u5F55\u5185\u5BB9\u4E3A\u6F14\u793A\u6587\u672C\uFF1B\u8BF7\u5728\u300C\u540E\u53F0\u7BA1\u7406 \u2192 \u5F55\u97F3\u8BBE\u7F6E\u300D\u91CC\u9009\u62E9\u300COpenChamber \u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165\u300D\uFF0C\u6216\u5207\u5230\u300C\u81EA\u5B9A\u4E49\u8BC6\u522B\u670D\u52A1\u300D\u586B\u5199\u5730\u5740\uFF08${MODEL_CONFIG_LOCATION}\uFF09\u3002`
      );
    }
    const source2 = await openCapture(plan.asr);
    if (source2 === "browser" && plan.asr) {
      if (plan.asr.source === "system") {
        fallbackToDemo("\u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165\u53EA\u80FD\u5728 OpenChamber \u6269\u5C55\u65B9\u5F0F\u4E0B\u4F7F\u7528");
      } else if (plan.asr.endpoint) {
        void connectAsr(plan.asr.endpoint);
      }
    }
  }
  async function adoptActiveCapture() {
    if (recorder.state !== "idle") return false;
    const info = runtimeInfo();
    if (info.mode !== "extension" || !info.hostCapture) return false;
    let status;
    try {
      status = await loadCaptureStatus();
    } catch {
      return false;
    }
    const snapshot = status.capture;
    if (snapshot.state !== "recording" && snapshot.state !== "paused") return false;
    if (!snapshot.recordingId) return false;
    recorder.state = snapshot.state === "paused" ? "paused" : "recording";
    recorder.accumulated = Math.max(0, snapshot.elapsedMs);
    recorder.resumedAt = performance.now();
    recorder.startedAt = Date.now() - recorder.accumulated;
    recorder.baseMs = 0;
    recorder.demo = false;
    state.segments = [];
    state.transcriptSource = "none";
    state.demo = false;
    state.anomalies = [];
    recorder.liveSegmentId = null;
    recorder.host = adoptHostCapture(snapshot, status.asr, {
      recordingId: snapshot.recordingId,
      name: snapshot.name,
      handlers: {
        onDelta: appendDelta,
        onTurn: (text3, audioMs) => finishTurn(text3, audioMs),
        onAsrState: (asrState, detail) => {
          recorder.asrState = asrState;
          recorder.asrDetail = detail;
          notifyRecorder();
        },
        onFailure: (reason) => {
          pushAnomaly("\u672C\u5730\u5F55\u97F3\u4E2D\u65AD", `${reason}\u3002\u53EF\u70B9\u300C\u7ED3\u675F\u4F1A\u8BAE\u300D\u4FDD\u5B58\u5DF2\u5F55\u5230\u7684\u90E8\u5206\uFF0C\u518D\u91CD\u65B0\u5F00\u59CB\u5F55\u97F3\u3002`);
          notifyRecorder();
        }
      }
    });
    recorder.micSource = "host";
    recorder.captureLabel = snapshot.recorder?.label ?? "\u672C\u5730\u670D\u52A1";
    if (recorder.state === "recording") startTicker2();
    pushAnomaly(
      "\u5DF2\u63A5\u56DE\u8FDB\u884C\u4E2D\u7684\u5F55\u97F3",
      `\u9875\u9762\u91CD\u65B0\u8F7D\u5165\u65F6\u672C\u5730\u670D\u52A1\u4ECD\u5728\u5F55\u97F3\uFF08${recorder.captureLabel}\uFF09\uFF0C\u5DF2\u63A5\u56DE\u5E76\u91CD\u65B0\u5F00\u59CB\u5B9E\u65F6\u8F6C\u5199\u3002`
    );
    notify("info", "\u5DF2\u63A5\u56DE\u672C\u5730\u670D\u52A1\u6B63\u5728\u8FDB\u884C\u7684\u5F55\u97F3");
    notifyRecorder();
    return true;
  }
  function pauseRecording() {
    if (recorder.state === "recording") {
      recorder.accumulated += performance.now() - recorder.resumedAt;
      recorder.state = "paused";
      stopTicker2();
      if (recorder.media?.state === "recording") recorder.media.pause();
      recorder.host?.pause();
      recorder.asr?.commit();
    } else if (recorder.state === "paused") {
      recorder.state = "recording";
      recorder.resumedAt = performance.now();
      startTicker2();
      if (recorder.media?.state === "paused") recorder.media.resume();
      recorder.host?.resume();
    }
    notifyRecorder();
  }
  async function stopRecording() {
    if (recorder.state === "idle") return;
    const duration = Math.max(1e3, elapsedMs());
    if (recorder.state === "recording") recorder.accumulated += performance.now() - recorder.resumedAt;
    stopTicker2();
    try {
      recorder.media?.stop();
    } catch {
    }
    const host2 = recorder.host;
    const liveGapMs = asrSnapshot().skippedMs;
    const browserMime = recorder.media?.mimeType || "audio/webm";
    let browserUrl = null;
    if (recorder.chunks.length) {
      browserUrl = URL.createObjectURL(new Blob(recorder.chunks, { type: browserMime }));
    }
    const name = `${meetingTitle()} \xB7 \u5F55\u97F3 ${state.recordings.length + 1}`;
    recorder.media = null;
    recorder.chunks = [];
    recorder.host = null;
    recorder.micSource = "";
    recorder.captureLabel = "";
    releaseCapture();
    finalizeAsr(6e3);
    recorder.state = "idle";
    recorder.asrState = "off";
    recorder.asrDetail = "";
    recorder.demo = false;
    notifyRecorder();
    let entry;
    if (host2) {
      const result = await host2.stop();
      entry = {
        id: result.id,
        name: result.name || name,
        durationMs: result.durationMs || duration,
        sizeBytes: result.sizeBytes,
        createdAt: Date.now(),
        // 音频在数据目录里，播放与音频分析需要时按分块读回（见 ensureStoredAudioUrl）
        url: null,
        kind: "recorded",
        // 服务端已经落盘；只有它明确失败时才需要第二步重新归档
        archived: !result.failed,
        liveGapMs
      };
      if (result.failed) {
        pushAnomaly(
          "\u5F55\u97F3\u53EA\u4FDD\u5B58\u4E86\u90E8\u5206\u5185\u5BB9",
          `${result.error || "\u672C\u5730\u670D\u52A1\u672A\u80FD\u5B8C\u6210\u8FD9\u6B21\u5F55\u97F3"}\u3002\u5DF2\u4FDD\u5B58\u7684\u97F3\u9891\u4ECD\u53EF\u64AD\u653E\uFF1B\u5982\u9700\u5B8C\u6574\u97F3\u9891\u8BF7\u91CD\u65B0\u5F55\u97F3\u3002`
        );
      }
    } else {
      entry = {
        id: uid("r"),
        name,
        durationMs: duration,
        sizeBytes: Math.round(duration / 1e3 * 16 * 1024),
        createdAt: Date.now(),
        url: browserUrl,
        kind: "recorded",
        archived: false,
        // 面板直采时音频全部实时送入识别服务，不存在被跳过的部分
        liveGapMs: 0
      };
    }
    state.recordings = [entry, ...state.recordings];
    applyRecordingTimeDefault();
    resetPipeline();
    state.processed = false;
    state.saved = false;
    recorder.accumulated = 0;
    notifyRecorder();
    notifySegments();
    const { asr } = recordingModelConfig();
    notify(
      "success",
      asr.modelName ? `\u5F55\u97F3\u5DF2\u4FDD\u5B58 \xB7 ${asrModeLabel(asr.mode)} \xB7 ${asr.modelName}` : "\u5F55\u97F3\u5DF2\u4FDD\u5B58\uFF0C\u8F6C\u5199\u5DF2\u5B8C\u6210"
    );
  }
  function meterLevel() {
    if (recorder.state === "paused") return 0;
    const analyser = recorder.mic?.analyser;
    const frequency = recorder.mic?.frequency;
    if (analyser && frequency) {
      analyser.getByteFrequencyData(frequency);
      let sum = 0;
      for (const value of frequency) sum += value;
      return Math.min(100, Math.round(sum / frequency.length / 255 * 260));
    }
    if (recorder.host) return recorder.host.level();
    const t = performance.now();
    return Math.min(100, Math.round((0.44 + 0.28 * Math.sin(t / 420) + 0.16 * Math.sin(t / 137)) * 100));
  }
  function disposeRecorder() {
    stopTicker2();
    if (recorder.frame !== null) {
      window.cancelAnimationFrame(recorder.frame);
      recorder.frame = null;
    }
    finalizeAsr(1500);
    releaseCapture();
    recorder.host?.dispose();
  }

  // src/app/lifecycle.ts
  var disposers = [];
  function track(handle) {
    disposers.push(() => handle.dispose());
    return handle;
  }
  function onUnmount(dispose) {
    disposers.push(dispose);
  }
  function clearTracked() {
    for (const dispose of disposers) dispose();
    disposers = [];
  }

  // src/app/steps.ts
  var WIZARD_STEPS = [
    { id: "record", kind: "manual", label: HISTORY_STEP_LABELS.record, hint: "\u91C7\u96C6\u4F1A\u8BAE\u97F3\u9891" },
    { id: "audio", kind: "ai", label: AI_STAGE_LABELS.audio, hint: "\u8F6C\u5199\u4F1A\u8BAE\u5F55\u97F3\u3001\u5206\u79BB\u53D1\u8A00\u4EBA", icon: "wave" },
    { id: "people", kind: "manual", label: HISTORY_STEP_LABELS.people, hint: "\u786E\u8BA4\u5230\u4F1A\u4EBA\u5458" },
    { id: "minutes", kind: "ai", label: AI_STAGE_LABELS.minutes, hint: "\u6574\u7406\u6458\u8981\u3001\u8FC7\u7A0B\u4E0E\u5F85\u529E", icon: "sparkles" },
    { id: "content", kind: "manual", label: HISTORY_STEP_LABELS.content, hint: "\u6821\u5BF9\u7EAA\u8981\u8981\u70B9" },
    { id: "output", kind: "ai", label: AI_STAGE_LABELS.output, hint: "\u751F\u6210\u7EAA\u8981\u6587\u4EF6\u5E76\u5199\u5165\u8BB0\u5F55\u5E93", icon: "file" },
    { id: "files", kind: "manual", label: HISTORY_STEP_LABELS.files, hint: "\u5BFC\u51FA\u5E76\u53D1\u9001\u7EAA\u8981" }
  ];
  var MANUAL_STEPS = WIZARD_STEPS.filter((step) => step.kind === "manual");
  var AI_STEPS = WIZARD_STEPS.filter((step) => step.kind === "ai");
  var wizardIndex = (id) => WIZARD_STEPS.findIndex((step) => step.id === id);
  var wizardStep = (id) => WIZARD_STEPS.find((step) => step.id === id);
  function previousManualStep(id) {
    for (let index = wizardIndex(id) - 1; index >= 0; index -= 1) {
      const step = WIZARD_STEPS[index];
      if (step && step.kind === "manual") return step;
    }
    return void 0;
  }
  function nextManualStep(id) {
    for (let index = wizardIndex(id) + 1; index < WIZARD_STEPS.length; index += 1) {
      const step = WIZARD_STEPS[index];
      if (step && step.kind === "manual") return step;
    }
    return void 0;
  }
  function followingAiStage(id) {
    const target = nextManualStep(id);
    const end = target ? wizardIndex(target.id) : WIZARD_STEPS.length;
    for (let index = wizardIndex(id) + 1; index < end; index += 1) {
      const step = WIZARD_STEPS[index];
      if (step && isAiStep(step.id)) return step.id;
    }
    return void 0;
  }
  function isWizardStep(view) {
    return WIZARD_STEPS.some((step) => step.id === view);
  }
  function isManualStep(view) {
    return MANUAL_STEPS.some((step) => step.id === view);
  }
  function isAiStep(view) {
    return AI_STEPS.some((step) => step.id === view);
  }
  function stepOfView(view) {
    return isWizardStep(view) ? view : null;
  }
  var AI_STAGE_TARGET = {
    audio: "people",
    minutes: "content",
    output: "files"
  };

  // src/app/status.ts
  function allConfirmed() {
    if (!state.participants.length) return false;
    return state.participants.every((person) => person.confirmed) && state.todos.every((item) => item.confirmed);
  }
  function wizardStepReady(step) {
    switch (step) {
      case "record":
        return state.recordings.length > 0;
      case "audio":
      case "minutes":
      case "output":
        return stageStatus(step) === "done";
      case "people":
        return stageStatus("audio") === "done" && state.participants.length > 0 && state.participants.every((person) => person.confirmed);
      case "content":
        return stageStatus("minutes") === "done" && state.todos.every((item) => item.confirmed);
      case "files":
        return state.saved;
    }
  }
  function confirmedThrough(step) {
    const reached = MANUAL_STEPS.findIndex((item) => item.id === state.progress);
    return reached >= 0 && MANUAL_STEPS.findIndex((item) => item.id === step) <= reached;
  }
  function wizardStepPassed(step) {
    if (step === "record") return state.recordings.length > 0;
    if (isAiStep(step)) return stageStatus(step) === "done";
    return state.saved || confirmedThrough(step);
  }
  function markStepConfirmed(step) {
    const index = MANUAL_STEPS.findIndex((item) => item.id === step);
    const reached = MANUAL_STEPS.findIndex((item) => item.id === state.progress);
    if (index < 0 || index <= reached) return false;
    state.progress = step;
    return true;
  }
  function precedingPassed(step) {
    const index = wizardIndex(step);
    return MANUAL_STEPS.filter((item) => wizardIndex(item.id) < index).every((item) => wizardStepPassed(item.id));
  }
  function resumeStep() {
    return WIZARD_STEPS.find((step) => !wizardStepPassed(step.id))?.id ?? WIZARD_STEPS[WIZARD_STEPS.length - 1].id;
  }
  function wizardStepStatus(step) {
    if (step === "record") {
      if (recorder.state === "recording") return { state: "active", text: "\u5F55\u97F3\u4E2D", locked: false };
      if (recorder.state === "paused") return { state: "active", text: "\u5DF2\u6682\u505C", locked: false };
      return state.recordings.length ? { state: "done", text: "\u5DF2\u5B8C\u6210", locked: false } : { state: "todo", text: "\u5F85\u5F00\u59CB", locked: false };
    }
    const reached = precedingPassed(step);
    if (isAiStep(step) && stageStatus(step) === "running") {
      return { state: "active", text: "\u5904\u7406\u4E2D", locked: false };
    }
    if (isAiStep(step) && stageStatus(step) === "failed") {
      return { state: "active", text: "\u5904\u7406\u5931\u8D25", locked: !reached };
    }
    if (wizardStepReady(step)) return { state: "done", text: "\u5DF2\u5B8C\u6210", locked: !reached };
    if (!reached) return { state: "todo", text: "\u5F85\u5F00\u59CB", locked: true };
    return { state: "active", text: isManualStep(step) ? "\u8FDB\u884C\u4E2D" : "\u5F85\u5904\u7406", locked: false };
  }
  function meetingStatus() {
    if (recorder.state === "recording") return { text: "\u5F55\u97F3\u4E2D", tone: "live" };
    if (recorder.state === "paused") return { text: "\u5F55\u97F3\u5DF2\u6682\u505C", tone: "paused" };
    if (!state.recordings.length) return { text: "\u672A\u5F00\u59CB", tone: "idle" };
    if (pipelineState() === "running") return { text: "AI \u5904\u7406\u4E2D", tone: "ai" };
    if (!state.processed) return { text: "\u5F85\u5904\u7406", tone: "paused" };
    if (allConfirmed()) return { text: "\u5DF2\u5B8C\u6210", tone: "success" };
    return { text: "\u5F85\u786E\u8BA4", tone: "paused" };
  }

  // src/components/blocks.ts
  function card() {
    const section = el2("section", "cm-card");
    const head = el2("div", "cm-card-head");
    const headText = el2("div", "cm-card-head-text");
    head.appendChild(headText);
    section.appendChild(head);
    return { section, head, headText, body: section };
  }
  function headContent(headText, kicker, kickerTone, title, sub) {
    const k = el2("span", "cm-kicker");
    k.dataset.tone = kickerTone;
    k.appendChild(el2("span", "cm-dot"));
    k.appendChild(el2("span", void 0, kicker));
    headText.appendChild(k);
    headText.appendChild(el2("div", "cm-card-title", title));
    const subNode = el2("div", "cm-card-sub", sub);
    subNode.hidden = !sub;
    headText.appendChild(subNode);
    return el2("span", "cm-pill");
  }
  function addSection(parent, title) {
    const block = el2("div", "cm-section");
    const head = el2("div", "cm-section-head");
    head.appendChild(el2("span", "cm-section-title", title));
    const meta = el2("div", "cm-section-meta");
    head.appendChild(meta);
    block.appendChild(head);
    parent.appendChild(block);
    return { block, body: block, meta };
  }
  function bar(value, tone2) {
    const node = el2("div", "cm-bar");
    if (tone2) node.dataset.tone = tone2;
    const fill = el2("i");
    fill.style.width = `${Math.max(0, Math.min(100, value))}%`;
    node.appendChild(fill);
    return {
      node,
      set: (next) => {
        fill.style.width = `${Math.max(0, Math.min(100, next))}%`;
      }
    };
  }
  function strip(tone2, text3, iconName) {
    const node = el2("div", "cm-strip");
    node.dataset.tone = tone2;
    const iconSlot = el2("span", "cm-slot");
    if (iconName) iconSlot.appendChild(icon2(iconName, 13));
    const label = el2("span", void 0, text3);
    node.append(iconSlot, label);
    return {
      node,
      set: (nextTone, nextText) => {
        node.dataset.tone = nextTone;
        label.textContent = nextText;
      }
    };
  }
  function railCard(title) {
    const node = el2("div", "cm-rail-card");
    const head = el2("div", "cm-rail-head");
    head.appendChild(el2("span", "cm-rail-title", title));
    node.appendChild(head);
    return { node, head };
  }
  function iconButton(name, label, onClick, tone2) {
    const button2 = el2("button", "cm-iconbtn");
    button2.type = "button";
    button2.title = label;
    button2.setAttribute("aria-label", label);
    if (tone2) button2.dataset.tone = tone2;
    button2.appendChild(icon2(name, 15));
    button2.addEventListener("click", onClick);
    return button2;
  }
  function autoGrowTextarea(box, options = {}) {
    const area = box.querySelector("textarea");
    if (!area) return { fit: () => void 0, dispose: () => void 0 };
    const style = window.getComputedStyle(area);
    const lineHeight = Number.parseFloat(style.lineHeight) || 20;
    const padding = (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
    const min = (options.minRows ?? 2) * lineHeight + padding;
    const max = Math.max(min, (options.maxRows ?? 12) * lineHeight + padding);
    area.classList.add("cm-autogrow");
    const fit = () => {
      area.rows = 1;
      area.style.height = "auto";
      const next = Math.min(Math.max(area.scrollHeight, min), max);
      area.style.height = `${next}px`;
      area.style.overflowY = area.scrollHeight > next ? "auto" : "hidden";
    };
    area.addEventListener("input", fit);
    window.addEventListener("resize", fit);
    fit();
    return {
      fit,
      dispose: () => {
        area.removeEventListener("input", fit);
        window.removeEventListener("resize", fit);
      }
    };
  }
  function chipNode(iconName, text3) {
    const node = el2("span");
    node.style.display = "inline-flex";
    node.style.alignItems = "center";
    node.style.gap = "5px";
    node.appendChild(icon2(iconName, 13));
    node.appendChild(el2("span", void 0, text3));
    return node;
  }

  // src/pages/ai-stage.ts
  var STATUS_TEXT = {
    pending: "\u7B49\u5F85\u4E2D",
    running: "\u5904\u7406\u4E2D",
    done: "\u5DF2\u5B8C\u6210",
    skipped: "\u5DF2\u8DF3\u8FC7",
    failed: "\u5931\u8D25"
  };
  var STATUS_TONE = {
    pending: "neutral",
    running: "primary",
    done: "success",
    skipped: "neutral",
    failed: "error"
  };
  var STAGE_COPY = {
    audio: {
      runningTitle: "AI \u6B63\u5728\u5904\u7406\u4F1A\u8BAE\u58F0\u97F3",
      doneTitle: "\u4F1A\u8BAE\u58F0\u97F3\u5904\u7406\u5B8C\u6210",
      sub: "\u8BFB\u53D6\u4F1A\u8BAE\u5F55\u97F3\u5E76\u89E3\u7801\u3001\u8BED\u97F3\u6D3B\u52A8\u68C0\u6D4B\u3001\u8F6C\u5199\u4E0E\u8BF4\u8BDD\u4EBA\u5206\u79BB\uFF0C\u518D\u4F9D\u636E\u9010\u5B57\u8BB0\u5F55\u8BC6\u522B\u5230\u4F1A\u4EBA\u5458",
      rows: [
        { key: "clips", label: "\u97F3\u9891\u6BB5\u6570" },
        { key: "bytes", label: "\u6587\u4EF6\u5927\u5C0F" },
        { key: "duration", label: "\u97F3\u9891\u65F6\u957F" },
        { key: "speech", label: "\u6709\u6548\u8BED\u97F3" },
        { key: "segments", label: "\u9010\u5B57\u8BB0\u5F55" },
        { key: "source", label: "\u8F6C\u5199\u6765\u6E90" },
        { key: "model", label: "\u8BC6\u522B\u6A21\u578B" }
      ]
    },
    minutes: {
      runningTitle: "AI \u6B63\u5728\u6574\u7406\u4F1A\u8BAE\u7EAA\u8981",
      doneTitle: "\u4F1A\u8BAE\u7EAA\u8981\u6574\u7406\u5B8C\u6210",
      sub: "\u4F9D\u636E\u9010\u5B57\u8BB0\u5F55\u5F52\u7EB3\u6458\u8981\u3001\u4F1A\u8BAE\u8FC7\u7A0B\u4E0E\u5173\u952E\u7ED3\u8BBA\uFF0C\u5E76\u62BD\u53D6\u5F85\u529E\u4E8B\u9879",
      rows: [
        { key: "segments", label: "\u9010\u5B57\u8BB0\u5F55" },
        { key: "summary", label: "\u4F1A\u8BAE\u6458\u8981" },
        { key: "process", label: "\u4F1A\u8BAE\u8FC7\u7A0B" },
        { key: "conclusion", label: "\u5173\u952E\u7ED3\u8BBA" },
        { key: "todos", label: "\u5F85\u529E\u4E8B\u9879" },
        { key: "people", label: "\u5230\u4F1A\u4EBA\u5458" },
        { key: "model", label: "\u7EAA\u8981\u6A21\u578B" }
      ]
    },
    output: {
      runningTitle: "AI \u6B63\u5728\u751F\u6210\u4F1A\u8BAE\u6587\u4EF6",
      doneTitle: "\u4F1A\u8BAE\u6587\u4EF6\u751F\u6210\u5B8C\u6210",
      sub: "\u628A\u4F1A\u8BAE\u4FE1\u606F\u3001\u5230\u4F1A\u540D\u5355\u3001\u9010\u5B57\u8BB0\u5F55\u4E0E\u5F85\u529E\u5199\u5165\u4F1A\u8BAE\u8BB0\u5F55\u5E93\uFF0C\u751F\u6210\u53EF\u5BFC\u51FA\u7684\u7EAA\u8981\u6587\u4EF6",
      rows: [
        { key: "people", label: "\u5230\u4F1A\u4EBA\u5458" },
        { key: "todos", label: "\u5F85\u529E\u4E8B\u9879" },
        { key: "segments", label: "\u9010\u5B57\u8BB0\u5F55" },
        { key: "database", label: "\u4F1A\u8BAE\u8BB0\u5F55\u5E93" },
        { key: "files", label: "\u4F1A\u8BAE\u6587\u4EF6" }
      ]
    }
  };
  function secText(ms) {
    if (ms <= 0) return "0 \u79D2";
    if (ms < 6e4) return `${(ms / 1e3).toFixed(1)} \u79D2`;
    return `${Math.floor(ms / 6e4)} \u5206 ${String(Math.round(ms % 6e4 / 1e3)).padStart(2, "0")} \u79D2`;
  }
  var transcriptChars2 = () => state.segments.reduce((sum, segment) => sum + segment.text.length, 0);
  var conclusionLines = () => state.conclusion.split("\n").filter((line) => line.trim()).length;
  function mountAiStagePage(ctx, stage) {
    const copy = STAGE_COPY[stage];
    const target = AI_STAGE_TARGET[stage];
    const startedDone = stageStatus(stage) === "done";
    const workspace = ctx.workspace;
    const wrap = el2("div");
    const rail = el2("div", "cm-rail");
    workspace.append(wrap, rail);
    const main = card();
    main.head.remove();
    wrap.appendChild(main.section);
    const progressSection = addSection(main.section, "\u5904\u7406\u8FDB\u5EA6");
    const progressMeta = el2("span", void 0, "0 / 0 \u9879");
    progressSection.meta.appendChild(progressMeta);
    const progressValue = el2("div", "cm-progress-value");
    const progressStrong = el2("b", void 0, "0%");
    progressValue.append(el2("span", void 0, "\u6574\u4F53\u8FDB\u5EA6"), progressStrong);
    progressSection.body.appendChild(progressValue);
    const progressBar = bar(0);
    progressBar.node.style.marginTop = "10px";
    progressSection.body.appendChild(progressBar.node);
    const progressStrip = strip("warning", "\u6B63\u5728\u51C6\u5907\u540E\u53F0\u4EFB\u52A1\u2026", "sparkles");
    progressStrip.node.style.marginTop = "12px";
    progressSection.body.appendChild(progressStrip.node);
    const chipRow = el2("div", "cm-chiprow");
    chipRow.style.marginTop = "12px";
    const chipDone = chipNode("check", "\u5DF2\u5B8C\u6210 0 \u9879");
    const chipUsed = chipNode("clock", "\u5DF2\u7528 0 \u79D2");
    const chipLeft = chipNode("alert", "\u672A\u5B8C\u6210 0 \u9879");
    const chipAudio = chipNode("wave", "\u97F3\u9891 00:00");
    chipRow.append(chipDone, chipUsed, chipLeft, chipAudio);
    progressSection.body.appendChild(chipRow);
    const setChip = (node, text3) => {
      node.lastElementChild.textContent = text3;
    };
    const taskSection = addSection(main.section, "AI \u4EFB\u52A1");
    const taskMeta = el2("span", void 0, "\u5171 0 \u9879");
    taskSection.meta.appendChild(taskMeta);
    const taskList = el2("div", "cm-rows");
    taskSection.body.appendChild(taskList);
    let rows = [];
    const badgeHandles = [];
    function buildRows() {
      for (const handle of badgeHandles) handle.dispose();
      badgeHandles.length = 0;
      rows = [];
      taskList.replaceChildren();
      stageTasks(stage).forEach((task, index) => {
        const root2 = el2("div", "cm-item cm-task");
        root2.dataset.status = task.status;
        const top = el2("div", "cm-item-top");
        top.appendChild(el2("span", "cm-task-num", String(index + 1)));
        const text3 = el2("div", "cm-item-main");
        text3.appendChild(el2("div", "cm-item-title", task.title));
        text3.appendChild(el2("div", "cm-item-sub", task.detail));
        top.appendChild(text3);
        const badgeBox = el2("div", "cm-slot");
        top.appendChild(badgeBox);
        const badge = mountBadge(badgeBox, { label: STATUS_TEXT[task.status], tone: STATUS_TONE[task.status] });
        badgeHandles.push(badge);
        root2.appendChild(top);
        const meta = el2("div", "cm-item-meta");
        const elapsed = el2("span", "cm-note", "\u7528\u65F6 \u2014");
        const result = el2("span", "cm-note", "\u7ED3\u679C \u2014");
        meta.append(elapsed, result);
        root2.appendChild(meta);
        const taskBar = bar(0);
        taskBar.node.classList.add("cm-task-bar");
        root2.appendChild(taskBar.node);
        rows.push({ root: root2, status: badge, barNode: taskBar.node, setBar: taskBar.set, elapsed, result });
        taskList.appendChild(root2);
      });
    }
    const statsCard = railCard("\u4EFB\u52A1\u7EDF\u8BA1");
    const statsValue = el2("div", "cm-progress-value");
    const statsStrong = el2("b", void 0, "0 / 0");
    statsValue.append(el2("span", void 0, "\u5DF2\u5B8C\u6210"), statsStrong);
    statsCard.node.appendChild(statsValue);
    const statsBar = bar(0);
    statsBar.node.style.marginTop = "10px";
    statsCard.node.appendChild(statsBar.node);
    const statsList = el2("div", "cm-config");
    statsList.style.marginTop = "12px";
    statsCard.node.appendChild(statsList);
    const statsRefs = {};
    for (const [key, label2] of [
      ["running", "\u5904\u7406\u4E2D"],
      ["pending", "\u7B49\u5F85\u4E2D"],
      ["failed", "\u5931\u8D25"],
      ["elapsed", "\u5DF2\u7528\u65F6\u957F"]
    ]) {
      const row = el2("div", "cm-config-row");
      row.appendChild(el2("span", "cm-config-key", label2));
      const value = el2("span", "cm-config-val", "\u2014");
      row.appendChild(value);
      statsRefs[key] = value;
      statsList.appendChild(row);
    }
    rail.appendChild(statsCard.node);
    const targetCard = railCard("\u5904\u7406\u5BF9\u8C61");
    const targetList = el2("div", "cm-config");
    targetCard.node.appendChild(targetList);
    const targetRefs = {};
    for (const row of copy.rows) {
      const node = el2("div", "cm-config-row");
      node.appendChild(el2("span", "cm-config-key", row.label));
      const value = el2("span", "cm-config-val", "\u2014");
      node.appendChild(value);
      targetRefs[row.key] = value;
      targetList.appendChild(node);
    }
    const targetNote = el2("div", "cm-rail-note", "");
    targetCard.node.appendChild(targetNote);
    rail.appendChild(targetCard.node);
    const actions = el2("div", "cm-form-bar cm-hidden");
    actions.style.marginTop = "16px";
    const actionBox = el2("div");
    const actionButton = track(
      mountButton(actionBox, {
        label: "\u5F00\u59CB\u5904\u7406",
        size: "sm",
        disabled: true,
        onClick: () => startStage(stage)
      })
    );
    actions.append(actionBox);
    main.section.appendChild(actions);
    let advanceTimer = null;
    function scheduleAdvance() {
      if (startedDone || advanceTimer !== null) return;
      advanceTimer = window.setTimeout(() => {
        advanceTimer = null;
        if (stageStatus(stage) === "done") ctx.go(target);
      }, 1500);
    }
    function paintStats() {
      const summary = stageSummary(stage);
      statsStrong.textContent = `${summary.done} / ${summary.total}`;
      statsBar.set(summary.percent);
      statsRefs.running.textContent = `${summary.running} \u9879`;
      statsRefs.pending.textContent = `${summary.pending} \u9879`;
      statsRefs.failed.textContent = `${summary.failed} \u9879`;
      statsRefs.elapsed.textContent = secText(stageElapsedMs(stage));
      return summary;
    }
    function paintTarget() {
      const config = recordingModelConfig();
      const audio = pipelineAudio();
      const set = (key, value, empty = false) => {
        const node = targetRefs[key];
        if (!node) return;
        node.textContent = value;
        if (empty) node.dataset.empty = "true";
        else delete node.dataset.empty;
      };
      if (stage === "audio") {
        set("clips", `${audio.clipCount} / ${state.recordings.length} \u6BB5`, audio.clipCount === 0);
        set("bytes", formatBytes(audio.bytes), audio.bytes === 0);
        set("duration", audio.durationMs ? formatTimer(audio.durationMs) : "\u2014", audio.durationMs === 0);
        const speechTotal = audio.speechMs + audio.silenceMs;
        set(
          "speech",
          audio.decodedMs ? `${formatTimer(audio.speechMs)}\uFF08${Math.round(audio.speechMs / Math.max(1, speechTotal) * 100)}%\uFF09` : "\u2014",
          audio.decodedMs === 0
        );
        set("segments", `${audio.segments} \u6BB5 \xB7 ${audio.chars} \u5B57`, audio.segments === 0);
        set("source", transcriptSourceLabel(audio.transcriptSource), audio.transcriptSource === "none");
        const systemAsr = config.asr.source === "system";
        set("model", config.asr.modelName || (systemAsr ? "\u8DDF\u968F\u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165" : asrModeLabel(config.asr.mode)));
        targetNote.textContent = systemAsr ? `\u8BC6\u522B\u670D\u52A1\uFF1AOpenChamber \u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165${config.asr.modelName ? ` \xB7 ${config.asr.modelName}` : ""}` : `\u8BC6\u522B\u670D\u52A1\uFF1A${asrModeLabel(config.asr.mode)}${config.asr.modelName ? ` \xB7 ${config.asr.modelName}` : ""}`;
        return;
      }
      if (stage === "minutes") {
        set("segments", `${state.segments.length} \u6BB5 \xB7 ${transcriptChars2()} \u5B57`, state.segments.length === 0);
        set("summary", state.summary ? `${state.summary.length} \u5B57` : "\u2014", !state.summary);
        set("process", state.process ? `${state.process.length} \u5B57` : "\u2014", !state.process);
        set("conclusion", `${conclusionLines()} \u6761`, conclusionLines() === 0);
        set("todos", `${state.todos.length} \u6761`, state.todos.length === 0);
        set("people", `${identifiedCount()} \u4F4D / \u540D\u5355 ${state.participants.length} \u4F4D`, identifiedCount() === 0);
        set("model", llmReady() ? minutesLlmSummary() || "\u672A\u914D\u7F6E" : "\u672A\u914D\u7F6E", !llmReady());
        targetNote.textContent = llmReady() ? `\u6458\u8981\u3001\u8FC7\u7A0B\u3001\u7ED3\u8BBA\u4E0E\u5F85\u529E\u90FD\u7531\u8FD9\u4E2A\u6A21\u578B\u4F9D\u636E\u9010\u5B57\u8BB0\u5F55\u751F\u6210 \xB7 ${minutesLlmSummary()}` : "\u8FD8\u6CA1\u6709\u914D\u7F6E\u7EAA\u8981\u6A21\u578B\uFF0C\u6458\u8981\u4E0E\u5F85\u529E\u4F1A\u6807\u8BB0\u4E3A\u672A\u5B8C\u6210\u3002";
        return;
      }
      const stored = stageTasks(stage).find((task) => task.id === "store");
      set("people", `${state.participants.length} \u4F4D`, state.participants.length === 0);
      set("todos", `${state.todos.length} \u6761`, state.todos.length === 0);
      set("segments", `${state.segments.length} \u6BB5`, state.segments.length === 0);
      set("database", stored?.status === "done" ? "meeting.db \u5DF2\u5199\u5165" : "\u5C1A\u672A\u5199\u5165", stored?.status !== "done");
      set("files", "\u4F1A\u8BAE\u7EAA\u8981 \xB7 \u5F85\u529E\u6E05\u5355 \xB7 \u8F6C\u5199\u5168\u6587 \xB7 \u5F55\u97F3\u6E05\u5355");
      targetNote.textContent = "\u6587\u4EF6\u5185\u5BB9\u6309\u300C\u83B7\u53D6\u4F1A\u8BAE\u6587\u4EF6\u300D\u91CC\u9009\u62E9\u7684\u683C\u5F0F\u5B9E\u65F6\u751F\u6210\u3002";
    }
    function paint() {
      const tasks = stageTasks(stage);
      if (rows.length !== tasks.length) buildRows();
      const summary = paintStats();
      const phase = stageStatus(stage);
      const current2 = stageRunningTask(stage);
      const elapsed = stageElapsedMs(stage);
      tasks.forEach((task, index) => {
        const row = rows[index];
        if (!row) return;
        row.root.dataset.status = task.status;
        row.status.update({ label: STATUS_TEXT[task.status], tone: STATUS_TONE[task.status] });
        row.elapsed.textContent = `\u7528\u65F6 ${task.elapsedMs > 0 ? secText(task.elapsedMs) : "\u2014"}`;
        row.result.textContent = `\u7ED3\u679C ${task.result || "\u2014"}`;
        if (task.progress === null) {
          row.barNode.hidden = true;
        } else {
          row.barNode.hidden = false;
          row.setBar(task.progress * 100);
        }
      });
      progressStrong.textContent = `${Math.round(summary.percent)}%`;
      progressBar.set(summary.percent);
      progressMeta.textContent = `\u5DF2\u7ED3\u675F ${summary.settled} / ${summary.total} \u9879`;
      taskMeta.textContent = `\u5171 ${summary.total} \u9879 \xB7 \u5904\u7406\u4E2D ${summary.running}`;
      setChip(chipDone, `\u5DF2\u5B8C\u6210 ${summary.done} \u9879`);
      setChip(chipUsed, `\u5DF2\u7528 ${secText(elapsed)}`);
      setChip(
        chipLeft,
        summary.failed ? `\u5931\u8D25 ${summary.failed} \u9879` : summary.pending + summary.running ? `\u5269\u4F59 ${summary.pending + summary.running} \u9879` : "\u5168\u90E8\u4EFB\u52A1\u5DF2\u7ED3\u675F"
      );
      setChip(chipAudio, `\u97F3\u9891 ${formatTimer(state.recordings.reduce((sum, item) => sum + item.durationMs, 0))}`);
      if (phase === "done") {
        if (!summary.done) {
          progressStrip.set("warning", `\u672C\u6B21\u6CA1\u6709\u53EF\u5904\u7406\u7684\u771F\u5B9E\u6570\u636E\uFF0C\u8FD9\u4E00\u6B65\u5DF2\u8DF3\u8FC7\uFF1B\u8BF7\u5148\u8865\u9F50\u5F55\u97F3\u6216\u6A21\u578B\u914D\u7F6E`);
        } else {
          progressStrip.set("success", copy.doneTitle);
        }
        actions.classList.add("cm-hidden");
        scheduleAdvance();
      } else if (phase === "running") {
        progressStrip.set("warning", current2 ? `${current2.title} \xB7 ${current2.detail}` : "\u6B63\u5728\u51C6\u5907\u540E\u53F0\u4EFB\u52A1\u2026");
        actions.classList.add("cm-hidden");
      } else if (phase === "failed") {
        const failedTask = stageFailedTask(stage);
        progressStrip.set(
          "error",
          `${failedTask?.title ?? "\u4EFB\u52A1"}\u5931\u8D25\uFF1A${failedTask?.result || "\u672A\u77E5\u539F\u56E0"} \xB7 \u4FEE\u597D\u540E\u70B9\u300C\u91CD\u8BD5\u300D\u91CD\u65B0\u6267\u884C\u8FD9\u4E00\u6B65`
        );
        actionButton.update({ label: "\u91CD\u8BD5", disabled: false });
        actions.classList.remove("cm-hidden");
      } else {
        progressStrip.set("warning", "\u5C1A\u672A\u5F00\u59CB\uFF0C\u70B9\u51FB\u4E0B\u65B9\u300C\u5F00\u59CB\u5904\u7406\u300D\u6267\u884C\u8FD9\u4E00\u6B65\u7684\u540E\u53F0\u4EFB\u52A1");
        actionButton.update({ label: "\u5F00\u59CB\u5904\u7406", disabled: false });
        actions.classList.remove("cm-hidden");
      }
      if (phase !== lastPhase) {
        lastPhase = phase;
        ctx.refreshChrome();
      }
      paintTarget();
    }
    let lastPhase = stageStatus(stage);
    const unsubscribe = subscribePipeline(paint);
    onUnmount(() => {
      unsubscribe();
      if (advanceTimer !== null) window.clearTimeout(advanceTimer);
      advanceTimer = null;
      for (const handle of badgeHandles) handle.dispose();
      badgeHandles.length = 0;
    });
    buildRows();
    paint();
    if (stageStatus(stage) === "idle") {
      startStage(stage);
      paint();
    }
  }

  // src/components/datetime.ts
  function nativeInput(type, label) {
    const input = el2("input", "cm-time-input");
    input.type = type;
    if (type === "time") input.step = "60";
    input.setAttribute("aria-label", label);
    return input;
  }
  function mountMeetingTimeField(root2, props) {
    let current2 = props;
    const field = el2("label", "oc-sdk oc-sdk-field cm-meeting-time");
    const caption = el2("span", "oc-sdk-field-label", "\u4F1A\u8BAE\u65F6\u95F4");
    const box = el2("div", "cm-time-inputs");
    const dateInput = nativeInput("date", "\u4F1A\u8BAE\u65E5\u671F");
    const startInput = nativeInput("time", "\u5F00\u59CB\u65F6\u95F4");
    const endInput = nativeInput("time", "\u7ED3\u675F\u65F6\u95F4");
    box.append(dateInput, startInput, el2("span", "cm-time-sep", "\u5230"), endInput);
    field.append(caption, box);
    root2.appendChild(field);
    function paint(text3) {
      const parts = parseMeetingTime(text3);
      if (dateInput.value !== parts.date) dateInput.value = parts.date;
      if (startInput.value !== parts.start) startInput.value = parts.start;
      if (endInput.value !== parts.end) endInput.value = parts.end;
    }
    function commit() {
      const next = composeMeetingTime({ date: dateInput.value, start: startInput.value, end: endInput.value });
      if (next === current2.value) return;
      current2 = { ...current2, value: next };
      current2.onChange(next);
    }
    function onKeydown(event) {
      if (event.key !== "Enter") return;
      event.preventDefault();
      commit();
    }
    const inputs = [dateInput, startInput, endInput];
    for (const input of inputs) {
      input.addEventListener("change", commit);
      input.addEventListener("keydown", onKeydown);
    }
    paint(current2.value);
    return {
      update: (next) => {
        current2 = { ...current2, ...next };
        paint(current2.value);
      },
      dispose: () => {
        for (const input of inputs) {
          input.removeEventListener("change", commit);
          input.removeEventListener("keydown", onKeydown);
        }
        field.remove();
      }
    };
  }

  // src/services/participant-store.ts
  var DEBOUNCE_MS = 400;
  var timer = null;
  var inFlight = false;
  var dirty = false;
  var listeners4 = /* @__PURE__ */ new Set();
  function subscribeParticipants(listener) {
    listeners4.add(listener);
    return () => {
      listeners4.delete(listener);
    };
  }
  function notifyParticipants() {
    for (const listener of listeners4) listener();
  }
  async function flush() {
    if (state.demo) return;
    if (inFlight) {
      dirty = true;
      return;
    }
    if (!serviceReady()) {
      notify("error", `\u53C2\u4E0E\u4EBA\u672A\u5199\u5165\u672C\u5730\u6570\u636E\u5E93 \xB7 ${await describeServiceUnavailable()}`);
      return;
    }
    inFlight = true;
    dirty = false;
    try {
      const saved = await saveParticipants(state.id, toParticipantPatches());
      applyParticipantRecords(saved);
      notifyParticipants();
    } catch (error) {
      notify("error", `\u53C2\u4E0E\u4EBA\u4FDD\u5B58\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
    } finally {
      inFlight = false;
      if (dirty) void flush();
    }
  }
  function persistParticipants() {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      void flush();
    }, DEBOUNCE_MS);
  }
  function flushParticipants() {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    void flush();
  }
  async function commitParticipants() {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    await flush();
  }

  // src/pages/content.ts
  function mountContentPage(ctx) {
    const workspace = ctx.workspace;
    applyMeetingDefaults();
    const rail = el2("div", "cm-rail");
    const wrap = el2("div");
    workspace.append(wrap, rail);
    const main = card();
    main.head.remove();
    wrap.appendChild(main.section);
    const minutesStrip = strip("warning", "", "sparkles");
    minutesStrip.node.classList.add("cm-hidden");
    main.section.insertBefore(minutesStrip.node, main.section.firstChild);
    const infoSection = addSection(main.section, "\u4F1A\u8BAE\u4FE1\u606F");
    const peopleCount = el2("span", void 0, `${state.participants.length} \u4F4D\u53C2\u4E0E\u4EBA`);
    infoSection.meta.appendChild(peopleCount);
    const infoRows = el2("div", "cm-info-list");
    infoSection.body.appendChild(infoRows);
    const titleHelper = () => isTitlePending() ? "AI \u5C1A\u672A\u8BC6\u522B\u786E\u8BA4\uFF0C\u586B\u5199\u540E\u5373\u89C6\u4E3A\u786E\u8BA4" : "";
    const titleRow = el2("div", "cm-field-row");
    infoRows.appendChild(titleRow);
    const titleField = track(
      mountTextField(titleRow, {
        label: "\u4F1A\u8BAE\u4E3B\u9898",
        value: state.title,
        placeholder: UNTITLED_TITLE,
        helper: titleHelper(),
        onChange: (value) => {
          setMeetingTitle(value);
          titleField.update({ value, helper: titleHelper() });
          ctx.refreshTitle();
          paintRail();
        }
      })
    );
    const datePlaceRow = el2("div", "cm-info-row-2");
    infoRows.appendChild(datePlaceRow);
    const dateRow = el2("div", "cm-field-row cm-span-2");
    const placeRow = el2("div", "cm-field-row");
    datePlaceRow.append(dateRow, placeRow);
    track(
      mountMeetingTimeField(dateRow, {
        value: state.date,
        onChange: (value) => {
          state.date = value;
          state.dateConfirmed = true;
          paintRail();
        }
      })
    );
    const placeField = track(
      mountTextField(placeRow, {
        label: "\u4F1A\u8BAE\u5730\u70B9",
        value: state.location,
        onChange: (value) => {
          state.location = value;
          placeField.update({ value });
          paintRail();
        }
      })
    );
    const peopleRow = el2("div", "cm-field-row");
    infoRows.appendChild(peopleRow);
    track(
      mountTextField(peopleRow, {
        label: "\u53C2\u4F1A\u4EBA\u5458",
        value: state.participants.map((person) => person.name.trim()).filter(Boolean).join("\u3001"),
        placeholder: "\u5F55\u5165\u59D3\u540D\uFF0C\u591A\u4EBA\u7528\u987F\u53F7\u6216\u9017\u53F7\u5206\u9694",
        helper: "\u53EF\u76F4\u63A5\u7F16\u8F91\uFF0C\u591A\u4EBA\u7528\u987F\u53F7\u3001\u9017\u53F7\u5206\u9694",
        onChange: (value) => {
          syncParticipants(value);
          peopleCount.textContent = `${state.participants.length} \u4F4D\u53C2\u4E0E\u4EBA`;
          paintTodos();
          paintRail();
        }
      })
    );
    function syncParticipants(text3) {
      const seen = /* @__PURE__ */ new Set();
      const names = [];
      for (const part of text3.split(/[、,，;；\n\r\t]+/)) {
        const name = part.trim();
        if (!name || seen.has(name)) continue;
        seen.add(name);
        names.push(name);
      }
      const known = new Map(state.participants.map((person) => [person.name.trim(), person]));
      const next = names.map((name) => {
        const person = known.get(name);
        if (person) {
          known.delete(name);
          return person;
        }
        return { id: uid("p"), name, title: "", email: "", role: "\u53C2\u4E0E\u8005", confirmed: true, source: "\u624B\u52A8\u6DFB\u52A0" };
      });
      for (const removed of known.values()) {
        for (const item of state.todos) if (item.ownerId === removed.id) item.ownerId = "";
      }
      state.participants = next;
      persistParticipants();
    }
    const summarySection = addSection(main.section, "\u4F1A\u8BAE\u6458\u8981");
    const summaryBox = el2("div");
    summarySection.body.appendChild(summaryBox);
    const summaryField = track(
      mountTextField(summaryBox, {
        value: state.summary,
        multiline: true,
        rows: 4,
        placeholder: "\u7531 AI \u4F9D\u636E\u9010\u5B57\u8BB0\u5F55\u5F52\u7EB3",
        helper: `${state.summary.length} \u5B57 \xB7 \u7531\u5F55\u97F3\u8F6C\u5199\u751F\u6210`,
        onChange: (value) => {
          state.summary = value;
          summaryField.update({ value, helper: `${value.length} \u5B57 \xB7 \u7531\u5F55\u97F3\u8F6C\u5199\u751F\u6210` });
          paintRail();
        }
      })
    );
    const summaryGrow = autoGrowTextarea(summaryBox);
    onUnmount(summaryGrow.dispose);
    const processSection = addSection(main.section, "\u4F1A\u8BAE\u8FC7\u7A0B");
    const processBox = el2("div");
    processSection.body.appendChild(processBox);
    const processField = track(
      mountTextField(processBox, {
        value: state.process,
        multiline: true,
        rows: 4,
        placeholder: "\u7531 AI \u4F9D\u636E\u9010\u5B57\u8BB0\u5F55\u6309\u65F6\u95F4\u5148\u540E\u5F52\u7EB3\u6574\u573A\u4F1A\u8BAE\u662F\u600E\u4E48\u5F00\u7684",
        helper: `${state.process.length} \u5B57 \xB7 \u7531\u5F55\u97F3\u8F6C\u5199\u751F\u6210`,
        onChange: (value) => {
          state.process = value;
          processField.update({ value, helper: `${value.length} \u5B57 \xB7 \u7531\u5F55\u97F3\u8F6C\u5199\u751F\u6210` });
          paintRail();
        }
      })
    );
    const processGrow = autoGrowTextarea(processBox);
    onUnmount(processGrow.dispose);
    const todoSection = addSection(main.section, "\u5F85\u529E\u4E8B\u9879");
    const addTodoBox = el2("div");
    todoSection.meta.appendChild(addTodoBox);
    track(
      mountButton(addTodoBox, {
        label: "\u6DFB\u52A0\u5F85\u529E",
        variant: "ghost",
        size: "sm",
        onClick: () => {
          state.todos.push({
            id: uid("t"),
            title: "",
            confirmed: false,
            ownerId: state.participants[0]?.id ?? "",
            dueAt: ""
          });
          paintTodos();
          paintRail();
        }
      })
    );
    const todoBox = el2("div");
    todoSection.body.appendChild(todoBox);
    let todoHandles = [];
    function paintTodos() {
      for (const handle of todoHandles) handle.dispose();
      todoHandles = [];
      todoBox.replaceChildren();
      if (!state.todos.length) {
        todoBox.appendChild(el2("div", "cm-note", "\u6682\u65E0\u5F85\u529E \xB7 AI \u6CA1\u6709\u4ECE\u4F1A\u8BAE\u91CC\u62BD\u53D6\u5230\u9700\u8981\u540E\u7EED\u5904\u7406\u7684\u4E8B\u9879\uFF0C\u53EF\u70B9\u53F3\u4E0A\u89D2\u300C\u6DFB\u52A0\u5F85\u529E\u300D"));
        return;
      }
      const rows = el2("div", "cm-rows");
      todoBox.appendChild(rows);
      for (const item of state.todos) {
        const row = el2("div", "cm-item");
        const top = el2("div", "cm-item-top");
        const checkBox = el2("div", "cm-slot");
        top.appendChild(checkBox);
        todoHandles.push(
          mountCheckbox(checkBox, {
            label: "",
            checked: item.confirmed,
            onChange: (checked) => {
              item.confirmed = checked;
              paintRail();
              ctx.refreshChrome();
            }
          })
        );
        const fieldBox = el2("div", "cm-item-main");
        top.appendChild(fieldBox);
        const field = mountTextField(fieldBox, {
          value: item.title,
          placeholder: "\u5F85\u529E\u4E8B\u9879\u5185\u5BB9",
          onChange: (value) => {
            item.title = value;
            field.update({ value });
          }
        });
        todoHandles.push(field);
        top.appendChild(
          iconButton(
            "trash",
            "\u5220\u9664\u5F85\u529E",
            () => {
              const index = state.todos.findIndex((entry) => entry.id === item.id);
              if (index >= 0) state.todos.splice(index, 1);
              paintTodos();
              paintRail();
            },
            "error"
          )
        );
        row.appendChild(top);
        const meta = el2("div", "cm-item-meta");
        meta.dataset.indent = "sm";
        const ownerBox = el2("div", "cm-w-role");
        meta.appendChild(ownerBox);
        todoHandles.push(
          mountSelect(ownerBox, {
            value: item.ownerId,
            placeholder: "\u5F85\u529E\u4EBA",
            options: state.participants.map((p) => ({ id: p.id, label: p.name, hint: p.title })),
            onChange: (value) => {
              item.ownerId = value;
            }
          })
        );
        const dueBox = el2("div", "cm-w-due");
        meta.appendChild(dueBox);
        const dueField = mountTextField(dueBox, {
          value: item.dueAt,
          placeholder: "\u9884\u671F\u65F6\u95F4",
          onChange: (value) => {
            item.dueAt = value;
            dueField.update({ value });
          }
        });
        todoHandles.push(dueField);
        row.appendChild(meta);
        rows.appendChild(row);
      }
    }
    const conclusionSection = addSection(main.section, "\u5173\u952E\u7ED3\u8BBA");
    const conclusionBox = el2("div");
    conclusionSection.body.appendChild(conclusionBox);
    const conclusionField = track(
      mountTextField(conclusionBox, {
        value: state.conclusion,
        multiline: true,
        rows: 3,
        placeholder: "\u4E00\u884C\u4E00\u6761\u7ED3\u8BBA",
        onChange: (value) => {
          state.conclusion = value;
          conclusionField.update({ value });
          paintRail();
        }
      })
    );
    const conclusionGrow = autoGrowTextarea(conclusionBox);
    onUnmount(conclusionGrow.dispose);
    const completenessCard = railCard("\u5185\u5BB9\u5B8C\u6574\u5EA6");
    const completenessValue = el2("div", "cm-progress-value");
    const completenessLabel = el2("span", void 0, "\u5DF2\u586B\u5199");
    const completenessStrong = el2("b", void 0, "0%");
    completenessValue.append(completenessLabel, completenessStrong);
    completenessCard.node.appendChild(completenessValue);
    const completenessBar = bar(0);
    completenessBar.node.style.marginTop = "10px";
    completenessCard.node.appendChild(completenessBar.node);
    const completenessNote = el2("div", "cm-rail-note", "");
    completenessCard.node.appendChild(completenessNote);
    rail.appendChild(completenessCard.node);
    const todoCard = railCard("\u5F85\u529E\u786E\u8BA4");
    const todoValue = el2("div", "cm-progress-value");
    const todoLabel = el2("span", void 0, "\u5DF2\u786E\u8BA4");
    const todoStrong = el2("b", void 0, "0 / 0");
    todoValue.append(todoLabel, todoStrong);
    todoCard.node.appendChild(todoValue);
    const todoBar = bar(0, "success");
    todoBar.node.style.marginTop = "10px";
    todoCard.node.appendChild(todoBar.node);
    const todoNote = el2("div", "cm-rail-note", "");
    todoCard.node.appendChild(todoNote);
    rail.appendChild(todoCard.node);
    const summaryRail = railCard("\u4F1A\u8BAE\u6982\u51B5");
    const summaryList = el2("div");
    summaryList.style.marginTop = "8px";
    summaryRail.node.appendChild(summaryList);
    rail.appendChild(summaryRail.node);
    function railRow(label, value) {
      const row = el2("div", "cm-item");
      row.style.padding = "8px 0";
      const top = el2("div", "cm-item-top");
      const text3 = el2("div", "cm-item-main");
      text3.appendChild(el2("div", "cm-item-sub", label));
      text3.appendChild(el2("div", "cm-item-title", value));
      top.appendChild(text3);
      row.appendChild(top);
      return row;
    }
    function paintRail() {
      const todosReady = state.todos.every((item) => item.title.trim().length > 0);
      const checks = [
        state.title.trim().length > 0,
        state.summary.trim().length > 0,
        state.process.trim().length > 0,
        todosReady,
        state.conclusion.trim().length > 0
      ];
      const done = checks.filter(Boolean).length;
      const percent = Math.round(done / checks.length * 100);
      completenessStrong.textContent = `${percent}%`;
      completenessBar.set(percent);
      const missing = [];
      if (!checks[0]) missing.push("\u4F1A\u8BAE\u4E3B\u9898");
      if (!checks[1]) missing.push("\u4F1A\u8BAE\u6458\u8981");
      if (!checks[2]) missing.push("\u4F1A\u8BAE\u8FC7\u7A0B");
      if (!checks[3]) missing.push("\u5F85\u529E\u4E8B\u9879");
      if (!checks[4]) missing.push("\u5173\u952E\u7ED3\u8BBA");
      completenessNote.textContent = missing.length ? `\u8FD8\u7F3A ${missing.join("\u3001")}` : "\u5404\u9879\u5185\u5BB9\u5747\u5DF2\u586B\u5199\uFF0C\u53EF\u4EE5\u751F\u6210\u7EAA\u8981";
      const total = state.todos.length;
      const confirmed = state.todos.filter((item) => item.confirmed).length;
      todoValue.hidden = total === 0;
      todoBar.node.hidden = total === 0;
      todoStrong.textContent = `${confirmed} / ${total}`;
      todoBar.set(total ? confirmed / total * 100 : 0);
      todoNote.textContent = !total ? "\u65E0\u5F85\u529E" : confirmed === total ? "\u5168\u90E8\u5F85\u529E\u5DF2\u786E\u8BA4" : `${total - confirmed} \u9879\u5F85\u529E\u5F85\u786E\u8BA4`;
      const transcriptChars3 = state.segments.reduce((sum, segment) => sum + segment.text.trim().length, 0);
      summaryList.replaceChildren(
        railRow("\u5F55\u97F3\u65F6\u957F", formatTimer(totalDuration())),
        railRow("\u8F6C\u5199\u6BB5\u843D", `${state.segments.length} \u6BB5`),
        railRow("\u8F6C\u5199\u6587\u5B57\u5B57\u6570", `${transcriptChars3} \u5B57`)
      );
    }
    function paintMinutesStrip() {
      const phase = stageStatus("minutes");
      minutesStrip.node.classList.toggle("cm-hidden", phase === "done" || phase === "idle");
      if (phase === "running") {
        minutesStrip.set("warning", "AI \u6B63\u5728\u6574\u7406\u7EAA\u8981\uFF1A\u6458\u8981\u3001\u8FC7\u7A0B\u4E0E\u5F85\u529E\u751F\u6210\u540E\u4F1A\u81EA\u52A8\u586B\u5230\u8FD9\u91CC");
        return;
      }
      if (phase === "failed") {
        const reason = stageFailedTask("minutes")?.result || "\u539F\u56E0\u672A\u8BB0\u5F55";
        minutesStrip.set("error", `AI\u6574\u7406\u7EAA\u8981\u5931\u8D25\uFF1A${reason} \xB7 \u53EF\u70B9\u6B65\u9AA4\u6761\u4E0A\u7684\u300CAI\u6574\u7406\u7EAA\u8981\u300D\u91CD\u8BD5`);
      }
    }
    function adoptMinutes() {
      titleField.update({ value: state.title, helper: titleHelper() });
      summaryField.update({ value: state.summary, helper: `${state.summary.length} \u5B57 \xB7 \u7531\u5F55\u97F3\u8F6C\u5199\u751F\u6210` });
      processField.update({ value: state.process, helper: `${state.process.length} \u5B57 \xB7 \u7531\u5F55\u97F3\u8F6C\u5199\u751F\u6210` });
      conclusionField.update({ value: state.conclusion });
      summaryGrow.fit();
      processGrow.fit();
      conclusionGrow.fit();
      paintTodos();
      paintRail();
    }
    let minutesPhase = stageStatus("minutes");
    onUnmount(
      subscribePipeline(() => {
        const phase = stageStatus("minutes");
        if (phase === minutesPhase) return;
        const finished = phase === "done";
        minutesPhase = phase;
        paintMinutesStrip();
        if (finished) {
          adoptMinutes();
          ctx.refreshChrome();
        }
      })
    );
    onUnmount(() => {
      for (const handle of todoHandles) handle.dispose();
      todoHandles = [];
    });
    onUnmount(flushParticipants);
    paintMinutesStrip();
    paintTodos();
    paintRail();
  }

  // src/state/minutes-template.ts
  var TEMPLATE_FIELDS = [
    { key: "title", label: "\u4F1A\u8BAE\u4E3B\u9898", hint: "\u786E\u8BA4\u540E\u7684\u4F1A\u8BAE\u6807\u9898\uFF1B\u672A\u786E\u8BA4\u65F6\u662F\u300C\u672A\u547D\u540D\u4F1A\u8BAE\u300D" },
    { key: "time", label: "\u4F1A\u8BAE\u65F6\u95F4", hint: "\u4F1A\u8BAE\u65F6\u95F4\uFF1A\u5F55\u97F3\u65F6\u95F4\u7A97\uFF0C\u6216\u4EBA\u5DE5\u586B\u5199\u7684\u5185\u5BB9" },
    { key: "location", label: "\u4F1A\u8BAE\u5730\u70B9", hint: "\u4F1A\u8BAE\u5730\u70B9\uFF0C\u9ED8\u8BA4\u300C\u7F51\u7EDC\u4F1A\u8BAE\u300D" },
    { key: "participants", label: "\u53C2\u4F1A\u4EBA\u5458", hint: "\u4E00\u884C\u4E00\u4F4D\uFF1A\u59D3\u540D\uFF08\u804C\u52A1 \xB7 \u89D2\u8272\uFF09\uFF1B\u804C\u52A1\u6CA1\u8BC6\u522B\u51FA\u6765\u65F6\u53EA\u7559\u89D2\u8272" },
    { key: "summary", label: "\u4F1A\u8BAE\u6458\u8981", hint: "\u6458\u8981\u6B63\u6587" },
    { key: "process", label: "\u4F1A\u8BAE\u8FC7\u7A0B", hint: "\u8FC7\u7A0B\u8BF4\u660E\u6B63\u6587" },
    { key: "todos", label: "\u5F85\u529E\u4E8B\u9879", hint: "\u4E00\u884C\u4E00\u6761\uFF1A\u4E8B\u9879 \xB7 \u5F85\u529E\u4EBA \xB7 \u9884\u671F\u65F6\u95F4" },
    { key: "conclusion", label: "\u5173\u952E\u7ED3\u8BBA", hint: "\u4E00\u884C\u4E00\u6761\u7ED3\u8BBA" }
  ];
  var EMPTY = "\uFF08\u672A\u586B\u5199\uFF09";
  var MAX_FIELD_CHARS = 4e3;
  var clampField = (text3) => text3.length > MAX_FIELD_CHARS ? `${text3.slice(0, MAX_FIELD_CHARS)}
\u2026` : text3;
  function templateValues() {
    const participants = state.participants.length ? state.participants.map((person) => participantLine(person)).join("\n") : EMPTY;
    const todos = state.todos.length ? state.todos.map((item) => `\xB7 ${item.title || EMPTY} \xB7 \u5F85\u529E\u4EBA\uFF1A${nameOf(item.ownerId)} \xB7 \u9884\u671F\u65F6\u95F4\uFF1A${item.dueAt || EMPTY}`).join("\n") : "\uFF08\u65E0\u5F85\u529E\uFF09";
    return {
      title: clampField(meetingTitle()),
      time: clampField(state.date.trim() || EMPTY),
      location: clampField(state.location.trim() || EMPTY),
      participants: clampField(participants),
      summary: clampField(state.summary.trim() || EMPTY),
      process: clampField(state.process.trim() || EMPTY),
      todos: clampField(todos),
      conclusion: clampField(state.conclusion.trim() || EMPTY)
    };
  }

  // src/utils/zip.ts
  var encoder = new TextEncoder();
  var zipTextBytes = (text3) => encoder.encode(text3);
  var FLAG_UTF8 = 2048;
  var CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let index = 0; index < 256; index += 1) {
      let value = index;
      for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 3988292384 ^ value >>> 1 : value >>> 1;
      table[index] = value >>> 0;
    }
    return table;
  })();
  function crc32(bytes) {
    let value = 4294967295;
    for (const byte of bytes) value = CRC_TABLE[(value ^ byte) & 255] ^ value >>> 8;
    return (value ^ 4294967295) >>> 0;
  }
  var FIXED_STAMP = { time: 0, day: 1 << 5 | 1 };
  function dosStamp(when) {
    const time = when.getHours() << 11 | when.getMinutes() << 5 | Math.floor(when.getSeconds() / 2) & 31;
    const day = (when.getFullYear() - 1980 & 127) << 9 | (when.getMonth() + 1 & 15) << 5 | when.getDate() & 31;
    return { time, day };
  }
  function zipParts(entries) {
    const parts = [];
    const central = [];
    let offset = 0;
    for (const entry of entries) {
      const name = zipTextBytes(entry.name);
      const crc = crc32(entry.bytes);
      const size = entry.bytes.length;
      const { time, day } = entry.date ? dosStamp(entry.date) : FIXED_STAMP;
      const local = new Uint8Array(30 + name.length);
      const localView = new DataView(local.buffer);
      localView.setUint32(0, 67324752, true);
      localView.setUint16(4, 20, true);
      localView.setUint16(6, FLAG_UTF8, true);
      localView.setUint16(8, 0, true);
      localView.setUint16(10, time, true);
      localView.setUint16(12, day, true);
      localView.setUint32(14, crc, true);
      localView.setUint32(18, size, true);
      localView.setUint32(22, size, true);
      localView.setUint16(26, name.length, true);
      localView.setUint16(28, 0, true);
      local.set(name, 30);
      parts.push(local, entry.bytes);
      const record = new Uint8Array(46 + name.length);
      const recordView = new DataView(record.buffer);
      recordView.setUint32(0, 33639248, true);
      recordView.setUint16(4, 20, true);
      recordView.setUint16(6, 20, true);
      recordView.setUint16(8, FLAG_UTF8, true);
      recordView.setUint16(10, 0, true);
      recordView.setUint16(12, time, true);
      recordView.setUint16(14, day, true);
      recordView.setUint32(16, crc, true);
      recordView.setUint32(20, size, true);
      recordView.setUint32(24, size, true);
      recordView.setUint16(28, name.length, true);
      recordView.setUint16(30, 0, true);
      recordView.setUint16(32, 0, true);
      recordView.setUint16(34, 0, true);
      recordView.setUint16(36, 0, true);
      recordView.setUint32(38, 0, true);
      recordView.setUint32(42, offset, true);
      record.set(name, 46);
      central.push(record);
      offset += local.length + size;
    }
    const centralSize = central.reduce((sum, part) => sum + part.length, 0);
    const end = new Uint8Array(22);
    const endView = new DataView(end.buffer);
    endView.setUint32(0, 101010256, true);
    endView.setUint16(4, 0, true);
    endView.setUint16(6, 0, true);
    endView.setUint16(8, entries.length, true);
    endView.setUint16(10, entries.length, true);
    endView.setUint32(12, centralSize, true);
    endView.setUint32(16, offset, true);
    endView.setUint16(20, 0, true);
    return [...parts, ...central, end];
  }
  function zipBytes(entries) {
    const all = zipParts(entries);
    const output = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
    let cursor = 0;
    for (const part of all) {
      output.set(part, cursor);
      cursor += part.length;
    }
    return output;
  }
  var zipBlob = (entries) => new Blob(zipParts(entries), { type: "application/zip" });

  // src/utils/ooxml.ts
  var DOCX_MIME2 = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  var XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  var escapeXml = (text3) => text3.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  function buildDocx(paragraphs) {
    const body = (paragraphs.length ? paragraphs : [""]).map((line) => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`).join("");
    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr/></w:body></w:document>`;
    const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
    const bytes = zipBytes([
      { name: "[Content_Types].xml", bytes: zipTextBytes(contentTypes) },
      { name: "_rels/.rels", bytes: zipTextBytes(rels) },
      { name: "word/document.xml", bytes: zipTextBytes(documentXml) }
    ]);
    return new Blob([bytes], { type: DOCX_MIME2 });
  }
  var columnName = (index) => {
    let value = index;
    let name = "";
    do {
      name = String.fromCharCode(65 + value % 26) + name;
      value = Math.floor(value / 26) - 1;
    } while (value >= 0);
    return name;
  };
  function buildXlsx(rows, sheetName = "Sheet1") {
    const sheetRows = rows.map((cells, rowIndex) => {
      const values = cells.map(
        (value, columnIndex) => `<c r="${columnName(columnIndex)}${rowIndex + 1}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
          value
        )}</t></is></c>`
      ).join("");
      return `<row r="${rowIndex + 1}">${values}</row>`;
    }).join("");
    const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`;
    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
    const workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>';
    const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>';
    const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    const bytes = zipBytes([
      { name: "[Content_Types].xml", bytes: zipTextBytes(contentTypes) },
      { name: "_rels/.rels", bytes: zipTextBytes(rels) },
      { name: "xl/workbook.xml", bytes: zipTextBytes(workbookXml) },
      { name: "xl/_rels/workbook.xml.rels", bytes: zipTextBytes(workbookRels) },
      { name: "xl/worksheets/sheet1.xml", bytes: zipTextBytes(sheetXml) }
    ]);
    return new Blob([bytes], { type: XLSX_MIME });
  }

  // src/utils/pdf.ts
  var PAGE_WIDTH = 595.28;
  var PAGE_HEIGHT = 841.89;
  var MARGIN_X = 56;
  var MARGIN_TOP = 64;
  var MARGIN_BOTTOM = 64;
  var BODY_SIZE = 11;
  var TITLE_SIZE = 16;
  var LINE_HEIGHT = 18;
  var TITLE_GAP = 6;
  var FOOTER_SIZE = 9;
  var FOOTER_Y = 40;
  var FOOTER_GRAY = 0.45;
  var TEXT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
  var UPPER_WIDTH = [667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611];
  var LOWER_WIDTH = [556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500];
  var OTHER_WIDTH = {
    32: 278,
    33: 278,
    34: 355,
    35: 556,
    36: 556,
    37: 889,
    38: 667,
    39: 191,
    40: 333,
    41: 333,
    42: 389,
    43: 584,
    44: 278,
    45: 333,
    46: 278,
    47: 278,
    58: 278,
    59: 278,
    60: 584,
    61: 584,
    62: 584,
    63: 556,
    64: 1015,
    91: 278,
    92: 278,
    93: 278,
    94: 469,
    95: 556,
    96: 333,
    123: 334,
    124: 260,
    125: 334,
    126: 584
  };
  var usesHelvetica = (code) => code >= 32 && code <= 126 || code >= 160 && code <= 255;
  function charWidth(code, size) {
    if (!usesHelvetica(code)) return size;
    if (code >= 48 && code <= 57) return 556 / 1e3 * size;
    if (code >= 65 && code <= 90) return (UPPER_WIDTH[code - 65] ?? 667) / 1e3 * size;
    if (code >= 97 && code <= 122) return (LOWER_WIDTH[code - 97] ?? 556) / 1e3 * size;
    return (OTHER_WIDTH[code] ?? 556) / 1e3 * size;
  }
  var textWidth = (text3, size) => Array.from(text3).reduce((sum, char) => sum + charWidth(char.codePointAt(0) ?? 0, size), 0);
  function tokenize(text3) {
    const tokens = [];
    for (const char of text3) {
      const code = char.codePointAt(0) ?? 0;
      const wordish = usesHelvetica(code) && char.trim() !== "";
      const last = tokens[tokens.length - 1];
      if (wordish && last !== void 0 && usesHelvetica(last.codePointAt(0) ?? 0) && last.trim() !== "") {
        tokens[tokens.length - 1] = last + char;
        continue;
      }
      tokens.push(char);
    }
    return tokens;
  }
  function wrapLine(text3, size, maxWidth) {
    const lines = [];
    let line = "";
    let width = 0;
    for (const token of tokenize(text3)) {
      const tokenWidth = textWidth(token, size);
      if (line && width + tokenWidth > maxWidth) {
        lines.push(line.replace(/\s+$/, ""));
        const head = token.trim() === "" ? "" : token;
        line = head;
        width = head ? tokenWidth : 0;
        continue;
      }
      line += token;
      width += tokenWidth;
    }
    lines.push(line.replace(/\s+$/, ""));
    return lines;
  }
  var escapeLiteral = (text3) => text3.replace(/[\\()]/g, (char) => `\\${char}`);
  function hexOf(text3) {
    let hex = "";
    for (let index = 0; index < text3.length; index += 1) hex += text3.charCodeAt(index).toString(16).padStart(4, "0");
    return hex;
  }
  function runsOf(text3) {
    const runs = [];
    for (const char of text3) {
      const code = char.codePointAt(0) ?? 0;
      const font2 = code > 65535 || !usesHelvetica(code) ? "F2" : "F1";
      const safe = code > 65535 ? "?" : char;
      const last = runs[runs.length - 1];
      if (last && last.font === font2) last.text += safe;
      else runs.push({ font: font2, text: safe });
    }
    return runs;
  }
  function drawLine(text3, size, x, y, gray, bold = false) {
    const runs = runsOf(text3);
    if (!runs.length) return "";
    const parts = [];
    if (gray !== void 0) parts.push(`${gray} g`);
    if (bold) parts.push(`2 Tr ${(size * 0.03).toFixed(2)} w`);
    for (const run of runs) {
      parts.push(`/${run.font} ${size} Tf`);
      parts.push(run.font === "F1" ? `(${escapeLiteral(run.text)}) Tj` : `<${hexOf(run.text)}> Tj`);
    }
    if (bold) parts.push("0 Tr");
    return `BT 1 0 0 1 ${x} ${y.toFixed(2)} Tm ${parts.join(" ")} ET`;
  }
  var PageCanvas = class {
    constructor() {
      this.pages = [];
      this.ops = [];
      this.cursor = PAGE_HEIGHT - MARGIN_TOP;
    }
    /** 当前基线（下一行文字写在这里）。 */
    get y() {
      return this.cursor;
    }
    /** 直接跳到某个高度：表格按行排版时用它定位。 */
    moveTo(y) {
      this.cursor = y;
    }
    push(op) {
      if (op) this.ops.push(op);
    }
    /** 下移一行（或一段）。 */
    advance(height) {
      this.cursor -= height;
    }
    /** 这一段放不下就换页；返回是否换了页。 */
    ensure(height) {
      if (this.cursor - height >= MARGIN_BOTTOM) return false;
      this.pages.push(this.ops.join("\n"));
      this.ops = [];
      this.cursor = PAGE_HEIGHT - MARGIN_TOP;
      return true;
    }
    /** 收尾：补上页脚并交出每一页的内容流。 */
    finish() {
      this.pages.push(this.ops.join("\n"));
      const total = this.pages.length;
      const pages = this.pages.map((content, index) => {
        const footer = drawLine(`\u7B2C ${index + 1} \u9875 / \u5171 ${total} \u9875`, FOOTER_SIZE, MARGIN_X, FOOTER_Y, FOOTER_GRAY);
        return footer ? `${content}
${footer}` : content;
      });
      return { pages, total };
    }
  };
  function assemble(pages) {
    const firstPage = 5;
    const pageId = (index) => firstPage + index * 2;
    const contentId = (index) => firstPage + index * 2 + 1;
    const catalogId = firstPage + pages.length * 2;
    const pagesId = catalogId + 1;
    const objects = [];
    const put = (id, body) => {
      objects[id - 1] = body;
    };
    put(1, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    put(
      2,
      "<< /Type /FontDescriptor /FontName /STSong-Light /Flags 4 /FontBBox [0 -250 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 93 >>"
    );
    put(
      3,
      "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /FontDescriptor 2 0 R /DW 1000 >>"
    );
    put(
      4,
      "<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [3 0 R] >>"
    );
    pages.forEach((content, index) => {
      put(
        pageId(index),
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 1 0 R /F2 4 0 R >> >> /Contents ${contentId(index)} 0 R >>`
      );
      put(contentId(index), `<< /Length ${content.length} >>
stream
${content}
endstream`);
    });
    put(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
    put(
      pagesId,
      `<< /Type /Pages /Kids [${pages.map((_, index) => `${pageId(index)} 0 R`).join(" ")}] /Count ${pages.length} >>`
    );
    let out = "%PDF-1.4\n";
    const offsets = [];
    for (let index = 0; index < objects.length; index += 1) {
      offsets.push(out.length);
      out += `${index + 1} 0 obj
${objects[index]}
endobj
`;
    }
    const startxref = out.length;
    out += `xref
0 ${objects.length + 1}
0000000000 65535 f 
`;
    for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n 
`;
    out += `trailer
<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>
startxref
${startxref}
%%EOF`;
    const bytes = new Uint8Array(out.length);
    for (let index = 0; index < out.length; index += 1) bytes[index] = out.charCodeAt(index) & 255;
    return bytes;
  }
  function buildTextPdf(text3) {
    const canvas = new PageCanvas();
    text3.split("\n").forEach((raw, index) => {
      const title = index === 0 && raw.trim() !== "";
      const size = title ? TITLE_SIZE : BODY_SIZE;
      const wrapped = raw.trim() === "" ? [""] : wrapLine(raw, size, TEXT_WIDTH);
      for (const line of wrapped) {
        canvas.ensure(LINE_HEIGHT);
        if (line) canvas.push(drawLine(line, size, MARGIN_X, canvas.y));
        canvas.advance(LINE_HEIGHT);
      }
      if (title) canvas.advance(TITLE_GAP);
    });
    const { pages, total } = canvas.finish();
    return { blob: new Blob([assemble(pages)], { type: "application/pdf" }), pages: total };
  }

  // src/pages/files.ts
  function fileLabel(label, ext) {
    return `${safeFileName(meetingTitle())}-${label}\uFF08${dateTag()}\uFF09.${ext}`;
  }
  function todoRows() {
    const rows = [["\u4E8B\u9879", "\u5F85\u529E\u4EBA", "\u9884\u671F\u65F6\u95F4", "\u72B6\u6001"]];
    if (!state.todos.length) rows.push(["\u65E0\u5F85\u529E", "-", "-", "-"]);
    for (const item of state.todos) {
      rows.push([item.title || "\u672A\u547D\u540D\u5F85\u529E", nameOf(item.ownerId), item.dueAt || "\u672A\u586B\u5199", item.confirmed ? "\u5DF2\u786E\u8BA4" : "\u5F85\u8DDF\u8FDB"]);
    }
    return rows;
  }
  function todoPreview() {
    const lines = ["## \u5F85\u529E\u4E8B\u9879", "", "| \u4E8B\u9879 | \u5F85\u529E\u4EBA | \u9884\u671F\u65F6\u95F4 | \u72B6\u6001 |", "| --- | --- | --- | --- |"];
    if (!state.todos.length) lines.push("| \u65E0\u5F85\u529E | - | - | - |");
    for (const item of state.todos) {
      lines.push(
        `| ${item.title || "\u672A\u547D\u540D\u5F85\u529E"} | ${nameOf(item.ownerId)} | ${item.dueAt || "\u672A\u586B\u5199"} | ${item.confirmed ? "\u5DF2\u786E\u8BA4" : "\u5F85\u8DDF\u8FDB"} |`
      );
    }
    return lines.join("\n");
  }
  function audioPreview() {
    if (!state.recordings.length) return "\uFF08\u672C\u6B21\u4F1A\u8BAE\u6CA1\u6709\u5F55\u97F3\uFF09";
    return state.recordings.map((recording, index) => `${index + 1}. ${recording.name} \xB7 ${formatTimer(recording.durationMs)} \xB7 ${formatBytes(recording.sizeBytes)}`).join("\n");
  }
  function sandboxedByHost() {
    return host !== null && isHostReady();
  }
  async function deliver(name, blob) {
    if (!sandboxedByHost()) {
      saveBlob(name, blob);
      return;
    }
    try {
      const { url } = await createExportDownload(name, blob.type || "application/octet-stream", blob);
      const opened = await hostCall("\u4E0B\u8F7D", (client2) => client2.openUrl(url));
      if (opened !== null) notify("success", `\u5DF2\u5728\u6D4F\u89C8\u5668\u4E2D\u4E0B\u8F7D\u300A${name}\u300B`);
    } catch (error) {
      notify("error", `\u4E0B\u8F7D\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
    }
  }
  async function deliverRecording(name) {
    const recording = state.recordings[0];
    if (!recording) {
      notify("info", "\u672C\u6B21\u4F1A\u8BAE\u6CA1\u6709\u5F55\u97F3\u6587\u4EF6");
      return;
    }
    if (sandboxedByHost()) {
      try {
        const { url: url2 } = await createRecordingDownload(recording.id, name);
        const opened = await hostCall("\u4E0B\u8F7D", (client2) => client2.openUrl(url2));
        if (opened !== null) notify("success", `\u5DF2\u5728\u6D4F\u89C8\u5668\u4E2D\u4E0B\u8F7D\u300A${name}\u300B`);
      } catch (error) {
        notify("error", `\u4E0B\u8F7D\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      }
      return;
    }
    const url = recording.url ?? await ensureStoredAudioUrl(recording.id);
    if (!url) {
      notify("error", "\u6CA1\u6709\u627E\u5230\u8FD9\u6BB5\u5F55\u97F3\u7684\u97F3\u9891\u6587\u4EF6");
      return;
    }
    try {
      const blob = await fetch(url).then((response) => response.blob());
      saveBlob(name, blob);
      if (state.recordings.length > 1) notify("info", `\u5171 ${state.recordings.length} \u6BB5\u5F55\u97F3\uFF0C\u672C\u6B21\u4E0B\u8F7D\u7B2C 1 \u6BB5`);
    } catch {
      notify("error", "\u5F55\u97F3\u4E0B\u8F7D\u5931\u8D25");
    }
  }
  var blobBytes = async (blob) => new Uint8Array(await blob.arrayBuffer());
  var minutesChars = () => state.summary.length + state.process.length + state.conclusion.length;
  var speakerCount = () => new Set(state.segments.map((segment) => segment.speakerId).filter(Boolean)).size;
  function buildExports() {
    const transcript = transcriptText2();
    const minutes = minutesText();
    const rows = todoRows();
    const transcriptBytes = zipTextBytes(transcript);
    const minutesBlob = buildDocx(minutes.split("\n"));
    const minutesPdf = buildTextPdf(minutes);
    const todosBlob = buildXlsx(rows, "\u5F85\u529E\u6E05\u5355");
    const audioBytes = state.recordings.reduce((sum, item) => sum + item.sizeBytes, 0);
    const chars = minutesChars();
    const transcriptName = fileLabel("\u8F6C\u5199\u5168\u6587", "txt");
    const minutesPdfName = fileLabel("\u4F1A\u8BAE\u7EAA\u8981", "pdf");
    const minutesName = fileLabel("\u4F1A\u8BAE\u7EAA\u8981", "docx");
    const todosName = fileLabel("\u5F85\u529E\u6E05\u5355", "xlsx");
    const audioName = fileLabel("\u539F\u59CB\u5F55\u97F3", "webm");
    const generatedAt = Date.now();
    const recordedAt = state.recordings[0]?.createdAt ?? generatedAt;
    async function packRecordings() {
      const picked = [];
      for (const [index, recording] of state.recordings.entries()) {
        const url = recording.url ?? (recording.archived ? await ensureStoredAudioUrl(recording.id) : null);
        if (!url) continue;
        try {
          const blob = await fetch(url).then((response) => response.blob());
          picked.push({
            name: index === 0 ? audioName : fileLabel(`\u539F\u59CB\u5F55\u97F3 ${index + 1}`, "webm"),
            bytes: await blobBytes(blob),
            date: new Date(recording.createdAt)
          });
        } catch {
        }
      }
      return picked;
    }
    return [
      {
        id: "transcript",
        icon: "fileText",
        name: transcriptName,
        note: `${speakerCount()} \u4F4D\u53D1\u8A00\u4EBA\uFF0C${state.segments.length} \u6BB5\u53D1\u8A00`,
        size: transcriptBytes.length,
        createdAt: generatedAt,
        preview: transcript,
        pack: async () => [{ name: transcriptName, bytes: transcriptBytes, date: new Date(generatedAt) }],
        save: () => deliver(transcriptName, new Blob([transcript], { type: "text/plain;charset=utf-8" }))
      },
      {
        id: "minutes-pdf",
        icon: "filePdf",
        name: minutesPdfName,
        note: `\u4F1A\u8BAE\u7EAA\u8981 PDF \xB7 \u5171 ${minutesPdf.pages} \u9875 \xB7 \u603B\u8BA1 ${chars} \u5B57`,
        size: minutesPdf.blob.size,
        createdAt: generatedAt,
        preview: minutes,
        pack: async () => [{ name: minutesPdfName, bytes: await blobBytes(minutesPdf.blob), date: new Date(generatedAt) }],
        save: () => deliver(minutesPdfName, minutesPdf.blob)
      },
      {
        id: "minutes",
        icon: "fileDoc",
        name: minutesName,
        note: `\u603B\u8BA1 ${chars} \u5B57`,
        size: minutesBlob.size,
        createdAt: generatedAt,
        preview: minutes,
        pack: async () => [{ name: minutesName, bytes: await blobBytes(minutesBlob), date: new Date(generatedAt) }],
        save: () => deliver(minutesName, minutesBlob)
      },
      {
        id: "todos",
        icon: "fileSheet",
        name: todosName,
        note: `${state.todos.length} \u6761\u5F85\u529E`,
        size: todosBlob.size,
        createdAt: generatedAt,
        preview: todoPreview(),
        pack: async () => [{ name: todosName, bytes: await blobBytes(todosBlob), date: new Date(generatedAt) }],
        save: () => deliver(todosName, todosBlob)
      },
      {
        id: "audio",
        icon: "fileAudio",
        name: audioName,
        note: `${state.recordings.length} \u6BB5\u539F\u59CB\u5F55\u97F3`,
        size: audioBytes,
        createdAt: recordedAt,
        preview: audioPreview(),
        pack: packRecordings,
        save: () => deliverRecording(audioName)
      }
    ];
  }
  function mountFilesPage(ctx) {
    const workspace = ctx.workspace;
    const files = buildExports();
    const rail = el2("div", "cm-rail");
    const wrap = el2("div");
    workspace.append(wrap, rail);
    workspace.dataset.rail = "closed";
    onUnmount(() => {
      delete workspace.dataset.rail;
    });
    const main = card();
    main.head.remove();
    wrap.appendChild(main.section);
    const listSection = addSection(main.section, "\u4F1A\u8BAE\u6587\u4EF6");
    listSection.meta.appendChild(el2("span", void 0, `${files.length} \u4E2A\u6587\u4EF6`));
    const selected = new Set(files.map((file) => file.id));
    const rowChecks = /* @__PURE__ */ new Map();
    const table = el2("div", "cm-file-table");
    listSection.body.appendChild(table);
    function headCell(field, text3) {
      const cell = el2("span", void 0, text3);
      cell.dataset.field = field;
      return cell;
    }
    const head = el2("div", "cm-file-head");
    const headCheck = el2("div", "cm-file-check");
    head.appendChild(headCheck);
    head.appendChild(el2("span", "cm-file-head-icon"));
    head.appendChild(headCell("name", "\u6587\u4EF6\u540D"));
    head.appendChild(headCell("size", "\u6587\u4EF6\u5927\u5C0F"));
    head.appendChild(headCell("created", "\u521B\u5EFA\u65F6\u95F4"));
    head.appendChild(headCell("note", "\u6587\u4EF6\u8BF4\u660E"));
    head.appendChild(headCell("actions", "\u64CD\u4F5C"));
    table.appendChild(head);
    const selectAll = track(
      mountCheckbox(headCheck, {
        label: "",
        checked: selected.size === files.length,
        onChange: (checked) => {
          selected.clear();
          if (checked) for (const file of files) selected.add(file.id);
          for (const [id, check] of rowChecks) check.update({ checked: selected.has(id) });
          syncSelection();
        }
      })
    );
    const foot = el2("div", "cm-file-foot");
    const footText = el2("span", "cm-file-foot-text", "");
    const footActions = el2("div", "cm-file-foot-actions");
    foot.append(footText, footActions);
    listSection.body.appendChild(foot);
    const packButton = track(
      mountButton(footActions, {
        label: "\u6253\u5305\u4E0B\u8F7D",
        size: "sm",
        onClick: () => void packSelected()
      })
    );
    function syncSelection() {
      const picked = files.filter((file) => selected.has(file.id));
      footText.textContent = picked.length ? `\u5DF2\u9009\u62E9 ${picked.length} / ${files.length} \u4E2A\u6587\u4EF6 \xB7 \u5408\u8BA1 ${formatBytes(picked.reduce((sum, file) => sum + file.size, 0))}` : `\u672A\u9009\u62E9\u6587\u4EF6 \xB7 \u5171 ${files.length} \u4E2A`;
      selectAll.update({ checked: picked.length === files.length });
      packButton.update({
        label: picked.length ? `\u6253\u5305\u4E0B\u8F7D\uFF08${picked.length}\uFF09` : "\u6253\u5305\u4E0B\u8F7D",
        disabled: picked.length === 0
      });
    }
    async function packSelected() {
      const picked = files.filter((file) => selected.has(file.id));
      if (!picked.length) {
        notify("info", "\u8BF7\u5148\u52FE\u9009\u8981\u6253\u5305\u7684\u6587\u4EF6");
        return;
      }
      try {
        const entries = [];
        const missing = [];
        for (const file of picked) {
          const packed = await file.pack();
          if (packed.length) entries.push(...packed);
          else missing.push(file.name);
        }
        if (!entries.length) {
          notify("error", "\u9009\u4E2D\u7684\u6587\u4EF6\u6CA1\u6709\u53EF\u4E0B\u8F7D\u7684\u5185\u5BB9");
          return;
        }
        if (missing.length) notify("info", `\u6709 ${missing.length} \u4E2A\u6587\u4EF6\u6CA1\u6709\u53EF\u4E0B\u8F7D\u7684\u5185\u5BB9\uFF0C\u5DF2\u8DF3\u8FC7`);
        await deliver(`${safeFileName(meetingTitle())}-\u4F1A\u8BAE\u6587\u4EF6\uFF08${dateTag()}\uFF09.zip`, zipBlob(entries));
      } catch (error) {
        notify("error", `\u6253\u5305\u4E0B\u8F7D\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      }
    }
    const previewCard = railCard("\u6587\u4EF6\u9884\u89C8");
    previewCard.node.hidden = true;
    const previewName = el2("span", "cm-preview-name", "");
    previewCard.head.append(
      previewName,
      iconButton("close", "\u5173\u95ED\u9884\u89C8", () => {
        previewCard.node.hidden = true;
        workspace.dataset.rail = "closed";
      })
    );
    const previewBody = el2("div", "cm-preview");
    previewCard.node.appendChild(previewBody);
    const previewText = track(mountText(previewBody, { text: "" }));
    rail.appendChild(previewCard.node);
    function openPreview(file) {
      previewName.textContent = file.name;
      previewText.update({ text: clampText(file.preview || "\uFF08\u8FD9\u4E2A\u6587\u4EF6\u6CA1\u6709\u53EF\u9884\u89C8\u7684\u5185\u5BB9\uFF09", 2e4) });
      previewCard.node.hidden = false;
      workspace.dataset.rail = "open";
    }
    function exportRow(file) {
      const row = el2("div", "cm-file-row");
      const checkSlot = el2("div", "cm-file-check");
      rowChecks.set(
        file.id,
        track(
          mountCheckbox(checkSlot, {
            label: "",
            checked: selected.has(file.id),
            onChange: (checked) => {
              if (checked) selected.add(file.id);
              else selected.delete(file.id);
              rowChecks.get(file.id)?.update({ checked });
              syncSelection();
            }
          })
        )
      );
      row.appendChild(checkSlot);
      const iconSlot = el2("span", "cm-export-icon");
      iconSlot.appendChild(icon2(file.icon, 16));
      row.appendChild(iconSlot);
      const name = el2("div", "cm-file-name", file.name);
      name.title = file.name;
      row.appendChild(name);
      const size = el2("div", "cm-file-size", formatBytes(file.size));
      row.appendChild(size);
      row.appendChild(el2("div", "cm-file-time", formatStamp(new Date(file.createdAt))));
      const note = el2("div", "cm-file-note", file.note);
      note.title = file.note;
      row.appendChild(note);
      const actions = el2("div", "cm-file-actions");
      track(
        mountButton(actions, {
          label: "\u4E0B\u8F7D",
          variant: "outline",
          size: "xs",
          onClick: () => void file.save()
        })
      );
      track(
        mountButton(actions, {
          label: "\u9884\u89C8",
          variant: "outline",
          size: "xs",
          onClick: () => openPreview(file)
        })
      );
      row.appendChild(actions);
      return {
        node: row,
        setSize: (bytes) => {
          size.textContent = formatBytes(bytes);
        },
        setNote: (text3) => {
          note.textContent = text3;
          note.title = text3;
        }
      };
    }
    const rowNodes = /* @__PURE__ */ new Map();
    for (const file of files) {
      const row = exportRow(file);
      rowNodes.set(file.id, row);
      table.appendChild(row.node);
    }
    syncSelection();
    const picSection = addSection(main.section, "\u6295\u9012\u5230 PIC");
    const picBadgeBox = el2("span");
    picSection.meta.appendChild(picBadgeBox);
    const picBadge = track(mountBadge(picBadgeBox, { label: "\u8BFB\u53D6\u4E2D", tone: "neutral" }));
    const picStrip = strip("neutral", "\u6B63\u5728\u8BFB\u53D6\u6295\u9012\u76EE\u6807\u2026", "sparkles");
    picSection.body.appendChild(picStrip.node);
    const picRows = el2("div", "cm-config");
    picRows.style.marginTop = "12px";
    picSection.body.appendChild(picRows);
    const picValues = {};
    for (const [key, label] of [
      ["inbox", "\u6536\u4EF6\u7BB1"],
      ["mode", "\u6295\u9012\u65B9\u5F0F"],
      ["last", "\u4E0A\u6B21\u6295\u9012"]
    ]) {
      const row = el2("div", "cm-config-row");
      row.appendChild(el2("span", "cm-config-key", label));
      const value = el2("span", "cm-config-val", "\u2014");
      row.appendChild(value);
      picValues[key] = value;
      picRows.appendChild(row);
    }
    function setPicValue(key, text3, empty = false) {
      const node = picValues[key];
      if (!node) return;
      node.textContent = text3;
      node.title = text3;
      if (empty) node.dataset.empty = "true";
      else delete node.dataset.empty;
    }
    const picActions = el2("div", "cm-form-bar");
    picActions.style.marginTop = "12px";
    const picDeliverBox = el2("div");
    picActions.append(
      picDeliverBox,
      el2(
        "div",
        "cm-note",
        "\u6295\u9012\u7ED9 PIC \u7684\u662F\u4E00\u4EFD Markdown\uFF08\u4F1A\u8BAE\u7EAA\u8981 + \u9010\u5B57\u8BB0\u5F55\uFF09\uFF0C\u5185\u5BB9\u4E0E\u4E0A\u9762\u7684\u5BFC\u51FA\u6587\u4EF6\u540C\u6E90\u3002PIC \u6309\u5185\u5BB9\u53BB\u91CD\uFF1A\u53CD\u590D\u6295\u9012\u540C\u4E00\u573A\u4F1A\u8BAE\u4E0D\u4F1A\u591A\u51FA\u8BC1\u636E\u3002"
      )
    );
    picSection.body.appendChild(picActions);
    const picDeliverButton = track(
      mountButton(picDeliverBox, {
        label: "\u6295\u9012\u5230 PIC",
        size: "sm",
        disabled: true,
        onClick: () => void deliverToPicNow()
      })
    );
    let picStatus = null;
    function paintPic() {
      if (!picStatus) return;
      const target = picStatus.resolved;
      picBadge.update({
        label: picStatus.autoDeliver ? "\u81EA\u52A8\u6295\u9012" : "\u4EC5\u624B\u52A8",
        tone: picStatus.autoDeliver ? "success" : "neutral"
      });
      picStrip.set(
        target.ready ? "success" : "warning",
        target.ready ? "\u4F1A\u8BAE\u6574\u7406\u5B8C\u6210\u540E\u81EA\u52A8\u6295\u9012\u4E00\u4EFD\u5230 PIC\uFF1B\u4E5F\u53EF\u4EE5\u5728\u8FD9\u91CC\u518D\u6295\u4E00\u6B21\u3002" : target.reason
      );
      setPicValue("inbox", target.ready ? target.inboxDir : "\u4E0D\u53EF\u7528", !target.ready);
      setPicValue("mode", picStatus.autoDeliver ? "\u6574\u7406\u5B8C\u6210\u540E\u81EA\u52A8\u6295\u9012" : "\u53EA\u5728\u4F60\u70B9\u51FB\u65F6\u6295\u9012");
      const last = picStatus.last;
      if (last && last.meetingId === state.id) {
        setPicValue("last", `${formatStamp(new Date(last.at))} \xB7 ${last.written ? "\u5DF2\u5199\u5165" : "\u5185\u5BB9\u672A\u53D8"} \xB7 ${last.name}`);
      } else {
        setPicValue("last", "\uFF08\u8FD9\u573A\u4F1A\u8BAE\u8FD8\u6CA1\u6295\u9012\u8FC7\uFF09", true);
      }
      picDeliverButton.update({
        loading: false,
        label: last && last.meetingId === state.id ? "\u518D\u6295\u4E00\u6B21" : "\u6295\u9012\u5230 PIC",
        disabled: !target.ready
      });
    }
    async function refreshPic() {
      if (!serviceReady()) {
        picBadge.update({ label: "\u4E0D\u53EF\u7528", tone: "error" });
        picStrip.set("warning", await describeServiceUnavailable());
        setPicValue("inbox", "\u4E0D\u53EF\u7528", true);
        setPicValue("mode", "\u2014", true);
        setPicValue("last", "\u2014", true);
        picDeliverButton.update({ disabled: true });
        return;
      }
      try {
        picStatus = await loadPicStatus();
        paintPic();
      } catch (error) {
        const reason = describeServiceError(error);
        picBadge.update({ label: "\u8BFB\u53D6\u5931\u8D25", tone: "error" });
        picStrip.set("warning", reason);
        picDeliverButton.update({ disabled: true });
      }
    }
    async function deliverToPicNow() {
      const text3 = picConversationText();
      if (!text3.trim()) {
        notify("info", "\u8FD9\u573A\u4F1A\u8BAE\u8FD8\u6CA1\u6709\u53EF\u6295\u9012\u7684\u5185\u5BB9");
        return;
      }
      picDeliverButton.update({ loading: true, label: "\u6295\u9012\u4E2D" });
      try {
        const record = await deliverToPic({
          name: picFileName(),
          meetingId: state.id,
          content: new Blob([text3], { type: "text/markdown;charset=utf-8" })
        });
        notify(
          "success",
          record.written ? `\u5DF2\u6295\u9012\u7ED9 PIC\uFF1A${record.name}` : "PIC \u6536\u4EF6\u7BB1\u91CC\u5DF2\u6709\u540C\u6837\u5185\u5BB9\uFF0C\u672A\u91CD\u590D\u5199\u5165"
        );
        await refreshPic();
      } catch (error) {
        notify("error", `\u6295\u9012\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      } finally {
        picDeliverButton.update({ loading: false });
      }
    }
    void refreshPic();
    let disposed = false;
    onUnmount(() => {
      disposed = true;
    });
    void applyTemplateMinutes();
    async function applyTemplateMinutes() {
      const entry = files.find((file) => file.id === "minutes");
      if (!entry) return;
      let result;
      try {
        result = await renderMinutesDocx(templateValues());
      } catch (error) {
        notify("info", `\u4F1A\u8BAE\u7EAA\u8981\u6A21\u677F\u6CA1\u7528\u4E0A\uFF0C\u5DF2\u6309\u5185\u7F6E\u6392\u7248\u751F\u6210 \xB7 ${describeServiceError(error)}`);
        return;
      }
      if (!result || disposed) return;
      const blob = result.blob;
      entry.size = blob.size;
      entry.pack = async () => [{ name: entry.name, bytes: await blobBytes(blob), date: new Date(entry.createdAt) }];
      entry.save = () => deliver(entry.name, blob);
      rowNodes.get(entry.id)?.setSize(blob.size);
      const pdfEntry = files.find((file) => file.id === "minutes-pdf");
      if (pdfEntry && result.pdf) {
        const pdfBlob = result.pdf;
        const pdfName = pdfEntry.name;
        pdfEntry.size = pdfBlob.size;
        pdfEntry.note = "\u4F1A\u8BAE\u7EAA\u8981 PDF \xB7 \u6309\u6A21\u677F\u6392\u7248\uFF0C\u4E0E docx \u540C\u7248\u5F0F";
        pdfEntry.pack = async () => [{ name: pdfName, bytes: await blobBytes(pdfBlob), date: new Date(pdfEntry.createdAt) }];
        pdfEntry.save = () => deliver(pdfName, pdfBlob);
        rowNodes.get(pdfEntry.id)?.setSize(pdfBlob.size);
        rowNodes.get(pdfEntry.id)?.setNote(pdfEntry.note);
      }
      syncSelection();
    }
  }

  // src/components/confirm.ts
  function confirmAction(options) {
    return new Promise((resolve) => {
      const danger = options.tone === "error";
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        document.removeEventListener("keydown", onKeydown, true);
        backdrop.remove();
        resolve(ok);
      };
      const onKeydown = (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        finish(false);
      };
      const backdrop = el2("div", "cm-modal");
      const card2 = el2("div", "cm-modal-card");
      card2.setAttribute("role", "dialog");
      card2.setAttribute("aria-modal", "true");
      card2.setAttribute("aria-label", options.title);
      const head = el2("div", "cm-modal-head");
      if (danger) head.dataset.tone = "error";
      head.append(icon2(danger ? "alert" : "check", 16), el2("div", "cm-modal-title", options.title));
      card2.appendChild(head);
      if (options.body) card2.appendChild(el2("div", "cm-modal-body", options.body));
      const actions = el2("div", "cm-modal-actions");
      const cancelBox = el2("div");
      const confirmBox = el2("div");
      actions.append(cancelBox, confirmBox);
      card2.appendChild(actions);
      backdrop.appendChild(card2);
      document.body.appendChild(backdrop);
      mountButton(cancelBox, {
        label: "\u53D6\u6D88",
        variant: "outline",
        size: "sm",
        onClick: () => finish(false)
      });
      mountButton(confirmBox, {
        label: options.confirmLabel ?? "\u786E\u8BA4",
        variant: danger ? "destructive" : "default",
        size: "sm",
        onClick: () => finish(true)
      });
      backdrop.addEventListener("click", (event) => {
        if (event.target === backdrop) finish(false);
      });
      document.addEventListener("keydown", onKeydown, true);
      cancelBox.querySelector("button")?.focus();
      onUnmount(() => finish(false));
    });
  }

  // src/services/meeting-library.ts
  var SEGMENT_PAGE = 500;
  async function loadMeetingLibrary(limit = 100) {
    const meetings = await listMeetings(limit);
    return meetings.map(toHistoryEntry);
  }
  async function loadAllSegments(meetingId, total) {
    const collected = [];
    for (let offset = 0; offset < total; offset += SEGMENT_PAGE) {
      const page = await loadSegments(meetingId, offset, SEGMENT_PAGE);
      collected.push(...page.segments);
      if (page.segments.length < SEGMENT_PAGE) break;
    }
    return collected;
  }
  async function removeStoredMeeting(id) {
    await deleteMeeting(id);
  }
  async function persistDerivedDefaults(before) {
    if (state.date === before.meetingDate && state.location === before.location) return;
    try {
      await saveMeeting(state.id, { meetingDate: state.date, location: state.location });
    } catch {
    }
  }
  async function openStoredMeeting(id) {
    const detail = await loadMeeting(id);
    const segments = await loadAllSegments(id, detail.segmentTotal);
    applyMeetingDetail(detail, segments);
    await persistDerivedDefaults(detail.meeting);
    const speakers = await loadMeetingSpeakerList(id).catch(() => []);
    markPipelineSatisfied(
      storedStageCompletion({
        segmentCount: segments.length,
        speakerCount: speakers.length,
        summary: detail.meeting.summary,
        processedAt: detail.meeting.processedAt
      }),
      detail.latestRun?.steps ?? []
    );
    return { title: detail.meeting.title || "\u672A\u547D\u540D\u4F1A\u8BAE" };
  }

  // src/pages/meetings.ts
  var STATUS_TONE2 = {
    \u5DF2\u5B8C\u6210: "success",
    \u5F85\u786E\u8BA4: "warning",
    \u5DF2\u5F52\u6863: "neutral",
    \u5F55\u97F3: "neutral",
    \u786E\u8BA4\u53C2\u4E0E\u4EBA: "warning",
    \u786E\u8BA4\u4F1A\u8BAE\u5185\u5BB9: "warning",
    \u83B7\u53D6\u4F1A\u8BAE\u6587\u4EF6: "info"
  };
  var STATUS_LIST = ["\u5DF2\u5B8C\u6210", "\u5F85\u786E\u8BA4", "\u5DF2\u5F52\u6863"];
  var PROGRESS_LIST = Object.values(HISTORY_STEP_LABELS);
  function mountMeetingsPage(ctx) {
    const workspace = ctx.workspace;
    const wrap = el2("div");
    const rail = el2("div", "cm-rail");
    workspace.append(wrap, rail);
    const main = card();
    wrap.appendChild(main.section);
    headContent(main.headText, "\u4F1A\u8BAE\u8BB0\u5F55", "idle", "\u4F1A\u8BAE\u5217\u8868", "\u9009\u62E9\u4EFB\u610F\u4E00\u573A\u53EF\u8F7D\u5165\u5176\u4F1A\u8BAE\u8D44\u6599\u7EE7\u7EED\u67E5\u770B");
    const listSection = addSection(main.section, "\u5168\u90E8\u4F1A\u8BAE");
    const listCount2 = el2("span", void 0, "\u8BFB\u53D6\u4E2D");
    listSection.meta.appendChild(listCount2);
    const listBox = el2("div");
    listSection.body.appendChild(listBox);
    const actions = el2("div", "cm-form-bar");
    actions.style.marginTop = "16px";
    const homeBox = el2("div");
    actions.append(
      homeBox,
      el2("div", "cm-note", "\u4F1A\u8BAE\u5217\u8868\u6309\u4F1A\u8BAE\u65F6\u95F4\u5012\u5E8F\u6392\u5217\uFF1A\u70B9\u51FB\u4EFB\u610F\u4E00\u573A\u8F7D\u5165\u5176\u8D44\u6599\uFF0C\u70B9\u884C\u672B\u7684\u5220\u9664\u6309\u94AE\u53EF\u5220\u9664\u6574\u573A\u4F1A\u8BAE\u3002")
    );
    main.section.appendChild(actions);
    track(
      mountButton(homeBox, {
        label: "\u8FD4\u56DE\u9996\u9875",
        variant: "outline",
        size: "sm",
        onClick: () => ctx.go("start")
      })
    );
    const overviewCard = railCard("\u4F1A\u8BAE\u6982\u89C8");
    const overviewList = el2("div", "cm-config");
    overviewCard.node.appendChild(overviewList);
    const overviewNote = el2("div", "cm-rail-note", "\u6B63\u5728\u8BFB\u53D6\u672C\u5730\u6570\u636E\u5E93\u2026");
    overviewCard.node.appendChild(overviewNote);
    rail.appendChild(overviewCard.node);
    let meetings = [];
    let listHandle = null;
    onUnmount(() => {
      listHandle?.dispose();
      listHandle = null;
    });
    function paintOverview() {
      overviewList.replaceChildren();
      const rows = [
        ["\u4F1A\u8BAE\u603B\u6570", `${meetings.length} \u573A`],
        ...STATUS_LIST.map(
          (status) => [status, `${meetings.filter((item) => item.status === status).length} \u573A`]
        ),
        [
          "\u8FDB\u884C\u4E2D",
          `${meetings.filter((item) => PROGRESS_LIST.includes(item.status)).length} \u573A`
        ],
        ["\u7D2F\u8BA1\u65F6\u957F", formatTimer(meetings.reduce((sum, item) => sum + item.durationMs, 0))],
        ["\u7D2F\u8BA1\u53C2\u4F1A\u4EBA\u6B21", `${meetings.reduce((sum, item) => sum + item.participantCount, 0)} \u4EBA\u6B21`]
      ];
      for (const [key, value] of rows) {
        const row = el2("div", "cm-config-row");
        row.appendChild(el2("span", "cm-config-key", key));
        row.appendChild(el2("span", "cm-config-val", value));
        overviewList.appendChild(row);
      }
    }
    function paintEmpty(title, body) {
      const emptyBox = el2("div");
      listBox.replaceChildren(emptyBox);
      listHandle?.dispose();
      listHandle = null;
      void mountEmpty(emptyBox, { title, body });
      overviewList.replaceChildren();
    }
    function paintList(list) {
      const items = list.map((meeting) => ({
        id: meeting.id,
        title: meeting.title,
        subtitle: `${meeting.date} \xB7 ${meeting.location} \xB7 ${meeting.participantCount} \u4F4D\u53C2\u4E0E\u4EBA \xB7 ${meeting.todoCount} \u9879\u5F85\u529E`,
        meta: formatTimer(meeting.durationMs),
        badge: { label: meeting.status, tone: STATUS_TONE2[meeting.status] }
      }));
      listBox.replaceChildren();
      listHandle?.dispose();
      listHandle = mountList(listBox, {
        items,
        selectedId: null,
        ariaLabel: "\u6240\u6709\u4F1A\u8BAE",
        emptyText: "\u8FD8\u6CA1\u6709\u4F1A\u8BAE\u8BB0\u5F55",
        onSelect: (id) => void openMeeting(id)
      });
      attachRowActions(list);
    }
    function attachRowActions(list) {
      const rows = Array.from(listBox.querySelectorAll(".oc-sdk-row"));
      if (rows.length !== list.length) return;
      rows.forEach((row, index) => {
        const meeting = list[index];
        const button2 = iconButton(
          "trash",
          `\u5220\u9664\u4F1A\u8BAE\u300A${meeting.title}\u300B`,
          (event) => {
            event.stopPropagation();
            void removeMeeting(meeting);
          },
          "error"
        );
        button2.classList.add("cm-row-action");
        row.appendChild(button2);
      });
    }
    async function removeMeeting(meeting) {
      const confirmed = await confirmAction({
        title: "\u5220\u9664\u4F1A\u8BAE",
        body: `\u300A${meeting.title}\u300B\u7684\u5F55\u97F3\u6587\u4EF6\u3001\u9010\u5B57\u8BB0\u5F55\u3001\u53C2\u4E0E\u4EBA\u4E0E\u5F85\u529E\u90FD\u4F1A\u4E00\u5E76\u5220\u9664\uFF0C\u5220\u9664\u540E\u65E0\u6CD5\u6062\u590D\u3002`,
        confirmLabel: "\u5220\u9664",
        tone: "error"
      });
      if (!confirmed) return;
      try {
        await removeStoredMeeting(meeting.id);
        if (state.id === meeting.id) {
          resetPipeline();
          startNewMeeting();
          ctx.refreshTitle();
          ctx.refreshChrome();
        }
        notify("success", `\u5DF2\u5220\u9664\u300A${meeting.title}\u300B`);
        await load();
      } catch (error) {
        notify("error", `\u5220\u9664\u4F1A\u8BAE\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      }
    }
    async function openMeeting(id) {
      try {
        const meeting = await openStoredMeeting(id);
        ctx.refreshTitle();
        ctx.refreshChrome();
        notify("info", `\u5DF2\u8F7D\u5165\u300A${meeting.title}\u300B`);
        ctx.go(resumeStep());
      } catch (error) {
        notify("error", `\u8F7D\u5165\u4F1A\u8BAE\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      }
    }
    async function load() {
      if (!serviceReady()) {
        const reason = await describeServiceUnavailable();
        listCount2.textContent = "\u4E0D\u53EF\u7528";
        paintEmpty("\u672C\u5730\u6570\u636E\u5E93\u4E0D\u53EF\u7528", "\u8FD8\u6CA1\u6709\u8FDE\u4E0A\u672C\u5730\u670D\u52A1\u3002");
        overviewNote.textContent = reason;
        return;
      }
      try {
        meetings = await loadMeetingLibrary(200);
        listCount2.textContent = `${meetings.length} \u573A`;
        if (!meetings.length) {
          paintEmpty("\u8FD8\u6CA1\u6709\u4F1A\u8BAE\u8BB0\u5F55", "\u5B8C\u6210\u4E00\u6B21\u5F55\u97F3\u540E\uFF0C\u4F1A\u8BAE\u4F1A\u81EA\u52A8\u5199\u5165\u672C\u5730\u6570\u636E\u5E93\u3002");
          overviewNote.textContent = "\u6570\u636E\u6765\u81EA\u672C\u5730 SQLite \u6570\u636E\u5E93\u3002";
          return;
        }
        paintList(meetings);
        paintOverview();
        overviewNote.textContent = `\u6570\u636E\u6765\u81EA\u672C\u5730 SQLite \u6570\u636E\u5E93 \xB7 \u5171 ${meetings.length} \u573A`;
      } catch (error) {
        const reason = describeServiceError(error);
        listCount2.textContent = "\u8BFB\u53D6\u5931\u8D25";
        paintEmpty("\u8BFB\u53D6\u4F1A\u8BAE\u8BB0\u5F55\u5931\u8D25", reason);
        overviewNote.textContent = reason;
      }
    }
    void load();
  }

  // src/components/avatar.ts
  function avatarNode(person, extraClass) {
    const node = el2("div", extraClass ? `cm-av ${extraClass}` : "cm-av", avatarChar(person));
    if (person) node.dataset.c = String(tintOf(person.id));
    return node;
  }

  // src/pages/people.ts
  function mountPeoplePage(ctx) {
    const workspace = ctx.workspace;
    const rail = el2("div", "cm-rail");
    const wrap = el2("div");
    workspace.append(wrap, rail);
    const main = card();
    main.head.remove();
    wrap.appendChild(main.section);
    const speakerSection = el2("div", "cm-section");
    main.section.appendChild(speakerSection);
    const sourceStrip = strip("neutral", "", "sparkles");
    sourceStrip.node.classList.add("cm-hidden");
    const voiceprintStrip = strip("warning", "", "sparkles");
    voiceprintStrip.node.classList.add("cm-hidden");
    const speakerFilters = el2("div", "cm-chiprow");
    const speakerChips = el2("div", "cm-tagrow");
    speakerFilters.append(el2("span", void 0, "AI\u68C0\u6D4B\u5230"), speakerChips);
    const speakerBox = el2("div");
    const actions = el2("div", "cm-form-bar");
    actions.style.marginTop = "12px";
    const addPersonBox = el2("div");
    actions.append(addPersonBox);
    speakerSection.append(sourceStrip.node, voiceprintStrip.node, speakerFilters, speakerBox, actions);
    let speakerFilter = "all";
    let voiceprints = [];
    let voiceprintSignature = "";
    function paintSpeakerFilters() {
      const counts = speakerLevelCounts();
      const items = [
        { id: "all", label: "\u603B\u8BA1\u53D1\u8A00\u4EBA", count: counts.total },
        { id: "matched", label: "\u5DF2\u5339\u914D", count: counts.matched },
        { id: "pending", label: "\u5F85\u786E\u8BA4", count: counts.pending },
        { id: "unknown", label: "\u672A\u8BC6\u522B", count: counts.unknown }
      ];
      if (!items.some((item) => item.id === speakerFilter && item.count > 0)) speakerFilter = "all";
      speakerChips.replaceChildren(
        ...items.map((item) => {
          const chip = el2("button", "cm-tagbtn");
          chip.type = "button";
          chip.dataset.on = String(item.id === speakerFilter);
          chip.disabled = item.count === 0;
          chip.title = item.count === 0 ? `${item.label}\uFF1A\u6682\u65F6\u6CA1\u6709\u4EBA` : `${item.label}\uFF1A${item.count} \u4EBA`;
          chip.append(el2("span", void 0, item.label), el2("span", "cm-tagbtn-count", String(item.count)));
          chip.addEventListener("click", () => {
            speakerFilter = item.id;
            paintSpeakerFilters();
            paintPeople();
          });
          return chip;
        })
      );
    }
    const progressCard = railCard("\u786E\u8BA4\u8FDB\u5EA6");
    const progressValue = el2("div", "cm-progress-value");
    const progressLabel = el2("span", void 0, "\u5DF2\u786E\u8BA4");
    const progressStrong = el2("b", void 0, "0 / 0");
    progressValue.append(progressLabel, progressStrong);
    progressCard.node.appendChild(progressValue);
    const progressBar = bar(0, "success");
    progressBar.node.style.marginTop = "10px";
    progressCard.node.appendChild(progressBar.node);
    const progressNote = el2("div", "cm-rail-note", "");
    progressCard.node.appendChild(progressNote);
    rail.appendChild(progressCard.node);
    const pendingCard = railCard("\u5F85\u786E\u8BA4\u540D\u5355");
    const pendingBody = el2("div");
    pendingBody.style.marginTop = "10px";
    pendingCard.node.appendChild(pendingBody);
    rail.appendChild(pendingCard.node);
    let rowHandles = [];
    const disposeRows = () => {
      for (const handle of rowHandles) handle.dispose();
      rowHandles = [];
    };
    onUnmount(disposeRows);
    onUnmount(flushParticipants);
    onUnmount(subscribeParticipants(paint));
    function pickOptions() {
      const samples = /* @__PURE__ */ new Map();
      for (const entry of voiceprints) {
        const name = entry.name.trim();
        if (name && !isPlaceholderSpeakerName(name)) samples.set(name, (samples.get(name) ?? 0) + entry.samples);
      }
      const options = [...samples.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh")).map(([name, count]) => ({ id: name, label: name, hint: `\u58F0\u7EB9\u5E93 \xB7 ${count} \u4E2A\u6837\u672C` }));
      const taken = new Set(samples.keys());
      for (const person of state.participants) {
        const name = person.name.trim();
        if (!name || taken.has(name) || isPlaceholderSpeakerName(name)) continue;
        taken.add(name);
        options.push({ id: name, label: name, hint: "\u672C\u6B21\u540D\u5355" });
      }
      return options;
    }
    async function applyName(person, speaker, next, was) {
      const name = next.trim();
      person.name = name;
      if (!name || name === was.trim()) {
        syncStatuses();
        return;
      }
      person.confirmed = true;
      try {
        await commitParticipants();
        if (speaker) {
          const target = state.participants.find((entry) => entry.name.trim() === name) ?? person;
          await assignSpeaker(state.id, speaker, { participantId: target.id, displayName: name });
          if (speaker.hasEmbedding) {
            await learnSpeakerVoiceprint(speaker, target.id, name).catch(() => void 0);
            await loadVoiceprints2();
          }
        }
        notify("success", `\u5DF2\u8BB0\u4E3A ${name}`);
        paint();
      } catch (error) {
        notify("error", `\u6539\u540D\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      }
    }
    function setHost(person, isHost) {
      const previous = state.participants.find((other) => other !== person && other.role === "\u4E3B\u6301\u4EBA");
      for (const other of state.participants) {
        if (other === person) other.role = isHost ? "\u4E3B\u6301\u4EBA" : "\u53C2\u4E0E\u8005";
        else if (isHost && other.role === "\u4E3B\u6301\u4EBA") other.role = "\u53C2\u4E0E\u8005";
      }
      paint();
      persistParticipants();
      if (isHost && previous) notify("info", `\u4E3B\u6301\u4EBA\u5DF2\u6539\u4E3A ${person.name.trim() || "\u8BE5\u53C2\u4F1A\u4EBA"}\uFF0C${previous.name} \u5DF2\u53D6\u6D88`);
    }
    function speakerByPerson() {
      const map = /* @__PURE__ */ new Map();
      for (const speaker of state.speakers) {
        const person = speaker.participantId ? state.participants.find((entry) => entry.id === speaker.participantId) : void 0;
        if (!person) continue;
        const current2 = map.get(person);
        if (!current2 || speaker.durationMs > current2.durationMs) map.set(person, speaker);
      }
      return map;
    }
    function syncConfirmed(byPerson) {
      let changed = false;
      for (const person of state.participants) {
        const speaker = byPerson.get(person);
        const next = speaker ? speaker.matchedBy !== "none" || speakerLevel(speaker) !== "unknown" : person.name.trim().length > 0;
        if (person.confirmed !== next) {
          person.confirmed = next;
          changed = true;
        }
      }
      return changed;
    }
    function syncStatuses(byPerson = speakerByPerson()) {
      if (syncConfirmed(byPerson)) persistParticipants();
      ctx.refreshChrome();
    }
    function addPerson() {
      state.participants.push({
        id: uid("p"),
        name: "",
        title: "",
        email: "",
        role: "\u53C2\u4E0E\u8005",
        confirmed: false,
        source: "\u624B\u52A8\u6DFB\u52A0"
      });
      paint();
    }
    function removePerson(person) {
      state.participants = state.participants.filter((entry) => entry !== person);
      paint();
      persistParticipants();
      notify("info", `\u5DF2\u79FB\u9664 ${person.name.trim() || "\u8FD9\u4E00\u884C"}`);
    }
    async function loadVoiceprints2() {
      let library;
      try {
        library = await loadVoiceprintLibrary();
      } catch {
        library = [];
      }
      const signature = library.map((entry) => `${entry.name}:${entry.samples}`).join("\n");
      voiceprints = library;
      if (signature !== voiceprintSignature) {
        voiceprintSignature = signature;
        paintPeople();
      }
    }
    function paintSourceStrip() {
      sourceStrip.node.classList.toggle("cm-hidden", !state.demo);
      if (state.demo) {
        sourceStrip.set(
          "warning",
          "\u5F53\u524D\u662F\u754C\u9762\u6F14\u793A\u6570\u636E\uFF0C\u540D\u5355\u6539\u52A8\u4E0D\u4F1A\u5199\u5165\u672C\u5730\u6570\u636E\u5E93\uFF1B\u8BF7\u5148\u5B8C\u6210\u771F\u5B9E\u5F55\u97F3\u3001\u4E0A\u4F20\u97F3\u9891\uFF0C\u6216\u4ECE\u300C\u4F1A\u8BAE\u5217\u8868\u300D\u6253\u5F00\u4E00\u573A\u5DF2\u6709\u4F1A\u8BAE"
        );
      }
    }
    function describeMissingSpeakers() {
      const config = recordingModelConfig();
      const diarize = config.asr.diarizeEndpoint.trim();
      const embed = config.asr.embedEndpoint.trim();
      const addresses = `\u5F53\u524D\u914D\u7F6E \u2014\u2014 \u8BF4\u8BDD\u4EBA\u5206\u79BB\u63A5\u53E3\uFF1A${diarize || "\u672A\u586B\u5199"}\uFF1B\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3\uFF1A${embed || "\u672A\u586B\u5199"}\u3002`;
      const task = stageTasks("audio").find((item) => item.id === "diarize");
      if (task?.status === "failed") {
        return `\u4E0A\u4E00\u6B21\u5206\u79BB\u5931\u8D25\u4E86\uFF1A${task.result || "\u539F\u56E0\u672A\u8BB0\u5F55"}\u3002${addresses}`;
      }
      if (task?.status === "skipped") {
        return `\u4E0A\u4E00\u6B21\u5206\u79BB\u6CA1\u6709\u6267\u884C\uFF1A${task.result || "\u539F\u56E0\u672A\u8BB0\u5F55"}\u3002${addresses}`;
      }
      if (!config.asr.diarization) {
        return `\u300C\u540E\u53F0\u7BA1\u7406 \u2192 \u5F55\u97F3\u8BBE\u7F6E\u300D\u91CC\u7684\u300C\u533A\u5206\u8BF4\u8BDD\u4EBA\u300D\u8FD8\u5173\u7740\uFF1A\u6253\u5F00\u5B83\u5E76\u586B\u597D\u5206\u79BB\u63A5\u53E3\uFF0C\u518D\u8DD1\u4E00\u6B21 AI \u9884\u5904\u7406\u3002${addresses}`;
      }
      if (!diarize) {
        return `\u8FD8\u6CA1\u6709\u586B\u300C\u8BF4\u8BDD\u4EBA\u5206\u79BB\u63A5\u53E3\u300D\u2014\u2014\u8F6C\u5199\u7531\u5B83\u5B8C\u6210\uFF08\u5F62\u5982 http://host:8080\uFF09\uFF0C\u8BF4\u8BDD\u4EBA\u4E0E\u58F0\u7EB9\u7531\u300C\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3\u300D\u7B97\u3002${addresses}`;
      }
      if (task?.status === "done") {
        return `\u4E0A\u4E00\u6B21\u5206\u79BB\u8DD1\u5B8C\u4E86\uFF0C\u4F46\u6CA1\u6709\u62FF\u5230\u53D1\u8A00\u4EBA\uFF1A${task.result || "\u5206\u79BB\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u8BF4\u8BDD\u4EBA\u5B57\u6BB5"}\u3002\u586B\u4E0A\u300C\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3\u300D\u5373\u53EF\u6539\u7528\u672C\u5730\u58F0\u7EB9\u5207\u5206\u3002${addresses}`;
      }
      return `\u8FD9\u573A\u4F1A\u8BAE\u8FD8\u6CA1\u6709\u8DD1\u8FC7 AI \u9884\u5904\u7406\u91CC\u7684\u300C\u8BF4\u8BDD\u4EBA\u5206\u79BB\u300D\uFF08\u91CD\u65B0\u6253\u5F00\u5386\u53F2\u4F1A\u8BAE\u540E\u4E5F\u9700\u8981\u91CD\u8DD1\uFF09\u3002${addresses}`;
    }
    function paintVoiceprintStrip() {
      const stats = speakerStats();
      const missing = stats.total > 0 && stats.withVoiceprint === 0;
      voiceprintStrip.node.classList.toggle("cm-hidden", !missing);
      if (!missing) return;
      const config = recordingModelConfig();
      const endpoint = config.asr.embedEndpoint.trim();
      if (!endpoint) {
        voiceprintStrip.set(
          "warning",
          "\u8FD9\u6279\u53D1\u8A00\u4EBA\u90FD\u6CA1\u6709\u58F0\u7EB9\uFF1A\u8FD8\u6CA1\u6709\u586B\u300C\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3\u300D\uFF0C\u7528\u7684\u662F\u8BC6\u522B\u670D\u52A1\u81EA\u5E26\u7684\u58F0\u7EB9\uFF08\u670D\u52A1\u7AEF\u9700\u5E26 --diarize-embedder\uFF09\u3002\u586B\u4E0A CAM++ \u670D\u52A1\u7684\u5730\u5740\u540E\u91CD\u65B0\u8DD1\u4E00\u6B21\u300C\u5904\u7406\u58F0\u97F3\u300D\u5373\u53EF\u81EA\u52A8\u8BA4\u4EBA\u3002"
        );
        return;
      }
      voiceprintStrip.set(
        "warning",
        `\u8FD9\u6279\u53D1\u8A00\u4EBA\u90FD\u6CA1\u6709\u58F0\u7EB9\uFF1A\u5411\u91CF\u5316\u670D\u52A1 ${endpoint} \u6CA1\u6709\u7ED9\u51FA\u5411\u91CF\u3002\u786E\u8BA4\u5B83\u5728\u7EBF\uFF08\u6D4F\u89C8\u5668\u6253\u5F00 ${endpoint}/health\uFF09\u3001\u5F55\u97F3\u683C\u5F0F\u80FD\u89E3\u7801\uFF0C\u518D\u5728\u300C\u540E\u53F0\u7BA1\u7406 \u2192 \u58F0\u7EB9\u5E93\u7BA1\u7406\u300D\u91CC\u6838\u5BF9\u63A5\u53E3\u5730\u5740\u3002`
      );
    }
    function paintRail() {
      const total = state.participants.length;
      const done = confirmedCount();
      progressStrong.textContent = `${done} / ${total}`;
      progressBar.set(total ? done / total * 100 : 0);
      progressNote.textContent = done === total && total > 0 ? "\u5168\u90E8\u53C2\u4E0E\u4EBA\u5DF2\u786E\u8BA4\uFF0C\u53EF\u4EE5\u8FDB\u5165\u4E0B\u4E00\u6B65" : `\u8FD8\u6709 ${total - done} \u4F4D\u53C2\u4E0E\u4EBA\u5F85\u786E\u8BA4`;
      pendingBody.replaceChildren();
      const pending = state.participants.filter((person) => !person.confirmed);
      if (!pending.length) {
        pendingBody.appendChild(strip("success", "\u5168\u90E8\u5DF2\u786E\u8BA4", "check").node);
        return;
      }
      const rows = el2("div", "cm-rows");
      for (const person of pending.slice(0, 4)) {
        const item = el2("div", "cm-item");
        const top = el2("div", "cm-item-top");
        top.appendChild(avatarNode(person));
        const text3 = el2("div", "cm-item-main");
        text3.appendChild(el2("div", "cm-item-title", person.name.trim() || "\u672A\u547D\u540D"));
        text3.appendChild(el2("div", "cm-item-sub", `${person.title || "\u672A\u586B\u5199"} \xB7 ${person.source}`));
        top.appendChild(text3);
        item.appendChild(top);
        rows.appendChild(item);
      }
      pendingBody.appendChild(rows);
      if (pending.length > 4) pendingBody.appendChild(el2("div", "cm-rail-note", `\u53E6\u6709 ${pending.length - 4} \u4F4D\u5F85\u786E\u8BA4`));
    }
    function speakerBadge(speaker) {
      const percent = Math.round((speaker.similarity ?? 0) * 100);
      switch (speakerLevel(speaker)) {
        case "matched":
          return { label: `\u5DF2\u5339\u914D ${percent}%`, tone: "success" };
        case "pending":
          return { label: `\u5F85\u786E\u8BA4 ${percent}%`, tone: "warning" };
        default:
          return { label: speaker.hasEmbedding ? `\u672A\u8BC6\u522B ${percent}%` : "\u672A\u8BC6\u522B \xB7 \u65E0\u58F0\u7EB9", tone: "neutral" };
      }
    }
    const speakerSegments = (speaker) => speaker.participantId ? state.segments.filter((segment) => segment.speakerId === speaker.participantId) : [];
    function locateSample(atMs) {
      let elapsed = 0;
      for (const recording of state.recordings) {
        if (atMs < elapsed + recording.durationMs) return { recording, offsetMs: Math.max(0, atMs - elapsed) };
        elapsed += recording.durationMs;
      }
      const last = state.recordings[state.recordings.length - 1];
      if (!last) return null;
      return {
        recording: last,
        offsetMs: Math.max(0, Math.min(last.durationMs, atMs - (elapsed - last.durationMs)))
      };
    }
    function audioRow(speaker) {
      const samples = speakerSegments(speaker);
      if (!samples.length) return null;
      const row = el2("div", "cm-item-audio");
      row.appendChild(el2("span", "cm-audio-label", "\u97F3\u9891"));
      const playButton = el2("button", "cm-iconbtn");
      playButton.type = "button";
      playButton.title = "\u8BD5\u542C\u8FD9\u4E00\u6BB5";
      playButton.appendChild(icon2("play", 15));
      const info = el2("span", "cm-audio-info", "");
      row.append(playButton, info);
      let index = 0;
      let audio = null;
      const switchButton = el2("button", "cm-iconbtn");
      switchButton.type = "button";
      switchButton.title = "\u6362\u4E00\u6BB5\u97F3\u9891";
      switchButton.appendChild(icon2("refresh", 15));
      switchButton.addEventListener("click", () => {
        stop();
        index = (index + 1) % samples.length;
        paintInfo();
      });
      row.appendChild(switchButton);
      function stop() {
        if (audio) {
          audio.pause();
          audio.ontimeupdate = null;
        }
        playButton.replaceChildren(icon2("play", 15));
      }
      function paintInfo() {
        const sample = samples[index];
        if (!sample) return;
        info.textContent = `${formatSegTime(sample.at)} \xB7 \u7B2C ${index + 1} / ${samples.length} \u6BB5`;
        switchButton.classList.toggle("cm-hidden", samples.length < 2);
      }
      playButton.addEventListener("click", () => {
        void (async () => {
          const sample = samples[index];
          if (!sample) return;
          if (audio && !audio.paused) {
            stop();
            return;
          }
          const located = locateSample(sample.at);
          if (!located) {
            notify("info", "\u8FD9\u6BB5\u97F3\u9891\u4E0D\u5728\u672C\u5730\u5F55\u97F3\u91CC");
            return;
          }
          playButton.disabled = true;
          const url = located.recording.url ?? await ensureStoredAudioUrl(located.recording.id);
          playButton.disabled = false;
          if (!url) {
            notify("error", "\u672C\u5730\u670D\u52A1\u91CC\u6CA1\u6709\u627E\u5230\u8FD9\u6BB5\u5F55\u97F3\u7684\u97F3\u9891\u6587\u4EF6");
            return;
          }
          if (!audio) audio = new Audio();
          const seek = () => {
            if (!audio) return;
            try {
              audio.currentTime = located.offsetMs / 1e3;
            } catch {
            }
          };
          if (audio.src !== url) {
            audio.src = url;
            audio.addEventListener("loadedmetadata", seek, { once: true });
          } else {
            seek();
          }
          const stopAt = (located.offsetMs + (sample.durationMs ?? 8e3)) / 1e3;
          audio.ontimeupdate = () => {
            if (audio && audio.currentTime >= stopAt) stop();
          };
          void audio.play();
          playButton.replaceChildren(icon2("pause", 15));
        })();
      });
      paintInfo();
      rowHandles.push({ dispose: stop });
      return row;
    }
    function personRow(person, speaker) {
      const item = el2("div", "cm-item");
      const head = el2("div", "cm-person-head");
      const nameBox = el2("div", "cm-person-name");
      const was = person.name;
      const nameField = mountTextField(nameBox, {
        value: person.name,
        placeholder: person.source === "\u624B\u52A8\u6DFB\u52A0" ? "\u5F55\u5165\u59D3\u540D" : "\u6838\u5BF9\u59D3\u540D",
        onChange: (value) => {
          person.name = value;
        }
      });
      rowHandles.push(nameField);
      const nameInput = nameBox.querySelector("input");
      if (nameInput) {
        nameInput.addEventListener("blur", () => void applyName(person, speaker, nameInput.value, was));
        nameInput.addEventListener("keydown", (event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            nameInput.blur();
          }
        });
      }
      head.appendChild(nameBox);
      const pickBox = el2("div", "cm-person-pick");
      head.appendChild(pickBox);
      const pick3 = track(
        mountSelect(pickBox, {
          value: "",
          options: pickOptions(),
          placeholder: "\u9009\u62E9\u4EBA\u5458",
          searchable: true,
          onChange: (id) => {
            pick3.update({ value: "" });
            void applyName(person, speaker, id, was);
          }
        })
      );
      rowHandles.push(pick3);
      const hostButton = el2("button", "cm-tagbtn", "\u4E3B");
      hostButton.type = "button";
      hostButton.dataset.on = String(person.role === "\u4E3B\u6301\u4EBA");
      hostButton.title = person.role === "\u4E3B\u6301\u4EBA" ? "\u53D6\u6D88\u4E3B\u6301\u4EBA" : "\u8BBE\u4E3A\u4E3B\u6301\u4EBA";
      hostButton.addEventListener("click", () => setHost(person, person.role !== "\u4E3B\u6301\u4EBA"));
      head.appendChild(hostButton);
      if (!speaker) head.appendChild(iconButton("trash", "\u79FB\u9664\u8FD9\u4E00\u884C", () => removePerson(person), "error"));
      const badgeBox = el2("div", "cm-slot cm-person-badge");
      head.appendChild(badgeBox);
      rowHandles.push(
        track(
          mountBadge(badgeBox, speaker ? speakerBadge(speaker) : { label: "\u624B\u52A8\u6DFB\u52A0", tone: "neutral" })
        )
      );
      item.appendChild(head);
      if (speaker) {
        const audio = audioRow(speaker);
        if (audio) item.appendChild(audio);
      }
      return item;
    }
    function paintPeople(byPerson = speakerByPerson()) {
      disposeRows();
      speakerBox.replaceChildren();
      speakerFilters.classList.toggle("cm-hidden", !hasSpeakers());
      const speakerRows = [...byPerson.entries()].map(([person, speaker]) => ({ person, speaker }));
      const shown = speakerFilter === "all" ? speakerRows : speakerRows.filter(({ speaker }) => speakerLevel(speaker) === speakerFilter);
      const manualRows = state.participants.filter((person) => !byPerson.has(person)).map((person) => ({ person, speaker: null }));
      const rows = [...shown, ...manualRows];
      if (!rows.length) {
        if (!hasSpeakers()) {
          if (stageStatus("audio") === "running") {
            speakerBox.appendChild(
              strip("warning", "AI \u6B63\u5728\u5904\u7406\u58F0\u97F3\uFF1A\u8F6C\u5199\u4E0E\u8BF4\u8BDD\u4EBA\u5206\u79BB\u5B8C\u6210\u540E\uFF0C\u540D\u5355\u4F1A\u81EA\u52A8\u51FA\u73B0\u5728\u8FD9\u91CC", "sparkles").node
            );
            return;
          }
          const emptyBox = el2("div");
          speakerBox.appendChild(emptyBox);
          rowHandles.push(
            mountEmpty(emptyBox, {
              title: "\u8FD8\u6CA1\u6709\u8BF4\u8BDD\u4EBA\u5206\u79BB\u7ED3\u679C",
              body: describeMissingSpeakers()
            })
          );
          const jumpBar = el2("div", "cm-form-bar");
          jumpBar.style.justifyContent = "center";
          jumpBar.style.marginTop = "12px";
          emptyBox.appendChild(jumpBar);
          rowHandles.push(
            mountButton(jumpBar, {
              label: "\u53BB\u300C\u5904\u7406\u58F0\u97F3\u300D\u91CD\u65B0\u8DD1\u4E00\u6B21",
              variant: "outline",
              size: "sm",
              onClick: () => ctx.go("audio")
            })
          );
          return;
        }
        speakerBox.appendChild(el2("div", "cm-rail-note", "\u8FD9\u4E00\u6863\u6682\u65F6\u6CA1\u6709\u53D1\u8A00\u4EBA"));
        return;
      }
      const list = el2("div", "cm-rows");
      for (const { person, speaker } of rows) list.appendChild(personRow(person, speaker));
      speakerBox.appendChild(list);
    }
    track(
      mountButton(addPersonBox, {
        label: "\u589E\u52A0\u53C2\u4F1A\u4EBA",
        variant: "outline",
        size: "sm",
        onClick: () => addPerson()
      })
    );
    function paint() {
      repairSpeakerLinks();
      const byPerson = speakerByPerson();
      syncStatuses(byPerson);
      paintSpeakerFilters();
      paintPeople(byPerson);
      paintRail();
      paintSourceStrip();
      paintVoiceprintStrip();
      void loadVoiceprints2();
    }
    paint();
    let audioPhase = stageStatus("audio");
    onUnmount(
      subscribePipeline(() => {
        const phase = stageStatus("audio");
        if (phase === audioPhase) return;
        audioPhase = phase;
        paint();
      })
    );
  }

  // src/pages/record.ts
  function asrBadge(snapshot, live, lagMs) {
    if (!live) return { label: "\u5DF2\u540C\u6B65", tone: "success" };
    if (snapshot.state === "connecting") return { label: "\u8FDE\u63A5\u4E2D", tone: "primary" };
    if (snapshot.state === "error") return { label: "\u5DF2\u65AD\u5F00", tone: "error" };
    if (snapshot.state === "live") {
      return lagMs > 3e3 ? { label: `\u5EF6\u8FDF ${Math.round(lagMs / 1e3)} \u79D2`, tone: "warning" } : { label: "\u5DF2\u540C\u6B65", tone: "success" };
    }
    return { label: "\u6F14\u793A\u8F6C\u5199", tone: "neutral" };
  }
  function mountRecordPage(ctx) {
    const workspace = ctx.workspace;
    const wrap = el2("div");
    const rail = el2("div", "cm-rail");
    workspace.append(wrap, rail);
    const main = card();
    main.head.remove();
    wrap.appendChild(main.section);
    const timelineSection = addSection(main.section, "\u5B9E\u65F6\u4F1A\u8BAE\u8BB0\u5F55");
    const startedMeta = el2("span", "cm-note", "");
    startedMeta.hidden = true;
    const timelineTitle = timelineSection.block.querySelector(".cm-section-title");
    timelineTitle?.after(startedMeta);
    const recordedMeta = el2("span", void 0, "");
    timelineSection.meta.appendChild(recordedMeta);
    const timelineBox = el2("div", "cm-timeline-box");
    const timeline = el2("div", "cm-timeline");
    timelineBox.appendChild(timeline);
    timelineSection.body.appendChild(timelineBox);
    const timelineFoot = el2("div", "cm-timeline-foot");
    timelineSection.body.appendChild(timelineFoot);
    const filesSection = addSection(main.section, "\u5F55\u97F3\u6587\u4EF6");
    const filesMeta = el2("div", "cm-section-meta");
    filesSection.meta.appendChild(filesMeta);
    const filesBody = el2("div");
    filesSection.body.appendChild(filesBody);
    const recCard = railCard("\u5F55\u97F3\u72B6\u6001");
    recCard.node.classList.add("cm-rail-rec");
    const meter = el2("div", "cm-meter", "00:00");
    recCard.node.appendChild(meter);
    recCard.node.appendChild(el2("div", "cm-meter-label", "\u4F1A\u8BAE\u5DF2\u5F55\u97F3\u65F6\u957F"));
    const levelStrip = el2("div", "cm-live-wave");
    levelStrip.dataset.state = "idle";
    const levelBars = [];
    for (let i = 0; i < 28; i += 1) {
      const stub = el2("i");
      levelBars.push(stub);
      levelStrip.appendChild(stub);
    }
    recCard.node.appendChild(levelStrip);
    function drawLevel() {
      const level = meterLevel() / 100;
      const now = performance.now();
      for (let i = 0; i < levelBars.length; i += 1) {
        const envelope = Math.sin(i / (levelBars.length - 1) * Math.PI);
        const noise = 0.55 + 0.45 * Math.abs(Math.sin(now / 260 + i * 0.7));
        levelBars[i].style.height = `${4 + envelope * (6 + level * 34) * noise}px`;
      }
    }
    function resetLevel() {
      for (const bar2 of levelBars) bar2.style.height = "4px";
    }
    let levelFrame = 0;
    function tickLevel() {
      if (recorder.state !== "recording") {
        levelFrame = 0;
        return;
      }
      drawLevel();
      levelFrame = requestAnimationFrame(tickLevel);
    }
    function startLevel() {
      if (!levelFrame) levelFrame = requestAnimationFrame(tickLevel);
    }
    function stopLevel() {
      if (levelFrame) cancelAnimationFrame(levelFrame);
      levelFrame = 0;
      resetLevel();
    }
    const recStrip = strip("success", "\u7B49\u5F85\u5F00\u59CB\u5F55\u97F3", "check");
    recCard.node.appendChild(recStrip.node);
    const recActions = el2("div", "cm-rail-actions");
    const startBox = el2("div");
    const pauseBox = el2("div");
    const stopBox = el2("div");
    recActions.append(startBox, pauseBox, stopBox);
    recCard.node.appendChild(recActions);
    rail.appendChild(recCard.node);
    const startButton = track(
      mountButton(startBox, {
        label: "\u5F00\u59CB\u5F55\u97F3",
        onClick: () => void startRecording()
      })
    );
    const pauseButton = track(
      mountButton(pauseBox, {
        label: "\u6682\u505C",
        variant: "outline",
        onClick: () => pauseRecording()
      })
    );
    const stopButton = track(
      mountButton(stopBox, {
        label: "\u7ED3\u675F\u4F1A\u8BAE",
        onClick: () => {
          void stopRecording().then(() => ctx.go("audio"));
        }
      })
    );
    const withIcon = (box, name) => {
      box.querySelector(".oc-sdk-btn")?.prepend(icon2(name, 15));
    };
    withIcon(startBox, "mic");
    withIcon(pauseBox, "pause");
    withIcon(stopBox, "stop");
    const readOnly = () => recorder.state === "idle" && state.recordings.length > 0;
    const app = workspace.closest(".cm-app");
    let hintAt = 0;
    const blockOtherClicks = (event) => {
      if (recorder.state === "idle") return;
      const target = event.target;
      const control = target?.closest("button, a, input, select, [role='button']");
      if (!control || recActions.contains(control)) return;
      event.preventDefault();
      event.stopPropagation();
      const now = performance.now();
      if (now - hintAt > 1600) {
        hintAt = now;
        notify("info", "\u5F55\u97F3\u8FDB\u884C\u4E2D\uFF0C\u8BF7\u5148\u300C\u6682\u505C\u300D\u6216\u70B9\u51FB\u300C\u7ED3\u675F\u4F1A\u8BAE\u300D");
      }
    };
    document.addEventListener("click", blockOtherClicks, true);
    const progressCard = railCard("\u5B9E\u65F6\u8BC6\u522B\u8FDB\u5EA6");
    const lagBadgeBox = el2("div");
    progressCard.head.appendChild(lagBadgeBox);
    const lagBadge = track(mountBadge(lagBadgeBox, { label: "\u5DF2\u540C\u6B65", tone: "success" }));
    const progressValue = el2("div", "cm-progress-value");
    const recognizedLabel = el2("span", void 0, "\u5DF2\u8BC6\u522B");
    const recognizedValue = el2("b", void 0, "00:00");
    progressValue.append(recognizedLabel, recognizedValue);
    progressCard.node.appendChild(progressValue);
    const recognizedBar = bar(100);
    recognizedBar.node.style.marginTop = "10px";
    progressCard.node.appendChild(recognizedBar.node);
    const progressNote = el2("div", "cm-rail-note", "");
    progressCard.node.appendChild(progressNote);
    const diagRow = (key) => {
      const row = el2("div", "cm-config-row");
      row.appendChild(el2("span", "cm-config-key", key));
      const value = el2("span", "cm-config-val", "\u2014");
      row.appendChild(value);
      diagBox.appendChild(row);
      return value;
    };
    const diagBox = el2("div", "cm-config");
    const diagCapture = diagRow("\u91C7\u96C6\u901F\u7387");
    const diagPush = diagRow("\u63A8\u9001\u901F\u7387");
    const diagFactor = diagRow("\u8BC6\u522B\u5B9E\u65F6\u7387");
    const diagBacklog = diagRow("\u8BC6\u522B\u79EF\u538B");
    const diagNoise = diagRow("\u9759\u97F3\u5E95\u566A");
    progressCard.node.appendChild(diagBox);
    const diagHint = el2("div", "cm-strip cm-hidden");
    diagHint.dataset.tone = "warning";
    diagHint.appendChild(icon2("alert", 13));
    const diagHintText = el2("span");
    diagHint.appendChild(diagHintText);
    progressCard.node.appendChild(diagHint);
    rail.appendChild(progressCard.node);
    const anomalyCard = railCard("\u5F02\u5E38\u63D0\u793A");
    const anomalyBody = el2("div");
    anomalyBody.style.marginTop = "10px";
    anomalyCard.node.appendChild(anomalyBody);
    rail.appendChild(anomalyCard.node);
    const paintAnomalies = () => {
      anomalyBody.replaceChildren();
      if (!state.anomalies.length) {
        anomalyBody.appendChild(strip("neutral", "\u6682\u65E0\u5F02\u5E38\uFF0C\u5F55\u97F3\u4E0E\u8BC6\u522B\u5747\u6B63\u5E38\u3002").node);
        return;
      }
      for (const item of state.anomalies) {
        const alert = el2("div", "cm-alert");
        alert.appendChild(icon2("alert", 14));
        const text3 = el2("div");
        text3.appendChild(el2("div", "cm-alert-title", item.title));
        text3.appendChild(el2("div", "cm-alert-body", item.body));
        alert.appendChild(text3);
        anomalyBody.appendChild(alert);
      }
    };
    paintAnomalies();
    let emptyHandle = null;
    const paintTimeline = () => {
      emptyHandle?.dispose();
      emptyHandle = null;
      timeline.replaceChildren();
      if (!state.segments.length) {
        const emptyBox = el2("div");
        timeline.appendChild(emptyBox);
        emptyHandle = mountEmpty(emptyBox, {
          title: "\u8FD8\u6CA1\u6709\u8BB0\u5F55\u5185\u5BB9",
          body: "\u70B9\u51FB\u53F3\u4FA7\u300C\u5F00\u59CB\u5F55\u97F3\u300D\uFF0C\u4F1A\u8BAE\u5185\u5BB9\u4F1A\u5B9E\u65F6\u8F6C\u5199\u5E76\u8FFD\u52A0\u5230\u8FD9\u91CC\u3002"
        });
      } else {
        state.segments.forEach((segment, index) => {
          const row = el2("div", "cm-seg");
          if (index === state.segments.length - 1) row.dataset.latest = "true";
          const speaker = speakerNameOf(segment.speakerId);
          if (speaker) row.dataset.speaker = "true";
          row.appendChild(el2("div", "cm-seg-time", formatSegTime(segment.at)));
          if (speaker) row.appendChild(el2("div", "cm-seg-speaker", speaker));
          row.appendChild(el2("div", "cm-seg-text", segment.text));
          timeline.appendChild(row);
        });
      }
      recordedMeta.textContent = `\u5DF2\u8BB0\u5F55 ${state.segments.length} \u6BB5`;
    };
    let fileHandles = [];
    const deleteButtons = [];
    const paintFiles = () => {
      for (const handle of fileHandles) handle.dispose();
      fileHandles = [];
      deleteButtons.length = 0;
      filesBody.replaceChildren();
      filesMeta.replaceChildren();
      filesMeta.appendChild(el2("span", void 0, `${state.recordings.length} \u6BB5 \xB7 \u5171 ${formatTimer(totalDuration())}`));
      if (!state.recordings.length) {
        filesMeta.replaceChildren(el2("span", void 0, "\u6682\u65E0\u5F55\u97F3"));
        const emptyBox = el2("div");
        filesBody.appendChild(emptyBox);
        fileHandles.push(
          mountEmpty(emptyBox, { title: "\u8FD8\u6CA1\u6709\u5F55\u97F3\u6587\u4EF6", body: "\u5F00\u59CB\u5F55\u97F3\u540E\u4F1A\u81EA\u52A8\u5206\u6BB5\u4FDD\u5B58\u3002" })
        );
        return;
      }
      const rows = el2("div", "cm-rows");
      filesBody.appendChild(rows);
      for (const recording of state.recordings) {
        const item = el2("div", "cm-item");
        const top = el2("div", "cm-item-top");
        const fetchable = !recording.url && recording.archived === true;
        const playButton = el2("button", "cm-iconbtn");
        playButton.type = "button";
        playButton.title = recording.url ? "\u8BD5\u542C" : fetchable ? "\u8BD5\u542C\uFF08\u4ECE\u672C\u5730\u670D\u52A1\u8BFB\u53D6\u97F3\u9891\uFF09" : "\u8FD9\u6BB5\u5F55\u97F3\u6CA1\u6709\u97F3\u9891\u6587\u4EF6";
        playButton.disabled = !recording.url && !fetchable;
        playButton.appendChild(icon2("play", 15));
        if (recording.url || fetchable) {
          let audio = null;
          playButton.addEventListener("click", () => {
            void (async () => {
              if (!audio) {
                playButton.disabled = true;
                playButton.title = "\u6B63\u5728\u8BFB\u53D6\u97F3\u9891\u2026";
                const url = recording.url ?? await ensureStoredAudioUrl(recording.id);
                playButton.disabled = false;
                playButton.title = "\u8BD5\u542C";
                if (!url) {
                  notify("error", "\u672C\u5730\u670D\u52A1\u91CC\u6CA1\u6709\u627E\u5230\u8FD9\u6BB5\u5F55\u97F3\u7684\u97F3\u9891\u6587\u4EF6");
                  return;
                }
                recording.url = url;
                audio = new Audio(url);
              }
              if (audio.paused) {
                void audio.play();
                playButton.replaceChildren(icon2("pause", 15));
                audio.addEventListener("ended", () => playButton.replaceChildren(icon2("play", 15)), { once: true });
              } else {
                audio.pause();
                playButton.replaceChildren(icon2("play", 15));
              }
            })();
          });
        }
        top.appendChild(playButton);
        const mainText = el2("div", "cm-item-main");
        mainText.appendChild(el2("div", "cm-item-title", recording.name));
        mainText.appendChild(
          el2(
            "div",
            "cm-item-sub",
            `${formatTimer(recording.durationMs)} \xB7 ${formatBytes(recording.sizeBytes)} \xB7 ${new Date(
              recording.createdAt
            ).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`
          )
        );
        top.appendChild(mainText);
        const badgeBox = el2("div", "cm-slot");
        top.appendChild(badgeBox);
        fileHandles.push(mountBadge(badgeBox, { label: "\u5DF2\u8F6C\u5199", tone: "success" }));
        item.appendChild(top);
        const meta = el2("div", "cm-item-meta");
        const removeButton = iconButton(
          "trash",
          "\u5220\u9664\u5F55\u97F3",
          () => {
            state.recordings = state.recordings.filter((entry) => entry.id !== recording.id);
            paintFiles();
            paintRecorder();
          },
          "error"
        );
        deleteButtons.push(removeButton);
        meta.appendChild(removeButton);
        meta.appendChild(el2("div", "cm-note", "\u8F6C\u5199\u6587\u672C\u5DF2\u540C\u6B65\u5230\u4F1A\u8BAE\u8BB0\u5F55"));
        item.appendChild(meta);
        rows.appendChild(item);
      }
    };
    function paintDiagnostics(snapshot, lagMs) {
      const set = (node, text3, empty = false) => {
        node.textContent = text3;
        node.dataset.empty = String(empty);
      };
      const host2 = recorder.host;
      if (recorder.state === "idle") {
        for (const node of [diagCapture, diagPush, diagFactor, diagBacklog, diagNoise]) set(node, "\u2014", true);
        diagHint.classList.add("cm-hidden");
        return;
      }
      const capturedMs = host2?.capturedMs || elapsedMs();
      const pushRate = capturedMs > 0 ? snapshot.pushedMs / capturedMs : 0;
      if (host2) {
        const audioRate = capturedMs > 0 ? host2.audioBytes / PCM_BYTES_PER_MS / capturedMs : 0;
        const kbPerSecond = host2.audioBytes / 1024 / Math.max(0.1, capturedMs / 1e3);
        set(diagCapture, `${audioRate.toFixed(2)}\xD7 \u5B9E\u65F6 \xB7 ${kbPerSecond.toFixed(1)} KB/s\uFF08\u672C\u5730\u670D\u52A1\u91C7\u96C6\uFF09`);
      } else {
        set(diagCapture, `${pushRate.toFixed(2)}\xD7 \u5B9E\u65F6 \xB7 \u6D4F\u89C8\u5668\u9EA6\u514B\u98CE\u76F4\u91C7`);
      }
      set(
        diagPush,
        `${pushRate.toFixed(2)}\xD7 \u5B9E\u65F6 \xB7 ${snapshot.framesPerSecond} \u5E27/\u79D2${host2 ? `\uFF08\u539F\u59CB PCM ${snapshot.chunksPerSecond} \u5757/\u79D2\uFF09` : ""}`
      );
      set(
        diagFactor,
        snapshot.realtimeFactor > 0 ? `${snapshot.realtimeFactor.toFixed(2)}\xD7 \u97F3\u9891` : "\u2014",
        snapshot.realtimeFactor <= 0
      );
      set(
        diagBacklog,
        `${(lagMs / 1e3).toFixed(1)} \u79D2${snapshot.pendingTurns ? ` \xB7 ${snapshot.pendingTurns} \u8F6E\u5F85\u8FD4\u56DE` : ""}`
      );
      const silenceShare = snapshot.sourceMs > 0 ? snapshot.silenceMs / snapshot.sourceMs * 100 : 0;
      set(
        diagNoise,
        host2 ? `${Math.round(host2.noiseFloor)}% \xB7 \u5DF2\u8DF3\u8FC7\u9759\u97F3 ${silenceShare.toFixed(0)}%\uFF08\u4E0D\u8FDB\u8BC6\u522B\u670D\u52A1\uFF09` : "\u6D4F\u89C8\u5668\u5DF2\u964D\u566A\uFF08\u65E0\u9700\u95E8\u9650\uFF09",
        !host2
      );
      const skipped = snapshot.skippedMs;
      const behind = snapshot.state === "live" && (snapshot.pendingTurns >= 2 || lagMs > 1e4);
      diagHint.classList.toggle("cm-hidden", !(skipped > 0 || behind));
      if (skipped > 0) {
        diagHintText.textContent = `\u8BC6\u522B\u670D\u52A1\u8DDF\u4E0D\u4E0A\u5B9E\u65F6\u97F3\u9891\uFF0C\u5DF2\u8DF3\u8FC7 ${(skipped / 1e3).toFixed(
          1
        )} \u79D2\u8BDD\u97F3\u7684\u5B9E\u65F6\u8F6C\u5199\uFF0C\u907F\u514D\u5EF6\u8FDF\u8D8A\u79EF\u8D8A\u5927\u3002\u5F55\u97F3\u6587\u4EF6\u5B8C\u6574\u4FDD\u7559\u4E86\u5168\u90E8\u97F3\u9891\uFF0C\u8FDB\u5165\u7B2C\u4E8C\u6B65\u300C\u786E\u8BA4\u53C2\u4E0E\u4EBA\u300D\u4F1A\u81EA\u52A8\u8865\u505A\u6574\u6BB5\u8F6C\u5199\u2014\u2014\u4E5F\u53EF\u4EE5\u5148\u6362\u66F4\u5C0F\u7684\u6A21\u578B\u6216\u5F00\u542F GPU \u518D\u91CD\u5F55\u3002`;
      } else if (behind) {
        diagHintText.textContent = `\u8BC6\u522B\u670D\u52A1\u5904\u7406\u4E0D\u8FC7\u6765\uFF1A\u5DF2\u79EF\u538B ${(lagMs / 1e3).toFixed(
          1
        )} \u79D2\uFF08${snapshot.pendingTurns} \u8F6E\u5F85\u8FD4\u56DE\uFF09\u3002\u97F3\u9891\u6309\u5B9E\u65F6\u901F\u7387\u9001\u5165\u3001\u9759\u97F3\u4E5F\u5DF2\u7ECF\u4E0D\u9001\u4E86\uFF0C\u74F6\u9888\u5728\u8BC6\u522B\u670D\u52A1\u672C\u8EAB\u2014\u2014\u79EF\u538B\u8D85\u8FC7 12 \u79D2\u5C31\u4F1A\u5F00\u59CB\u8DF3\u8FC7\u8BDD\u97F3\u4EE5\u63A7\u5236\u5EF6\u8FDF\uFF0C\u6362\u66F4\u5C0F\u7684\u6A21\u578B\u6216\u5F00\u542F GPU \u540E\u4F1A\u660E\u663E\u597D\u8F6C\u3002`;
      }
    }
    function paintRecorder() {
      const live = recorder.state !== "idle";
      const total = live ? recorder.baseMs + elapsedMs() : totalDuration();
      const startedAt = recorder.startedAt;
      startedMeta.textContent = startedAt ? `\u5F55\u97F3\u5F00\u59CB\u65F6\u95F4 ${formatStamp(new Date(startedAt))}` : "";
      startedMeta.hidden = !startedAt;
      const snapshot = asrSnapshot();
      const sentMs = Math.min(snapshot.pushedMs, elapsedMs());
      const recognized = live ? recorder.baseMs + Math.min(snapshot.finalizedMs, elapsedMs()) : total;
      const lag = live ? Math.max(0, sentMs - snapshot.finalizedMs) : 0;
      paintDiagnostics(snapshot, lag);
      meter.textContent = formatTimer(total);
      meter.dataset.state = recorder.state === "idle" ? "idle" : "live";
      levelStrip.dataset.state = recorder.state === "recording" ? "live" : "idle";
      if (app) app.dataset.recording = live ? "true" : "false";
      if (recorder.state === "recording") {
        const source2 = recorder.micSource === "host" ? `\u672C\u5730\u670D\u52A1\u91C7\u96C6\uFF08${recorder.captureLabel}\uFF09\xB7 ` : "";
        recStrip.set(
          recorder.demo ? "warning" : "busy",
          recorder.demo ? "\u6B63\u5728\u5F55\u97F3 \xB7 \u5F53\u524D\u4E3A\u6F14\u793A\u6587\u672C" : `\u6B63\u5728\u5F55\u97F3 \xB7 ${source2}\u5B9E\u65F6\u8F6C\u5199\u4E2D`
        );
        startBox.hidden = true;
        pauseBox.hidden = false;
        pauseButton.update({ disabled: false, label: "\u6682\u505C" });
        stopButton.update({ disabled: false, label: "\u7ED3\u675F\u4F1A\u8BAE" });
      } else if (recorder.state === "paused") {
        recStrip.set("warning", "\u5F55\u97F3\u5DF2\u6682\u505C \xB7 \u8F6C\u5199\u5DF2\u6682\u505C");
        startBox.hidden = true;
        pauseBox.hidden = false;
        pauseButton.update({ disabled: false, label: "\u7EE7\u7EED\u5F55\u97F3" });
        stopButton.update({ disabled: false, label: "\u7ED3\u675F\u4F1A\u8BAE" });
      } else {
        const recorded = state.recordings.length > 0;
        recStrip.set(
          recorded ? "success" : "neutral",
          recorded ? `\u5F55\u97F3\u5DF2\u5B8C\u6210 \xB7 \u5171 ${state.recordings.length} \u6BB5 \xB7 \u9010\u5B57\u8BB0\u5F55 ${state.segments.length} \u6BB5` : "\u5C1A\u672A\u5F00\u59CB\u5F55\u97F3"
        );
        startBox.hidden = false;
        pauseBox.hidden = true;
        startButton.update({ disabled: readOnly(), label: "\u5F00\u59CB\u5F55\u97F3" });
        const startNode = startBox.querySelector(".oc-sdk-btn");
        if (startNode) {
          startNode.title = readOnly() ? "\u672C\u6B21\u4F1A\u8BAE\u5F55\u97F3\u5DF2\u5B8C\u6210\uFF0C\u5982\u9700\u91CD\u65B0\u5F55\u5236\u8BF7\u4ECE\u9996\u9875\u5F00\u59CB\u65B0\u4F1A\u8BAE" : "";
        }
        stopButton.update({ disabled: true, label: "\u7ED3\u675F\u4F1A\u8BAE" });
      }
      for (const button2 of deleteButtons) button2.disabled = readOnly();
      lagBadge.update(asrBadge(snapshot, live, lag));
      recognizedValue.textContent = formatTimer(recognized);
      recognizedBar.set(total ? recognized / total * 100 : 0);
      progressNote.textContent = live ? snapshot.state === "off" ? `${snapshot.detail || "\u672A\u63A5\u5165\u8BC6\u522B\u670D\u52A1"}\uFF0C\u5F53\u524D\u8BB0\u5F55\u5185\u5BB9\u4E3A\u6F14\u793A\u6587\u672C` : snapshot.state === "error" ? `${snapshot.detail}\uFF0C\u5DF2\u56DE\u843D\u5230\u6F14\u793A\u6587\u672C` : `${snapshot.detail} \xB7 \u5DF2\u9001\u5165 ${formatTimer(recorder.baseMs + sentMs)}` : state.recordings.length ? `\u5408\u8BA1 ${formatTimer(totalDuration())}\uFF0C\u5168\u90E8\u5F55\u97F3\u5DF2\u5B8C\u6210\u8F6C\u5199` : "\u5F00\u59CB\u5F55\u97F3\u540E\u8FD9\u91CC\u4F1A\u663E\u793A\u8BC6\u522B\u8FDB\u5EA6";
      timelineFoot.replaceChildren();
      if (recorder.state === "recording") {
        timelineFoot.dataset.tone = "live";
        timelineFoot.appendChild(icon2("sparkles", 14));
        const dots = el2("span", "cm-typing");
        dots.append(el2("i"), el2("i"), el2("i"));
        timelineFoot.appendChild(el2("span", void 0, "\u6B63\u5728\u76D1\u542C\u5E76\u8BC6\u522B\uFF0C\u65B0\u5185\u5BB9\u5C06\u6301\u7EED\u8FFD\u52A0"));
        timelineFoot.appendChild(dots);
      } else {
        timelineFoot.dataset.tone = "idle";
        timelineFoot.appendChild(icon2("sparkles", 14));
        timelineFoot.appendChild(
          el2(
            "span",
            void 0,
            state.recordings.length ? "\u5F55\u97F3\u5DF2\u7ED3\u675F\uFF0C\u9010\u5B57\u8BB0\u5F55\u53EF\u56DE\u5230\u672C\u9875\u968F\u65F6\u67E5\u770B\uFF0C\u540E\u7EED\u5185\u5BB9\u5728\u300C\u786E\u8BA4\u53C2\u4E0E\u4EBA\u300D\u7EE7\u7EED" : "\u5F00\u59CB\u5F55\u97F3\u540E\u81EA\u52A8\u751F\u6210\u8F6C\u5199"
          )
        );
      }
    }
    const unsubscribe = subscribeRecorder(() => {
      paintRecorder();
      paintAnomalies();
      if (recorder.state === "recording") startLevel();
      else stopLevel();
    });
    const segmentsHandler = () => {
      const follow = timelineBox.scrollTop + timelineBox.clientHeight >= timelineBox.scrollHeight - 80;
      paintTimeline();
      if (follow) timelineBox.scrollTop = timelineBox.scrollHeight;
      paintRecorder();
    };
    const unsubscribeSegments = subscribeSegments(segmentsHandler);
    onUnmount(() => {
      document.removeEventListener("click", blockOtherClicks, true);
      if (app) app.dataset.recording = "false";
      stopLevel();
      unsubscribe();
      unsubscribeSegments();
      emptyHandle?.dispose();
      for (const handle of fileHandles) handle.dispose();
      fileHandles = [];
    });
    paintTimeline();
    paintFiles();
    paintRecorder();
    timelineBox.scrollTop = timelineBox.scrollHeight;
    if (recorder.state === "recording") startLevel();
  }

  // src/pages/settings.ts
  function mountSettingsPage(ctx) {
    const TAB_ORDER = ["record", "minutes", "template", "voiceprint", "service"];
    const nav = el2("div", "cm-subnav");
    const navTabs = el2("div", "cm-subnav-tabs");
    const navMeta = el2("div", "cm-subnav-meta");
    nav.append(el2("span", "cm-subnav-title", "\u540E\u53F0\u7BA1\u7406"), navTabs, navMeta);
    const wrap = el2("div");
    const rail = el2("div", "cm-rail");
    ctx.workspace.append(nav, wrap, rail);
    let draft = cloneModelConfig(recordingModelConfig());
    let dirty2 = false;
    const tabCard = (kicker, title, sub, storage) => {
      const panel = card();
      const pill = headContent(panel.headText, kicker, "idle", title, sub);
      pill.appendChild(icon2("sparkles", 13));
      pill.appendChild(el2("span", void 0, storage));
      panel.head.appendChild(pill);
      wrap.appendChild(panel.section);
      return panel.section;
    };
    const recordCard = tabCard(
      "\u6A21\u578B\u914D\u7F6E",
      "\u5F55\u97F3\u8BBE\u7F6E",
      "\u8BED\u97F3\u8F6C\u6587\u5B57\u7684\u6A21\u578B\u6765\u6E90\uFF08\u9ED8\u8BA4\u8DDF\u968F OpenChamber \u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165\uFF09\u3001\u6A21\u5F0F\u4E0E\u9A71\u52A8\u3001\u5F55\u97F3\u8BBE\u5907\u3002\u4FDD\u5B58\u540E\u7ACB\u5373\u751F\u6548\u3002",
      "\u5BBF\u4E3B\u6269\u5C55\u5B58\u50A8"
    );
    const minutesCard = tabCard(
      "\u672C\u5730\u670D\u52A1",
      "\u7EAA\u8981\u6574\u7406\u8BBE\u7F6E",
      "\u7EAA\u8981\u6A21\u578B\u7684\u6765\u6E90\uFF08OpenChamber \u670D\u52A1\u5546 / \u5185\u7F6E\u6A21\u578B / \u81EA\u5B9A\u4E49\u7AEF\u70B9\uFF09\u4E0E\u63D0\u793A\u8BCD\uFF0C\u5B58\u5728\u672C\u5730\u670D\u52A1\u91CC\u3002",
      "service-config.json"
    );
    const templateCard = tabCard(
      "\u4F1A\u8BAE\u7EAA\u8981",
      "\u4F1A\u8BAE\u7EAA\u8981\u6A21\u677F\u7BA1\u7406",
      "\u4E0A\u4F20\u81EA\u5DF1\u7684 .docx \u7EAA\u8981\u6A21\u677F\uFF0C\u7528\u5360\u4F4D\u7B26\u6807\u8BB0\u8981\u586B\u7684\u4F1A\u8BAE\u5185\u5BB9\uFF1B\u5BFC\u51FA\u7684\u7EAA\u8981\u6309\u6A21\u677F\u6392\u7248\u3002",
      "\u672C\u5730\u670D\u52A1\u6570\u636E\u76EE\u5F55"
    );
    const voiceprintCard = tabCard(
      "\u58F0\u7EB9\u8BC6\u522B",
      "\u58F0\u7EB9\u5E93\u7BA1\u7406",
      "\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3\u3001\u4E24\u6863\u76F8\u4F3C\u5EA6\u9608\u503C\uFF0C\u4EE5\u53CA\u8DE8\u4F1A\u8BAE\u590D\u7528\u7684\u58F0\u7EB9\u5E93\u3002",
      "\u5BBF\u4E3B\u5B58\u50A8 + \u672C\u5730\u670D\u52A1"
    );
    const serviceCard = tabCard(
      "\u672C\u5730\u670D\u52A1",
      "\u670D\u52A1\u4E0E\u6570\u636E\u5E93",
      "\u672C\u5730\u670D\u52A1\u7684\u63A5\u5165\u65B9\u5F0F\u3001\u6570\u636E\u5E93\u4E0E\u5F55\u97F3\u6587\u4EF6\u7684\u4F4D\u7F6E\u3002",
      "\u672C\u673A\u6570\u636E\u76EE\u5F55"
    );
    const stateBox = el2("span", "cm-slot");
    navMeta.appendChild(stateBox);
    const stateBadge = track(mountBadge(stateBox, { label: "\u5DF2\u4FDD\u5B58", tone: "neutral" }));
    const asrSection = addSection(recordCard, "\u2460 \u8BED\u97F3\u8F6C\u6587\u5B57\uFF08ASR\uFF09");
    const asrBadgeBox = el2("span");
    asrSection.meta.appendChild(asrBadgeBox);
    const asrBadge2 = track(mountBadge(asrBadgeBox, { label: "\u5F85\u914D\u7F6E", tone: "warning" }));
    const asrGrid = el2("div", "cm-form-grid");
    asrSection.body.appendChild(asrGrid);
    const field = (wide = false) => el2("div", wide ? "cm-field cm-field-wide" : "cm-field");
    const numberInRange = (value, min, max, fallback) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
    };
    const asrSourceBox = field(true);
    const systemBox = field(true);
    const modeBox = field();
    const driverBox = field();
    const endpointBox = field(true);
    const modelNameBox = field();
    const modelPathBox = field(true);
    const languageBox = field();
    const diarizationBox = field();
    const diarizeEndpointBox = field(true);
    const autoMinutesBox = field(true);
    const embedEndpointBox = field(true);
    const voiceprintAcceptBox = field();
    const voiceprintPossibleBox = field();
    asrGrid.append(
      asrSourceBox,
      systemBox,
      modeBox,
      driverBox,
      endpointBox,
      modelNameBox,
      modelPathBox,
      languageBox,
      diarizationBox,
      diarizeEndpointBox,
      autoMinutesBox,
      el2("div", "cm-field cm-field-wide cm-note", "\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3\u4E0E\u4E24\u6863\u76F8\u4F3C\u5EA6\u9608\u503C\u5728\u300C\u58F0\u7EB9\u5E93\u7BA1\u7406\u300D\u9875\u91CC\u914D\u7F6E\u3002")
    );
    const systemStrip = strip("warning", "\u6B63\u5728\u8BFB\u53D6 OpenChamber \u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165\u2026", "sparkles");
    systemBox.appendChild(systemStrip.node);
    const systemGrid = el2("div", "cm-form-grid");
    systemGrid.style.marginTop = "10px";
    const systemModelBox = el2("div", "cm-field");
    const systemActionBox = el2("div", "cm-field");
    const systemPathNote = el2("div", "cm-field cm-field-wide cm-note", "");
    systemGrid.append(systemModelBox, systemActionBox, systemPathNote);
    systemBox.appendChild(systemGrid);
    let systemStt = null;
    let systemLoading = false;
    let systemError = "";
    const systemModelSelect = track(
      mountSelect(systemModelBox, {
        label: "\u7CFB\u7EDF\u8BED\u97F3\u6A21\u578B",
        value: draft.asr.modelName,
        options: [],
        onChange: (id) => {
          if (!id || id === "__none__") return;
          draft.asr.modelName = id;
          systemModelSelect.update({ value: id });
          markDirty();
        }
      })
    );
    const systemRefreshButton = track(
      mountButton(systemActionBox, {
        label: "\u91CD\u65B0\u8BFB\u53D6",
        variant: "outline",
        size: "sm",
        onClick: () => void refreshSystemAsr(true)
      })
    );
    const sourceSelect = track(
      mountSelect(asrSourceBox, {
        label: "\u6A21\u578B\u6765\u6E90",
        value: draft.asr.source,
        options: [...ASR_SOURCES],
        onChange: (id) => {
          draft.asr.source = id;
          sourceSelect.update({ value: draft.asr.source });
          paintStructure();
          markDirty();
          if (draft.asr.source === "system") void refreshSystemAsr(true);
        }
      })
    );
    const modeSelect = track(
      mountSelect(modeBox, {
        label: "\u8F6C\u5199\u6A21\u5F0F",
        value: draft.asr.mode,
        options: [...ASR_MODES],
        onChange: (id) => {
          draft.asr.mode = id;
          const options = asrDriverOptions(draft.asr.mode);
          if (!options.some((option) => option.id === draft.asr.driver)) {
            draft.asr.driver = options[0]?.id ?? draft.asr.driver;
          }
          modeSelect.update({ value: draft.asr.mode });
          driverSelect.update({ options: [...options], value: draft.asr.driver });
          paintStructure();
          markDirty();
        }
      })
    );
    const driverSelect = track(
      mountSelect(driverBox, {
        label: "\u8F6C\u5199\u9A71\u52A8",
        value: draft.asr.driver,
        options: [...asrDriverOptions(draft.asr.mode)],
        onChange: (id) => {
          draft.asr.driver = id;
          driverSelect.update({ value: draft.asr.driver });
          paintStructure();
          markDirty();
        }
      })
    );
    const endpointField = track(
      mountTextField(endpointBox, {
        label: "\u6A21\u578B\u5730\u5740",
        value: draft.asr.endpoint,
        placeholder: "\u5982 ws://192.168.71.71:8082/v1/realtime",
        mono: true,
        onChange: (value) => {
          draft.asr.endpoint = value;
          markDirty();
        }
      })
    );
    const modelNameField = track(
      mountTextField(modelNameBox, {
        label: "\u6A21\u578B\u540D\u79F0",
        value: draft.asr.modelName,
        placeholder: "\u5982 confucius4-r2t2",
        onChange: (value) => {
          draft.asr.modelName = value;
          markDirty();
        }
      })
    );
    const modelPathField = track(
      mountTextField(modelPathBox, {
        label: "\u6A21\u578B\u6587\u4EF6\u8DEF\u5F84",
        value: draft.asr.modelPath,
        placeholder: "\u672C\u5730\u9A71\u52A8\u7684\u6A21\u578B\u6587\u4EF6\u6216\u76EE\u5F55\uFF0C\u5982 D:\\models\\ggml-large-v3.bin",
        mono: true,
        onChange: (value) => {
          draft.asr.modelPath = value;
          markDirty();
        }
      })
    );
    const languageSelect = track(
      mountSelect(languageBox, {
        label: "\u8F6C\u5199\u8BED\u8A00",
        value: draft.asr.language,
        options: [...ASR_LANGUAGES],
        onChange: (id) => {
          draft.asr.language = id;
          languageSelect.update({ value: draft.asr.language });
          markDirty();
        }
      })
    );
    const diarizationSwitch = track(
      mountSwitch(diarizationBox, {
        label: "\u533A\u5206\u8BF4\u8BDD\u4EBA",
        description: "\u5F00\u542F\u540E\u6309\u58F0\u7EB9\u5207\u5206\u8BF4\u8BDD\u4EBA\u3001\u9010\u8F6E\u8F6C\u5199\uFF0C\u5E76\u7528\u58F0\u7EB9\u5E93\u81EA\u52A8\u8BA4\u4EBA",
        checked: draft.asr.diarization,
        onChange: (checked) => {
          draft.asr.diarization = checked;
          diarizationSwitch.update({ checked: draft.asr.diarization });
          paintStructure();
          markDirty();
        }
      })
    );
    const diarizeEndpointField = track(
      mountTextField(diarizeEndpointBox, {
        label: "\u8BF4\u8BDD\u4EBA\u5206\u79BB\u63A5\u53E3",
        value: draft.asr.diarizeEndpoint,
        placeholder: "\u5982 http://192.168.71.71:8080\uFF08\u8F6C\u5199\u63A5\u53E3\uFF09",
        mono: true,
        helper: "\u586B\u670D\u52A1\u5730\u5740\u5373\u53EF\uFF0C\u8F6C\u5199\u8DEF\u5F84\u4F1A\u81EA\u52A8\u8865\u6210 /v1/audio/transcriptions\uFF1B\u8BF4\u8BDD\u4EBA\u7531\u300C\u58F0\u7EB9\u5E93\u7BA1\u7406\u300D\u91CC\u7684\u300C\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3\u300D\u6309\u58F0\u7EB9\u5207\u5206",
        onChange: (value) => {
          draft.asr.diarizeEndpoint = value;
          markDirty();
        }
      })
    );
    const vpSection = addSection(voiceprintCard, "\u2460 \u58F0\u7EB9\u8BC6\u522B\u670D\u52A1\u4E0E\u9608\u503C");
    const vpBadgeBox = el2("span");
    vpSection.meta.appendChild(vpBadgeBox);
    const vpBadge = track(mountBadge(vpBadgeBox, { label: "\u5F85\u914D\u7F6E", tone: "warning" }));
    const vpOffStrip = strip(
      "warning",
      "\u300C\u533A\u5206\u8BF4\u8BDD\u4EBA\u300D\u8FD8\u5173\u7740\uFF1A\u5728\u300C\u5F55\u97F3\u8BBE\u7F6E\u300D\u91CC\u6253\u5F00\u5B83\uFF0C\u5411\u91CF\u5316\u63A5\u53E3\u4E0E\u4E24\u6863\u9608\u503C\u624D\u4F1A\u88AB\u7528\u6765\u5207\u5206\u8BF4\u8BDD\u4EBA\u3001\u81EA\u52A8\u8BA4\u4EBA\u3002",
      "sparkles"
    );
    vpSection.body.appendChild(vpOffStrip.node);
    const vpGrid = el2("div", "cm-form-grid");
    vpGrid.style.marginTop = "12px";
    vpSection.body.appendChild(vpGrid);
    vpGrid.append(embedEndpointBox, voiceprintAcceptBox, voiceprintPossibleBox);
    const embedEndpointField = track(
      mountTextField(embedEndpointBox, {
        label: "\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3",
        value: draft.asr.embedEndpoint,
        placeholder: "\u5982 http://192.168.71.81:8090\uFF08FunASR CAM++ \u670D\u52A1\uFF09",
        mono: true,
        helper: "\u670D\u52A1\u4FA7\u6309\u5B83\u7684\u5411\u91CF\u5207\u5206\u8BF4\u8BDD\u4EBA\u3001\u5E76\u7ED9\u6BCF\u4F4D\u53D1\u8A00\u4EBA\u7B97\u58F0\u7EB9\uFF1B\u7559\u7A7A\u5219\u7528\u8BC6\u522B\u670D\u52A1\u81EA\u5E26\u7684\u58F0\u7EB9\u4E0E\u6807\u7B7E",
        onChange: (value) => {
          draft.asr.embedEndpoint = value;
          markDirty();
        }
      })
    );
    const voiceprintAcceptField = track(
      mountTextField(voiceprintAcceptBox, {
        label: "\u58F0\u7EB9\u89C4\u8303\u503C\uFF080 - 1\uFF09",
        value: String(draft.asr.voiceprintAccept),
        placeholder: "0.5",
        helper: "\u76F8\u4F3C\u5EA6\u8FBE\u5230\u5B83\u5373\u5224\u5B9A\u300C\u5DF2\u5339\u914D\u300D\uFF0C\u4E5F\u662F\u5207\u5206\u8BF4\u8BDD\u4EBA\u7684\u95E8\u9650\uFF08\u6309 CAM++ \u6807\u5B9A\uFF0C\u6362\u6A21\u578B\u9700\u91CD\u65B0\u91CF\uFF09",
        onChange: (value) => {
          draft.asr.voiceprintAccept = numberInRange(value, 0, 1, DEFAULT_MODEL_CONFIG.asr.voiceprintAccept);
          markDirty();
        }
      })
    );
    const voiceprintPossibleField = track(
      mountTextField(voiceprintPossibleBox, {
        label: "\u58F0\u7EB9\u53EF\u80FD\u503C\uFF080 - 1\uFF09",
        value: String(draft.asr.voiceprintPossible),
        placeholder: "0.25",
        helper: "\u8D85\u8FC7\u5B83\u4F46\u4E0D\u5230\u89C4\u8303\u503C\u7B97\u300C\u5F85\u786E\u8BA4\u300D\uFF08\u9ED8\u8BA4\u6309\u6700\u50CF\u7684\u4EBA\u8BA4\u4E0B\uFF0C\u540C\u4E00\u573A\u4F1A\u8BAE\u53EA\u8BA4\u6700\u50CF\u7684\u4E00\u7C07\uFF09\uFF0C\u4F4E\u4E8E\u5B83\u7B97\u300C\u672A\u8BC6\u522B\u300D\uFF08\u8981\u4EBA\u5DE5\u70B9\u540D\uFF09",
        onChange: (value) => {
          draft.asr.voiceprintPossible = numberInRange(value, 0, 1, DEFAULT_MODEL_CONFIG.asr.voiceprintPossible);
          markDirty();
        }
      })
    );
    const vpActions = el2("div", "cm-form-bar");
    vpActions.style.marginTop = "12px";
    const vpSaveBox = el2("div");
    vpActions.append(
      vpSaveBox,
      el2(
        "div",
        "cm-note",
        "\u63A5\u53E3\u4E0E\u9608\u503C\u5B58\u5728\u5BBF\u4E3B\u7684\u6269\u5C55\u5B58\u50A8\u91CC\uFF1B\u4FDD\u5B58\u540E\u91CD\u65B0\u8DD1\u4E00\u6B21\u300C\u5904\u7406\u58F0\u97F3\u300D\uFF0C\u6216\u5728\u300C\u786E\u8BA4\u53C2\u4E0E\u4EBA\u300D\u91CC\u70B9\u300C\u7528\u58F0\u7EB9\u5E93\u91CD\u65B0\u8BA4\u4E00\u904D\u300D\u5373\u53EF\u751F\u6548\u3002"
      )
    );
    vpSection.body.appendChild(vpActions);
    const vpSaveButton = track(
      mountButton(vpSaveBox, {
        label: "\u4FDD\u5B58\u58F0\u7EB9\u8BBE\u7F6E",
        size: "sm",
        disabled: true,
        onClick: () => void save("\u58F0\u7EB9\u8BBE\u7F6E")
      })
    );
    const autoMinutesSwitch = track(
      mountSwitch(autoMinutesBox, {
        label: "\u81EA\u52A8\u751F\u6210\u7EAA\u8981",
        description: "\u5F55\u97F3\u7ED3\u675F\u540E\u81EA\u52A8\u7528\u300C\u7EAA\u8981\u6574\u7406\u8BBE\u7F6E\u300D\u91CC\u7684\u6A21\u578B\u6574\u7406\u8981\u70B9\u4E0E\u5F85\u529E",
        checked: draft.llm.autoMinutes,
        onChange: (checked) => {
          draft.llm.autoMinutes = checked;
          autoMinutesSwitch.update({ checked: draft.llm.autoMinutes });
          markDirty();
        }
      })
    );
    const llmSection = addSection(minutesCard, "\u2460 \u7EAA\u8981\u6A21\u578B\u6765\u6E90\u4E0E\u63D0\u793A\u8BCD");
    const llmBadgeBox = el2("span");
    llmSection.meta.appendChild(llmBadgeBox);
    const llmBadge = track(mountBadge(llmBadgeBox, { label: "\u8BFB\u53D6\u4E2D", tone: "neutral" }));
    const llmStateBox = el2("div");
    llmSection.body.appendChild(llmStateBox);
    const llmStrip = strip("neutral", "\u6B63\u5728\u8BFB\u53D6\u672C\u5730\u670D\u52A1\u91CC\u7684\u7EAA\u8981\u6A21\u578B\u914D\u7F6E\u2026", "sparkles");
    llmStateBox.appendChild(llmStrip.node);
    let llmDraft = minutesLlm();
    let llmDirty = false;
    const llmGrid = el2("div", "cm-form-grid");
    llmGrid.style.marginTop = "12px";
    llmSection.body.appendChild(llmGrid);
    const sourceBox = field(true);
    const providerBox = field(true);
    const llmBaseBox = field(true);
    const llmModelBox = field();
    const temperatureBox = field();
    const tokensBox = field();
    const timeoutBox = field();
    const llmKeyBox = field(true);
    llmGrid.append(sourceBox, providerBox, llmBaseBox, llmModelBox, temperatureBox, tokensBox, timeoutBox, llmKeyBox);
    let llmProviders = [];
    const LLM_SOURCE_OPTIONS = [
      { id: "openchamber", label: "OpenChamber \u670D\u52A1\u5546\uFF08\u63A8\u8350\uFF09" },
      { id: "host", label: "OpenChamber \u5185\u7F6E\u6A21\u578B" },
      { id: "custom", label: "\u81EA\u5B9A\u4E49 OpenAI \u517C\u5BB9\u7AEF\u70B9" }
    ];
    const llmSourceSelect = track(
      mountSelect(sourceBox, {
        label: "\u6A21\u578B\u6765\u6E90",
        value: llmDraft.source,
        options: LLM_SOURCE_OPTIONS,
        onChange: (id) => {
          llmDraft.source = id;
          llmSourceSelect.update({ value: llmDraft.source });
          refreshLlmVisibility();
          markLlmDirty();
        }
      })
    );
    const llmProviderNote = el2("div", "cm-note", "");
    const llmHostNote = el2("div", "cm-note", "\u5185\u7F6E\u6A21\u578B\u7531 OpenChamber \u5BBF\u4E3B\u63D0\u4F9B\uFF1A\u7528\u5B83\u7684 Small Model \u751F\u6210\uFF0C\u65E0\u9700\u5BC6\u94A5\u3002\u8BF7\u5728 OpenChamber \u8BBE\u7F6E\u91CC\u786E\u8BA4\u5DF2\u914D\u7F6E Small Model\u3002");
    const llmProviderSelect = track(
      mountSelect(providerBox, {
        label: "OpenChamber \u670D\u52A1\u5546",
        value: llmDraft.providerId,
        options: [],
        onChange: (id) => {
          llmDraft.providerId = id;
          llmProviderSelect.update({ value: id });
          adoptProviderModel(id);
          markLlmDirty();
        }
      })
    );
    providerBox.appendChild(llmProviderNote);
    sourceBox.appendChild(llmHostNote);
    const llmBaseField = track(
      mountTextField(llmBaseBox, {
        label: "\u63A5\u53E3\u5730\u5740",
        value: llmDraft.baseUrl,
        placeholder: "\u5982 http://192.168.71.70:11434/v1",
        mono: true,
        helper: "OpenAI \u517C\u5BB9\u7AEF\u70B9\uFF1A\u586B\u5230 /v1 \u5373\u53EF\uFF0C\u8D34\u6210 /v1/models \u6216 /v1/chat/completions \u4E5F\u4F1A\u81EA\u52A8\u7EA0\u6B63",
        onChange: (value) => {
          llmDraft.baseUrl = value;
          markLlmDirty();
        }
      })
    );
    const llmModelField = track(
      mountTextField(llmModelBox, {
        label: "\u6A21\u578B\u540D\u79F0",
        value: llmDraft.model,
        placeholder: "\u5982 frob/qwen3.5-instruct:9b",
        mono: true,
        helper: "\u70B9\u300C\u68C0\u6D4B\u6A21\u578B\u300D\u53EF\u5217\u51FA\u6240\u9009\u670D\u52A1\u5546 / \u7AEF\u70B9\u7684\u53EF\u7528\u6A21\u578B\uFF0C\u9009\u4E2D\u7684 id \u4F1A\u5199\u56DE\u8FD9\u91CC",
        onChange: (value) => {
          llmDraft.model = value;
          markLlmDirty();
        }
      })
    );
    const temperatureField = track(
      mountTextField(temperatureBox, {
        label: "\u6E29\u5EA6\uFF080 - 2\uFF09",
        value: String(llmDraft.temperature),
        placeholder: "0.2",
        onChange: (value) => {
          llmDraft.temperature = numberInRange(value, 0, 2, DEFAULT_LLM_SETTINGS.temperature);
          markLlmDirty();
        }
      })
    );
    const tokensField = track(
      mountTextField(tokensBox, {
        label: "\u6700\u5927\u8F93\u51FA Token",
        value: String(llmDraft.maxOutputTokens),
        placeholder: "2000",
        onChange: (value) => {
          llmDraft.maxOutputTokens = Math.round(numberInRange(value, 1, 32e3, DEFAULT_LLM_SETTINGS.maxOutputTokens));
          markLlmDirty();
        }
      })
    );
    const timeoutField = track(
      mountTextField(timeoutBox, {
        label: "\u8D85\u65F6\uFF08\u6BEB\u79D2\uFF09",
        value: String(llmDraft.timeoutMs),
        placeholder: "120000",
        onChange: (value) => {
          llmDraft.timeoutMs = Math.round(numberInRange(value, 1e3, 6e5, DEFAULT_LLM_SETTINGS.timeoutMs));
          markLlmDirty();
        }
      })
    );
    const llmKeyField = track(
      mountTextField(llmKeyBox, {
        label: "\u5BC6\u94A5\uFF08\u53EF\u7559\u7A7A\uFF09",
        value: llmDraft.apiKey,
        placeholder: "\u672C\u673A Ollama \u65E0\u9700\u586B\u5199",
        password: true,
        onChange: (value) => {
          llmDraft.apiKey = value;
          markLlmDirty();
        }
      })
    );
    const llmPickRow = el2("div", "cm-form-grid");
    llmPickRow.classList.add("cm-hidden");
    llmPickRow.style.marginTop = "12px";
    const llmPickBox = field(true);
    llmPickRow.appendChild(llmPickBox);
    llmSection.body.appendChild(llmPickRow);
    const llmPickSelect = track(
      mountSelect(llmPickBox, {
        label: "\u68C0\u6D4B\u5230\u7684\u6A21\u578B",
        value: llmDraft.model,
        options: [],
        onChange: (id) => {
          llmDraft.model = id;
          llmModelField.update({ value: id });
          markLlmDirty();
        }
      })
    );
    const llmActions = el2("div", "cm-form-bar");
    llmActions.style.marginTop = "12px";
    const llmProviderDetectBox = el2("div");
    const llmDetectBox = el2("div");
    const llmTestBox = el2("div");
    const llmSaveBox = el2("div");
    const llmResetBox = el2("div");
    llmActions.append(
      llmProviderDetectBox,
      llmDetectBox,
      llmTestBox,
      llmSaveBox,
      llmResetBox,
      el2(
        "div",
        "cm-note",
        "\u7EAA\u8981\u6A21\u578B\u7531\u672C\u5730\u670D\u52A1\u76F4\u63A5\u8C03\u7528\uFF1A\u9762\u677F iframe \u8BBF\u95EE\u4E0D\u5230\u672C\u673A\u6A21\u578B\u7AEF\u53E3\uFF0C\u914D\u7F6E\u4E0E\u8C03\u7528\u90FD\u653E\u5728\u540E\u53F0\uFF1B\u9009\u300COpenChamber \u5185\u7F6E\u6A21\u578B\u300D\u65F6\u6539\u7531\u9762\u677F\u8BF7\u6C42\u5BBF\u4E3B\u3002"
      )
    );
    llmSection.body.appendChild(llmActions);
    const llmProviderDetectButton = track(
      mountButton(llmProviderDetectBox, {
        label: "\u68C0\u6D4B\u670D\u52A1\u5546",
        variant: "outline",
        size: "sm",
        onClick: () => void reloadProviders()
      })
    );
    const llmDetectButton = track(
      mountButton(llmDetectBox, {
        label: "\u68C0\u6D4B\u6A21\u578B",
        variant: "outline",
        size: "sm",
        onClick: () => void detectModels()
      })
    );
    const llmTestButton = track(
      mountButton(llmTestBox, {
        label: "\u8FDE\u901A\u6027\u68C0\u6D4B",
        variant: "outline",
        size: "sm",
        onClick: () => void testConnection()
      })
    );
    const llmSaveButton = track(
      mountButton(llmSaveBox, {
        label: "\u4FDD\u5B58\u6A21\u578B\u914D\u7F6E",
        size: "sm",
        disabled: true,
        onClick: () => void saveLlm()
      })
    );
    const llmResetButton = track(
      mountButton(llmResetBox, {
        label: "\u6062\u590D\u9ED8\u8BA4\u6765\u6E90",
        variant: "ghost",
        size: "sm",
        onClick: () => {
          llmDraft = { ...DEFAULT_LLM_SETTINGS };
          applyLlmDraft();
          markLlmDirty();
          notify("info", "\u5DF2\u6062\u590D\u9ED8\u8BA4\u7684\u300COpenChamber \u670D\u52A1\u5546\u300D\u6765\u6E90\uFF0C\u70B9\u51FB\u300C\u4FDD\u5B58\u6A21\u578B\u914D\u7F6E\u300D\u540E\u751F\u6548");
        }
      })
    );
    const promptNote = el2(
      "div",
      "cm-note",
      "\u63D0\u793A\u8BCD\u5B58\u5728\u672C\u5730\u670D\u52A1\u91CC\uFF0C\u4FDD\u5B58\u540E\u4E0B\u6B21\u6574\u7406\u7EAA\u8981\u5373\u751F\u6548\u3002\u7528\u6237\u63D0\u793A\u8BCD\u91CC\u7684\u5360\u4F4D\u7B26\u4F1A\u66FF\u6362\u6210\u672C\u6B21\u4F1A\u8BAE\u7684\u771F\u5B9E\u5185\u5BB9\uFF1A{{context}} \u4F1A\u8BAE\u65F6\u95F4\u5730\u70B9\u4E0E\u53C2\u4F1A\u4EBA\u3001{{transcript}} \u9010\u5B57\u8F6C\u5199\u3001{{speakerRule}} \u53D1\u8A00\u4EBA\u5360\u4F4D\u540D\u89C4\u5219\u3001{{ownerRule}} \u5F85\u529E\u4EBA\u8303\u56F4\u3001{{title}} / {{date}} / {{location}} / {{participants}}\u3002"
    );
    promptNote.style.marginTop = "18px";
    llmSection.body.appendChild(promptNote);
    let promptsDraft = minutesPrompts();
    let promptsDirty = false;
    const promptFields = [];
    for (const kind of PROMPT_KINDS) {
      const group = el2("div", "cm-form-grid");
      group.style.marginTop = "12px";
      llmSection.body.appendChild(group);
      const systemBox2 = field(true);
      const userBox = field(true);
      group.append(systemBox2, userBox);
      const system = track(
        mountTextField(systemBox2, {
          label: `\u7CFB\u7EDF\u63D0\u793A\u8BCD \xB7 ${PROMPT_KIND_LABELS[kind]}`,
          value: promptsDraft[kind].system,
          multiline: true,
          rows: 3,
          helper: "\u6A21\u578B\u626E\u6F14\u7684\u89D2\u8272\u4E0E\u8F93\u51FA\u7EA6\u675F\uFF0C\u8D8A\u7B80\u77ED\u8D8A\u7A33\u5B9A",
          onChange: (value) => {
            promptsDraft[kind].system = value;
            markPromptsDirty();
          }
        })
      );
      const user = track(
        mountTextField(userBox, {
          label: `\u7528\u6237\u63D0\u793A\u8BCD \xB7 ${PROMPT_KIND_LABELS[kind]}`,
          value: promptsDraft[kind].user,
          multiline: true,
          rows: 14,
          helper: "\u652F\u6301 {{transcript}} \u7B49\u5360\u4F4D\u7B26\uFF0C\u52A1\u5FC5\u4FDD\u7559\u300C\u53EA\u8F93\u51FA JSON\u300D\u7684\u8981\u6C42",
          onChange: (value) => {
            promptsDraft[kind].user = value;
            markPromptsDirty();
          }
        })
      );
      promptFields.push({ kind, system, user });
    }
    const promptActions = el2("div", "cm-form-bar");
    promptActions.style.marginTop = "12px";
    const promptSaveBox = el2("div");
    const promptResetBox = el2("div");
    const promptNoteText = el2("div", "cm-note", "");
    promptActions.append(promptSaveBox, promptResetBox, promptNoteText);
    llmSection.body.appendChild(promptActions);
    const promptSaveButton = track(
      mountButton(promptSaveBox, {
        label: "\u4FDD\u5B58\u63D0\u793A\u8BCD",
        size: "sm",
        disabled: true,
        onClick: () => void savePrompts()
      })
    );
    const promptResetButton = track(
      mountButton(promptResetBox, {
        label: "\u6062\u590D\u9ED8\u8BA4\u63D0\u793A\u8BCD",
        variant: "outline",
        size: "sm",
        onClick: () => {
          promptsDraft = clonePrompts2(DEFAULT_PROMPTS);
          applyPromptsDraft();
          markPromptsDirty();
          notify("info", "\u5DF2\u586B\u5165\u9ED8\u8BA4\u63D0\u793A\u8BCD\uFF0C\u70B9\u51FB\u300C\u4FDD\u5B58\u63D0\u793A\u8BCD\u300D\u540E\u751F\u6548");
        }
      })
    );
    function clonePrompts2(source2) {
      return {
        participants: { ...source2.participants },
        minutes: { ...source2.minutes },
        process: { ...source2.process },
        todos: { ...source2.todos }
      };
    }
    function markLlmDirty() {
      llmDirty = true;
      paintLlmState();
    }
    function markPromptsDirty() {
      promptsDirty = true;
      paintLlmState();
    }
    function applyLlmDraft() {
      llmSourceSelect.update({ value: llmDraft.source });
      llmProviderSelect.update({ value: llmDraft.providerId });
      llmBaseField.update({ value: llmDraft.baseUrl });
      llmModelField.update({ value: llmDraft.model });
      temperatureField.update({ value: String(llmDraft.temperature) });
      tokensField.update({ value: String(llmDraft.maxOutputTokens) });
      timeoutField.update({ value: String(llmDraft.timeoutMs) });
      llmKeyField.update({ value: llmDraft.apiKey });
      refreshLlmVisibility();
      paintProviderNote();
    }
    function refreshLlmVisibility() {
      const source2 = llmDraft.source;
      providerBox.classList.toggle("cm-hidden", source2 !== "openchamber");
      const custom = source2 === "custom";
      llmBaseBox.classList.toggle("cm-hidden", !custom);
      llmKeyBox.classList.toggle("cm-hidden", !custom);
      const host2 = source2 === "host";
      llmModelBox.classList.toggle("cm-hidden", host2);
      temperatureBox.classList.toggle("cm-hidden", host2);
      timeoutBox.classList.toggle("cm-hidden", host2);
      llmProviderNote.classList.toggle("cm-hidden", source2 !== "openchamber");
      llmHostNote.classList.toggle("cm-hidden", !host2);
      llmDetectButton.update({ disabled: host2 });
      if (host2) llmPickRow.classList.add("cm-hidden");
    }
    function adoptProviderModel(id) {
      const provider = llmProviders.find((item) => item.id === id);
      if (!provider) return;
      if (provider.models.length && !provider.models.includes(llmDraft.model)) {
        llmDraft.model = provider.models[0];
        llmModelField.update({ value: llmDraft.model });
      }
      paintPickOptions(provider.models);
    }
    function paintPickOptions(models) {
      if (!models.length) {
        llmPickRow.classList.add("cm-hidden");
        return;
      }
      llmPickRow.classList.remove("cm-hidden");
      llmPickSelect.update({ options: models.map((id) => ({ id, label: id })), value: llmDraft.model || models[0] });
    }
    function paintProviderNote() {
      const provider = llmProviders.find((item) => item.id === llmDraft.providerId);
      if (!provider) {
        llmProviderNote.textContent = "\u670D\u52A1\u5546\u6765\u81EA OpenChamber \u7684\u300C\u8BBE\u7F6E \u2192 \u670D\u52A1\u5546\u300D\uFF0C\u5BC6\u94A5\u7531 OpenChamber \u4FDD\u7BA1\uFF0C\u9762\u677F\u4E0D\u8BFB\u53D6\u660E\u6587\u3002";
        return;
      }
      const protocol = provider.protocol === "anthropic" ? " \xB7 Anthropic \u534F\u8BAE" : "";
      const keyText = provider.keyFrom === "env" ? "\u5BC6\u94A5\u6765\u81EA\u73AF\u5883\u53D8\u91CF" : provider.keyFrom === "config" ? "\u5BC6\u94A5\u5199\u5728 OpenCode \u914D\u7F6E\u91CC" : provider.keyFrom === "auth" ? "\u5BC6\u94A5\u6765\u81EA OpenChamber \u767B\u5F55" : "\u8FD8\u6CA1\u6709\u5BC6\u94A5";
      llmProviderNote.textContent = provider.hasKey ? `${provider.name} \xB7 ${provider.baseUrl}${protocol} \xB7 ${keyText}` : `${provider.name} \xB7 ${provider.baseUrl}${protocol} \xB7 \u672A\u8BFB\u53D6\u5230\u5BC6\u94A5\uFF08\u672C\u673A\u6216\u514D\u5BC6\u94A5\u7AEF\u70B9\u53EF\u5FFD\u7565\uFF1B\u9700\u8981\u5BC6\u94A5\u7684\u670D\u52A1\u5546\u8BF7\u5148\u5728 OpenChamber \u91CC\u914D\u7F6E\uFF09`;
    }
    function paintProviderOptions(defaultModel = "") {
      llmProviderSelect.update({
        options: llmProviders.map((provider) => ({ id: provider.id, label: provider.name })),
        value: llmDraft.providerId
      });
      if (!llmProviders.length) {
        llmProviderNote.textContent = "\u6CA1\u6709\u8BFB\u5230\u53EF\u7528\u7684\u670D\u52A1\u5546\uFF1A\u8BF7\u5148\u5728 OpenChamber \u7684\u300C\u8BBE\u7F6E \u2192 \u670D\u52A1\u5546\u300D\u91CC\u6DFB\u52A0\u670D\u52A1\u5546\u4E0E\u5BC6\u94A5\uFF0C\u518D\u70B9\u300C\u68C0\u6D4B\u670D\u52A1\u5546\u300D\u3002";
        return;
      }
      if (llmDraft.source === "openchamber" && !llmDraft.providerId.trim()) {
        const picked = llmProviders[0];
        llmDraft.providerId = picked.id;
        llmProviderSelect.update({ value: picked.id });
        const suffix = defaultModel.startsWith(`${picked.id}/`) ? defaultModel.slice(picked.id.length + 1) : "";
        const adopted = suffix || picked.models[0] || "";
        if (adopted) {
          llmDraft.model = adopted;
          llmModelField.update({ value: adopted });
        }
        paintPickOptions(picked.models);
        llmDirty = true;
      }
      paintProviderNote();
    }
    async function loadProviders(refresh = false) {
      if (!serviceReady()) {
        llmProviders = [];
        llmProviderNote.textContent = "\u672C\u5730\u670D\u52A1\u672A\u5C31\u7EEA\uFF1A\u670D\u52A1\u5546\u6E05\u5355\u6765\u81EA OpenCode \u914D\u7F6E\uFF0C\u9700\u8981\u5148\u63A5\u4E0A\u672C\u5730\u670D\u52A1\u3002";
        return;
      }
      try {
        const list = await loadLlmProviders(refresh);
        llmProviders = list.providers;
        paintProviderOptions(list.defaultModel);
      } catch (error) {
        llmProviders = [];
        llmProviderNote.textContent = `\u8BFB\u53D6 OpenChamber \u670D\u52A1\u5546\u5931\u8D25 \xB7 ${describeServiceError(error)}`;
      }
      paintLlmState();
    }
    async function reloadProviders() {
      llmProviderDetectButton.update({ loading: true, label: "\u68C0\u6D4B\u4E2D" });
      try {
        await loadProviders(true);
        if (llmProviders.length) notify("success", `\u8BFB\u5230 ${llmProviders.length} \u4E2A\u53EF\u7528\u7684 OpenChamber \u670D\u52A1\u5546`);
        else notify("error", "\u6CA1\u6709\u8BFB\u5230\u53EF\u7528\u7684 OpenChamber \u670D\u52A1\u5546\uFF0C\u8BF7\u5148\u5728 OpenChamber \u7684\u300C\u8BBE\u7F6E \u2192 \u670D\u52A1\u5546\u300D\u91CC\u914D\u7F6E");
      } finally {
        llmProviderDetectButton.update({ loading: false, label: "\u68C0\u6D4B\u670D\u52A1\u5546" });
      }
    }
    function applyPromptsDraft() {
      for (const item of promptFields) {
        item.system.update({ value: promptsDraft[item.kind].system });
        item.user.update({ value: promptsDraft[item.kind].user });
      }
    }
    function paintLlmState() {
      const llm2 = llmDraft;
      const draftReady = llm2.source === "host" ? isHostReady() : llm2.source === "openchamber" ? Boolean(llm2.providerId.trim() && llm2.model.trim()) : Boolean(llm2.baseUrl.trim() && llm2.model.trim());
      llmBadge.update({ label: draftReady ? "\u5DF2\u5C31\u7EEA" : "\u5F85\u914D\u7F6E", tone: draftReady ? "success" : "warning" });
      llmSaveButton.update({ disabled: !llmDirty });
      promptSaveButton.update({ disabled: !promptsDirty });
      promptNoteText.textContent = promptsDirty ? "\u63D0\u793A\u8BCD\u6709\u672A\u4FDD\u5B58\u7684\u4FEE\u6539" : "";
      if (llm2.source === "host") {
        llmStrip.set(
          isHostReady() ? "success" : "warning",
          isHostReady() ? "OpenChamber \u5185\u7F6E\u6A21\u578B\uFF1A\u7531\u5BBF\u4E3B\u7528\u5B83\u7684 Small Model \u751F\u6210\uFF0C\u65E0\u9700\u5BC6\u94A5" : "\u672C\u9875\u6CA1\u6709\u8FDE\u63A5 OpenChamber \u5BBF\u4E3B\uFF1A\u5185\u7F6E\u6A21\u578B\u4E0D\u53EF\u7528\uFF0C\u751F\u6210\u65F6\u4F1A\u9000\u56DE\u672C\u5730\u670D\u52A1"
        );
        return;
      }
      if (!serviceReady()) {
        llmStrip.set("warning", "\u672C\u5730\u670D\u52A1\u672A\u5C31\u7EEA\uFF1A\u7EAA\u8981\u6A21\u578B\u914D\u7F6E\u5B58\u5728\u670D\u52A1\u91CC\uFF0C\u8BF7\u5148\u5728\u300C\u670D\u52A1\u4E0E\u6570\u636E\u5E93\u300D\u9875\u628A\u672C\u5730\u670D\u52A1\u63A5\u4E0A\u3002");
        return;
      }
      if (llm2.source === "openchamber") {
        if (!llm2.providerId.trim()) {
          llmStrip.set("warning", "\u8FD8\u6CA1\u6709\u9009\u62E9 OpenChamber \u670D\u52A1\u5546\uFF1A\u751F\u6210\u65F6\u4F1A\u9000\u56DE\u5BBF\u4E3B\u7684\u5185\u7F6E\u6A21\u578B\u3002");
          return;
        }
        if (!llm2.model.trim()) {
          llmStrip.set("warning", `\u670D\u52A1\u5546\u300C${llm2.providerId}\u300D\u8FD8\u6CA1\u6709\u9009\u6A21\u578B\uFF0C\u70B9\u300C\u68C0\u6D4B\u6A21\u578B\u300D\u5217\u4E00\u4E0B\u53EF\u7528\u6A21\u578B\u3002`);
          return;
        }
        llmStrip.set("success", `OpenChamber \u670D\u52A1\u5546 ${llm2.providerId} \xB7 \u6A21\u578B ${llm2.model}`);
        return;
      }
      if (!llm2.baseUrl.trim() || !llm2.model.trim()) {
        llmStrip.set("warning", "\u8FD8\u6CA1\u6709\u914D\u7F6E\u6A21\u578B\u5730\u5740\u4E0E\u540D\u79F0\uFF0CAI \u6574\u7406\u7EAA\u8981\u4F1A\u56E0\u4E3A\u6CA1\u6709\u6A21\u578B\u800C\u8DF3\u8FC7\u3002");
        return;
      }
      llmStrip.set("success", `\u81EA\u5B9A\u4E49\u7AEF\u70B9 ${llm2.model} \xB7 ${llm2.baseUrl}`);
    }
    async function saveLlm() {
      const result = await saveMinutesConfig({ llm: llmDraft });
      if (!result.ok) {
        notify("error", `\u6A21\u578B\u914D\u7F6E\u672A\u4FDD\u5B58 \xB7 ${describeServiceError(result.reason)}`);
        return false;
      }
      llmDraft = minutesLlm();
      llmDirty = false;
      resetProviderCache();
      applyLlmDraft();
      paintLlmState();
      notify("success", "\u7EAA\u8981\u6A21\u578B\u914D\u7F6E\u5DF2\u4FDD\u5B58");
      return true;
    }
    async function detectModels() {
      llmDetectButton.update({ loading: true, label: "\u68C0\u6D4B\u4E2D" });
      try {
        if (llmDraft.source === "openchamber") {
          const providerId = llmDraft.providerId.trim();
          if (!providerId) {
            notify("error", "\u8BF7\u5148\u9009\u62E9\u4E00\u4E2A OpenChamber \u670D\u52A1\u5546");
            return;
          }
          const result2 = await loadLlmModels(providerId);
          if (!result2.models.length) {
            notify("error", "\u8BE5\u670D\u52A1\u5546\u6CA1\u6709\u8FD4\u56DE\u6A21\u578B\u5217\u8868\uFF0C\u8BF7\u5728 OpenChamber \u91CC\u786E\u8BA4\u670D\u52A1\u5546\u914D\u7F6E\uFF0C\u6216\u624B\u52A8\u586B\u5199\u6A21\u578B\u540D\u79F0");
            return;
          }
          paintPickOptions(result2.models);
          notify("success", `\u68C0\u6D4B\u5230 ${result2.models.length} \u4E2A\u6A21\u578B\uFF0C\u53EF\u5728\u4E0B\u62C9\u91CC\u9009\u62E9`);
          return;
        }
        if (llmDirty && !await saveLlm()) return;
        const result = await loadLlmModels();
        if (!result.models.length) {
          notify("error", "\u6A21\u578B\u670D\u52A1\u6CA1\u6709\u8FD4\u56DE\u4EFB\u4F55\u6A21\u578B\uFF0C\u8BF7\u5148\u5728\u6A21\u578B\u670D\u52A1\u91CC\u62C9\u53D6\u6A21\u578B");
          return;
        }
        paintPickOptions(result.models);
        notify("success", `\u68C0\u6D4B\u5230 ${result.models.length} \u4E2A\u6A21\u578B\uFF0C\u53EF\u5728\u4E0B\u62C9\u91CC\u9009\u62E9`);
      } catch (error) {
        notify("error", `\u68C0\u6D4B\u6A21\u578B\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      } finally {
        llmDetectButton.update({ loading: false, label: "\u68C0\u6D4B\u6A21\u578B" });
      }
    }
    async function testConnection() {
      llmTestButton.update({ loading: true, label: "\u68C0\u6D4B\u4E2D" });
      try {
        if (llmDraft.source === "host") {
          notify("success", `OpenChamber \u5185\u7F6E\u6A21\u578B\u53EF\u7528 \xB7 ${await testHostModel()}`);
          return;
        }
        if (llmDirty && !await saveLlm()) return;
        const result = await testLlm();
        notify("success", `${result.label || "\u6A21\u578B"}\u53EF\u7528 \xB7 ${result.model} \xB7 ${result.elapsedMs}ms \xB7 \u56DE\u590D\u300C${result.reply}\u300D`);
      } catch (error) {
        notify("error", `\u8FDE\u901A\u6027\u68C0\u6D4B\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      } finally {
        llmTestButton.update({ loading: false, label: "\u8FDE\u901A\u6027\u68C0\u6D4B" });
      }
    }
    async function testHostModel() {
      if (!host || !isHostReady()) throw new Error("\u672C\u9875\u6CA1\u6709\u8FDE\u63A5 OpenChamber \u5BBF\u4E3B");
      const started = Date.now();
      const result = await host.generate({ prompt: "\u8BF7\u53EA\u56DE\u590D\uFF1AOK", maxOutputTokens: 16 });
      return `\u56DE\u590D\u300C${result.text.slice(0, 40)}\u300D\xB7 ${Date.now() - started}ms`;
    }
    async function savePrompts() {
      const result = await saveMinutesConfig({ prompts: promptsDraft });
      if (!result.ok) {
        notify("error", `\u63D0\u793A\u8BCD\u672A\u4FDD\u5B58 \xB7 ${describeServiceError(result.reason)}`);
        return;
      }
      promptsDraft = minutesPrompts();
      promptsDirty = false;
      applyPromptsDraft();
      paintLlmState();
      notify("success", "\u63D0\u793A\u8BCD\u5DF2\u4FDD\u5B58\uFF0C\u4E0B\u6B21\u6574\u7406\u7EAA\u8981\u65F6\u751F\u6548");
    }
    const vpLibSection = addSection(voiceprintCard, "\u2461 \u58F0\u7EB9\u5E93\uFF08\u672C\u5730\u6570\u636E\u5E93\uFF09");
    const vpLibBadgeBox = el2("span");
    vpLibSection.meta.appendChild(vpLibBadgeBox);
    const vpLibBadge = track(mountBadge(vpLibBadgeBox, { label: "\u8BFB\u53D6\u4E2D", tone: "neutral" }));
    const vpLibStateBox = el2("div");
    vpLibSection.body.appendChild(vpLibStateBox);
    const vpLibStrip = strip("neutral", "\u6B63\u5728\u8BFB\u53D6\u58F0\u7EB9\u5E93\u2026", "sparkles");
    vpLibStateBox.appendChild(vpLibStrip.node);
    const vpLibBody = el2("div", "cm-rows");
    vpLibSection.body.appendChild(vpLibBody);
    const vpLibActions = el2("div", "cm-form-bar");
    vpLibActions.style.marginTop = "12px";
    const vpLibRefreshBox = el2("div");
    vpLibActions.append(
      vpLibRefreshBox,
      el2(
        "div",
        "cm-note",
        "\u58F0\u7EB9\u7531\u300C\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3\u300D\u90A3\u53F0\u6A21\u578B\u7B97\u51FA\uFF1B\u5728\u300C\u786E\u8BA4\u53C2\u4E0E\u4EBA\u300D\u91CC\u628A\u53D1\u8A00\u4EBA\u59D3\u540D\u6539\u5BF9\u5373\u81EA\u52A8\u5F55\u5165\uFF0C\u540C\u4E00\u4E2A\u4EBA\u7684\u591A\u6BB5\u6837\u672C\u4F1A\u52A0\u6743\u5408\u5E76\u3002"
      )
    );
    vpLibSection.body.appendChild(vpLibActions);
    const vpLibRefreshButton = track(
      mountButton(vpLibRefreshBox, {
        label: "\u5237\u65B0",
        variant: "outline",
        size: "sm",
        onClick: () => void refreshVoiceprints()
      })
    );
    let voiceprints = [];
    function formatUpdatedAt(iso) {
      const date = new Date(iso);
      if (!iso || Number.isNaN(date.getTime())) return "";
      return `${date.getMonth() + 1}\u6708${date.getDate()}\u65E5 ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
    }
    async function refreshVoiceprints() {
      vpLibRefreshButton.update({ loading: true, label: "\u8BFB\u53D6\u4E2D" });
      try {
        voiceprints = await loadVoiceprintLibrary();
        paintVoiceprints();
      } catch (error) {
        voiceprints = [];
        vpLibBadge.update({ label: "\u4E0D\u53EF\u7528", tone: "error" });
        vpLibStrip.set("warning", describeServiceError(error));
        vpLibBody.replaceChildren();
      } finally {
        vpLibRefreshButton.update({ loading: false, label: "\u5237\u65B0" });
      }
    }
    function paintVoiceprints() {
      const total = voiceprints.length;
      const samples = voiceprints.reduce((sum, entry) => sum + entry.samples, 0);
      vpLibBadge.update({ label: total ? `\u5DF2\u6536\u5F55 ${total} \u4EFD` : "\u7A7A", tone: total ? "success" : "neutral" });
      vpLibBody.replaceChildren();
      if (!total) {
        vpLibStrip.set(
          "info",
          "\u58F0\u7EB9\u5E93\u8FD8\u662F\u7A7A\u7684\uFF1A\u5728\u300C\u786E\u8BA4\u53C2\u4E0E\u4EBA\u300D\u91CC\u628A\u53D1\u8A00\u4EBA\u7684\u59D3\u540D\u6539\u5BF9\uFF0C\u5C31\u4F1A\u81EA\u52A8\u628A\u8FD9\u4E2A\u4EBA\u7684\u58F0\u7EB9\u5F55\u8FDB\u6765\uFF0C\u4E0B\u6B21\u4F1A\u8BAE\u5373\u53EF\u81EA\u52A8\u8BA4\u4EBA\u3002"
        );
        vpRailCount.textContent = "0 \u4EBA";
        vpRailBody.replaceChildren(el2("div", "cm-rail-note", "\u8FD8\u6CA1\u6709\u4EFB\u4F55\u58F0\u7EB9\u3002"));
        return;
      }
      const models = [...new Set(voiceprints.map((entry) => entry.model).filter(Boolean))];
      vpLibStrip.set(
        "success",
        `\u5171 ${total} \u4EFD\u58F0\u7EB9 \xB7 ${samples} \u4E2A\u6837\u672C${models.length ? ` \xB7 \u6A21\u578B ${models.join(" / ")}` : ""}\uFF1B\u5E93\u91CC\u7684\u4EBA\u4E0B\u6B21\u4F1A\u8BAE\u4F1A\u88AB\u81EA\u52A8\u8BA4\u51FA\u3002`
      );
      for (const entry of voiceprints) vpLibBody.appendChild(voiceprintRow(entry));
      paintVoiceprintRail();
    }
    function voiceprintRow(entry) {
      const name = entry.name.trim() || "\u672A\u547D\u540D";
      const row = el2("div", "cm-vp-row");
      const main = el2("div", "cm-vp-main");
      main.appendChild(el2("div", "cm-vp-name", name));
      const dim = entry.dim ? ` \xB7 ${entry.dim} \u7EF4` : "";
      const updated = formatUpdatedAt(entry.updatedAt);
      main.appendChild(
        el2("div", "cm-vp-sub", `${entry.samples} \u4E2A\u6837\u672C \xB7 ${entry.model || "\u58F0\u7EB9"}${dim}${updated ? ` \xB7 \u66F4\u65B0\u4E8E ${updated}` : ""}`)
      );
      row.append(main, iconButton("trash", `\u5220\u9664\u300C${name}\u300D\u7684\u58F0\u7EB9`, () => void forgetVoiceprint(entry), "error"));
      return row;
    }
    async function forgetVoiceprint(entry) {
      try {
        await removeVoiceprint(entry.id);
        notify("info", `\u5DF2\u5220\u9664\u300C${entry.name.trim() || "\u672A\u547D\u540D"}\u300D\u7684\u58F0\u7EB9`);
        await refreshVoiceprints();
      } catch (error) {
        notify("error", `\u5220\u9664\u58F0\u7EB9\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      }
    }
    function paintVoiceprintRail() {
      const names = new Set(voiceprints.map((entry) => entry.name.trim()).filter(Boolean));
      const samples = voiceprints.reduce((sum, entry) => sum + entry.samples, 0);
      const dims = [...new Set(voiceprints.map((entry) => entry.dim).filter(Boolean))];
      vpRailCount.textContent = `${names.size} \u4EBA`;
      vpRailBody.replaceChildren();
      for (const [key, value] of [
        ["\u58F0\u7EB9\u6761\u76EE", `${voiceprints.length} \u4EFD`],
        ["\u6837\u672C\u603B\u6570", `${samples} \u4E2A`],
        ["\u5411\u91CF\u7EF4\u5EA6", dims.length ? `${dims.join(" / ")} \u7EF4` : "\u2014"],
        ["\u89C4\u8303\u503C", String(draft.asr.voiceprintAccept)],
        ["\u53EF\u80FD\u503C", String(draft.asr.voiceprintPossible)]
      ]) {
        const row = el2("div", "cm-config-row");
        row.appendChild(el2("span", "cm-config-key", key));
        row.appendChild(el2("span", "cm-config-val", value));
        vpRailBody.appendChild(row);
      }
    }
    const bar2 = el2("div", "cm-section cm-form-bar");
    const barHint = el2(
      "div",
      "cm-note",
      "\u8BED\u97F3\u8F6C\u6587\u5B57\u3001\u81EA\u52A8\u751F\u6210\u7EAA\u8981\u3001\u58F0\u7EB9\u63A5\u53E3\u4E0E\u9608\u503C\u90FD\u4FDD\u5B58\u5728\u5BBF\u4E3B\u7684\u6269\u5C55\u5B58\u50A8\u91CC\uFF1B\u7EAA\u8981\u6A21\u578B\u7684\u6765\u6E90\u3001\u670D\u52A1\u5546\u3001\u6A21\u578B\u540D\u4E0E\u63D0\u793A\u8BCD\u5B58\u5728\u672C\u5730\u670D\u52A1\u4E2D\u3002"
    );
    bar2.appendChild(barHint);
    const barActions = el2("div", "cm-form-actions");
    const resetBox = el2("div");
    const saveBox = el2("div");
    barActions.append(resetBox, saveBox);
    bar2.appendChild(barActions);
    recordCard.appendChild(bar2);
    const saveButton = track(
      mountButton(saveBox, {
        label: "\u4FDD\u5B58\u5F55\u97F3\u8BBE\u7F6E",
        size: "sm",
        disabled: true,
        onClick: () => void save("\u5F55\u97F3\u8BBE\u7F6E")
      })
    );
    const resetButton = track(
      mountButton(resetBox, {
        label: "\u6062\u590D\u9ED8\u8BA4",
        variant: "outline",
        size: "sm",
        onClick: () => {
          draft = cloneModelConfig(DEFAULT_MODEL_CONFIG);
          applyDraft();
          markDirty();
          notify("info", "\u5DF2\u6062\u590D\u9ED8\u8BA4\u503C\uFF0C\u70B9\u51FB\u300C\u4FDD\u5B58\u5F55\u97F3\u8BBE\u7F6E\u300D\u540E\u751F\u6548");
        }
      })
    );
    const dbSection = addSection(serviceCard, "\u2460 \u672C\u5730\u6570\u636E\u5E93\uFF08\u4F1A\u8BAE\u8BB0\u5F55\u4E0E\u5F55\u97F3\u6587\u4EF6\uFF09");
    const dbBadgeBox = el2("span");
    dbSection.meta.appendChild(dbBadgeBox);
    const dbBadge = track(mountBadge(dbBadgeBox, { label: "\u68C0\u6D4B\u4E2D", tone: "neutral" }));
    const dbStateBox = el2("div");
    dbSection.body.appendChild(dbStateBox);
    const dbStrip = strip("neutral", "\u6B63\u5728\u68C0\u6D4B\u672C\u5730\u670D\u52A1\u2026", "database");
    dbStateBox.appendChild(dbStrip.node);
    const dbRows = el2("div", "cm-config");
    dbRows.style.marginTop = "12px";
    dbSection.body.appendChild(dbRows);
    const dbValues = {};
    for (const [key, label] of [
      ["service", "\u672C\u5730\u670D\u52A1"],
      ["sqlite", "SQLite"],
      ["db", "\u6570\u636E\u5E93\u6587\u4EF6"],
      ["audio", "\u5F55\u97F3\u76EE\u5F55"],
      ["panel", "\u72EC\u7ACB\u8BBF\u95EE\u5730\u5740"],
      ["local", "\u56FA\u5B9A\u5730\u5740"],
      ["counts", "\u8BB0\u5F55\u6570\u91CF"]
    ]) {
      const row = el2("div", "cm-config-row");
      row.appendChild(el2("span", "cm-config-key", label));
      const value = el2("span", "cm-config-val", "\u2014");
      row.appendChild(value);
      dbValues[key] = value;
      dbRows.appendChild(row);
    }
    const attachBlock = el2("div");
    attachBlock.style.marginTop = "12px";
    const attachValue = el2("div", "cm-preview", "\uFF08\u8BFB\u53D6\u4E2D\uFF09");
    const attachNote = el2(
      "div",
      "cm-note",
      "\u7528\u81EA\u5DF1\u7684 web \u670D\u52A1\u6258\u7BA1 panel/ \u76EE\u5F55\uFF08\u4F8B\u5982 python -m http.server 8000\uFF09\u65F6\uFF0C\u628A\u4E0B\u9762\u8FD9\u6BB5\u53C2\u6570\u62FC\u5230\u9762\u677F\u5730\u5740\u540E\u9762\u6253\u5F00\u4E00\u6B21\uFF0C\u672C\u673A\u6765\u6E90\u5373\u53EF\u8BFB\u5199\u6570\u636E\u5E93\uFF1B\u4E4B\u540E\u540C\u4E00\u5730\u5740\u4F1A\u8BB0\u4F4F\u63A5\u5165\u4FE1\u606F\u3002"
    );
    attachBlock.append(attachValue, attachNote);
    dbSection.body.appendChild(attachBlock);
    const dbActions = el2("div", "cm-form-bar");
    dbActions.style.marginTop = "12px";
    const dbRefreshBox = el2("div");
    const dbOpenBox = el2("div");
    const dbCopyBox = el2("div");
    const dbClearBox = el2("div");
    dbActions.append(
      dbRefreshBox,
      dbOpenBox,
      dbCopyBox,
      dbClearBox,
      el2("div", "cm-note", "\u4F1A\u8BAE\u3001\u53C2\u4E0E\u4EBA\u3001\u9010\u5B57\u8BB0\u5F55\u4E0E\u5F85\u529E\u5199\u5165 SQLite\uFF0C\u97F3\u9891\u6587\u4EF6\u5199\u5165\u6570\u636E\u76EE\u5F55\u3002")
    );
    dbSection.body.appendChild(dbActions);
    const dbRefreshButton = track(
      mountButton(dbRefreshBox, {
        label: "\u91CD\u65B0\u68C0\u6D4B",
        variant: "outline",
        size: "sm",
        onClick: () => void loadDatabaseStatus()
      })
    );
    const dbOpenButton = track(
      mountButton(dbOpenBox, {
        label: "\u5728\u6D4F\u89C8\u5668\u4E2D\u6253\u5F00",
        size: "sm",
        disabled: true,
        onClick: () => void openStandalone()
      })
    );
    async function copyText(text3) {
      if (isHostReady()) {
        const copied = await hostCall("\u590D\u5236\u63A5\u5165\u53C2\u6570", (client2) => client2.writeClipboard(text3));
        if (copied !== null) {
          notify("success", "\u63A5\u5165\u53C2\u6570\u5DF2\u590D\u5236");
          return;
        }
        return;
      }
      try {
        await navigator.clipboard.writeText(text3);
        notify("success", "\u63A5\u5165\u53C2\u6570\u5DF2\u590D\u5236");
      } catch {
        notify("error", `\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u624B\u52A8\u590D\u5236\uFF1A${text3}`);
      }
    }
    const dbCopyButton = track(
      mountButton(dbCopyBox, {
        label: "\u590D\u5236\u63A5\u5165\u53C2\u6570",
        variant: "outline",
        size: "sm",
        disabled: true,
        onClick: () => void copyText(attachValue.textContent ?? "")
      })
    );
    const dbClearButton = track(
      mountButton(dbClearBox, {
        label: "\u6E05\u9664\u63A5\u5165\u4FE1\u606F",
        variant: "ghost",
        size: "sm",
        onClick: () => {
          clearDirectService();
          notify("info", "\u5DF2\u6E05\u9664\u672C\u9875\u4FDD\u5B58\u7684\u63A5\u5165\u4FE1\u606F");
          bridgeNoteRefresh();
          void loadDatabaseStatus();
        }
      })
    );
    dbClearBox.classList.toggle("cm-hidden", directAccessSource() !== "saved");
    const setDbValue = (key, text3, empty = false) => {
      const node = dbValues[key];
      if (!node) return;
      node.textContent = text3;
      if (empty) node.dataset.empty = "true";
      else delete node.dataset.empty;
    };
    async function loadDatabaseStatus() {
      dbRefreshButton.update({ loading: true, label: "\u68C0\u6D4B\u4E2D" });
      if (!serviceReady()) {
        dbBadge.update({ label: "\u4E0D\u53EF\u7528", tone: "error" });
        dbStrip.set("warning", await describeServiceUnavailable());
        setDbValue("service", "\u672A\u5C31\u7EEA", true);
        setDbValue("sqlite", "\u2014", true);
        setDbValue("db", "\u2014", true);
        setDbValue("audio", "\u2014", true);
        setDbValue("panel", "\u4E0D\u53EF\u7528", true);
        setDbValue("local", "\u4E0D\u53EF\u7528", true);
        setDbValue("counts", "\u2014", true);
        dbOpenButton.update({ disabled: true });
        attachValue.textContent = "\uFF08\u672C\u5730\u670D\u52A1\u4E0D\u53EF\u7528\uFF0C\u62FF\u4E0D\u5230\u63A5\u5165\u53C2\u6570\uFF09";
        dbCopyButton.update({ disabled: true });
        allowSwitch.update({ disabled: true });
        allowNote.textContent = "";
        dbRefreshButton.update({ loading: false, label: "\u91CD\u65B0\u68C0\u6D4B" });
        return;
      }
      try {
        const access = await loadAccessInfo();
        setDbValue("panel", access.panelUrl);
        setDbValue(
          "local",
          access.localPortBound ? access.localPanelUrl : `\u672A\u76D1\u542C\uFF08\u7AEF\u53E3 ${access.port} \u5916\u7684\u56FA\u5B9A\u7AEF\u53E3\u88AB\u5360\u7528\uFF09`,
          !access.localPortBound
        );
        attachValue.textContent = access.attachQuery;
        dbOpenButton.update({ disabled: false });
        dbCopyButton.update({ disabled: false });
        const settings = await loadServiceSettings();
        allowSwitch.update({ checked: settings.allowLocalOrigins, disabled: false });
        allowNote.textContent = settings.allowLocalOrigins ? "\u5F53\u524D\u5DF2\u5141\u8BB8\uFF1A\u672C\u673A\u7F51\u9875\uFF08localhost / 127.0.0.1\uFF09\u53EF\u4EE5\u76F4\u63A5\u8BFB\u5199\u6570\u636E\u5E93\uFF0C\u516C\u7F51\u9875\u9762\u4ECD\u88AB\u62E6\u622A\u3002" : "\u5F53\u524D\u672A\u5141\u8BB8\uFF1A\u672C\u673A\u7F51\u9875\u9700\u8981\u300C\u63A5\u5165\u53C2\u6570\u300D\u624D\u80FD\u8BFB\u5199\u6570\u636E\u5E93\u3002\u6253\u5F00\u540E\u8BF7\u77E5\u6089\u672C\u673A\u4EFB\u610F\u7F51\u9875\u90FD\u80FD\u8BBF\u95EE\u4F1A\u8BAE\u6570\u636E\u3002";
      } catch {
        setDbValue("panel", "\u8BFB\u53D6\u5931\u8D25", true);
        setDbValue("local", "\u8BFB\u53D6\u5931\u8D25", true);
        attachValue.textContent = "\uFF08\u8BFB\u53D6\u5931\u8D25\uFF09";
        dbOpenButton.update({ disabled: true });
        dbCopyButton.update({ disabled: true });
        allowSwitch.update({ disabled: true });
        allowNote.textContent = "";
      }
      try {
        const status = await loadServiceStatus();
        dbBadge.update({
          label: status.sqlite.available ? "\u5DF2\u5C31\u7EEA" : "\u6570\u636E\u5E93\u4E0D\u53EF\u7528",
          tone: status.sqlite.available ? "success" : "error"
        });
        if (status.sqlite.available) {
          dbStrip.set("success", `\u4F1A\u8BAE\u8BB0\u5F55\u4E0E\u5F55\u97F3\u6587\u4EF6\u90FD\u4FDD\u5B58\u5728\u672C\u673A\uFF1A\u6570\u636E\u5E93 v${status.sqlite.version}`);
        } else {
          dbStrip.set("warning", status.sqlite.reason);
        }
        setDbValue("service", `v${status.version} \xB7 \u8FD0\u884C\u4E2D`);
        setDbValue("sqlite", status.sqlite.available ? `v${status.sqlite.version}` : "\u4E0D\u53EF\u7528", !status.sqlite.available);
        setDbValue("db", `${status.data.dbPath}\uFF08${formatBytes(status.data.dbBytes)}\uFF09`);
        setDbValue("audio", `${status.data.audioDir}\uFF08${formatBytes(status.data.audioBytes)}\uFF09`);
        const counts = status.data.counts;
        setDbValue(
          "counts",
          counts ? `\u4F1A\u8BAE ${counts.meetings} \xB7 \u5F55\u97F3 ${counts.recordings} \xB7 \u53C2\u4E0E\u4EBA ${counts.participants} \xB7 \u8F6C\u5199 ${counts.segments} \u6BB5` : "\u2014",
          !counts
        );
      } catch (error) {
        const reason = describeServiceError(error);
        dbBadge.update({ label: "\u8BFB\u53D6\u5931\u8D25", tone: "error" });
        dbStrip.set("warning", reason);
        setDbValue("service", reason, true);
        setDbValue("sqlite", "\u2014", true);
        setDbValue("db", "\u2014", true);
        setDbValue("audio", "\u2014", true);
        setDbValue("counts", "\u2014", true);
        dbOpenButton.update({ disabled: true });
      }
      dbRefreshButton.update({ loading: false, label: "\u91CD\u65B0\u68C0\u6D4B" });
    }
    const allowBox = el2("div");
    allowBox.style.marginTop = "12px";
    dbSection.body.appendChild(allowBox);
    const allowNote = el2("div", "cm-rail-note", "");
    dbSection.body.appendChild(allowNote);
    const allowSwitch = track(
      mountSwitch(allowBox, {
        label: "\u5141\u8BB8\u672C\u673A\u7F51\u9875\u76F4\u63A5\u8BBF\u95EE\u6570\u636E\u5E93",
        description: "\u81EA\u5EFA web \u670D\u52A1\uFF08\u5982 python -m http.server\uFF09\u6258\u7BA1\u7684\u9762\u677F\u65E0\u9700\u63A5\u5165\u53C2\u6570\u5373\u53EF\u4F7F\u7528\u6570\u636E\u5E93",
        checked: false,
        disabled: true,
        onChange: (checked) => void toggleAllowLocal(checked)
      })
    );
    async function toggleAllowLocal(checked) {
      try {
        const next = await saveServiceSettings({ allowLocalOrigins: checked });
        allowSwitch.update({ checked: next.allowLocalOrigins });
        allowNote.textContent = next.allowLocalOrigins ? "\u5DF2\u5141\u8BB8\uFF1A\u672C\u673A web \u670D\u52A1\u6258\u7BA1\u7684\u9762\u677F\u5237\u65B0\u540E\u5373\u53EF\u76F4\u63A5\u8BFB\u5199\u6570\u636E\u5E93\uFF08\u516C\u7F51\u9875\u9762\u4ECD\u88AB\u62E6\u622A\uFF09\u3002" : "\u5DF2\u5173\u95ED\uFF1A\u672C\u673A\u7F51\u9875\u9700\u8981\u300C\u63A5\u5165\u53C2\u6570\u300D\u624D\u80FD\u8BFB\u5199\u6570\u636E\u5E93\u3002";
        notify("success", next.allowLocalOrigins ? "\u5DF2\u5141\u8BB8\u672C\u673A\u7F51\u9875\u8BBF\u95EE\u6570\u636E\u5E93" : "\u5DF2\u5173\u95ED\u672C\u673A\u7F51\u9875\u8BBF\u95EE");
      } catch (error) {
        allowSwitch.update({ checked: !checked });
        notify("error", `\u8BBE\u7F6E\u672A\u4FDD\u5B58 \xB7 ${describeServiceError(error)}`);
      }
    }
    void loadDatabaseStatus();
    const micSection = addSection(recordCard, "\u2461 \u5F55\u97F3\u8BBE\u5907\uFF08\u672C\u5730\u670D\u52A1\uFF09");
    const micBadgeBox = el2("span");
    micSection.meta.appendChild(micBadgeBox);
    const micBadge = track(mountBadge(micBadgeBox, { label: "\u68C0\u6D4B\u4E2D", tone: "neutral" }));
    const micStateBox = el2("div");
    micSection.body.appendChild(micStateBox);
    const micStrip = strip("neutral", "\u6B63\u5728\u68C0\u6D4B\u672C\u673A\u5F55\u97F3\u73AF\u5883\u2026", "mic");
    micStateBox.appendChild(micStrip.node);
    const micGrid = el2("div", "cm-form-grid");
    micGrid.style.marginTop = "12px";
    micSection.body.appendChild(micGrid);
    const recorderFieldBox = el2("div", "cm-field");
    const deviceFieldBox = el2("div", "cm-field");
    micGrid.append(recorderFieldBox, deviceFieldBox);
    let recorderOverride = "";
    let deviceOverride = "";
    const recorderField = track(
      mountTextField(recorderFieldBox, {
        label: "\u5F55\u97F3\u7A0B\u5E8F",
        value: "",
        placeholder: "\u7559\u7A7A\u81EA\u52A8\u63A2\u6D4B\uFF08ffmpeg / sox / arecord\uFF09",
        mono: true,
        helper: "\u4E5F\u53EF\u4EE5\u586B\u8FD9\u51E0\u4E2A\u7A0B\u5E8F\u7684\u7EDD\u5BF9\u8DEF\u5F84\uFF0C\u4F8B\u5982 D:\\tools\\ffmpeg\\bin\\ffmpeg.exe",
        onChange: (value) => {
          recorderOverride = value;
        }
      })
    );
    const deviceField = track(
      mountTextField(deviceFieldBox, {
        label: "\u91C7\u96C6\u8BBE\u5907",
        value: "",
        placeholder: "\u7559\u7A7A\u7528\u7CFB\u7EDF\u9ED8\u8BA4\u8F93\u5165",
        helper: "Windows \u586B dshow \u8BBE\u5907\u540D\uFF1BmacOS \u586B\u97F3\u9891\u8BBE\u5907\u5E8F\u53F7\uFF1BLinux \u586B pulse / alsa \u8BBE\u5907\u540D",
        onChange: (value) => {
          deviceOverride = value;
        }
      })
    );
    const micRows = el2("div", "cm-config");
    micRows.style.marginTop = "12px";
    micSection.body.appendChild(micRows);
    const micValues = {};
    for (const [key, label] of [
      ["backend", "\u5F53\u524D\u5F55\u97F3\u7A0B\u5E8F"],
      ["command", "\u91C7\u96C6\u547D\u4EE4"],
      ["devices", "\u68C0\u6D4B\u5230\u7684\u9EA6\u514B\u98CE"],
      ["missing", "\u7F3A\u5931\u7684\u7A0B\u5E8F"]
    ]) {
      const row = el2("div", "cm-config-row");
      row.appendChild(el2("span", "cm-config-key", label));
      const value = el2("span", "cm-config-val", "\u2014");
      row.appendChild(value);
      micValues[key] = value;
      micRows.appendChild(row);
    }
    const micActions = el2("div", "cm-form-bar");
    micActions.style.marginTop = "12px";
    const micRefreshBox = el2("div");
    const micSaveBox = el2("div");
    micActions.append(
      micRefreshBox,
      micSaveBox,
      el2("div", "cm-note", "\u5F55\u97F3\u7531\u672C\u5730\u670D\u52A1\u6267\u884C\uFF1A\u670D\u52A1\u8C03\u7528\u7CFB\u7EDF\u5F55\u97F3\u7A0B\u5E8F\u91C7\u96C6\u9EA6\u514B\u98CE\uFF0C\u9762\u677F\u53EA\u6536\u97F3\u9891\u4E0E\u72B6\u6001\u3002")
    );
    micSection.body.appendChild(micActions);
    const micRefreshButton = track(
      mountButton(micRefreshBox, {
        label: "\u91CD\u65B0\u68C0\u6D4B",
        variant: "outline",
        size: "sm",
        onClick: () => void loadMicStatus()
      })
    );
    const micSaveButton = track(
      mountButton(micSaveBox, {
        label: "\u4FDD\u5B58\u5F55\u97F3\u8BBE\u5907",
        size: "sm",
        disabled: true,
        onClick: () => void saveMicSettings()
      })
    );
    const setMicValue = (key, text3, empty = false) => {
      const node = micValues[key];
      if (!node) return;
      node.textContent = text3;
      if (empty) node.dataset.empty = "true";
      else delete node.dataset.empty;
    };
    function paintCapture(environment) {
      const backend = environment.backend;
      micBadge.update(
        environment.available ? { label: "\u53EF\u5F55\u97F3", tone: "success" } : { label: "\u9700\u8981\u914D\u7F6E", tone: "warning" }
      );
      if (environment.available) {
        micStrip.set("success", `\u53EF\u4EE5\u5F55\u97F3\uFF1A${backend?.label ?? "\u672C\u5730\u670D\u52A1"} \xB7 16kHz \u5355\u58F0\u9053`);
      } else {
        micStrip.set("warning", `${environment.reason}${environment.hint ? `\u3002${environment.hint}` : ""}`);
      }
      setMicValue("backend", backend ? `${backend.label}\uFF08${backend.bin}\uFF09` : "\u672A\u627E\u5230\u53EF\u7528\u7684\u5F55\u97F3\u7A0B\u5E8F", !backend);
      setMicValue("command", backend?.command ?? "\u2014", !backend);
      setMicValue(
        "devices",
        environment.microphones.length ? environment.microphones.join(" \xB7 ") : "\u672A\u679A\u4E3E\u5230\uFF08\u53EF\u624B\u52A8\u586B\u5199\u8BBE\u5907\u540D\uFF09",
        !environment.microphones.length
      );
      const missing = environment.candidates.filter((item) => !item.found);
      setMicValue(
        "missing",
        missing.length ? missing.map((item) => `${item.bin}\uFF08${item.id}\uFF09`).join(" \xB7 ") : "\u65E0",
        !missing.length
      );
    }
    async function loadMicStatus() {
      micRefreshButton.update({ loading: true, label: "\u68C0\u6D4B\u4E2D" });
      if (!serviceReady()) {
        micBadge.update({ label: "\u4E0D\u53EF\u7528", tone: "error" });
        micStrip.set("warning", await describeServiceUnavailable());
        setMicValue("backend", "\u2014", true);
        setMicValue("command", "\u2014", true);
        setMicValue("devices", "\u2014", true);
        setMicValue("missing", "\u2014", true);
        recorderField.update({ disabled: true });
        deviceField.update({ disabled: true });
        micSaveButton.update({ disabled: true });
        micRefreshButton.update({ loading: false, label: "\u91CD\u65B0\u68C0\u6D4B" });
        return;
      }
      try {
        const status = await loadCaptureStatus();
        paintCapture(status.environment);
        const settings = await loadServiceSettings();
        recorderOverride = settings.micRecorder;
        deviceOverride = settings.micDevice;
        recorderField.update({ value: settings.micRecorder, disabled: false });
        deviceField.update({ value: settings.micDevice, disabled: false });
        micSaveButton.update({ disabled: false });
        const capture = status.capture;
        if (capture.state === "recording" || capture.state === "paused") {
          micStrip.set(
            "info",
            `${capture.state === "paused" ? "\u5F55\u97F3\u5DF2\u6682\u505C" : "\u6B63\u5728\u5F55\u97F3"}\uFF1A${capture.name} \xB7 ${formatTimer(capture.elapsedMs)}`
          );
        } else if (capture.state === "failed") {
          micStrip.set("warning", `\u4E0A\u6B21\u5F55\u97F3\u4E2D\u65AD\uFF1A${capture.error}`);
        }
      } catch (error) {
        micBadge.update({ label: "\u8BFB\u53D6\u5931\u8D25", tone: "error" });
        micStrip.set("warning", describeServiceError(error));
        setMicValue("backend", "\u2014", true);
        setMicValue("command", "\u2014", true);
        setMicValue("devices", "\u2014", true);
        setMicValue("missing", "\u2014", true);
        micSaveButton.update({ disabled: true });
      }
      micRefreshButton.update({ loading: false, label: "\u91CD\u65B0\u68C0\u6D4B" });
    }
    async function saveMicSettings() {
      micSaveButton.update({ loading: true, label: "\u4FDD\u5B58\u4E2D" });
      try {
        const next = await saveServiceSettings({ micRecorder: recorderOverride, micDevice: deviceOverride });
        recorderOverride = next.micRecorder;
        deviceOverride = next.micDevice;
        notify("success", "\u5F55\u97F3\u8BBE\u5907\u5DF2\u4FDD\u5B58\uFF0C\u4E0B\u4E00\u6B21\u5F55\u97F3\u751F\u6548");
        await loadMicStatus();
      } catch (error) {
        notify("error", `\u5F55\u97F3\u8BBE\u5907\u672A\u4FDD\u5B58 \xB7 ${describeServiceError(error)}`);
      }
      micSaveButton.update({ loading: false, label: "\u4FDD\u5B58\u5F55\u97F3\u8BBE\u5907" });
    }
    void loadMicStatus();
    const bridgeSection = addSection(serviceCard, "\u2461 \u81EA\u5EFA web \u670D\u52A1\u63A5\u5165");
    const bridgeStrip = strip(
      "neutral",
      "\u9762\u677F\u4E0D\u662F\u7531\u672C\u5730\u670D\u52A1\u6258\u7BA1\u65F6\uFF08\u4F8B\u5982\u7528 python -m http.server \u6253\u5F00 panel/index.html\uFF09\uFF0C\u5728\u8FD9\u91CC\u586B\u5165\u670D\u52A1\u5730\u5740\u4E0E\u4EE4\u724C\u5373\u53EF\u63A5\u5165\u3002",
      "link"
    );
    bridgeSection.body.appendChild(bridgeStrip.node);
    const bridgeGrid = el2("div", "cm-form-grid");
    bridgeGrid.style.marginTop = "12px";
    bridgeSection.body.appendChild(bridgeGrid);
    let bridgeBase = directAccess()?.base ?? "";
    let bridgeToken = "";
    const baseBox = el2("div", "cm-field-wide");
    const tokenBox = el2("div", "cm-field-wide");
    bridgeGrid.append(baseBox, tokenBox);
    const baseField = track(
      mountTextField(baseBox, {
        label: "\u672C\u5730\u670D\u52A1\u5730\u5740",
        value: bridgeBase,
        placeholder: "http://127.0.0.1:45917",
        mono: true,
        helper: "\u5728 OpenChamber \u7684\u300C\u8BBE\u7F6E \u2192 \u672C\u5730\u6570\u636E\u5E93\u300D\u91CC\u53EF\u4EE5\u770B\u5230\u670D\u52A1\u5730\u5740\u4E0E\u300C\u590D\u5236\u63A5\u5165\u53C2\u6570\u300D",
        onChange: (value) => {
          bridgeBase = value;
        }
      })
    );
    const tokenField = track(
      mountTextField(tokenBox, {
        label: "\u8BBF\u95EE\u4EE4\u724C",
        value: "",
        password: true,
        mono: true,
        helper: "\u540C\u4E0A\uFF0C\u9762\u677F\u4E0D\u4F1A\u628A\u4EE4\u724C\u53D1\u5230\u672C\u673A\u4E4B\u5916",
        onChange: (value) => {
          bridgeToken = value;
        }
      })
    );
    const bridgeActions = el2("div", "cm-form-bar");
    bridgeActions.style.marginTop = "12px";
    const bridgeButtonBox = el2("div");
    const bridgeNote = el2("div", "cm-note", "");
    bridgeActions.append(bridgeButtonBox, bridgeNote);
    bridgeSection.body.appendChild(bridgeActions);
    const bridgeButton = track(
      mountButton(bridgeButtonBox, {
        label: "\u63A5\u5165\u672C\u5730\u670D\u52A1",
        size: "sm",
        onClick: () => {
          const result = setDirectService(bridgeBase, bridgeToken);
          if (!result.ok) {
            baseField.update({ error: result.reason });
            notify("error", result.reason);
            return;
          }
          baseField.update({ error: void 0 });
          notify("success", `\u5DF2\u63A5\u5165\u672C\u5730\u670D\u52A1 ${result.base}`);
          tokenField.update({ value: "" });
          bridgeToken = "";
          bridgeNote.textContent = `\u5DF2\u63A5\u5165 ${result.base}`;
          void loadDatabaseStatus();
        }
      })
    );
    const bridgeNoteRefresh = () => {
      const info = directAccess();
      bridgeNote.textContent = info ? `\u5F53\u524D\u63A5\u5165\uFF1A${info.base}${info.hasToken ? "\uFF08\u4EE4\u724C\u8BA4\u8BC1\uFF09" : "\uFF08\u540C\u6E90 Cookie\uFF09"}` : "\u5F53\u524D\u672A\u63A5\u5165\u672C\u5730\u670D\u52A1";
      bridgeButton.update({ disabled: directAccessSource() === "injected" });
      if (directAccessSource() === "injected") {
        bridgeStrip.set("success", "\u672C\u9875\u7531\u672C\u5730\u670D\u52A1\u6258\u7BA1\uFF0C\u5DF2\u81EA\u52A8\u63A5\u5165\uFF0C\u65E0\u9700\u624B\u5DE5\u586B\u5199\u3002");
      }
      dbClearBox.classList.toggle("cm-hidden", directAccessSource() !== "saved");
    };
    bridgeNoteRefresh();
    const picSection = addSection(serviceCard, "\u2462 \u6295\u9012\u5230 PIC");
    const picBadgeBox = el2("span");
    picSection.meta.appendChild(picBadgeBox);
    const picBadge = track(mountBadge(picBadgeBox, { label: "\u8BFB\u53D6\u4E2D", tone: "neutral" }));
    const picStrip = strip("neutral", "\u6B63\u5728\u8BFB\u53D6\u6295\u9012\u76EE\u6807\u2026", "sparkles");
    picSection.body.appendChild(picStrip.node);
    const picRows = el2("div", "cm-config");
    picRows.style.marginTop = "12px";
    picSection.body.appendChild(picRows);
    const picValues = {};
    for (const [key, label] of [
      ["dir", "PIC \u76EE\u5F55"],
      ["inbox", "\u6536\u4EF6\u7BB1"],
      ["origin", "\u4F4D\u7F6E\u6765\u6E90"],
      ["last", "\u4E0A\u6B21\u6295\u9012"]
    ]) {
      const row = el2("div", "cm-config-row");
      row.appendChild(el2("span", "cm-config-key", label));
      const value = el2("span", "cm-config-val", "\u2014");
      row.appendChild(value);
      picValues[key] = value;
      picRows.appendChild(row);
    }
    function setPicValue(key, text3, empty = false) {
      const node = picValues[key];
      if (!node) return;
      node.textContent = text3;
      node.title = text3;
      if (empty) node.dataset.empty = "true";
      else delete node.dataset.empty;
    }
    const picForm = el2("div", "cm-form-grid");
    picForm.style.marginTop = "12px";
    const picAutoBox = el2("div");
    const picDirBox = el2("div");
    picForm.append(picAutoBox, picDirBox);
    picSection.body.appendChild(picForm);
    const picAutoSwitch = track(
      mountSwitch(picAutoBox, {
        label: "\u4F1A\u8BAE\u6574\u7406\u5B8C\u6210\u540E\u81EA\u52A8\u6295\u9012",
        description: "\u5173\u95ED\u540E\u4ECD\u53EF\u5728\u300C\u83B7\u53D6\u4F1A\u8BAE\u6587\u4EF6\u300D\u9875\u624B\u5DE5\u6295\u9012",
        checked: false,
        disabled: true,
        onChange: (checked) => void togglePicAuto(checked)
      })
    );
    let picDraftDir = "";
    const picDirField = track(
      mountTextField(picDirBox, {
        label: "PIC \u76EE\u5F55",
        value: "",
        placeholder: "\u7559\u7A7A\u6309\u9ED8\u8BA4\u4F4D\u7F6E\uFF1A\u6269\u5C55\u76EE\u5F55\u4E0A\u4E24\u7EA7\u4E0B\u7684 pic",
        mono: true,
        helper: "\u586B\u7EDD\u5BF9\u8DEF\u5F84\uFF0C\u6216\u76F8\u5BF9\u5DE5\u4F5C\u533A\u6839\u76EE\u5F55\u7684\u8DEF\u5F84\uFF1B\u6539\u5B8C\u70B9\u300C\u4FDD\u5B58\u6295\u9012\u8BBE\u7F6E\u300D",
        disabled: true,
        onChange: (value) => {
          picDraftDir = value;
        }
      })
    );
    const picActionsBar = el2("div", "cm-form-bar");
    picActionsBar.style.marginTop = "12px";
    const picSaveBox = el2("div");
    picActionsBar.append(
      picSaveBox,
      el2(
        "div",
        "cm-note",
        "\u6295\u9012\u7684\u662F\u4E00\u4EFD Markdown\uFF08\u4F1A\u8BAE\u7EAA\u8981 + \u9010\u5B57\u8BB0\u5F55\uFF09\uFF0C\u4E0E\u300C\u83B7\u53D6\u4F1A\u8BAE\u6587\u4EF6\u300D\u91CC\u7684\u5BFC\u51FA\u540C\u6E90\uFF1BPIC \u6309\u5185\u5BB9\u53BB\u91CD\uFF0C\u53CD\u590D\u6295\u9012\u4E0D\u4F1A\u591A\u51FA\u4E00\u6761\u8BC1\u636E\u3002"
      )
    );
    picSection.body.appendChild(picActionsBar);
    const picSaveButton = track(
      mountButton(picSaveBox, {
        label: "\u4FDD\u5B58\u6295\u9012\u8BBE\u7F6E",
        size: "sm",
        disabled: true,
        onClick: () => void savePic()
      })
    );
    function applyPicStatus(status) {
      const target = status.resolved;
      picBadge.update({
        label: target.ready ? status.autoDeliver ? "\u81EA\u52A8\u6295\u9012" : "\u4EC5\u624B\u52A8" : "\u4E0D\u53EF\u7528",
        tone: target.ready ? status.autoDeliver ? "success" : "neutral" : "warning"
      });
      picStrip.set(
        target.ready ? "success" : "warning",
        target.ready ? "\u4F1A\u8BAE\u6574\u7406\u5B8C\u6210\u540E\u81EA\u52A8\u6295\u9012\u4E00\u4EFD\u5230 PIC\uFF1B\u4E5F\u53EF\u4EE5\u5728\u300C\u83B7\u53D6\u4F1A\u8BAE\u6587\u4EF6\u300D\u9875\u624B\u5DE5\u6295\u9012\u3002" : target.reason
      );
      setPicValue("dir", target.repoDir);
      setPicValue("inbox", target.inboxDir);
      setPicValue("origin", target.origin === "default" ? "\u9ED8\u8BA4\u4F4D\u7F6E\uFF08\u6269\u5C55\u76EE\u5F55\u4E0A\u4E24\u7EA7\u4E0B\u7684 pic\uFF09" : "\u624B\u5DE5\u6307\u5B9A");
      const last = status.last;
      setPicValue(
        "last",
        last ? `${formatStamp(new Date(last.at))} \xB7 ${last.written ? "\u5DF2\u5199\u5165" : "\u5185\u5BB9\u672A\u53D8"} \xB7 ${last.name}` : "\uFF08\u672C\u6B21\u670D\u52A1\u542F\u52A8\u540E\u8FD8\u6CA1\u6295\u9012\u8FC7\uFF09",
        !last
      );
      picDraftDir = status.repoDir;
      picDirField.update({ value: status.repoDir, disabled: false });
      picAutoSwitch.update({ checked: status.autoDeliver, disabled: false });
      picSaveButton.update({ disabled: false });
    }
    async function togglePicAuto(checked) {
      try {
        const next = await saveServiceSettings({ pic: { autoDeliver: checked } });
        applyPicStatus(next.pic);
        notify("success", checked ? "\u4F1A\u8BAE\u6574\u7406\u5B8C\u6210\u540E\u4F1A\u81EA\u52A8\u6295\u9012\u5230 PIC" : "\u5DF2\u5173\u95ED\u81EA\u52A8\u6295\u9012\uFF0C\u4ECD\u53EF\u624B\u5DE5\u6295\u9012");
      } catch (error) {
        picAutoSwitch.update({ checked: !checked });
        notify("error", `\u8BBE\u7F6E\u672A\u4FDD\u5B58 \xB7 ${describeServiceError(error)}`);
      }
    }
    async function savePic() {
      picSaveButton.update({ loading: true, label: "\u4FDD\u5B58\u4E2D" });
      try {
        const next = await saveServiceSettings({ pic: { repoDir: picDraftDir.trim() } });
        applyPicStatus(next.pic);
        notify("success", next.pic.resolved.ready ? "\u6295\u9012\u8BBE\u7F6E\u5DF2\u4FDD\u5B58" : "\u5DF2\u4FDD\u5B58\uFF0C\u4F46\u8FD9\u4E2A\u4F4D\u7F6E\u8FD8\u4E0D\u53EF\u7528");
      } catch (error) {
        notify("error", `\u6295\u9012\u8BBE\u7F6E\u672A\u4FDD\u5B58 \xB7 ${describeServiceError(error)}`);
      }
      picSaveButton.update({ loading: false, label: "\u4FDD\u5B58\u6295\u9012\u8BBE\u7F6E" });
    }
    async function loadPicSettings() {
      if (!serviceReady()) {
        picBadge.update({ label: "\u4E0D\u53EF\u7528", tone: "error" });
        picStrip.set("warning", await describeServiceUnavailable());
        picAutoSwitch.update({ disabled: true });
        picDirField.update({ disabled: true });
        picSaveButton.update({ disabled: true });
        return;
      }
      try {
        const settings = await loadServiceSettings();
        applyPicStatus(settings.pic);
      } catch (error) {
        picBadge.update({ label: "\u8BFB\u53D6\u5931\u8D25", tone: "error" });
        picStrip.set("warning", describeServiceError(error));
      }
    }
    void loadPicSettings();
    const tplSection = addSection(templateCard, "\u2460 \u6A21\u677F\u6587\u4EF6");
    const tplBadgeBox = el2("span");
    tplSection.meta.appendChild(tplBadgeBox);
    const tplBadge = track(mountBadge(tplBadgeBox, { label: "\u8BFB\u53D6\u4E2D", tone: "neutral" }));
    const tplStrip = strip(
      "neutral",
      "\u6A21\u677F\u662F\u4E00\u4EFD\u666E\u901A\u7684 .docx\uFF1A\u5728\u8981\u586B\u5185\u5BB9\u7684\u4F4D\u7F6E\u5199\u5360\u4F4D\u7B26\uFF08\u5982 {{title}}\uFF09\uFF0C\u5BFC\u51FA\u300C\u4F1A\u8BAE\u7EAA\u8981.docx\u300D\u65F6\u6309\u6A21\u677F\u6392\u7248\uFF0C\u8868\u683C\u3001\u5B57\u4F53\u4E0E\u9875\u7709\u9875\u811A\u90FD\u4FDD\u7559\u3002",
      "sparkles"
    );
    tplSection.body.appendChild(tplStrip.node);
    const tplInput = el2("input", "cm-hidden");
    tplInput.type = "file";
    tplInput.accept = ".docx";
    tplInput.addEventListener("change", () => {
      const file = tplInput.files?.[0];
      if (file) void uploadTemplate(file);
      tplInput.value = "";
    });
    tplSection.body.appendChild(tplInput);
    let tplUploading = false;
    const tplDrop = el2("div", "cm-drop");
    tplDrop.tabIndex = 0;
    tplDrop.setAttribute("role", "button");
    tplDrop.setAttribute("aria-label", "\u4E0A\u4F20\u4F1A\u8BAE\u7EAA\u8981\u6A21\u677F");
    const tplDropIcon = el2("span", "cm-drop-icon");
    tplDropIcon.appendChild(icon2("upload", 20));
    const tplDropTitle = el2("div", "cm-drop-title", "\u62D6\u62FD .docx \u6A21\u677F\u5230\u8FD9\u91CC");
    const tplDropHint = el2("div", "cm-drop-hint", "\u652F\u6301 .docx\uFF0C\u4E0A\u4F20\u540E\u76F4\u63A5\u542F\u7528\uFF1B\u4E5F\u53EF\u4EE5\u70B9\u8FD9\u91CC\u9009\u62E9\u6587\u4EF6");
    tplDrop.append(tplDropIcon, tplDropTitle, tplDropHint);
    const tplOpen = () => {
      if (tplUploading) return;
      tplInput.click();
    };
    tplDrop.addEventListener("click", tplOpen);
    tplDrop.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      tplOpen();
    });
    tplDrop.addEventListener("dragover", (event) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      tplDrop.dataset.over = "true";
    });
    tplDrop.addEventListener("dragleave", () => {
      delete tplDrop.dataset.over;
    });
    tplDrop.addEventListener("drop", (event) => {
      event.preventDefault();
      delete tplDrop.dataset.over;
      const file = event.dataTransfer?.files?.[0];
      if (file) void uploadTemplate(file);
    });
    tplSection.body.appendChild(tplDrop);
    const tplUploadNote = el2("div", "cm-note", "");
    tplSection.body.appendChild(tplUploadNote);
    const tplList = el2("div", "cm-rows");
    tplSection.body.appendChild(tplList);
    const tplPreviewBox = el2("div");
    tplSection.body.appendChild(tplPreviewBox);
    let tplHandles = [];
    function setUploading(next) {
      tplUploading = next;
      tplDropTitle.textContent = next ? "\u6B63\u5728\u4E0A\u4F20\u6A21\u677F\u2026" : "\u62D6\u62FD .docx \u6A21\u677F\u5230\u8FD9\u91CC";
      tplDropHint.textContent = next ? "\u6587\u4EF6\u6309\u5206\u7247\u9001\u5230\u672C\u5730\u670D\u52A1\uFF0C\u7A0D\u7B49\u4E00\u4E0B" : "\u652F\u6301 .docx\uFF0C\u4E0A\u4F20\u540E\u76F4\u63A5\u542F\u7528\uFF1B\u4E5F\u53EF\u4EE5\u70B9\u8FD9\u91CC\u9009\u62E9\u6587\u4EF6";
      tplDrop.tabIndex = next ? -1 : 0;
    }
    async function refreshTemplates() {
      if (!serviceReady()) {
        tplBadge.update({ label: "\u4E0D\u53EF\u7528", tone: "error" });
        tplStrip.set("warning", `\u6A21\u677F\u5B58\u653E\u5728\u672C\u5730\u670D\u52A1\u91CC\uFF1A${await describeServiceUnavailable()}`);
        paintTemplates(null);
        return;
      }
      try {
        const list = await listMinutesTemplates();
        tplStrip.set("neutral", "\u6A21\u677F\u662F\u4E00\u4EFD\u666E\u901A\u7684 .docx\uFF1A\u5728\u8981\u586B\u5185\u5BB9\u7684\u4F4D\u7F6E\u5199\u5360\u4F4D\u7B26\uFF08\u5982 {{title}}\uFF09\uFF0C\u5BFC\u51FA\u300C\u4F1A\u8BAE\u7EAA\u8981.docx\u300D\u65F6\u6309\u6A21\u677F\u6392\u7248\uFF0C\u8868\u683C\u3001\u5B57\u4F53\u4E0E\u9875\u7709\u9875\u811A\u90FD\u4FDD\u7559\u3002");
        paintTemplates(list);
      } catch (error) {
        tplBadge.update({ label: "\u8BFB\u53D6\u5931\u8D25", tone: "error" });
        tplStrip.set("warning", `\u8BFB\u53D6\u6A21\u677F\u6E05\u5355\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
        paintTemplates(null);
      }
    }
    function paintTemplates(list) {
      for (const handle of tplHandles) handle.dispose();
      tplHandles = [];
      tplList.replaceChildren();
      tplPreviewBox.replaceChildren();
      const templates = list?.templates ?? [];
      if (!list) {
        tplBadge.update({ label: "\u4E0D\u53EF\u7528", tone: "error" });
        return;
      }
      if (!templates.length) {
        tplBadge.update({ label: "\u6CA1\u6709\u6A21\u677F", tone: "warning" });
        tplList.appendChild(
          el2("div", "cm-note", "\u8FD8\u6CA1\u6709\u6A21\u677F\uFF1A\u4E0A\u4F20\u4E00\u4EFD .docx \u5C31\u80FD\u7528\u5B83\u5BFC\u51FA\u4F1A\u8BAE\u7EAA\u8981\uFF1B\u4E0D\u4F20\u7684\u8BDD\u5BFC\u51FA\u8D70\u5185\u7F6E\u6392\u7248\u3002")
        );
        return;
      }
      const active2 = templates.find((template) => template.active);
      tplBadge.update({
        label: active2 ? `\u5171 ${templates.length} \u4EFD \xB7 \u5DF2\u542F\u7528` : `\u5171 ${templates.length} \u4EFD \xB7 \u672A\u542F\u7528`,
        tone: active2 ? "success" : "warning"
      });
      for (const template of templates) tplList.appendChild(templateRow(template));
      if (active2?.preview) {
        tplPreviewBox.appendChild(el2("div", "cm-note", `\u542F\u7528\u4E2D\u7684\u6A21\u677F\u6B63\u6587\uFF08${active2.name}\uFF09`));
        tplPreviewBox.appendChild(el2("div", "cm-preview", active2.preview));
      }
    }
    function templateRow(template) {
      const row = el2("div", "cm-item");
      const top = el2("div", "cm-item-top");
      const main = el2("div", "cm-item-main");
      main.appendChild(el2("div", "cm-item-title", template.name));
      const missing = TEMPLATE_FIELDS.filter((field2) => !template.placeholders.includes(field2.key)).map(
        (field2) => `{{${field2.key}}}`
      );
      main.appendChild(
        el2(
          "div",
          "cm-item-sub",
          `${formatBytes(template.sizeBytes)} \xB7 ${formatStamp(new Date(template.createdAt))} \xB7 \u7528\u5230 ${template.placeholders.length}/${TEMPLATE_FIELDS.length} \u4E2A\u5360\u4F4D\u7B26${missing.length ? `\uFF08\u7F3A ${missing.join(" ")}\uFF09` : ""}`
        )
      );
      top.appendChild(main);
      const actions = el2("div", "cm-file-actions");
      const primaryBox = el2("div");
      actions.appendChild(primaryBox);
      if (template.active) {
        tplHandles.push(track(mountBadge(primaryBox, { label: "\u542F\u7528\u4E2D", tone: "success" })));
      } else {
        tplHandles.push(
          track(
            mountButton(primaryBox, {
              label: "\u542F\u7528",
              variant: "outline",
              size: "xs",
              onClick: () => void useTemplate(template)
            })
          )
        );
      }
      const downloadBox = el2("div");
      actions.appendChild(downloadBox);
      tplHandles.push(
        track(
          mountButton(downloadBox, {
            label: "\u4E0B\u8F7D",
            variant: "outline",
            size: "xs",
            onClick: () => void downloadTemplate(template)
          })
        )
      );
      actions.appendChild(iconButton("trash", `\u5220\u9664\u6A21\u677F\u300A${template.name}\u300B`, () => void removeTemplate(template), "error"));
      top.appendChild(actions);
      row.appendChild(top);
      if (template.placeholders.length) {
        const meta = el2("div", "cm-item-meta");
        meta.dataset.indent = "sm";
        const chips = el2("div", "cm-chiprow");
        for (const key of template.placeholders) chips.appendChild(chipNode("check", `{{${key}}}`));
        meta.appendChild(chips);
        row.appendChild(meta);
      }
      return row;
    }
    async function useTemplate(template) {
      try {
        paintTemplates(await activateMinutesTemplate(template.id));
        notify("success", `\u5DF2\u542F\u7528\u6A21\u677F\u300A${template.name}\u300B`);
      } catch (error) {
        notify("error", `\u542F\u7528\u6A21\u677F\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      }
    }
    async function removeTemplate(template) {
      const ok = await confirmAction({
        title: `\u5220\u9664\u6A21\u677F\u300A${template.name}\u300B\uFF1F`,
        body: "\u5220\u9664\u540E\u5BFC\u51FA\u7684\u4F1A\u8BAE\u7EAA\u8981\u4F1A\u56DE\u9000\u5230\u5185\u7F6E\u6392\u7248\uFF1B\u5DF2\u7ECF\u5BFC\u51FA\u7684\u6587\u4EF6\u4E0D\u53D7\u5F71\u54CD\u3002",
        confirmLabel: "\u5220\u9664",
        tone: "error"
      });
      if (!ok) return;
      try {
        paintTemplates(await deleteMinutesTemplate(template.id));
        notify("success", "\u6A21\u677F\u5DF2\u5220\u9664");
      } catch (error) {
        notify("error", `\u5220\u9664\u6A21\u677F\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      }
    }
    async function uploadTemplate(file) {
      if (!file.name.toLowerCase().endsWith(".docx")) {
        notify("error", `\u6A21\u677F\u5FC5\u987B\u662F .docx \u6587\u4EF6 \xB7 ${file.name}`);
        return;
      }
      setUploading(true);
      try {
        paintTemplates(await uploadMinutesTemplate(file));
        notify("success", `\u5DF2\u4E0A\u4F20\u5E76\u542F\u7528\u300A${file.name}\u300B`);
      } catch (error) {
        notify("error", `\u6A21\u677F\u4E0A\u4F20\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      } finally {
        setUploading(false);
      }
    }
    async function downloadTemplate(template) {
      const name = template.name.toLowerCase().endsWith(".docx") ? template.name : `${template.name}.docx`;
      try {
        const { url } = await exportMinutesTemplate(template.id);
        if (host !== null && isHostReady()) {
          const opened = await hostCall("\u4E0B\u8F7D", (client2) => client2.openUrl(url));
          if (opened !== null) notify("success", `\u5DF2\u5728\u6D4F\u89C8\u5668\u4E2D\u4E0B\u8F7D\u300A${name}\u300B`);
          return;
        }
        const blob = await fetch(url).then((response) => response.blob());
        saveBlob(safeFileName(name), blob);
      } catch (error) {
        notify("error", `\u6A21\u677F\u4E0B\u8F7D\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      }
    }
    const tplFieldSection = addSection(templateCard, "\u2461 \u5360\u4F4D\u7B26\u4E0E\u300C\u786E\u8BA4\u4F1A\u8BAE\u5185\u5BB9\u300D\u7684\u5BF9\u7167");
    const tplFieldTable = el2("div", "cm-config");
    for (const field2 of TEMPLATE_FIELDS) {
      const row = el2("div", "cm-config-row");
      row.appendChild(el2("span", "cm-config-key", `{{${field2.key}}}`));
      row.appendChild(el2("span", "cm-config-val", `${field2.label} \xB7 ${field2.hint}`));
      tplFieldTable.appendChild(row);
    }
    tplFieldSection.body.appendChild(
      el2(
        "div",
        "cm-note",
        "\u5728 Word \u91CC\u628A\u5360\u4F4D\u7B26\u5199\u5728\u8981\u586B\u5185\u5BB9\u7684\u4F4D\u7F6E\u5373\u53EF\uFF0C\u6587\u5B57\u683C\u5F0F\u8DDF\u7740\u90A3\u4E00\u5904\u7684\u683C\u5F0F\u8D70\uFF1B\u53C2\u4F1A\u4EBA\u5458\u3001\u5F85\u529E\u4E0E\u7ED3\u8BBA\u8FD9\u7C7B\u591A\u884C\u5185\u5BB9\u4F1A\u6309\u884C\u81EA\u52A8\u6298\u5F00\u3002\u8BA4\u4E0D\u51FA\u6765\u7684\u5360\u4F4D\u7B26\u4FDD\u6301\u539F\u6837\u7559\u5728\u6587\u6863\u91CC\u3002"
      )
    );
    tplFieldSection.body.appendChild(tplFieldTable);
    const helpCard = (title, lines) => {
      const panel = railCard(title);
      const list = el2("div", "cm-help");
      for (const line of lines) {
        const item = el2("div", "cm-help-item", line);
        item.prepend(icon2("check", 12));
        list.appendChild(item);
      }
      panel.node.appendChild(list);
      return panel.node;
    };
    const keyCard = railCard("\u6A21\u578B\u5BC6\u94A5\uFF08API Key\uFF09");
    const keyBox = el2("div");
    keyBox.style.marginTop = "10px";
    keyCard.node.appendChild(keyBox);
    const keyStrip = strip("warning", "\u5C1A\u672A\u8BBE\u7F6E\u5BC6\u94A5");
    keyBox.appendChild(keyStrip.node);
    keyCard.node.appendChild(
      el2(
        "div",
        "cm-rail-note",
        `\u8BED\u97F3\u8F6C\u6587\u5B57\u7684\u5BC6\u94A5\u7531 OpenChamber \u6258\u7BA1\uFF0C\u9762\u677F\u4E0D\u8BFB\u53D6\u660E\u6587\uFF0C\u586B\u5199\u4F4D\u7F6E\uFF1A${MODEL_SECRET_LOCATION}\u3002\u7EAA\u8981\u6A21\u578B\u9009\u300COpenChamber \u670D\u52A1\u5546\u300D\u65F6\u540C\u6837\u590D\u7528 OpenChamber \u91CC\u914D\u597D\u7684\u5BC6\u94A5\uFF1B\u53EA\u6709\u81EA\u5B9A\u4E49\u7AEF\u70B9\u624D\u9700\u8981\u5728\u300C\u7EAA\u8981\u6574\u7406\u8BBE\u7F6E\u300D\u9875\u91CC\u586B\u3002`
      )
    );
    const recordHelp = helpCard("\u5F55\u97F3\u8BBE\u7F6E\u8BF4\u660E", [
      "\u8BED\u97F3\u8F6C\u6587\u5B57\u5148\u9009\u300C\u6A21\u578B\u6765\u6E90\u300D\uFF1A\u9ED8\u8BA4\u8DDF\u968F OpenChamber \u7684\u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165\uFF0C\u6A21\u578B\u4E0E\u670D\u52A1\u5730\u5740\u90FD\u4ECE\u7CFB\u7EDF\u300C\u8BBE\u7F6E \u2192 \u8BED\u97F3\u300D\u8BFB\u53D6\u3002",
      "\u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165\u7684\u6A21\u578B\u4E0B\u62C9\u6765\u81EA OpenChamber \u7684\u542C\u5199\u670D\u52A1\uFF1B\u6539\u4E86\u7CFB\u7EDF\u8BBE\u7F6E\u540E\u70B9\u300C\u91CD\u65B0\u8BFB\u53D6\u300D\u5373\u53EF\u751F\u6548\uFF0C\u4E0D\u9700\u8981\u586B\u6A21\u578B\u5730\u5740\u3002",
      "\u9009\u300C\u81EA\u5B9A\u4E49\u8BC6\u522B\u670D\u52A1\u300D\u65F6\u624D\u9700\u8981\u586B\u6A21\u5F0F\u3001\u9A71\u52A8\u4E0E realtime \u5730\u5740\uFF08\u6A21\u578B\u6587\u4EF6\u8DEF\u5F84\u4EC5\u672C\u5730\u9A71\u52A8\u9700\u8981\uFF09\u3002",
      "\u6253\u5F00\u300C\u533A\u5206\u8BF4\u8BDD\u4EBA\u300D\u540E\u7531\u5206\u79BB\u63A5\u53E3\u9010\u8F6E\u8F6C\u5199\uFF1B\u58F0\u7EB9\u63A5\u53E3\u4E0E\u4E24\u6863\u9608\u503C\u5728\u300C\u58F0\u7EB9\u5E93\u7BA1\u7406\u300D\u9875\u91CC\u914D\u3002",
      "\u5F55\u97F3\u8BBE\u5907\u7531\u672C\u5730\u670D\u52A1\u6267\u884C\uFF1A\u670D\u52A1\u8C03\u7528\u7CFB\u7EDF\u5F55\u97F3\u7A0B\u5E8F\u91C7\u96C6\u9EA6\u514B\u98CE\uFF0C\u9762\u677F\u53EA\u6536\u97F3\u9891\u4E0E\u72B6\u6001\u3002"
    ]);
    const minutesHelp = helpCard("\u7EAA\u8981\u6574\u7406\u8BF4\u660E", [
      "\u6A21\u578B\u6765\u6E90\u4F18\u5148\u300COpenChamber \u670D\u52A1\u5546\u300D\uFF1A\u76F4\u63A5\u590D\u7528\u4F60\u5728 OpenChamber\u300C\u8BBE\u7F6E \u2192 \u670D\u52A1\u5546\u300D\u91CC\u914D\u597D\u7684\u670D\u52A1\u5546\u4E0E\u5BC6\u94A5\u3002",
      "\u670D\u52A1\u5546\u6E05\u5355\u6765\u81EA OpenCode \u7684\u914D\u7F6E\u4E0E\u9274\u6743\uFF0C\u70B9\u300C\u68C0\u6D4B\u670D\u52A1\u5546\u300D\u53EF\u91CD\u8BFB\uFF1B\u5BC6\u94A5\u7531 OpenChamber \u4FDD\u7BA1\uFF0C\u9762\u677F\u4E0D\u8BFB\u53D6\u660E\u6587\u3002",
      "\u670D\u52A1\u5546\u91CC\u9009\u4E0D\u51FA\u53EF\u7528\u6A21\u578B\u65F6\uFF0C\u53EF\u6539\u9009\u300COpenChamber \u5185\u7F6E\u6A21\u578B\u300D\uFF08\u5BBF\u4E3B Small Model\uFF09\uFF0C\u6216\u586B\u81EA\u5B9A\u4E49 OpenAI \u517C\u5BB9\u7AEF\u70B9\u3002",
      "\u63D0\u793A\u8BCD\u91CC\u7684\u5360\u4F4D\u7B26\u4F1A\u66FF\u6362\u6210\u672C\u6B21\u4F1A\u8BAE\u7684\u771F\u5B9E\u5185\u5BB9\uFF0C\u52A1\u5FC5\u4FDD\u7559\u300C\u53EA\u8F93\u51FA JSON\u300D\u7684\u8981\u6C42\u3002",
      "\u6A21\u578B\u914D\u7F6E\u5B58\u5728\u672C\u5730\u670D\u52A1\u91CC\uFF08service-config.json\uFF09\uFF0C\u300C\u81EA\u52A8\u751F\u6210\u7EAA\u8981\u300D\u5F00\u5173\u4FDD\u5B58\u5728\u5BBF\u4E3B\u6269\u5C55\u5B58\u50A8\u91CC\u3002"
    ]);
    const templateHelp = helpCard("\u4F1A\u8BAE\u7EAA\u8981\u6A21\u677F\u8BF4\u660E", [
      "\u6A21\u677F\u662F\u4E00\u4EFD\u666E\u901A\u7684 .docx\uFF1A\u8868\u683C\u3001\u5B57\u4F53\u3001\u9875\u7709\u9875\u811A\u90FD\u6309\u5B83\u6765\uFF0C\u5BFC\u51FA\u7684\u7EAA\u8981\u4E0D\u7528\u518D\u624B\u5DE5\u6392\u7248\u3002",
      "\u8981\u586B\u5185\u5BB9\u7684\u5730\u65B9\u5199\u5360\u4F4D\u7B26 {{\u5B57\u6BB5\u540D}}\uFF0C\u5B57\u6BB5\u4E0E\u300C\u786E\u8BA4\u4F1A\u8BAE\u5185\u5BB9\u300D\u9875\u4E00\u4E00\u5BF9\u5E94\uFF08\u89C1\u5361\u7247\u91CC\u7684\u5BF9\u7167\u8868\uFF09\u3002",
      "\u4E0A\u4F20\u540E\u4F1A\u76F4\u63A5\u542F\u7528\uFF1B\u540C\u540D\u6587\u4EF6\u518D\u4F20\u4E00\u6B21\u4F1A\u66FF\u6362\u6389\u65E7\u7684\u90A3\u4EFD\u3002",
      "\u300C\u4E0B\u8F7D\u300D\u53EF\u4EE5\u628A\u6A21\u677F\u53D6\u56DE Word \u91CC\u6539\uFF0C\u6539\u5B8C\u518D\u4F20\u56DE\u6765\u5373\u53EF\u3002",
      "\u6A21\u677F\u5B58\u5728\u672C\u5730\u670D\u52A1\u7684\u6570\u636E\u76EE\u5F55\uFF08data/minutes-templates\uFF09\u91CC\uFF0C\u548C\u4F1A\u8BAE\u8BB0\u5F55\u4E00\u8D77\u5907\u4EFD\u3002",
      "\u6A21\u677F\u5220\u5149\u3001\u6216\u6E32\u67D3\u5931\u8D25\u65F6\uFF0C\u5BFC\u51FA\u7684\u4F1A\u8BAE\u7EAA\u8981\u56DE\u9000\u5230\u5185\u7F6E\u6392\u7248\uFF0C\u4E0D\u4F1A\u6CA1\u6709\u6587\u4EF6\u3002"
    ]);
    const vpHelp = helpCard("\u58F0\u7EB9\u5E93\u8BF4\u660E", [
      "\u58F0\u7EB9\u5E93\u662F\u8DE8\u4F1A\u8BAE\u7684\uFF1A\u5E93\u91CC\u7684\u4EBA\u4E0B\u6B21\u4F1A\u8BAE\u4F1A\u88AB\u81EA\u52A8\u8BA4\u51FA\uFF0C\u4E0D\u7528\u518D\u70B9\u540D\u3002",
      "\u786E\u8BA4\u53C2\u4E0E\u4EBA\u65F6\u628A\u53D1\u8A00\u4EBA\u59D3\u540D\u6539\u5BF9\uFF0C\u8FD9\u4E00\u7C07\u58F0\u7EB9\u5C31\u81EA\u52A8\u5F55\u8FDB\u5E93\u91CC\uFF08\u540C\u4E00\u4E2A\u4EBA\u7684\u591A\u6BB5\u6837\u672C\u52A0\u6743\u5408\u5E76\uFF09\u3002",
      "\u300C\u58F0\u7EB9\u5411\u91CF\u5316\u63A5\u53E3\u300D\u7559\u7A7A\u65F6\uFF0C\u9000\u56DE\u7528\u8BC6\u522B\u670D\u52A1\u81EA\u5E26\u7684\u58F0\u7EB9\u4E0E\u8BF4\u8BDD\u4EBA\u6807\u7B7E\u3002",
      "\u6362\u5411\u91CF\u6A21\u578B\uFF08\u5982 titanet \u2192 CAM++\uFF09\u540E\u4E24\u6863\u9608\u503C\u5FC5\u987B\u91CD\u65B0\u6807\u5B9A\uFF0C\u5426\u5219\u4F1A\u8BA4\u9519\u4EBA\u3002",
      "\u5220\u6389\u58F0\u7EB9\u53EA\u662F\u4E0D\u518D\u81EA\u52A8\u8BA4\u51FA\u8FD9\u4E2A\u4EBA\uFF0C\u4E0D\u5F71\u54CD\u5DF2\u6709\u4F1A\u8BAE\u91CC\u5DF2\u786E\u8BA4\u7684\u540D\u5355\u3002"
    ]);
    const serviceHelp = helpCard("\u6570\u636E\u4E0E\u63A5\u5165", [
      "\u9762\u677F\u4E0D\u662F\u7531\u672C\u5730\u670D\u52A1\u6258\u7BA1\u65F6\uFF08\u4F8B\u5982\u7528 python -m http.server \u6253\u5F00 panel/\uFF09\uFF0C\u5728\u672C\u9875\u586B\u5165\u670D\u52A1\u5730\u5740\u4E0E\u4EE4\u724C\u3002",
      "\u4F1A\u8BAE\u3001\u53C2\u4E0E\u4EBA\u3001\u9010\u5B57\u8BB0\u5F55\u4E0E\u5F85\u529E\u5199\u5165 SQLite\uFF1B\u97F3\u9891\u6587\u4EF6\u5199\u5165\u672C\u673A\u6570\u636E\u76EE\u5F55\u3002",
      "\u300C\u5141\u8BB8\u672C\u673A\u7F51\u9875\u76F4\u63A5\u8BBF\u95EE\u6570\u636E\u5E93\u300D\u4F1A\u653E\u5BBD\u9650\u5236\uFF1A\u672C\u673A\u4EFB\u610F\u7F51\u9875\u90FD\u80FD\u8BFB\u5230\u4F1A\u8BAE\u6570\u636E\uFF0C\u6309\u9700\u5F00\u542F\u3002"
    ]);
    const vpRailCard = railCard("\u58F0\u7EB9\u5E93\u6982\u89C8");
    const vpRailCount = el2("span", "cm-rail-count", "\u8BFB\u53D6\u4E2D");
    vpRailCard.head.appendChild(vpRailCount);
    const vpRailBody = el2("div", "cm-config");
    vpRailCard.node.appendChild(vpRailBody);
    vpRailCard.node.appendChild(
      el2("div", "cm-rail-note", "\u9608\u503C\u5C31\u662F\u300C\u591A\u50CF\u624D\u7B97\u540C\u4E00\u4E2A\u4EBA\u300D\uFF1A\u5207\u5206\u8BF4\u8BDD\u4EBA\u4E0E\u81EA\u52A8\u8BA4\u4EBA\u90FD\u7528\u5B83\u3002")
    );
    const railCards = [
      keyCard.node,
      recordHelp,
      minutesHelp,
      templateHelp,
      vpRailCard.node,
      vpHelp,
      serviceHelp
    ];
    const railOf = {
      record: [keyCard.node, recordHelp],
      minutes: [keyCard.node, minutesHelp],
      template: [templateHelp],
      voiceprint: [vpRailCard.node, vpHelp],
      service: [serviceHelp]
    };
    rail.append(...railCards);
    const tabCards = {
      record: recordCard,
      minutes: minutesCard,
      template: templateCard,
      voiceprint: voiceprintCard,
      service: serviceCard
    };
    const tabLabels = {
      record: "\u5F55\u97F3\u8BBE\u7F6E",
      minutes: "\u7EAA\u8981\u6574\u7406\u8BBE\u7F6E",
      template: "\u4F1A\u8BAE\u7EAA\u8981\u6A21\u677F",
      voiceprint: "\u58F0\u7EB9\u5E93\u7BA1\u7406",
      service: "\u670D\u52A1\u4E0E\u6570\u636E\u5E93"
    };
    function selectTab(id) {
      tabs.update({ activeId: id });
      for (const tab of TAB_ORDER) tabCards[tab].classList.toggle("cm-hidden", tab !== id);
      const shown = railOf[id];
      for (const node of railCards) node.classList.toggle("cm-hidden", !shown.includes(node));
      if (id === "record" && draft.asr.source === "system") void refreshSystemAsr();
      if (id === "voiceprint") void refreshVoiceprints();
      if (id === "template") void refreshTemplates();
      if (id === "service") void loadDatabaseStatus();
    }
    const tabs = track(
      mountTabs(navTabs, {
        items: TAB_ORDER.map((tab) => ({ id: tab, label: tabLabels[tab] })),
        activeId: "record",
        onChange: (id) => selectTab(id)
      })
    );
    function paintState() {
      const system = draft.asr.source === "system";
      const ready2 = system ? Boolean(systemStt?.available) : asrReady(draft);
      const label = system && systemLoading ? "\u8BFB\u53D6\u4E2D" : ready2 ? "\u5DF2\u5C31\u7EEA" : "\u5F85\u914D\u7F6E";
      asrBadge2.update({ label, tone: ready2 ? "success" : "warning" });
      const vpReady = draft.asr.diarization && Boolean(draft.asr.embedEndpoint.trim());
      vpBadge.update({ label: vpReady ? "\u5DF2\u5C31\u7EEA" : "\u5F85\u914D\u7F6E", tone: vpReady ? "success" : "warning" });
      stateBadge.update({ label: dirty2 ? "\u672A\u4FDD\u5B58" : "\u5DF2\u4FDD\u5B58", tone: dirty2 ? "warning" : "neutral" });
      saveButton.update({ disabled: !dirty2 });
      vpSaveButton.update({ disabled: !dirty2 });
      if (voiceprints.length) paintVoiceprintRail();
    }
    function paintStructure() {
      const system = draft.asr.source === "system";
      systemBox.classList.toggle("cm-hidden", !system);
      for (const box of [modeBox, driverBox, endpointBox, modelNameBox, languageBox]) {
        box.classList.toggle("cm-hidden", system);
      }
      modelPathBox.classList.toggle("cm-hidden", system || !isLocalDriver(draft.asr.driver));
      for (const box of [diarizeEndpointBox, embedEndpointBox, voiceprintAcceptBox, voiceprintPossibleBox]) {
        box.classList.toggle("cm-hidden", !draft.asr.diarization);
      }
      vpOffStrip.node.classList.toggle("cm-hidden", draft.asr.diarization);
      paintSystem();
      paintState();
    }
    function paintSystem() {
      if (draft.asr.source !== "system") return;
      const snapshot = systemStt;
      if (systemLoading) {
        systemStrip.set("warning", "\u6B63\u5728\u8BFB\u53D6 OpenChamber \u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165\u2026");
      } else if (!snapshot) {
        systemStrip.set("warning", systemError || "\u6CA1\u6709\u8BFB\u5230 OpenChamber \u7684\u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165\u914D\u7F6E");
      } else if (snapshot.available) {
        const provider = snapshot.provider === "local" ? "\u672C\u5730\u6A21\u578B" : "OpenAI \u517C\u5BB9\u670D\u52A1";
        const note = snapshot.notes[0] ? ` \xB7 ${snapshot.notes[0]}` : "";
        systemStrip.set("success", `\u5DF2\u8BFB\u53D6\u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165 \xB7 ${provider} \xB7 ${snapshot.model || "\u9ED8\u8BA4\u6A21\u578B"}${note}`);
      } else {
        systemStrip.set("warning", snapshot.notes[0] || "OpenChamber \u7684\u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165\u5F53\u524D\u4E0D\u53EF\u7528");
      }
      const models = snapshot?.models ?? [];
      const selected = draft.asr.modelName || snapshot?.model || "";
      const options = models.map((item) => ({
        id: item.id,
        label: `${item.label || item.id}${item.installed ? "" : "\uFF08\u672A\u4E0B\u8F7D\uFF09"}`,
        hint: item.description || item.id
      }));
      if (selected && !options.some((option) => option.id === selected)) {
        options.unshift({ id: selected, label: selected, hint: "\u7CFB\u7EDF\u5F53\u524D\u6A21\u578B" });
      }
      if (!options.length) {
        options.push({ id: "__none__", label: "\u672A\u8BFB\u53D6\u5230\u6A21\u578B", hint: "" });
      }
      systemModelSelect.update({
        options,
        value: selected || options[0].id,
        disabled: systemLoading || !snapshot?.available
      });
      systemRefreshButton.update({ disabled: systemLoading });
      systemPathNote.textContent = snapshot?.settingsPath ? `\u8BFB\u53D6\u81EA ${snapshot.settingsPath}\uFF1B\u6A21\u578B\u4E0E\u5730\u5740\u7531 OpenChamber \u7684\u300C\u8BBE\u7F6E \u2192 \u8BED\u97F3\u300D\u7EF4\u62A4\uFF0C\u8FD9\u91CC\u4E0D\u9700\u8981\u518D\u586B\u6A21\u578B\u5730\u5740\u3002` : "\u6CA1\u6709\u627E\u5230 OpenChamber \u7684 settings.json\uFF1A\u8BF7\u786E\u8BA4 OpenChamber \u5DF2\u542F\u52A8\uFF0C\u5E76\u5728\u300C\u8BBE\u7F6E \u2192 \u8BED\u97F3\u300D\u91CC\u542F\u7528\u4E86\u8BED\u97F3\u5F55\u5165\u3002";
    }
    async function refreshSystemAsr(refresh = false) {
      if (!serviceReady()) {
        systemStt = null;
        systemLoading = false;
        systemError = "\u672C\u5730\u670D\u52A1\u5C1A\u672A\u63A5\u5165\uFF1A\u7CFB\u7EDF\u8BED\u97F3\u5F55\u5165\u9700\u8981\u7531\u672C\u5730\u670D\u52A1\u8BFB\u53D6";
        paintSystem();
        paintState();
        return;
      }
      systemLoading = true;
      systemError = "";
      paintSystem();
      paintState();
      try {
        systemStt = (await loadSystemAsr(refresh)).stt;
      } catch (error) {
        systemStt = null;
        systemError = describeServiceError(error);
      } finally {
        systemLoading = false;
        paintSystem();
        paintState();
      }
    }
    function markDirty() {
      dirty2 = true;
      paintState();
    }
    function applyDraft() {
      sourceSelect.update({ value: draft.asr.source });
      modeSelect.update({ value: draft.asr.mode });
      driverSelect.update({ options: [...asrDriverOptions(draft.asr.mode)], value: draft.asr.driver });
      endpointField.update({ value: draft.asr.endpoint });
      modelNameField.update({ value: draft.asr.modelName });
      modelPathField.update({ value: draft.asr.modelPath });
      languageSelect.update({ value: draft.asr.language });
      diarizationSwitch.update({ checked: draft.asr.diarization });
      diarizeEndpointField.update({ value: draft.asr.diarizeEndpoint });
      embedEndpointField.update({ value: draft.asr.embedEndpoint });
      voiceprintAcceptField.update({ value: String(draft.asr.voiceprintAccept) });
      voiceprintPossibleField.update({ value: String(draft.asr.voiceprintPossible) });
      autoMinutesSwitch.update({ checked: draft.llm.autoMinutes });
      paintStructure();
    }
    function paintKey() {
      const connection2 = hostConnection();
      keyStrip.set(
        connection2.connected ? "success" : "warning",
        connection2.connected ? `\u5DF2\u8FDE\u63A5${connection2.account ? ` \xB7 ${connection2.account}` : ""}` : "\u5C1A\u672A\u8BBE\u7F6E\u5BC6\u94A5"
      );
    }
    async function save(label) {
      if (label === "\u5F55\u97F3\u8BBE\u7F6E" && draft.asr.source === "system" && systemStt?.provider === "openai-compatible") {
        if (systemStt.serverUrl) draft.asr.diarizeEndpoint = systemStt.serverUrl;
      }
      const ok = await saveModelConfig(draft);
      if (!ok) {
        notify("error", "\u914D\u7F6E\u4FDD\u5B58\u5931\u8D25\uFF0C\u8BF7\u786E\u8BA4\u5DF2\u8FDE\u63A5 OpenChamber \u5BBF\u4E3B");
        return;
      }
      dirty2 = false;
      draft = cloneModelConfig(recordingModelConfig());
      applyDraft();
      notify("success", `${label}\u5DF2\u4FDD\u5B58`);
    }
    const unsubscribeModel = subscribeModelConfig(() => {
      if (dirty2) return;
      draft = cloneModelConfig(recordingModelConfig());
      applyDraft();
    });
    const unsubscribeConnection = subscribeConnection(paintKey);
    const unsubscribeMinutes = subscribeMinutesConfig(() => {
      if (!llmDirty && !promptsDirty) {
        llmDraft = minutesLlm();
        applyLlmDraft();
        promptsDraft = minutesPrompts();
        applyPromptsDraft();
      }
      paintLlmState();
    });
    onUnmount(() => {
      unsubscribeModel();
      unsubscribeConnection();
      unsubscribeMinutes();
    });
    paintStructure();
    paintKey();
    refreshLlmVisibility();
    paintLlmState();
    selectTab("record");
    if (draft.asr.source === "system") void refreshSystemAsr();
    void loadMinutesConfig();
    void loadProviders();
  }

  // src/pages/start.ts
  var STATUS_TONE3 = {
    \u5DF2\u5B8C\u6210: "success",
    \u5F85\u786E\u8BA4: "warning",
    \u5DF2\u5F52\u6863: "neutral",
    \u5F55\u97F3: "neutral",
    \u786E\u8BA4\u53C2\u4E0E\u4EBA: "warning",
    \u786E\u8BA4\u4F1A\u8BAE\u5185\u5BB9: "warning",
    \u83B7\u53D6\u4F1A\u8BAE\u6587\u4EF6: "info"
  };
  var HISTORY_PREVIEW_LIMIT = 5;
  var AUDIO_EXTENSIONS = [
    "wav",
    "wave",
    "mp3",
    "m4a",
    "aac",
    "flac",
    "ogg",
    "oga",
    "opus",
    "webm",
    "wma",
    "aiff",
    "aif",
    "amr",
    "caf",
    "3gp"
  ];
  var pick2 = null;
  function isAudioFile(file) {
    if (file.type.startsWith("audio/")) return true;
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    return AUDIO_EXTENSIONS.includes(extension);
  }
  function readAudioDuration(url) {
    return new Promise((resolve) => {
      const probe2 = new Audio();
      probe2.preload = "metadata";
      probe2.addEventListener(
        "loadedmetadata",
        () => resolve(Number.isFinite(probe2.duration) ? Math.round(probe2.duration * 1e3) : 0),
        { once: true }
      );
      probe2.addEventListener("error", () => resolve(0), { once: true });
      probe2.src = url;
    });
  }
  function mountStartPage(ctx) {
    const wrap = el2("div");
    const rail = el2("div", "cm-rail");
    ctx.workspace.append(wrap, rail);
    const hero = el2("section", "cm-hero");
    wrap.appendChild(hero);
    const micButton = el2("button", "cm-hero-mic");
    micButton.type = "button";
    micButton.title = "\u5F00\u59CB\u5F55\u97F3";
    micButton.setAttribute("aria-label", "\u5F00\u59CB\u5F55\u97F3");
    micButton.append(el2("span", "cm-hero-mic-ring"), el2("span", "cm-hero-mic-ring"));
    const micCircle = el2("span", "cm-hero-mic-circle");
    micCircle.appendChild(icon2("mic", 54));
    micButton.appendChild(micCircle);
    micButton.addEventListener("click", start);
    hero.appendChild(micButton);
    hero.appendChild(el2("p", "cm-hero-hint", "\u70B9\u51FB\u4E0A\u65B9\u6309\u94AE\u5F00\u59CB\u5F55\u97F3"));
    const clock = el2("div", "cm-hero-clock", formatDateTime());
    hero.appendChild(clock);
    const clockTimer = window.setInterval(() => {
      clock.textContent = formatDateTime();
    }, 1e3);
    onUnmount(() => window.clearInterval(clockTimer));
    const chips = el2("div", "cm-chiprow cm-hero-chips");
    chips.append(chipNode("wave", "\u5B9E\u65F6\u8F6C\u5199"), chipNode("users", "\u53C2\u4E0E\u4EBA\u786E\u8BA4"), chipNode("file", "\u4F1A\u8BAE\u6587\u4EF6"));
    hero.appendChild(chips);
    const historyCard = railCard("\u6700\u8FD1\u5386\u53F2\u4F1A\u8BAE");
    const historyCount = el2("span", "cm-rail-count", "\u8BFB\u53D6\u4E2D");
    historyCard.head.appendChild(historyCount);
    const historyBox = el2("div", "cm-history");
    historyCard.node.appendChild(historyBox);
    const historyNote = el2("div", "cm-rail-note", "\u6B63\u5728\u8BFB\u53D6\u672C\u5730\u4F1A\u8BAE\u8BB0\u5F55\u2026");
    historyCard.node.appendChild(historyNote);
    const historyMore = el2("div", "cm-history-more cm-hidden");
    historyCard.node.appendChild(historyMore);
    rail.appendChild(historyCard.node);
    let historyList = null;
    let historyMoreHandle = null;
    onUnmount(() => {
      historyList?.dispose();
      historyList = null;
      historyMoreHandle?.dispose();
      historyMoreHandle = null;
    });
    function paintHistoryMore(total) {
      const visible = total > HISTORY_PREVIEW_LIMIT;
      historyMore.classList.toggle("cm-hidden", !visible);
      if (!visible) return;
      historyMoreHandle?.dispose();
      historyMoreHandle = track(
        mountButton(historyMore, {
          label: "\u67E5\u770B\u66F4\u591A",
          variant: "outline",
          size: "sm",
          onClick: () => ctx.go("meetings")
        })
      );
    }
    function paintHistoryEmpty(title, body) {
      const emptyBox = el2("div");
      historyBox.replaceChildren(emptyBox);
      void mountEmpty(emptyBox, { title, body });
    }
    async function loadHistory() {
      if (!serviceReady()) {
        const reason = await describeServiceUnavailable();
        historyCount.textContent = "\u4E0D\u53EF\u7528";
        paintHistoryEmpty("\u672C\u5730\u6570\u636E\u5E93\u4E0D\u53EF\u7528", "\u8FD8\u6CA1\u6709\u8FDE\u4E0A\u672C\u5730\u670D\u52A1\u3002");
        historyNote.textContent = reason;
        paintHistoryMore(0);
        return;
      }
      try {
        const meetings = await loadMeetingLibrary(20);
        historyCount.textContent = `${meetings.length} \u573A`;
        if (!meetings.length) {
          paintHistoryEmpty("\u8FD8\u6CA1\u6709\u4F1A\u8BAE\u8BB0\u5F55", "\u5B8C\u6210\u4E00\u6B21\u5F55\u97F3\u540E\uFF0C\u4F1A\u8BAE\u4F1A\u81EA\u52A8\u5199\u5165\u672C\u5730\u6570\u636E\u5E93\u3002");
          historyNote.textContent = "";
          paintHistoryMore(0);
          return;
        }
        const recent = meetings.slice(0, HISTORY_PREVIEW_LIMIT);
        const items = recent.map((entry) => ({
          id: entry.id,
          title: entry.title,
          subtitle: `${entry.date} \xB7 ${entry.location}`,
          meta: formatTimer(entry.durationMs),
          badge: { label: entry.status, tone: STATUS_TONE3[entry.status] }
        }));
        historyBox.replaceChildren();
        historyList = mountList(historyBox, {
          items,
          selectedId: null,
          ariaLabel: "\u6700\u8FD1\u5386\u53F2\u4F1A\u8BAE",
          emptyText: "\u8FD8\u6CA1\u6709\u4F1A\u8BAE\u8BB0\u5F55",
          onSelect: (id) => void openMeeting(id)
        });
        paintHistoryMore(meetings.length);
        historyNote.textContent = "";
      } catch (error) {
        historyCount.textContent = "\u8BFB\u53D6\u5931\u8D25";
        paintHistoryEmpty("\u8BFB\u53D6\u4F1A\u8BAE\u8BB0\u5F55\u5931\u8D25", describeServiceError(error));
        historyNote.textContent = describeServiceError(error);
        paintHistoryMore(0);
      }
    }
    const uploadCard = railCard("\u4E0A\u4F20\u97F3\u9891\u8F6C\u6587\u5B57");
    uploadCard.head.appendChild(el2("span", "cm-rail-count", "\u652F\u6301\u62D6\u62FD"));
    const uploadBody = el2("div", "cm-upload");
    uploadCard.node.appendChild(uploadBody);
    const fileInput = el2("input", "cm-hidden");
    fileInput.type = "file";
    fileInput.accept = `audio/*,${AUDIO_EXTENSIONS.map((extension) => `.${extension}`).join(",")}`;
    fileInput.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      if (file) selectFile(file);
      fileInput.value = "";
    });
    uploadCard.node.appendChild(fileInput);
    const uploadActions = el2("div", "cm-upload-actions");
    const convertBox = el2("div", "cm-upload-main");
    const discardBox = el2("div");
    uploadActions.append(convertBox, discardBox);
    uploadCard.node.appendChild(uploadActions);
    const convertButton = track(
      mountButton(convertBox, {
        label: "\u5F00\u59CB\u8F6C\u6587\u5B57",
        size: "sm",
        disabled: true,
        onClick: () => convert()
      })
    );
    discardBox.appendChild(iconButton("trash", "\u79FB\u9664\u5DF2\u9009\u97F3\u9891", () => clearPick()));
    uploadCard.node.appendChild(
      el2("div", "cm-rail-note", "\u4E0A\u4F20\u7684\u97F3\u9891\u4F1A\u52A0\u5165\u672C\u6B21\u4F1A\u8BAE\u7684\u5F55\u97F3\u6587\u4EF6\uFF0C\u5E76\u4F7F\u7528\u300C\u540E\u53F0\u7BA1\u7406 \u2192 \u5F55\u97F3\u8BBE\u7F6E\u300D\u91CC\u7684\u8BED\u97F3\u8F6C\u6587\u5B57\u6A21\u578B\u8F6C\u4E3A\u6587\u5B57\u3002")
    );
    rail.appendChild(uploadCard.node);
    const swallowDrag = (event) => event.preventDefault();
    document.addEventListener("dragover", swallowDrag);
    document.addEventListener("drop", swallowDrag);
    onUnmount(() => {
      document.removeEventListener("dragover", swallowDrag);
      document.removeEventListener("drop", swallowDrag);
    });
    function paintUpload() {
      uploadBody.replaceChildren(pick2 ? buildPickedRow() : buildDropZone());
      if (pick2) uploadBody.appendChild(el2("div", "cm-file-hint", "\u62D6\u62FD\u65B0\u7684\u97F3\u9891\u6587\u4EF6\u5373\u53EF\u66FF\u6362"));
      convertButton.update({ disabled: !pick2 });
      discardBox.classList.toggle("cm-hidden", !pick2);
    }
    function wireDropTarget(node) {
      node.addEventListener("dragover", (event) => {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
        node.dataset.over = "true";
      });
      node.addEventListener("dragleave", () => {
        delete node.dataset.over;
      });
      node.addEventListener("drop", (event) => {
        event.preventDefault();
        delete node.dataset.over;
        const file = event.dataTransfer?.files?.[0];
        if (file) selectFile(file);
      });
    }
    function buildDropZone() {
      const drop = el2("div", "cm-drop");
      drop.tabIndex = 0;
      drop.setAttribute("role", "button");
      drop.setAttribute("aria-label", "\u4E0A\u4F20\u97F3\u9891\u6587\u4EF6");
      const badge = el2("span", "cm-drop-icon");
      badge.appendChild(icon2("upload", 20));
      drop.appendChild(badge);
      drop.appendChild(el2("div", "cm-drop-title", "\u62D6\u62FD\u97F3\u9891\u6587\u4EF6\u5230\u8FD9\u91CC"));
      drop.appendChild(el2("div", "cm-drop-hint", "\u652F\u6301 wav\u3001mp3\u3001m4a \u7B49\u683C\u5F0F\uFF0C\u4E5F\u53EF\u70B9\u51FB\u9009\u62E9\u6587\u4EF6"));
      drop.addEventListener("click", () => fileInput.click());
      drop.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        fileInput.click();
      });
      wireDropTarget(drop);
      return drop;
    }
    function buildPickedRow() {
      const row = el2("div", "cm-file");
      wireDropTarget(row);
      row.title = "\u62D6\u62FD\u65B0\u7684\u97F3\u9891\u6587\u4EF6\u5373\u53EF\u66FF\u6362";
      const badge = el2("span", "cm-file-icon");
      badge.appendChild(icon2("wave", 16));
      row.appendChild(badge);
      const main = el2("div", "cm-file-main");
      main.appendChild(el2("div", "cm-file-name", pick2?.name ?? ""));
      const duration = pick2?.durationMs ? formatTimer(pick2.durationMs) : "\u8BFB\u53D6\u65F6\u957F\u4E2D";
      main.appendChild(el2("div", "cm-file-meta", `${formatBytes(pick2?.sizeBytes ?? 0)} \xB7 ${duration}`));
      row.appendChild(main);
      return row;
    }
    function selectFile(file) {
      if (!isAudioFile(file)) {
        notify("error", `\u4EC5\u652F\u6301\u97F3\u9891\u6587\u4EF6 \xB7 ${file.name}`);
        return;
      }
      if (pick2?.url && !pick2.recordingId) URL.revokeObjectURL(pick2.url);
      const url = URL.createObjectURL(file);
      pick2 = { name: file.name, sizeBytes: file.size, durationMs: 0, url, recordingId: null };
      paintUpload();
      void readAudioDuration(url).then((durationMs) => {
        if (!pick2 || pick2.url !== url) return;
        pick2.durationMs = durationMs;
        if (uploadBody.isConnected) paintUpload();
      });
    }
    function clearPick() {
      if (!pick2) return;
      if (pick2.url && !pick2.recordingId) URL.revokeObjectURL(pick2.url);
      pick2 = null;
      paintUpload();
    }
    function convert() {
      if (!pick2) return;
      if (!pick2.recordingId) {
        const recording = addRecording({
          name: pick2.name,
          durationMs: pick2.durationMs,
          sizeBytes: pick2.sizeBytes,
          url: pick2.url
        });
        pick2.recordingId = recording.id;
      }
      resetPipeline();
      notify("success", `\u5DF2\u4E0A\u4F20\u300A${pick2.name}\u300B\uFF0C\u5F00\u59CB\u8F6C\u5199\u6587\u5B57`);
      ctx.go("audio");
    }
    function start() {
      resetPipeline();
      startNewMeeting();
      ctx.go("record");
      void startRecording();
    }
    async function openMeeting(id) {
      try {
        const meeting = await openStoredMeeting(id);
        historyList?.update({ selectedId: id });
        ctx.refreshTitle();
        ctx.refreshChrome();
        notify("info", `\u5DF2\u8F7D\u5165\u300A${meeting.title}\u300B`);
        ctx.go(resumeStep());
      } catch (error) {
        notify("error", `\u8F7D\u5165\u4F1A\u8BAE\u5931\u8D25 \xB7 ${describeServiceError(error)}`);
      }
    }
    paintUpload();
    void loadHistory();
  }

  // src/pages/index.ts
  var VIEWS = {
    start: mountStartPage,
    record: mountRecordPage,
    audio: (ctx) => mountAiStagePage(ctx, "audio"),
    people: mountPeoplePage,
    minutes: (ctx) => mountAiStagePage(ctx, "minutes"),
    content: mountContentPage,
    output: (ctx) => mountAiStagePage(ctx, "output"),
    files: mountFilesPage,
    meetings: mountMeetingsPage,
    settings: mountSettingsPage
  };

  // src/app/shell.ts
  var root = document.getElementById("root");
  var appNode = null;
  var meetingBar = null;
  var stepButtons = [];
  var footerRefs = null;
  var currentView = "start";
  function buildShell() {
    const app = el2("div", "cm-app");
    app.dataset.view = currentView;
    const topbar = el2("div", "cm-topbar");
    const brandButton = el2("button", "cm-brand");
    brandButton.type = "button";
    brandButton.title = "\u8FD4\u56DE\u9996\u9875";
    brandButton.setAttribute("aria-label", "\u8FD4\u56DE\u9996\u9875");
    brandButton.addEventListener("click", () => go("start"));
    const mark = el2("div", "cm-brand-mark");
    mark.appendChild(icon2("meeting", 18));
    brandButton.appendChild(mark);
    const brand = el2("div", "cm-brand-text");
    brand.appendChild(el2("div", "cm-brand-name", "\u4F1A\u8BAE"));
    brandButton.appendChild(brand);
    topbar.appendChild(brandButton);
    const meeting = el2("div", "cm-topbar-meeting");
    const title = el2("span", "cm-meeting-title");
    const titleText = el2("span", "cm-meeting-title-text");
    title.append(el2("span", "cm-meeting-title-label", "\u6807\u9898\uFF1A"), titleText);
    const meta = el2("span", "cm-kicker cm-meeting-status");
    meta.dataset.tone = "idle";
    const metaText = el2("span");
    meta.append(el2("span", "cm-dot"), metaText);
    meeting.append(title, meta);
    const meetingActions = el2("div", "cm-meeting-actions");
    meetingActions.append(topbarButton("list", "\u4F1A\u8BAE\u5217\u8868", () => go("meetings")));
    meeting.appendChild(meetingActions);
    topbar.appendChild(meeting);
    const configButton = el2("button", "cm-iconbtn");
    configButton.type = "button";
    configButton.title = "\u540E\u53F0\u7BA1\u7406";
    configButton.setAttribute("aria-label", "\u540E\u53F0\u7BA1\u7406");
    configButton.appendChild(icon2("settings", 16));
    configButton.addEventListener("click", () => go("settings"));
    topbar.appendChild(configButton);
    const modeButton = el2("button", "cm-iconbtn cm-modebtn");
    modeButton.type = "button";
    modeButton.addEventListener("click", () => {
      const info2 = runtimeInfo();
      notify("info", `${info2.summary} \xB7 ${info2.details.join("\uFF1B")}`);
    });
    topbar.appendChild(modeButton);
    const paintMode = () => {
      const info2 = runtimeInfo();
      modeButton.dataset.mode = info2.mode;
      modeButton.title = [info2.summary, ...info2.details].join("\n");
      modeButton.setAttribute("aria-label", info2.summary);
      modeButton.replaceChildren(icon2(info2.mode === "extension" ? "plug" : "window", 16));
    };
    paintMode();
    subscribeRuntime(paintMode);
    app.appendChild(topbar);
    meetingBar = { title, titleText, meta, metaText };
    const steps = el2("div", "cm-steps");
    stepButtons = [];
    let manualNo = 0;
    WIZARD_STEPS.forEach((step, index) => {
      if (step.kind === "ai") {
        const chip = el2("button", "cm-ai-step");
        chip.type = "button";
        chip.dataset.step = step.id;
        chip.dataset.state = "todo";
        chip.title = step.hint;
        chip.setAttribute("aria-label", step.label);
        const badge = el2("span", "cm-ai-step-icon");
        badge.appendChild(icon2(step.icon ?? "sparkles", 13));
        chip.append(badge, el2("span", "cm-ai-step-label", step.label));
        chip.addEventListener("click", () => go(step.id));
        steps.appendChild(chip);
        stepButtons.push({ node: chip, id: step.id, kind: "ai" });
      } else {
        manualNo += 1;
        const button2 = el2("button", "cm-step");
        button2.type = "button";
        button2.dataset.step = step.id;
        button2.title = step.hint;
        button2.appendChild(el2("span", "cm-step-num", String(manualNo)));
        const text3 = el2("span", "cm-step-text");
        text3.appendChild(el2("span", "cm-step-title", step.label));
        text3.appendChild(el2("span", "cm-step-status", "\u5F85\u5F00\u59CB"));
        button2.appendChild(text3);
        button2.addEventListener("click", () => go(step.id));
        steps.appendChild(button2);
        stepButtons.push({ node: button2, id: step.id, kind: "manual" });
      }
      if (index < WIZARD_STEPS.length - 1) {
        const sep = el2("span", "cm-step-sep");
        sep.appendChild(icon2("chevronRightSm", 14));
        steps.appendChild(sep);
      }
    });
    app.appendChild(steps);
    const workspace = el2("div", "cm-workspace cm-scroll");
    workspace.id = "cm-workspace";
    app.appendChild(workspace);
    const footer = el2("div", "cm-footer");
    const info = el2("div", "cm-footer-info", "");
    footer.appendChild(info);
    const buttons = el2("div", "cm-footer-buttons");
    const prevBox = el2("div");
    const nextBox = el2("div");
    buttons.append(prevBox, nextBox);
    footer.appendChild(buttons);
    app.appendChild(footer);
    root.replaceChildren(app);
    appNode = app;
    const prev = mountButton(prevBox, {
      label: "\u4E0A\u4E00\u6B65",
      variant: "outline",
      size: "sm",
      onClick: () => {
        const step = stepOfView(currentView);
        if (!step) return;
        const target = previousManualStep(step);
        go(target ? target.id : "start");
      }
    });
    const next = mountButton(nextBox, {
      label: "\u4E0B\u4E00\u6B65",
      size: "sm",
      onClick: () => {
        const step = stepOfView(currentView);
        if (!step) return;
        if (isManualStep(step) && markStepConfirmed(step)) void persistProgress(step);
        startFollowingStage(step);
        const target = nextManualStep(step);
        if (target) go(target.id);
      }
    });
    footerRefs = { node: footer, info, prevBox, prev, nextBox, next };
    subscribeRecorder(() => {
      paintMeetingBar();
      paintStepper();
    });
    subscribePipeline(() => {
      paintStepper();
      paintFooter();
      paintMeetingBar();
    });
  }
  function topbarButton(name, label, onClick) {
    const button2 = el2("button", "cm-topbar-btn");
    button2.type = "button";
    button2.title = label;
    button2.setAttribute("aria-label", label);
    button2.appendChild(icon2(name, 15));
    button2.appendChild(el2("span", "cm-topbar-btn-label", label));
    button2.addEventListener("click", onClick);
    return button2;
  }
  function paintMeetingBar() {
    if (!meetingBar) return;
    const pending = isTitlePending();
    meetingBar.titleText.textContent = pending ? "\u672A\u786E\u8BA4" : state.title.trim();
    meetingBar.title.dataset.pending = String(pending);
    meetingBar.title.title = pending ? "\u672C\u6B21\u4F1A\u8BAE\u5C1A\u672A\u751F\u6210\u6807\u9898\uFF0C\u53EF\u5728\u300C\u786E\u8BA4\u4F1A\u8BAE\u5185\u5BB9\u300D\u4E2D\u586B\u5199" : state.title.trim();
    const status = meetingStatus();
    meetingBar.meta.dataset.tone = status.tone;
    meetingBar.metaText.textContent = status.text;
  }
  function paintStepper() {
    const active2 = stepOfView(currentView);
    let manualNo = 0;
    for (const { node, id, kind } of stepButtons) {
      node.dataset.step = id;
      const stage = kind === "ai" ? id : null;
      const status = wizardStepStatus(id);
      const running = stage !== null && stageStatus(stage) === "running";
      const nextState = running ? "running" : status.state;
      const changed = node.dataset.state !== nextState;
      node.dataset.state = nextState;
      node.disabled = status.locked;
      const step = wizardStep(id);
      const previous = previousManualStep(id);
      const hint = status.locked && previous ? `\uFF08\u5148\u5B8C\u6210\u300C${previous.label}\u300D\uFF09` : "";
      node.title = `${step?.label ?? ""}\uFF1A${status.text}${hint}`;
      node.setAttribute("aria-label", node.title);
      if (stage !== null) {
        node.dataset.active = String(id === active2);
        if (changed) {
          const badge = node.querySelector(".cm-ai-step-icon");
          badge.replaceChildren(
            icon2(running ? "loading" : status.state === "done" ? "check" : step?.icon ?? "sparkles", 13)
          );
        }
        continue;
      }
      manualNo += 1;
      node.dataset.current = String(id === active2);
      if (changed) {
        const num3 = node.querySelector(".cm-step-num");
        num3.replaceChildren(status.state === "done" ? icon2("check", 13) : el2("span", void 0, String(manualNo)));
      }
      const text3 = node.querySelector(".cm-step-status");
      if (text3.textContent !== status.text) text3.textContent = status.text;
    }
  }
  function paintFooter() {
    if (!footerRefs) return;
    const step = stepOfView(currentView);
    const onAiStage = step !== null && kindOf(step) === "ai";
    footerRefs.node.classList.toggle("cm-hidden", onAiStage);
    if (onAiStage) return;
    if (!step) {
      footerRefs.info.textContent = "\u65B0\u4F1A\u8BAE";
      footerRefs.prevBox.classList.remove("cm-hidden");
      footerRefs.nextBox.classList.remove("cm-hidden");
      footerRefs.prev.update({ label: "\u4E0A\u4E00\u6B65", disabled: true });
      footerRefs.next.update({ label: "\u4E0B\u4E00\u6B65", disabled: true });
      return;
    }
    const manualNo = MANUAL_STEPS.findIndex((item) => item.id === step);
    footerRefs.info.textContent = `\u6B65\u9AA4 ${manualNo + 1} / ${MANUAL_STEPS.length} \xB7 ${wizardStep(step)?.label}`;
    const previous = previousManualStep(step);
    footerRefs.prevBox.classList.toggle("cm-hidden", !previous);
    footerRefs.prev.update({ disabled: false, label: "\u4E0A\u4E00\u6B65" });
    footerRefs.nextBox.classList.remove("cm-hidden");
    const last = !nextManualStep(step);
    footerRefs.nextBox.classList.toggle("cm-hidden", last);
    footerRefs.next.update({ disabled: !wizardStepReady(step) });
  }
  function kindOf(id) {
    return wizardStep(id)?.kind ?? "manual";
  }
  function startFollowingStage(step) {
    const stage = followingAiStage(step);
    if (stage) startStage(stage);
  }
  function viewContext(workspace) {
    return {
      workspace,
      go,
      refreshTitle: () => paintMeetingBar(),
      refreshChrome: () => {
        paintStepper();
        paintFooter();
        paintMeetingBar();
      }
    };
  }
  function go(view, force = false) {
    const workspace = root.querySelector("#cm-workspace");
    if (!workspace) return;
    if (isWizardStep(view) && wizardStepStatus(view).locked) view = resumeStep();
    if (!force && currentView === view && workspace.childElementCount) return;
    currentView = view;
    if (appNode) {
      appNode.dataset.view = view;
      appNode.dataset.step = stepOfView(view) ?? "none";
    }
    clearTracked();
    workspace.replaceChildren();
    workspace.scrollTop = 0;
    VIEWS[view](viewContext(workspace));
    paintStepper();
    paintFooter();
    paintMeetingBar();
  }
  function refreshMeetingBar() {
    paintMeetingBar();
  }
  var mounted = false;
  function mountApp() {
    if (mounted) return;
    mounted = true;
    buildShell();
    go(currentView);
  }

  // src/main.ts
  var BOOT_DELAY_MS = 700;
  var booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    mountApp();
  }
  initHost(() => {
    refreshMeetingBar();
    void loadModelConfig();
  });
  void loadModelConfig();
  void initDirectService().then(async () => {
    await adoptActiveCapture().catch(() => void 0);
    await loadMinutesConfig().catch(() => void 0);
    window.setTimeout(boot, BOOT_DELAY_MS);
  });
  window.addEventListener("beforeunload", () => {
    disposeRecorder();
    disposeHost();
  });
})();
