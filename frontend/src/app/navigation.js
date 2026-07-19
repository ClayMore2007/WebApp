export const APP_NAV_ITEMS = [
  { id: 'industry', label: '产业链', short: '链' },
  { id: 'market', label: 'K线', short: 'K' },
  { id: 'timeline', label: '时间轴', short: '时' },
  { id: 'notes', label: '笔记', short: '记' },
  { id: 'review', label: '复盘', short: '盘' },
  { id: 'frontier', label: '前沿信息', short: '前' },
];

export const APP_VIEW_META = {
  industry: { kicker: 'Industry Chain Map', title: 'AI 投研产业链层级图' },
  market: { kicker: 'Market Chart', title: 'K线行情' },
  timeline: { kicker: 'Research Timeline', title: 'AI 投研时间轴' },
  notes: { kicker: 'Research Notes', title: '笔记' },
  review: { kicker: 'Research Review', title: '复盘' },
  frontier: { kicker: 'Frontier Intelligence', title: '前沿信息' },
};

const VALID_VIEW_IDS = new Set(APP_NAV_ITEMS.map((item) => item.id));

export function viewFromLocation() {
  const value = window.location.hash.replace(/^#\/?/, '').split(/[?&]/, 1)[0];
  if (!value || value === 'home') return 'home';
  return VALID_VIEW_IDS.has(value) ? value : 'industry';
}

export function updateViewLocation(viewId, replace = false) {
  if (viewId === 'home') {
    const nextHash = '#/';
    if (window.location.hash === nextHash) return;
    if (replace) {
      window.history.replaceState(null, '', nextHash);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } else {
      window.location.hash = nextHash;
    }
    return;
  }
  const nextView = VALID_VIEW_IDS.has(viewId) ? viewId : 'industry';
  const nextHash = `#/${nextView}`;
  if (window.location.hash === nextHash) return;
  if (replace) {
    window.history.replaceState(null, '', nextHash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = nextHash;
  }
}
