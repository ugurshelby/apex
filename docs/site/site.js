import { getDict, t } from './copy.js';
import {
  WIRE_DEFAULTS,
  findTeammatePath,
  formatCarLabel,
  simulateReadPath,
} from './model.js';

const REPO_BLOB_BASE = 'https://github.com/ugurshelby/apex/blob/main/';
const DATA_PATH = './site/data/driver-car.json';

let currentLang = detectInitialLang();
const wireState = { ...WIRE_DEFAULTS };
let modelData = null;
let selectedFromId = 'juan-manuel-fangio';
let selectedToId = 'max-verstappen';

function detectInitialLang() {
  const params = new URLSearchParams(window.location.search);
  const q = params.get('lang');
  if (q === 'tr' || q === 'en') return q;
  if (window.location.hash === '#tr' || window.location.hash === '#lang=tr') return 'tr';
  return 'en';
}

function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'className') node.className = String(v);
      else if (k === 'text') node.textContent = String(v);
      else node.setAttribute(k, String(v));
    }
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === 'string') node.appendChild(document.createTextNode(child));
    else node.appendChild(child);
  }
  return node;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function pct(val) {
  return `${(val * 100).toFixed(1)}%`;
}

function fmtInt(n) {
  return new Intl.NumberFormat(currentLang === 'tr' ? 'tr-TR' : 'en-US').format(n);
}

function fmtSigned(n) {
  const s = n.toFixed(2);
  return n >= 0 ? `+${s}` : s;
}

// ── Language switching (preserves scroll & hash) ────────────────────────────

function applyLanguage(lang, updateUrl) {
  currentLang = lang === 'tr' ? 'tr' : 'en';
  const scrollY = window.scrollY;
  const dict = getDict(currentLang);
  const dictMap = new Map(Object.entries(dict));

  document.documentElement.lang = currentLang;
  document.title = dict.pageTitle;

  for (const node of document.querySelectorAll('[data-i18n]')) {
    const key = node.getAttribute('data-i18n');
    if (key && dictMap.has(key)) {
      node.textContent = dictMap.get(key) ?? '';
    }
  }

  const toggleBtn = document.getElementById('lang-toggle');
  if (toggleBtn) {
    toggleBtn.textContent = dict.langToggleLabel;
    toggleBtn.setAttribute('aria-pressed', String(currentLang === 'tr'));
    toggleBtn.setAttribute('aria-label', dict.langToggleAria);
  }

  if (updateUrl) {
    const url = new URL(window.location.href);
    url.searchParams.set('lang', currentLang);
    if (url.hash === '#tr' || url.hash === '#en' || url.hash === '#lang=tr') {
      url.hash = '';
    }
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }

  renderExhibitA();
  if (modelData) renderExhibitB(modelData);
  window.scrollTo(0, scrollY);
}

// ── Exhibit A: Cut a wire ───────────────────────────────────────────────────

function renderExhibitA() {
  const dict = getDict(currentLang);
  const result = simulateReadPath(wireState);

  for (const btn of document.querySelectorAll('[data-scenario]')) {
    const sc = btn.getAttribute('data-scenario');
    btn.setAttribute('aria-checked', String(sc === wireState.scenario));
  }

  const wirePairs = [
    ['upstreamDown', wireState.upstreamDown],
    ['dbDown', wireState.dbDown],
    ['redisDown', wireState.redisDown],
    ['malformed', wireState.malformed],
  ];
  for (const [wireName, active] of wirePairs) {
    const btn = document.querySelector(`[data-wire="${wireName}"]`);
    if (!btn) continue;
    btn.setAttribute('aria-pressed', String(active));
    const badge = btn.querySelector('.wire-state');
    if (badge) {
      badge.textContent = active ? dict.wireStateOn : dict.wireStateOff;
    }
  }

  const out = document.getElementById('wire-output');
  if (!out) return;
  clear(out);

  const summary = el('dl', { className: 'trace-summary' });
  const degradedText =
    result.degradedFlags.length > 0 ? result.degradedFlags.join(', ') : dict.noneFlag;

  summary.appendChild(
    el(
      'div',
      { className: 'trace-kv' },
      el('dt', { text: dict.traceAnswerLabel }),
      el('dd', { text: t(currentLang, `tier_${result.answeringTier}`) }),
    ),
  );
  summary.appendChild(
    el(
      'div',
      { className: 'trace-kv' },
      el('dt', { text: dict.traceStatusLabel }),
      el(
        'dd',
        null,
        el('span', {
          className: `status-pill status-pill--${result.status}`,
          text: t(currentLang, `status_${result.status}`),
        }),
      ),
    ),
  );
  summary.appendChild(
    el(
      'div',
      { className: 'trace-kv' },
      el('dt', { text: dict.traceCacheLabel }),
      el('dd', { text: t(currentLang, `cache_${result.cachePolicy}`) }),
    ),
  );
  summary.appendChild(
    el(
      'div',
      { className: 'trace-kv' },
      el('dt', { text: dict.traceDegradedLabel }),
      el('dd', { text: degradedText }),
    ),
  );
  out.appendChild(summary);

  const stepsBlock = el(
    'div',
    { className: 'trace-block' },
    el('h3', { className: 'trace-subheading', text: dict.traceStepsHeading }),
  );
  const stepList = el('ol', { className: 'step-list' });
  for (const step of result.steps) {
    stepList.appendChild(
      el(
        'li',
        { className: 'step-item' },
        el('span', { className: 'step-name', text: t(currentLang, `stepName_${step.id}`) }),
        el('span', {
          className: `step-outcome step-outcome--${step.outcome}`,
          text: t(currentLang, `outcome_${step.outcome}`),
        }),
        el('span', { className: 'step-detail', text: t(currentLang, step.detailKey) }),
      ),
    );
  }
  stepsBlock.appendChild(stepList);
  out.appendChild(stepsBlock);

  const refusedUl = el('ul', { className: 'refused-list' });
  for (const rKey of result.refusedKeys) {
    refusedUl.appendChild(el('li', { text: t(currentLang, rKey) }));
  }

  out.appendChild(
    el(
      'div',
      { className: 'trace-split' },
      el(
        'div',
        null,
        el('h3', { className: 'trace-subheading', text: dict.traceVisitorHeading }),
        el('p', { className: 'trace-prose', text: t(currentLang, result.visitorKey) }),
      ),
      el(
        'div',
        null,
        el('h3', { className: 'trace-subheading', text: dict.traceRefusedHeading }),
        refusedUl,
      ),
    ),
  );

  const refsRow = el('div', { className: 'ref-links' });
  for (const ref of result.refs) {
    refsRow.appendChild(
      el('a', {
        href: `${REPO_BLOB_BASE}${ref.path}`,
        text: ref.label,
      }),
    );
  }
  out.appendChild(
    el(
      'div',
      { className: 'trace-block' },
      el('h3', { className: 'trace-subheading', text: dict.traceCodeHeading }),
      refsRow,
    ),
  );
}

function wireUpExhibitA() {
  for (const btn of document.querySelectorAll('[data-scenario]')) {
    btn.addEventListener('click', () => {
      const sc = btn.getAttribute('data-scenario');
      if (sc === 'current' || sc === 'archive' || sc === 'live') {
        wireState.scenario = sc;
        renderExhibitA();
      }
    });
  }

  for (const btn of document.querySelectorAll('[data-wire]')) {
    btn.addEventListener('click', () => {
      const wire = btn.getAttribute('data-wire');
      if (wire === 'upstreamDown') wireState.upstreamDown = !wireState.upstreamDown;
      else if (wire === 'dbDown') wireState.dbDown = !wireState.dbDown;
      else if (wire === 'redisDown') wireState.redisDown = !wireState.redisDown;
      else if (wire === 'malformed') wireState.malformed = !wireState.malformed;
      renderExhibitA();
    });
  }

  const resetBtn = document.getElementById('wire-reset');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      wireState.upstreamDown = false;
      wireState.dbDown = false;
      wireState.redisDown = false;
      wireState.malformed = false;
      renderExhibitA();
    });
  }
}

// ── Exhibit B: Car or driver? ───────────────────────────────────────────────

function makeIntervalTrack(kind, share) {
  const estW = Math.min(100, Math.max(0, share.est * 100));
  const loPct = Math.min(100, Math.max(0, share.lo * 100));
  const hiPct = Math.min(100, Math.max(loPct, share.hi * 100));

  const fill = el('span', { className: `era-fill era-fill--${kind}` });
  fill.style.width = `${estW.toFixed(1)}%`;

  const whisker = el('span', { className: 'era-whisker' });
  whisker.style.left = `${loPct.toFixed(1)}%`;
  whisker.style.width = `${Math.max(0.6, hiPct - loPct).toFixed(1)}%`;

  return el('div', { className: `era-track era-track--${kind}`, 'aria-hidden': 'true' }, fill, whisker);
}

function renderTeammateChain(data) {
  const dict = getDict(currentLang);
  const out = document.getElementById('chain-output');
  if (!out) return;
  clear(out);

  const fromIdx = data.drivers.findIndex((d) => d.id === selectedFromId);
  const toIdx = data.drivers.findIndex((d) => d.id === selectedToId);
  if (fromIdx < 0 || toIdx < 0) return;

  const result = findTeammatePath(data.teammates, fromIdx, toIdx);
  if (!result) {
    out.appendChild(el('p', { className: 'chain-headline', text: dict.exhibitBHopsNone }));
    return;
  }

  const hops = result.hops.length;
  let headlineText = dict.exhibitBHopsZero;
  if (hops === 1) headlineText = dict.exhibitBHopsSingular;
  else if (hops > 1) headlineText = `${String(hops)} ${dict.exhibitBHopsPlural}`;

  out.appendChild(el('p', { className: 'chain-headline', text: headlineText }));

  const list = el('ol', { className: 'chain-list' });
  for (let i = 0; i < result.nodes.length; i++) {
    const driver = data.drivers.at(result.nodes.at(i));
    if (!driver) continue;

    const skillText = `${dict.exhibitBSkillLabel}: ${fmtSigned(driver.skill)} [${fmtSigned(driver.lo)}, ${fmtSigned(driver.hi)}]`;
    list.appendChild(
      el(
        'li',
        { className: 'chain-node' },
        el('span', { className: 'chain-node-name', text: `${driver.name} (${String(driver.from)}–${String(driver.to)})` }),
        el('span', { className: 'chain-node-meta', text: skillText }),
      ),
    );

    const hop = result.hops.at(i);
    if (hop) {
      const racesWord = hop.races === 1 ? dict.exhibitBRacesSingular : dict.exhibitBRacesPlural;
      list.appendChild(
        el('li', {
          className: 'chain-edge',
          text: `${String(hop.season)} · ${formatCarLabel(hop.car)} · ${String(hop.races)} ${racesWord}`,
        }),
      );
    }
  }
  out.appendChild(list);
}

function renderExhibitB(data) {
  const dict = getDict(currentLang);
  const root = document.getElementById('exhibit-b-root');
  if (!root) return;
  clear(root);

  // 1. Metadata strip (all numbers read from JSON)
  const excludedTotal =
    data.meta.excluded.indy500 + data.meta.excluded.sharedDrive + data.meta.excluded.notClassified;
  const stats = [
    [dict.exhibitBStatSeasons, `${String(data.meta.seasons[0])}–${String(data.meta.seasons[1])}`],
    [dict.exhibitBStatRaces, fmtInt(data.meta.races)],
    [dict.exhibitBStatObs, fmtInt(data.meta.observations)],
    [dict.exhibitBStatExcluded, fmtInt(excludedTotal)],
    [dict.exhibitBStatGraph, `${fmtInt(data.meta.largestComponentDrivers)} / ${fmtInt(data.meta.drivers)}`],
    [dict.exhibitBStatCars, fmtInt(data.meta.cars)],
  ];
  const strip = el('div', { className: 'stats-strip' });
  for (const [label, value] of stats) {
    strip.appendChild(
      el(
        'div',
        { className: 'stat-item' },
        el('span', { className: 'stat-label', text: label }),
        el('span', { className: 'stat-value', text: value }),
      ),
    );
  }
  root.appendChild(strip);

  // 2. Era chart with bootstrap intervals
  root.appendChild(el('h3', { className: 'sub-heading', text: dict.exhibitBEraHeading }));
  root.appendChild(
    el(
      'div',
      { className: 'chart-legend' },
      el('span', { className: 'legend-item' }, el('span', { className: 'swatch swatch--car' }), dict.exhibitBLegendCar),
      el('span', { className: 'legend-item' }, el('span', { className: 'swatch swatch--driver' }), dict.exhibitBLegendDriver),
      el('span', { className: 'legend-item' }, el('span', { className: 'swatch swatch--noise' }), dict.exhibitBLegendNoise),
    ),
  );

  const eraList = el('div', { className: 'era-list' });
  for (const era of data.eras) {
    const decLabel = `${String(era.decade)}s${era.partial ? '*' : ''}`;
    const bars = el(
      'div',
      { className: 'era-bars' },
      makeIntervalTrack('car', era.shares.car),
      makeIntervalTrack('driver', era.shares.driver),
      makeIntervalTrack('noise', era.shares.noise),
    );

    const nums = el(
      'div',
      { className: 'era-numbers' },
      el(
        'span',
        null,
        `${dict.exhibitBLegendCar}: `,
        el('strong', { text: pct(era.shares.car.est) }),
        ` [${pct(era.shares.car.lo)}–${pct(era.shares.car.hi)}]`,
      ),
      el(
        'span',
        null,
        `${dict.exhibitBLegendDriver}: `,
        el('strong', { text: pct(era.shares.driver.est) }),
        ` [${pct(era.shares.driver.lo)}–${pct(era.shares.driver.hi)}]`,
      ),
      el(
        'span',
        null,
        `${dict.exhibitBLegendNoise}: `,
        el('strong', { text: pct(era.shares.noise.est) }),
        ` · n=${fmtInt(era.observations)}`,
      ),
    );

    eraList.appendChild(
      el(
        'div',
        { className: 'era-row' },
        el('div', { className: 'era-decade', text: decLabel }),
        bars,
        nums,
      ),
    );
  }
  root.appendChild(eraList);
  root.appendChild(
    el('p', {
      className: 'chart-note',
      text: `${dict.exhibitBIntervalNote} (bootstrap=${String(data.meta.bootstrap)}, ${data.meta.modelVersion})`,
    }),
  );

  // 3. Overall decomposition & out-of-sample validation
  const overallBars = el('div', { className: 'overall-bars' });
  const overallItems = [
    ['car', dict.exhibitBLegendCar, data.variance.shares.car],
    ['driver', dict.exhibitBLegendDriver, data.variance.shares.driver],
    ['noise', dict.exhibitBLegendNoise, data.variance.shares.noise],
  ];
  for (const [kind, label, share] of overallItems) {
    const fill = el('span', { className: `era-fill era-fill--${kind}` });
    fill.style.width = `${(share * 100).toFixed(1)}%`;
    overallBars.appendChild(
      el(
        'div',
        { className: 'overall-row' },
        el('span', { text: label }),
        el('div', { className: 'era-track', 'aria-hidden': 'true' }, fill),
        el('span', { className: 'num-col', text: pct(share) }),
      ),
    );
  }

  const val = data.validation;
  const valTable = el(
    'table',
    { className: 'data-table' },
    el(
      'thead',
      null,
      el(
        'tr',
        null,
        el('th', { text: 'Model' }),
        el('th', { text: dict.exhibitBValAcc }),
        el('th', { text: dict.exhibitBValBrier }),
        el('th', { text: dict.exhibitBValLogLoss }),
      ),
    ),
    el(
      'tbody',
      null,
      ...[
        [dict.exhibitBValModel, val.model],
        [dict.exhibitBValRaw, val.rawAverage],
        [dict.exhibitBValCoin, val.coin],
      ].map(([label, score]) =>
        el(
          'tr',
          null,
          el('td', { text: label }),
          el('td', { className: 'num-col', text: pct(score.accuracy) }),
          el('td', { className: 'num-col', text: score.brier.toFixed(4) }),
          el('td', { className: 'num-col', text: score.logLoss.toFixed(4) }),
        ),
      ),
    ),
  );

  root.appendChild(
    el(
      'div',
      { className: 'model-meta-grid' },
      el('div', null, el('h3', { className: 'sub-heading', text: dict.exhibitBOverallHeading }), overallBars),
      el(
        'div',
        null,
        el('h3', {
          className: 'trace-subheading',
          text: `${dict.exhibitBValTitle} (${String(val.seasons[0])}–${String(val.seasons[1])}, n=${fmtInt(val.n)})`,
        }),
        el('div', { className: 'table-wrap' }, valTable),
      ),
    ),
  );

  // 4. Teammate chain explorer
  const sortedDrivers = [...data.drivers].sort((a, b) => a.name.localeCompare(b.name));
  if (!data.drivers.some((d) => d.id === selectedFromId)) {
    selectedFromId = data.drivers.at(0)?.id ?? '';
  }
  if (!data.drivers.some((d) => d.id === selectedToId)) {
    selectedToId = data.drivers.at(Math.min(4, data.drivers.length - 1))?.id ?? selectedFromId;
  }

  const fromSelect = el('select', { id: 'chain-from' });
  const toSelect = el('select', { id: 'chain-to' });
  for (const d of sortedDrivers) {
    const label = `${d.name} (${String(d.from)}–${String(d.to)})`;
    const optA = el('option', { value: d.id, text: label });
    if (d.id === selectedFromId) optA.selected = true;
    fromSelect.appendChild(optA);

    const optB = el('option', { value: d.id, text: label });
    if (d.id === selectedToId) optB.selected = true;
    toSelect.appendChild(optB);
  }

  const swapBtn = el('button', { type: 'button', className: 'swap-btn', text: dict.exhibitBSwap });

  fromSelect.addEventListener('change', () => {
    selectedFromId = fromSelect.value;
    renderTeammateChain(data);
  });
  toSelect.addEventListener('change', () => {
    selectedToId = toSelect.value;
    renderTeammateChain(data);
  });
  swapBtn.addEventListener('click', () => {
    const prev = selectedFromId;
    selectedFromId = selectedToId;
    selectedToId = prev;
    fromSelect.value = selectedFromId;
    toSelect.value = selectedToId;
    renderTeammateChain(data);
  });

  const chainSection = el(
    'div',
    { className: 'chain-section' },
    el('h3', { className: 'sub-heading', text: dict.exhibitBChainHeading }),
    el('p', { className: 'exhibit-desc', text: dict.exhibitBChainDesc }),
    el(
      'div',
      { className: 'chain-controls' },
      el('div', { className: 'field' }, el('label', { for: 'chain-from', text: dict.exhibitBFromLabel }), fromSelect),
      swapBtn,
      el('div', { className: 'field' }, el('label', { for: 'chain-to', text: dict.exhibitBToLabel }), toSelect),
    ),
    el('div', { id: 'chain-output', 'aria-live': 'polite' }),
  );
  root.appendChild(chainSection);
  renderTeammateChain(data);

  // 5. Honest limit sentence
  root.appendChild(
    el(
      'p',
      { className: 'honest-note' },
      el('strong', { text: dict.exhibitBHonestLabel }),
      dict.exhibitBHonestText,
    ),
  );
}

async function loadExhibitB() {
  const root = document.getElementById('exhibit-b-root');
  if (!root) return;
  clear(root);
  root.appendChild(el('p', { className: 'exhibit-desc', text: getDict(currentLang).exhibitBLoading }));

  try {
    const res = await fetch(DATA_PATH);
    if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
    const json = await res.json();
    modelData = json;
    renderExhibitB(json);
  } catch {
    clear(root);
    root.appendChild(el('p', { className: 'exhibit-desc', text: getDict(currentLang).exhibitBError }));
  }
}

// ── Boot ────────────────────────────────────────────────────────────────────

function init() {
  wireUpExhibitA();

  const toggleBtn = document.getElementById('lang-toggle');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      applyLanguage(currentLang === 'en' ? 'tr' : 'en', true);
    });
  }

  applyLanguage(currentLang, false);
  void loadExhibitB();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
