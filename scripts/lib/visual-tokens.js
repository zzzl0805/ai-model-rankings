'use strict';
/* v2.10 视觉令牌单一契约源：tokens 期望值、对比度矩阵、旧色黑名单、组件白名单。
 * 被 scripts/check_visual_tokens.js 与 scripts/check_quiet_ui.js 共享，避免双份期望漂移。 */

const EXPECT_TOK = {
  '--q-bg': '#EEF3F5',
  '--q-surface': '#FCFEFD',
  '--q-soft': '#E4EEF1',
  '--q-soft-2': '#F4F8F9',
  '--q-ink': '#17282E',
  '--q-ink-2': '#40555C',
  '--q-muted': '#556B72',
  '--q-line': '#D7E4E8',
  '--q-line-2': '#C9DBE0',
  '--q-control': '#6E878E',
  '--q-blue': '#225E8E',
  '--q-blue-active': '#184A70',
  '--q-blue-soft': '#E3EEF5',
  '--q-blue-tint': '#EEF5F9',
  '--q-blue-border': '#C3D8E7',
  '--q-on-blue': '#FFFFFF',
  '--q-amber': '#B45309',
  '--q-amber-soft': '#FBF3E5',
  '--q-amber-ink': '#8A4B0F',
  '--q-green': '#1B7356',
  '--q-green-soft': '#E4F2EC',
  '--q-red': '#B42318',
  '--q-red-soft': '#FAEEEB',
  '--q-switch-off': '#6E878E',
  '--q-mask': 'rgba(23, 40, 46, .32)',
  '--q-seg-shadow': '0 1px 3px rgba(23, 40, 46, .10)',
  '--q-knob-shadow': '0 1px 2px rgba(23, 40, 46, .18)',
  '--q-grad-hero': 'linear-gradient(180deg, #E8F1F3 0%, #EEF3F5 55%, #EEF3F5 100%)',
  '--q-grad-card': 'linear-gradient(180deg, #FCFEFD 0%, #F7FBFC 100%)',
  '--q-card-shadow': '0 6px 22px rgba(23, 52, 72, .06)',
  '--q-card-shadow-lift': '0 10px 28px rgba(23, 52, 72, .08)',
  '--q-cta-shadow': '0 6px 16px rgba(34, 94, 142, .20)',
  '--q-inset-highlight': 'inset 0 1px 0 rgba(255, 255, 255, .16)',
  '--q-lin-canvas': '#F7F8FA',
  '--q-lin-surface-1': '#FFFFFF',
  '--q-lin-surface-2': '#F1F3FF',
  '--q-lin-surface-3': '#EEF0F5',
  '--q-lin-ink': '#14161F',
  '--q-lin-ink-muted': '#3F4756',
  '--q-lin-ink-subtle': '#5E6675',
  '--q-lin-accent': '#5E6AD2',
  '--q-lin-accent-hover': '#4B55B8',
  '--q-lin-accent-text': '#4B55B8',
  '--q-lin-on-accent': '#FFFFFF',
  '--q-lin-hairline': '#E4E7EE',
  '--q-lin-hairline-strong': '#CFD4DF',
  '--q-lin-accent-soft': '#E7E9FF',
  '--q-lin-mark': '#6C77DC',
  '--q-lin-control': '#6E788A',
  '--q-lin-success-text': '#126B42',
  '--q-lin-danger-text': '#A62A22',
  '--q-lin-warn-text': '#87500F',
  '--q-lin-mask': 'rgba(20, 22, 31, .38)',
};

const CONTRAST_PAIRS = [
  ['ink/surface', '--q-ink', '--q-surface', 4.5],
  ['ink/bg', '--q-ink', '--q-bg', 4.5],
  ['ink2/surface', '--q-ink-2', '--q-surface', 4.5],
  ['ink2/bg', '--q-ink-2', '--q-bg', 4.5],
  ['ink2/grad0', '--q-ink-2', '#E8F1F3', 4.5],
  ['muted/surface', '--q-muted', '--q-surface', 4.5],
  ['muted/bg', '--q-muted', '--q-bg', 4.5],
  ['muted/soft', '--q-muted', '--q-soft', 4.5],
  ['muted/soft-2', '--q-muted', '--q-soft-2', 4.5],
  ['muted/blue-soft', '--q-muted', '--q-blue-soft', 4.5],
  ['muted/grad0', '--q-muted', '#E8F1F3', 4.5],
  ['blue/surface', '--q-blue', '--q-surface', 4.5],
  ['blue/bg', '--q-blue', '--q-bg', 4.5],
  ['blue/soft', '--q-blue', '--q-soft', 4.5],
  ['blue/blue-soft', '--q-blue', '--q-blue-soft', 4.5],
  ['blue/grad0', '--q-blue', '#E8F1F3', 4.5],
  ['on-blue/blue', '--q-on-blue', '--q-blue', 4.5],
  ['on-blue/blue-active', '--q-on-blue', '--q-blue-active', 4.5],
  ['blue-soft/blue-active', '--q-blue-soft', '--q-blue-active', 4.5],
  ['green-soft/blue-active', '--q-green-soft', '--q-blue-active', 4.5],
  ['blue-border/blue-active', '--q-blue-border', '--q-blue-active', 3],
  ['amber-ink/amber-soft', '--q-amber-ink', '--q-amber-soft', 4.5],
  ['amber-ink/soft', '--q-amber-ink', '--q-soft', 4.5],
  ['amber-ink/surface', '--q-amber-ink', '--q-surface', 4.5],
  ['amber/surface', '--q-amber', '--q-surface', 4.5],
  ['green/surface', '--q-green', '--q-surface', 4.5],
  ['green/green-soft', '--q-green', '--q-green-soft', 4.5],
  ['green/bg', '--q-green', '--q-bg', 4.5],
  ['red/surface', '--q-red', '--q-surface', 4.5],
  ['red/red-soft', '--q-red', '--q-red-soft', 4.5],
  ['control/surface', '--q-control', '--q-surface', 3],
  ['control/bg', '--q-control', '--q-bg', 3],
  ['control/soft', '--q-control', '--q-soft', 3],
  ['control/blue-soft', '--q-control', '--q-blue-soft', 3],
  ['lin ink/canvas', '--q-lin-ink', '--q-lin-canvas', 4.5],
  ['lin ink/canvas2', '--q-lin-ink', '--q-lin-surface-2', 4.5],
  ['lin ink-muted/canvas', '--q-lin-ink-muted', '--q-lin-canvas', 4.5],
  ['lin ink-muted/surface-1', '--q-lin-ink-muted', '--q-lin-surface-1', 4.5],
  ['lin ink-muted/surface-2', '--q-lin-ink-muted', '--q-lin-surface-2', 4.5],
  ['lin subtle/canvas', '--q-lin-ink-subtle', '--q-lin-canvas', 4.5],
  ['lin subtle/surface-1', '--q-lin-ink-subtle', '--q-lin-surface-1', 4.5],
  ['lin subtle/surface-2', '--q-lin-ink-subtle', '--q-lin-surface-2', 4.5],
  ['lin subtle/accent-soft', '--q-lin-ink-subtle', '--q-lin-accent-soft', 4.5],
  ['lin accent-text/canvas', '--q-lin-accent-text', '--q-lin-canvas', 4.5],
  ['lin accent-text/surface-1', '--q-lin-accent-text', '--q-lin-surface-1', 4.5],
  ['lin accent-text/surface-2', '--q-lin-accent-text', '--q-lin-surface-2', 4.5],
  ['lin accent-text/accent-soft', '--q-lin-accent-text', '--q-lin-accent-soft', 4.5],
  ['lin on-accent/accent', '--q-lin-on-accent', '--q-lin-accent', 4.5],
  ['lin accent-hover/canvas', '--q-lin-accent-hover', '--q-lin-canvas', 4.5],
  ['lin success/surface-1', '--q-lin-success-text', '--q-lin-surface-1', 4.5],
  ['lin success/surface-2', '--q-lin-success-text', '--q-lin-surface-2', 4.5],
  ['lin success/surface-3', '--q-lin-success-text', '--q-lin-surface-3', 4.5],
  ['lin success/accent-soft', '--q-lin-success-text', '--q-lin-accent-soft', 4.5],
  ['lin danger/surface-1', '--q-lin-danger-text', '--q-lin-surface-1', 4.5],
  ['lin danger/surface-2', '--q-lin-danger-text', '--q-lin-surface-2', 4.5],
  ['lin danger/surface-3', '--q-lin-danger-text', '--q-lin-surface-3', 4.5],
  ['lin danger/accent-soft', '--q-lin-danger-text', '--q-lin-accent-soft', 4.5],
  ['lin warn/surface-1', '--q-lin-warn-text', '--q-lin-surface-1', 4.5],
  ['lin warn/surface-2', '--q-lin-warn-text', '--q-lin-surface-2', 4.5],
  ['lin warn/surface-3', '--q-lin-warn-text', '--q-lin-surface-3', 4.5],
  ['lin warn/accent-soft', '--q-lin-warn-text', '--q-lin-accent-soft', 4.5],
  ['lin control/surface-1', '--q-lin-control', '--q-lin-surface-1', 3],
  ['lin control/canvas', '--q-lin-control', '--q-lin-canvas', 3],
  ['lin mark/canvas', '--q-lin-mark', '--q-lin-canvas', 3],
];

// 不再使用的前 v2.9/更早调色板（不含仍属新色板的 #B45309/#B42318 等）
const OLD_COLORS = [
  '#F7F7F5', '#17181A', '#4B4E54', '#66696F', '#1D4ED8', '#EEF4FF', '#F4F7FF',
  '#767B83', '#F1F1EF', '#F5F5F3', '#ECECEA', '#E4E4E0', '#C7D7FE', '#9A3412',
  '#FDF3E7', '#0F172A', '#0F5EF0', '#C8A24A', '#5B6675', '#66707C', '#EEF3FF',
  '#E5EAF2', '#F5F7FA', '#F6F7F9', '#E4E8EE', '#F1F5F9', '#D9D9D5', '#ECFDF5',
  '#A7F3D0', '#FEF2F2', '#FFF1F0', '#FEE2E2', '#0B4BC4', '#C7D2FE', '#F0F4FF',
  '#E8D9B0', '#F8FAFC', '#FAFBFC', '#F0FDF4', '#FFFBEB', '#E8ECF1', '#DDE2E8',
];

const COMPONENT_ALLOWED_COLORS = [
  '#17282E', '#40555C', '#556B72', '#225E8E', '#6E878E', '#E4EEF1',
  '#F4F8F9', '#FCFEFD', '#D7E4E8', '#D7E4E8', '#FFFFFF',
  '#010102', '#0F1011', '#141516', '#18191A', '#F7F8F8', '#D0D6E0', '#8A8F98', '#5E6AD2', '#C7C9FF', '#23252A', '#34343A', '#1B1F3A', '#7C86E8', '#7FE3A0', '#FF9E94', '#F2C879', '#EEF0F5', '#5E6675', '#4B55B8', '#14161F', '#E7E9FF', '#6E788A',
];

function normHex(v) {
  var s = String(v || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toUpperCase();
  return s;
}

function luminance(hex) {
  var h = normHex(hex).slice(1);
  var rgb = [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16) / 255; });
  var lin = rgb.map(function (c) { return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrast(a, b) {
  var x = luminance(a), y = luminance(b);
  if (x < y) { var t = x; x = y; y = t; }
  return (x + 0.05) / (y + 0.05);
}

module.exports = {
  EXPECT_TOK: EXPECT_TOK,
  CONTRAST_PAIRS: CONTRAST_PAIRS,
  OLD_COLORS: OLD_COLORS,
  COMPONENT_ALLOWED_COLORS: COMPONENT_ALLOWED_COLORS,
  normHex: normHex,
  contrast: contrast,
};
