/**
 * Chart.js helpers: theme-aware defaults and instance management.
 * Chart.js is loaded as a global (window.Chart) from the CDN.
 */
import { formatMoney } from './utils.js';

const instances = new Map();

function css(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function chartColors() {
  return {
    text: css('--text-muted') || '#64748b',
    grid: css('--chart-grid') || 'rgba(100,116,139,.15)',
    surface: css('--surface') || '#fff',
    income: css('--income') || '#3b82f6',
    expense: css('--expense') || '#ef4444',
    saving: css('--saving') || '#10b981',
    primary: css('--primary') || '#0f2a5c',
    accent: css('--accent') || '#10b981',
  };
}

function applyDefaults() {
  const Chart = window.Chart;
  if (!Chart) return;
  const c = chartColors();
  Chart.defaults.font.family = "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  Chart.defaults.font.size = 12;
  Chart.defaults.color = c.text;
  Chart.defaults.borderColor = c.grid;
  Chart.defaults.maintainAspectRatio = false;
  Chart.defaults.responsive = true;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.boxWidth = 8;
  Chart.defaults.plugins.legend.labels.boxHeight = 8;
  Chart.defaults.plugins.legend.labels.pointStyle = 'circle';
  Chart.defaults.elements.line.cubicInterpolationMode = 'monotone';
  Chart.defaults.plugins.legend.labels.padding = 16;
  Chart.defaults.plugins.tooltip.padding = 12;
  Chart.defaults.plugins.tooltip.cornerRadius = 10;
  Chart.defaults.plugins.tooltip.backgroundColor = 'rgba(15, 23, 42, 0.92)';
  Chart.defaults.plugins.tooltip.titleFont = { weight: '600' };
  Chart.defaults.animation.duration = 700;
}

/** Money tick / tooltip callbacks for value axes. */
export const moneyAxis = (extra = {}) => ({
  beginAtZero: true,
  grid: { color: chartColors().grid, drawTicks: false },
  border: { display: false },
  ticks: { padding: 8, callback: (v) => formatMoney(v, { compact: true }) },
  ...extra,
});

export const categoryAxis = (extra = {}) => ({
  grid: { display: false },
  border: { display: false },
  ticks: { padding: 6, maxRotation: 0, autoSkip: true },
  ...extra,
});

export const moneyTooltip = {
  callbacks: {
    label: (ctx) => {
      const v = ctx.parsed?.y ?? ctx.parsed?.x ?? ctx.parsed;
      return ` ${ctx.dataset.label ? ctx.dataset.label + ': ' : ''}${formatMoney(typeof v === 'number' ? v : ctx.raw)}`;
    },
  },
};

export const doughnutTooltip = {
  callbacks: {
    label: (ctx) => {
      const total = ctx.dataset.data.reduce((a, b) => a + b, 0) || 1;
      return ` ${ctx.label}: ${formatMoney(ctx.raw)} (${((ctx.raw / total) * 100).toFixed(1)}%)`;
    },
  },
};

/**
 * Create (or replace) a chart on a canvas element id.
 * Returns the Chart instance, or null if Chart.js failed to load.
 */
export function renderChart(canvasId, config) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return null;
  if (!window.Chart) {
    canvas.parentElement.innerHTML = '<p class="muted center">Charts could not be loaded. Check your connection.</p>';
    return null;
  }
  applyDefaults();
  instances.get(canvasId)?.destroy();
  const chart = new window.Chart(canvas, config);
  instances.set(canvasId, chart);
  return chart;
}

export function destroyCharts() {
  instances.forEach((c) => c.destroy());
  instances.clear();
}

/** Vertical gradient fill for line charts. */
export function gradient(ctx, color, alphaTop = 0.28) {
  const { chart } = ctx;
  const { ctx: c, chartArea } = chart;
  if (!chartArea) return color;
  const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  g.addColorStop(0, hexToRgba(color, alphaTop));
  g.addColorStop(1, hexToRgba(color, 0));
  return g;
}

export function hexToRgba(hex, a) {
  const h = hex.replace('#', '');
  if (h.length !== 6) return hex;
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
