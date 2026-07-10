import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import './styles.css';

const LANES = [
  { id: 'upstream', label: '上游', tone: 'teal' },
  { id: 'midstream', label: '中游', tone: 'amber' },
  { id: 'downstream', label: '下游', tone: 'blue' },
];

const LANE_PREFS_KEY = 'ai-research-lane-prefs';
const INDUSTRY_DISCLOSURE_STORAGE_KEY = 'ai-research-industry-disclosure-v1';
const HOT_RAIL_COLLAPSE_STORAGE_KEY = 'ai-research-hot-rail-collapse-v1';
const FRONTIER_NEWS_DAY_COLLAPSE_STORAGE_KEY = 'ai-research-frontier-news-day-collapse-v1';
const CUSTOM_LANE_TONES = ['teal', 'amber', 'blue'];
const DRAG_SCROLL_EDGE_PX = 92;
const DRAG_SCROLL_MAX_STEP = 34;
const CHAIN_COLOR_SWATCHES = [
  { id: 'slate', label: '默认', start: '', mid: '', end: '', text: '' },
  { id: 'violet', label: '紫', start: '#3d2d55', mid: '#2d293c', end: '#252932', text: '#e2e6ec' },
  { id: 'green', label: '绿', start: '#1f5139', mid: '#254833', end: '#24342c', text: '#e2f1e7' },
  { id: 'blue', label: '蓝', start: '#1f3f63', mid: '#243e56', end: '#233242', text: '#e2edf8' },
  { id: 'amber', label: '琥', start: '#5b3c1f', mid: '#4b3b29', end: '#332c23', text: '#f3eadf' },
  { id: 'rose', label: '红', start: '#5a2b3a', mid: '#493040', end: '#322932', text: '#f4e4ea' },
  { id: 'cyan', label: '青', start: '#1f4d54', mid: '#25464c', end: '#24383d', text: '#ddf2f4' },
  { id: 'indigo', label: '靛', start: '#263a72', mid: '#2a355b', end: '#242b42', text: '#e4ebff' },
  { id: 'steel', label: '钢', start: '#2f4654', mid: '#2b3c46', end: '#252d34', text: '#e2edf2' },
  { id: 'mint', label: '薄荷', start: '#1f5a4d', mid: '#284d45', end: '#243832', text: '#def5ec' },
  { id: 'olive', label: '橄榄', start: '#48522b', mid: '#3f452b', end: '#303123', text: '#eff2d9' },
  { id: 'gold', label: '金', start: '#6a521f', mid: '#544528', end: '#383025', text: '#f7edd2' },
  { id: 'copper', label: '铜', start: '#653923', mid: '#513728', end: '#342b26', text: '#f5e4d9' },
  { id: 'magenta', label: '洋红', start: '#60264f', mid: '#4c2d45', end: '#332933', text: '#f6e1f0' },
  { id: 'plum', label: '梅', start: '#4d335f', mid: '#3f344f', end: '#2f2b3b', text: '#eee5f6' },
  { id: 'graphite', label: '石墨', start: '#3f454d', mid: '#343940', end: '#292d33', text: '#e7ebef' },
  { id: 'ice', label: '冰蓝', start: '#244f69', mid: '#2a4658', end: '#263744', text: '#e0f1fa' },
];

function defaultLanePrefs() {
  return {
    labels: Object.fromEntries(LANES.map((lane) => [lane.id, lane.label])),
    customLanes: [],
    customLanesByChain: {},
    deleteSymbol: '−',
    hiddenLaneIds: [],
    hiddenLaneIdsByChain: {},
    chainColors: {},
  };
}

function readLanePrefs() {
  if (typeof window === 'undefined') return defaultLanePrefs();
  try {
    const saved = JSON.parse(window.localStorage.getItem(LANE_PREFS_KEY) || '{}');
    const defaults = defaultLanePrefs();
    return {
      labels: { ...defaults.labels, ...(saved.labels || {}) },
      customLanes: defaults.customLanes,
      customLanesByChain: saved.customLanesByChain && typeof saved.customLanesByChain === 'object' ? saved.customLanesByChain : defaults.customLanesByChain,
      deleteSymbol: saved.deleteSymbol || defaults.deleteSymbol,
      hiddenLaneIds: defaults.hiddenLaneIds,
      hiddenLaneIdsByChain: saved.hiddenLaneIdsByChain && typeof saved.hiddenLaneIdsByChain === 'object' ? saved.hiddenLaneIdsByChain : defaults.hiddenLaneIdsByChain,
      chainColors: saved.chainColors && typeof saved.chainColors === 'object' ? saved.chainColors : defaults.chainColors,
    };
  } catch {
    return defaultLanePrefs();
  }
}

function readHotRailCollapseState() {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(HOT_RAIL_COLLAPSE_STORAGE_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function readFrontierNewsDayCollapseState() {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(FRONTIER_NEWS_DAY_COLLAPSE_STORAGE_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function laneLabel(lanes, laneId) {
  return lanes.find((lane) => lane.id === laneId)?.label || laneId;
}

function customLaneId() {
  return `custom-lane-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
}

function scrollDragViewportBy(deltaX, deltaY) {
  if (typeof window === 'undefined') return;
  const root = document.scrollingElement || document.documentElement;
  root.scrollBy({ left: deltaX, top: deltaY, behavior: 'auto' });
}

function dragEdgeScrollDelta(clientY) {
  if (typeof window === 'undefined') return 0;
  const viewportHeight = window.innerHeight || 0;
  if (!viewportHeight) return 0;
  if (clientY < DRAG_SCROLL_EDGE_PX) {
    const ratio = (DRAG_SCROLL_EDGE_PX - clientY) / DRAG_SCROLL_EDGE_PX;
    return -Math.ceil(ratio * DRAG_SCROLL_MAX_STEP);
  }
  if (clientY > viewportHeight - DRAG_SCROLL_EDGE_PX) {
    const ratio = (clientY - (viewportHeight - DRAG_SCROLL_EDGE_PX)) / DRAG_SCROLL_EDGE_PX;
    return Math.ceil(ratio * DRAG_SCROLL_MAX_STEP);
  }
  return 0;
}

function toneForChain(chain) {
  const text = `${chain.id} ${itemLabel(chain)}`.toLowerCase();
  if (/ai-chip|芯片|accelerator|gpu/.test(text)) return 'chip';
  if (/memory|storage|存储|hbm/.test(text)) return 'storage';
  if (/pcb|ccl|覆铜板|电路/.test(text)) return 'amber';
  if (/光|optical|module|cpo/.test(text)) return 'blue';
  if (/server|服务器|液冷|电源/.test(text)) return 'violet';
  if (/wafer|晶圆/.test(text)) return 'wafer';
  if (/equipment|设备/.test(text)) return 'equipment';
  if (/material|材料/.test(text)) return 'materials';
  if (/packaging|封装|测试/.test(text)) return 'package';
  return 'slate';
}

function itemLabel(item) {
  return item?.entity?.label || item?.label || '';
}

function itemSummary(item) {
  return item?.entity?.summary || item?.summary || '';
}

function itemMetadata(item) {
  return { ...(item?.metadata || {}), ...(item?.entity?.metadata || {}) };
}

function deleteKindLabel(item) {
  if (item?.type === 'market_theme') return '大板块';
  if (item?.type === 'chain') return '整个板块';
  if (item?.type === 'stage') return '产业环节';
  if (isSegmentNode(item)) return '细分内容';
  if (item?.type === 'company') return '公司';
  return '内容';
}

function isDualInnovationCompany(item) {
  if (item?.type !== 'company') return false;
  return Boolean(dualInnovationTag(item));
}

function isHoldingCompany(item) {
  if (item?.type !== 'company') return false;
  const value = itemMetadata(item).holding;
  return value === true || value === 1 || String(value || '').toLowerCase() === 'true';
}

function isFocusWatchCompany(item) {
  if (item?.type !== 'company') return false;
  const value = itemMetadata(item).focus_watch;
  return value === true || value === 1 || String(value || '').toLowerCase() === 'true';
}

function isNotStartedCompany(item) {
  if (item?.type !== 'company') return false;
  const value = itemMetadata(item).not_started;
  return value === true || value === 1 || String(value || '').toLowerCase() === 'true';
}

function companyNameClass(item) {
  return [
    isDualInnovationCompany(item) ? 'dualInnovationName' : '',
    isHoldingCompany(item) ? 'companyHoldingName' : '',
  ].filter(Boolean).join(' ');
}

function dualInnovationTag(item) {
  if (item?.type !== 'company') return '';
  const metadata = itemMetadata(item);
  const board = String(metadata.board || '');
  const ticker = String(metadata.ticker || metadata.stock_code || '').toUpperCase();
  const code = ticker.replace(/^(SH|SZ)/, '');
  if (board.includes('科创板') || code.startsWith('688')) return '科创';
  if (board.includes('创业板') || code.startsWith('300') || code.startsWith('301') || code.startsWith('302')) return '创业';
  return '';
}

function normalizeSharedKey(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, '');
}

function sharedEntityKeys(item) {
  if (!item) return [];
  const metadata = itemMetadata(item);
  return [
    item.entity_id ? `entity:${item.entity_id}` : '',
    metadata.entity_id ? `entity:${metadata.entity_id}` : '',
    metadata.ticker ? `ticker:${normalizeSharedKey(metadata.ticker)}` : '',
    metadata.stock_code ? `ticker:${normalizeSharedKey(metadata.stock_code)}` : '',
    item.type && itemLabel(item) ? `label:${item.type}:${normalizeSharedKey(itemLabel(item))}` : '',
  ].filter(Boolean);
}

function sameSharedEntity(left, right) {
  if (!left || !right) return false;
  if (left.id === right.id) return true;
  const rightKeys = new Set(sharedEntityKeys(right));
  return sharedEntityKeys(left).some((key) => rightKeys.has(key));
}

function companyTone(company) {
  const watch = itemMetadata(company).watch_status || '';
  if (watch.includes('core')) return 'core';
  if (watch.includes('candidate')) return 'candidate';
  return 'normal';
}

const EVIDENCE_LABELS = {
  confirmed: '已确认',
  high: '高可信',
  probable: '较可信',
  medium: '待复核',
  candidate: '候选',
  low: '低可信',
  unverified: '未核验',
};

const IMPORTANCE_LEVELS = [
  { id: 'p0', label: 'P0' },
  { id: 'p1', label: 'P1' },
  { id: 'p2', label: 'P2' },
  { id: 'p3', label: 'P3' },
  { id: 'p4', label: 'P4' },
  { id: 'p5', label: 'P5' },
];
const HOT_RANK_SORT_OPTIONS = [
  { id: 'default', label: '综合' },
  { id: 'holding', label: '持有' },
  { id: 'focus_watch', label: '重点关注' },
  { id: 'not_started', label: '待启动' },
];

const LEGACY_IMPORTANCE_LEVELS = {
  core: 'p1',
  important: 'p2',
  watch: 'p3',
  candidate: 'p4',
  excluded: 'p5',
};

function normalizeImportance(value) {
  if (!value) return '';
  const normalized = String(value).toLowerCase();
  if (/^p[0-5]$/.test(normalized)) return normalized;
  return LEGACY_IMPORTANCE_LEVELS[normalized] || 'p3';
}

function importanceLabel(level) {
  return IMPORTANCE_LEVELS.find((item) => item.id === level)?.label || String(level || '').toUpperCase();
}

function importanceLevel(company) {
  const metadata = itemMetadata(company);
  const explicit = normalizeImportance(metadata.importance_level);
  if (explicit) return explicit;
  const watch = metadata.watch_status || '';
  if (watch.includes('core')) return 'p1';
  if (watch.includes('candidate')) return 'p4';
  return 'p3';
}

function importanceRank(company) {
  const level = importanceLevel(company);
  const index = IMPORTANCE_LEVELS.findIndex((item) => item.id === level);
  return index === -1 ? IMPORTANCE_LEVELS.length : index;
}

function sortCompanies(a, b) {
  return (
    importanceRank(a) - importanceRank(b)
    || Number(b.focus_score || 0) - Number(a.focus_score || 0)
    || String(itemLabel(a)).localeCompare(String(itemLabel(b)), 'zh-Hans-CN')
  );
}

function evidenceTone(evidence) {
  return evidence?.confidence || 'unverified';
}

function evidenceLabel(evidence) {
  return EVIDENCE_LABELS[evidenceTone(evidence)] || '未核验';
}

async function api(path, init) {
  const response = await fetch(path, init);
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.json();
}

async function apiPost(path, payload) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.json();
}

function customId(type) {
  return `${type}:custom-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function isLegacyCanvasNode(node) {
  return String(node.id || '').startsWith('canvas:');
}

function laneForStage(stage) {
  if (stage.metadata?.lane) return stage.metadata.lane;
  const text = `${stage.id} ${itemLabel(stage)}`.toLowerCase();
  if (/(电子布|铜箔|光芯片|电源|连接器|fabric|foil|chip|power|connector)/i.test(text)) return 'upstream';
  if (/(覆铜板|硅光|cpo|液冷|ccl|photonics|cooling)/i.test(text)) return 'midstream';
  if (/(pcb|光模块|服务器整机|800g|1\.6t|server|module|oem)/i.test(text)) return 'downstream';
  return 'midstream';
}

function isSegmentNode(node) {
  return ['segment', 'material', 'component', 'process'].includes(node.type);
}

function isDirectCompanyGroup(item) {
  return item?.kind === 'direct' && String(item?.id || '').endsWith(':direct-companies');
}

function realNodeId(item) {
  if (!item) return '';
  if (isDirectCompanyGroup(item)) return item.parent_id || String(item.id || '').replace(/:direct-companies$/, '');
  return item.id || '';
}

function isCompanyDropTarget(item) {
  return isSegmentNode(item) || isDirectCompanyGroup(item);
}

function isMovableSegmentCard(item) {
  return isSegmentNode(item) || isDirectCompanyGroup(item);
}

function chainCompanyCount(chain) {
  return chain.stages.reduce((sum, stage) => sum + Number(stage.company_count || 0), 0);
}

function chainSegmentCount(chain) {
  return chain.stages.reduce((sum, stage) => sum + Number(stage.segment_count || 0), 0);
}

function compareHotCompanies(a, b, sortMode = 'default') {
  if (sortMode === 'holding') {
    const holdingDelta = Number(isHoldingCompany(b)) - Number(isHoldingCompany(a));
    if (holdingDelta) return holdingDelta;
  }
  if (sortMode === 'focus_watch') {
    const watchDelta = Number(isFocusWatchCompany(b)) - Number(isFocusWatchCompany(a));
    if (watchDelta) return watchDelta;
  }
  if (sortMode === 'not_started') {
    const notStartedDelta = Number(isNotStartedCompany(b)) - Number(isNotStartedCompany(a));
    if (notStartedDelta) return notStartedDelta;
  }
  return (
    importanceRank(a) - importanceRank(b)
    || Number(b.appearances || 0) - Number(a.appearances || 0)
    || Number(b.focus_score || 0) - Number(a.focus_score || 0)
    || String(itemLabel(a)).localeCompare(String(itemLabel(b)), 'zh-Hans-CN')
  );
}

function collectHotCompaniesForTheme(theme, sortMode = 'default') {
  const byEntity = new Map();
  const mergeHotCompany = (current, candidate) => {
    if (!current) return candidate;
    const currentMetadata = itemMetadata(current);
    const candidateMetadata = itemMetadata(candidate);
    const holding = isHoldingCompany(current) || isHoldingCompany(candidate);
    const focusWatch = isFocusWatchCompany(current) || isFocusWatchCompany(candidate);
    const notStarted = isNotStartedCompany(current) || isNotStartedCompany(candidate);
    const focusReason = candidateMetadata.focus_reason || currentMetadata.focus_reason || '';
    const startupTime = candidateMetadata.startup_time || currentMetadata.startup_time || '';
    const infoSource = candidateMetadata.info_source || currentMetadata.info_source || '';
    const base = Number(candidate.focus_score || 0) > Number(current.focus_score || 0) ? candidate : current;
    const merged = { ...base, appearances: candidate.appearances };
    if (!holding && !focusWatch && !notStarted && !focusReason && !startupTime && !infoSource) return merged;
    const metadata = { ...(merged.metadata || {}) };
    if (holding) metadata.holding = true;
    if (focusWatch) metadata.focus_watch = true;
    if (notStarted) metadata.not_started = true;
    if (focusReason) metadata.focus_reason = focusReason;
    if (startupTime) metadata.startup_time = startupTime;
    if (infoSource) metadata.info_source = infoSource;
    const entity = merged.entity ? {
      ...merged.entity,
      metadata: {
        ...(merged.entity.metadata || {}),
        ...(holding ? { holding: true } : {}),
        ...(focusWatch ? { focus_watch: true } : {}),
        ...(notStarted ? { not_started: true } : {}),
        ...(focusReason ? { focus_reason: focusReason } : {}),
        ...(startupTime ? { startup_time: startupTime } : {}),
        ...(infoSource ? { info_source: infoSource } : {}),
      },
    } : merged.entity;
    return { ...merged, metadata, entity };
  };
  theme.chains.forEach((chain) => {
    chain.stages.forEach((stage) => {
      Object.values(stage.lanes).flat().forEach((segment) => {
        (segment.companies || []).forEach((company) => {
          const key = company.entity_id || company.id;
          const current = byEntity.get(key);
          const nextAppearances = (current?.appearances || 0) + 1;
          const candidate = {
            ...company,
            themeLabel: itemLabel(theme),
            chainLabel: itemLabel(chain),
            stageLabel: itemLabel(stage),
            segmentLabel: itemLabel(segment),
            appearances: nextAppearances,
          };
          byEntity.set(key, mergeHotCompany(current, candidate));
        });
      });
    });
  });
  return Array.from(byEntity.values()).sort((a, b) => compareHotCompanies(a, b, sortMode));
}

function collectHotRankings(themes, sortMode = 'default') {
  return themes.map((theme) => ({
    theme,
    companies: collectHotCompaniesForTheme(theme, sortMode),
  }));
}

function keysForStage(stage, lanes = LANES) {
  const keys = [`stage:${stage.id}`];
  lanes.forEach((lane) => keys.push(`lane:${stage.id}:${lane.id}`));
  Object.values(stage.lanes).flat().forEach((segment) => keys.push(`segment:${segment.id}`));
  return keys;
}

function keysForChain(chain, lanes = LANES) {
  return [`chain:${chain.id}`, ...chain.stages.flatMap((stage) => keysForStage(stage, lanes))];
}

function keysForTheme(theme, lanes = LANES) {
  return [`theme:${theme.id}`, ...theme.chains.flatMap((chain) => keysForChain(chain, lanes))];
}

function keysForThemes(themes, lanes = LANES) {
  return themes.flatMap((theme) => keysForTheme(theme, lanes));
}

function searchTextForValue(value, depth = 0) {
  if (value === null || value === undefined || depth > 4) return [];
  if (['string', 'number', 'boolean'].includes(typeof value)) return [String(value)];
  if (Array.isArray(value)) return value.flatMap((item) => searchTextForValue(item, depth + 1));
  if (typeof value === 'object') return Object.values(value).flatMap((item) => searchTextForValue(item, depth + 1));
  return [];
}

function searchTextForItem(item, extra = []) {
  const metadata = itemMetadata(item);
  const evidence = item?.relationEvidence || item?.evidence;
  const relation = item?.relation;
  return [
    itemLabel(item),
    itemSummary(item),
    item?.type,
    item?.cycle_status,
    item?.status,
    item?.confidence,
    item?.freshness,
    evidenceLabel(evidence),
    metadata,
    evidence,
    relation?.label,
    relation?.relation_type,
    relation?.metadata,
    extra,
  ]
    .flatMap((value) => searchTextForValue(value))
    .map((value) => value.trim())
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function stockSearchResults(themes, query, lanes = LANES) {
  const text = query.trim().toLowerCase();
  if (!text) return [];
  const byItem = new Map();
  const addResult = (item, kind, appearance, score, extra = []) => {
    if (!searchTextForItem(item, [kind, appearance.path, ...extra]).includes(text)) return;
    const metadata = itemMetadata(item);
    const key = item.entity_id || item.id;
    const current = byItem.get(key);
    const next = {
      item,
      kind,
      ticker: metadata.ticker || metadata.stock_code || '',
      appearances: [appearance],
      nodeIds: [item.id],
      expansionKeys: appearance.expansionKeys,
      score,
    };
    if (!current) {
      byItem.set(key, next);
      return;
    }
    const betterItem = Number(item.focus_score || 0) > Number(current.item.focus_score || 0) ? item : current.item;
    byItem.set(key, {
      ...current,
      item: betterItem,
      ticker: current.ticker || next.ticker,
      appearances: [...current.appearances, appearance],
      nodeIds: [...new Set([...current.nodeIds, item.id])],
      expansionKeys: [...new Set([...current.expansionKeys, ...appearance.expansionKeys])],
      score: Math.min(current.score, score),
    });
  };
  const scoreForItem = (item) => {
    const metadata = itemMetadata(item);
    return itemLabel(item).toLowerCase() === text ? 0
      : String(metadata.ticker || '').toLowerCase() === text ? 1
        : itemLabel(item).toLowerCase().startsWith(text) ? 2
          : String(metadata.ticker || '').toLowerCase().startsWith(text) ? 3
            : String(metadata.pinyin_initials || '').toLowerCase().startsWith(text) ? 4
              : 5;
  };
  themes.forEach((theme) => {
    addResult(theme, '主题', {
      item: theme,
      path: itemLabel(theme),
      expansionKeys: [`theme:${theme.id}`],
    }, scoreForItem(theme));
    theme.chains.forEach((chain) => {
      addResult(chain, '板块', {
        item: chain,
        path: `${itemLabel(theme)} / ${itemLabel(chain)}`,
        expansionKeys: [`theme:${theme.id}`, ...keysForChain(chain, lanes)],
      }, scoreForItem(chain));
      chain.stages.forEach((stage) => {
        addResult(stage, '产业', {
          item: stage,
          path: `${itemLabel(theme)} / ${itemLabel(chain)} / ${itemLabel(stage)}`,
          expansionKeys: [
            `theme:${theme.id}`,
            `chain:${chain.id}`,
            ...keysForStage(stage, lanes),
          ],
        }, scoreForItem(stage));
        Object.entries(stage.lanes).forEach(([laneId, segments]) => {
          segments.forEach((segment) => {
            if (segment.kind !== 'direct') {
              addResult(segment, '环节', {
                item: segment,
                path: `${itemLabel(theme)} / ${itemLabel(chain)} / ${itemLabel(stage)} / ${laneLabel(lanes, laneId)} / ${itemLabel(segment)}`,
                expansionKeys: [
                  `theme:${theme.id}`,
                  `chain:${chain.id}`,
                  `stage:${stage.id}`,
                  `lane:${stage.id}:${laneId}`,
                  `segment:${segment.id}`,
                ],
              }, scoreForItem(segment));
            }
            (segment.companies || []).forEach((company) => {
              addResult(company, '公司', {
                company,
                item: company,
                path: `${itemLabel(theme)} / ${itemLabel(chain)} / ${itemLabel(stage)} / ${laneLabel(lanes, laneId)} / ${itemLabel(segment)}`,
                expansionKeys: [
                  `theme:${theme.id}`,
                  ...keysForChain(chain, lanes),
                  `stage:${stage.id}`,
                  `lane:${stage.id}:${laneId}`,
                  `segment:${segment.id}`,
                ],
              }, scoreForItem(company));
            });
          });
        });
      });
    });
  });
  return Array.from(byItem.values())
    .sort((a, b) => (
      a.score - b.score
      || importanceRank(a.item) - importanceRank(b.item)
      || Number(b.item.focus_score || 0) - Number(a.item.focus_score || 0)
      || String(itemLabel(a.item)).localeCompare(String(itemLabel(b.item)), 'zh-Hans-CN')
    ))
    .slice(0, 12);
}

function findSelection(themes, selectedId) {
  if (!themes.length) return null;
  if (!selectedId) {
    return themes[0].chains[0] ? { kind: '板块', item: themes[0].chains[0], parent: themes[0] } : { kind: '主题', item: themes[0] };
  }
  for (const theme of themes) {
    if (theme.id === selectedId) return { kind: '主题', item: theme };
    for (const chain of theme.chains) {
      if (chain.id === selectedId) return { kind: '板块', item: chain, parent: theme };
      for (const stage of chain.stages) {
        if (stage.id === selectedId) return { kind: '产业', item: stage, parent: chain };
        for (const segment of Object.values(stage.lanes).flat()) {
          if (segment.id === selectedId) return { kind: '环节', item: segment, parent: stage };
          for (const company of segment.companies || []) {
            if (company.id === selectedId) return { kind: '公司', item: company, parent: segment };
          }
        }
      }
    }
  }
  return themes[0].chains[0] ? { kind: '板块', item: themes[0].chains[0], parent: themes[0] } : { kind: '主题', item: themes[0] };
}

function collectCompanyAppearances(themes, company, lanes = LANES) {
  if (!company || company.type !== 'company') return [];
  const byPath = new Map();
  themes.forEach((theme) => {
    theme.chains.forEach((chain) => {
      chain.stages.forEach((stage) => {
        Object.entries(stage.lanes).forEach(([laneId, segments]) => {
          segments.forEach((segment) => {
            (segment.companies || []).forEach((candidate) => {
              if (!sameSharedEntity(company, candidate)) return;
              const path = [
                itemLabel(theme),
                itemLabel(chain),
                itemLabel(stage),
                laneLabel(lanes, laneId),
                itemLabel(segment),
              ].filter(Boolean);
              const key = path.join('/');
              if (byPath.has(key)) return;
              byPath.set(key, {
                theme,
                chain,
                stage,
                laneId,
                laneLabel: laneLabel(lanes, laneId),
                segment,
                company: candidate,
                path,
              });
            });
          });
        });
      });
    });
  });
  return Array.from(byPath.values()).sort((a, b) => (
    String(itemLabel(a.chain)).localeCompare(String(itemLabel(b.chain)), 'zh-Hans-CN')
    || String(itemLabel(a.stage)).localeCompare(String(itemLabel(b.stage)), 'zh-Hans-CN')
    || String(itemLabel(a.segment)).localeCompare(String(itemLabel(b.segment)), 'zh-Hans-CN')
  ));
}

function buildIndustryMap(graph, lanesConfig = LANES) {
  const nodes = (graph.nodes || []).filter((node) => !isLegacyCanvasNode(node));
  const edges = (graph.edges || []).filter((edge) => !isLegacyCanvasNode(edge));
  const edgeByPair = new Map(edges.map((edge) => [`${edge.source}->${edge.target}`, edge]));
  const byParent = new Map();
  nodes.forEach((node) => {
    if (!node.parent_id) return;
    const list = byParent.get(node.parent_id) || [];
    list.push(node);
    byParent.set(node.parent_id, list);
  });

  const themes = nodes
    .filter((node) => node.type === 'market_theme')
    .sort((a, b) => Number(b.focus_score || 0) - Number(a.focus_score || 0));

  return themes.map((theme) => {
    const chains = (byParent.get(theme.id) || [])
      .filter((node) => node.type === 'chain')
      .sort((a, b) => Number(b.focus_score || 0) - Number(a.focus_score || 0))
      .map((chain, chainIndex) => {
        const stages = (byParent.get(chain.id) || [])
          .filter((node) => node.type === 'stage')
          .sort((a, b) => Number(b.focus_score || 0) - Number(a.focus_score || 0));

        const nestedStages = stages.map((stage) => {
          const children = byParent.get(stage.id) || [];
          const directCompanies = children
            .filter((node) => node.type === 'company')
            .sort(sortCompanies);
          const segments = children
            .filter(isSegmentNode)
            .sort((a, b) => Number(b.focus_score || 0) - Number(a.focus_score || 0));
          const lanes = Object.fromEntries(lanesConfig.map((lane) => [lane.id, []]));

          segments.forEach((segment) => {
            const lane = laneForStage(segment);
            if (!lanes[lane]) lanes[lane] = [];
            const segmentEdge = edgeByPair.get(`${stage.id}->${segment.id}`);
            const companies = (byParent.get(segment.id) || [])
              .filter((node) => node.type === 'company')
              .sort(sortCompanies)
              .map((company) => {
                const relation = edgeByPair.get(`${segment.id}->${company.id}`);
                return { ...company, relation, relationEvidence: relation?.evidence };
              });
            lanes[lane].push({ ...segment, relation: segmentEdge, relationEvidence: segmentEdge?.evidence, companies, kind: 'segment' });
          });

          const directCompaniesByLane = new Map();
          directCompanies.forEach((company) => {
            const lane = itemMetadata(company).lane || laneForStage(stage);
            if (!lanes[lane]) lanes[lane] = [];
            const list = directCompaniesByLane.get(lane) || [];
            list.push(company);
            directCompaniesByLane.set(lane, list);
          });
          directCompaniesByLane.forEach((companies, lane) => {
            lanes[lane].push({
              id: `${stage.id}:${lane}:direct-companies`,
              label: `${itemLabel(stage)}公司`,
              parent_id: stage.id,
              metadata: { lane },
              focus_score: stage.focus_score,
              evidence: stage.evidence,
              companies: companies.map((company) => {
                const relation = edgeByPair.get(`${stage.id}->${company.id}`);
                return { ...company, relation, relationEvidence: relation?.evidence };
              }),
              kind: 'direct',
            });
          });

          return { ...stage, lanes, segment_count: segments.length, company_count: directCompanies.length + segments.reduce((sum, segment) => sum + (byParent.get(segment.id) || []).filter((node) => node.type === 'company').length, 0) };
        });

        return { ...chain, rankIndex: chainIndex, stages: nestedStages, hasConcept: itemLabel(chain).includes('概念') };
      });

    return { ...theme, chains };
  });
}

function readDisclosureState(storageKey) {
  if (!storageKey || typeof window === 'undefined') return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) || 'null');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null;
  } catch {
    return null;
  }
}

function useDisclosure(defaultOpenKeys, storageKey = '') {
  const [open, setOpen] = useState(() => (
    readDisclosureState(storageKey)
    || Object.fromEntries(defaultOpenKeys.map((key) => [key, true]))
  ));
  const initializedRef = useRef(Boolean(defaultOpenKeys.length));

  useEffect(() => {
    if (initializedRef.current || !defaultOpenKeys.length) return;
    initializedRef.current = true;
    setOpen(readDisclosureState(storageKey) || Object.fromEntries(defaultOpenKeys.map((key) => [key, true])));
  }, [defaultOpenKeys]);

  useEffect(() => {
    if (!storageKey || typeof window === 'undefined' || !initializedRef.current) return;
    window.localStorage.setItem(storageKey, JSON.stringify(open));
  }, [open, storageKey]);

  const isOpen = (key) => Boolean(open[key]);
  const toggle = (key) => setOpen((current) => ({ ...current, [key]: !current[key] }));
  const setKeys = (keys, value) => {
    setOpen((current) => {
      const next = { ...current };
      keys.forEach((key) => {
        next[key] = value;
      });
      return next;
    });
  };
  const setAll = (keys, value) => {
    setOpen(Object.fromEntries(keys.map((key) => [key, value])));
  };
  const expandOnly = (keys, clearPrefixes) => {
    setOpen((current) => {
      const next = { ...current };
      Object.keys(next).forEach((key) => {
        if (clearPrefixes.some((prefix) => key.startsWith(prefix))) {
          delete next[key];
        }
      });
      keys.forEach((key) => {
        next[key] = true;
      });
      return next;
    });
  };
  return { open, isOpen, toggle, setKeys, setAll, expandOnly };
}

function CollapseButton({ open }) {
  return <span className="collapseIcon">{open ? '▾' : '▸'}</span>;
}

function AddControl({ label, onAdd }) {
  return (
    <span
      className="addControl"
      role="button"
      tabIndex={0}
      title={label}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onAdd();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        onAdd();
      }}
    >
      +
    </span>
  );
}

function DeleteControl({ label, onDelete, symbol = '−', onCustomize }) {
  const clickTimerRef = useRef(null);
  const runDelete = () => {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    onDelete();
  };
  const handleClick = (event) => {
    event.stopPropagation();
    if (!onCustomize) {
      runDelete();
      return;
    }
    if (clickTimerRef.current) return;
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      onDelete();
    }, 220);
  };
  const handleCustomize = (event) => {
    if (!onCustomize) return;
    event.preventDefault();
    event.stopPropagation();
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    onCustomize();
  };
  return (
    <span
      className="deleteControl"
      role="button"
      tabIndex={0}
      title={onCustomize ? `${label}；双击自定义符号` : label}
      aria-label={label}
      onClick={handleClick}
      onDoubleClick={handleCustomize}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        runDelete();
      }}
    >
      {symbol}
    </span>
  );
}

function ColorControl({ label, selectedColorId, onChange }) {
  const [open, setOpen] = useState(false);
  const selected = CHAIN_COLOR_SWATCHES.find((swatch) => swatch.id === selectedColorId) || CHAIN_COLOR_SWATCHES[0];
  const previewColor = selected.start || '#6b7280';
  return (
    <span className="colorControlWrap">
      <span
        className="colorControl"
        role="button"
        tabIndex={0}
        title={label}
        aria-label={label}
        style={{ '--color-preview': previewColor }}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          event.stopPropagation();
          setOpen((value) => !value);
        }}
      >
        <span />
      </span>
      {open ? (
        <span className="colorSwatchPanel" onClick={(event) => event.stopPropagation()}>
          {CHAIN_COLOR_SWATCHES.map((swatch) => (
            <span
              className={`colorSwatch ${swatch.id === selected.id ? 'colorSwatchActive' : ''}`}
              key={swatch.id}
              role="button"
              tabIndex={0}
              title={swatch.label}
              aria-label={`${label}：${swatch.label}`}
              style={{ '--swatch-color': swatch.start || '#6b7280' }}
              onClick={(event) => {
                event.stopPropagation();
                onChange(swatch.id === 'slate' ? '' : swatch.id);
                setOpen(false);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                event.stopPropagation();
                onChange(swatch.id === 'slate' ? '' : swatch.id);
                setOpen(false);
              }}
            >
              <span />
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
}

function HeaderActions({ children }) {
  return <span className="headerActions">{children}</span>;
}

function stockMetadataFromIndex(stock) {
  if (!stock) return {};
  return {
    ticker: stock.ticker,
    stock_code: stock.code,
    exchange: stock.exchange,
    board: stock.board,
    industry: stock.industry,
    pinyin_initials: stock.pinyin_initials,
    pinyin_aliases: stock.pinyin_aliases,
    stock_source: stock.source,
  };
}

function InlineEditableText({ as: Tag = 'span', value, onCommit, children, className = '', title = '双击修改', stockIndex = false }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [stockOptions, setStockOptions] = useState([]);
  const [suggestRect, setSuggestRect] = useState(null);
  const editRef = useRef(null);
  const textValue = String(value ?? children ?? '');

  useEffect(() => {
    if (!editing) return;
    window.setTimeout(() => {
      const target = editRef.current;
      if (!target) return;
      target.focus();
      target.select?.();
    }, 0);
  }, [editing]);

  useEffect(() => {
    if (!editing || !stockIndex || !draft.trim()) {
      setStockOptions([]);
      setSuggestRect(null);
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const result = await api(`/api/stocks/search?q=${encodeURIComponent(draft.trim())}&limit=8`, {
          signal: controller.signal,
        });
        setStockOptions(result.stocks || []);
      } catch (err) {
        if (err.name !== 'AbortError') setStockOptions([]);
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [draft, editing, stockIndex]);

  useLayoutEffect(() => {
    if (!editing || !stockIndex || !stockOptions.length) {
      setSuggestRect(null);
      return undefined;
    }
    const updateSuggestRect = () => {
      const rect = editRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(340, Math.max(260, rect.width));
      const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - width - 8));
      const top = Math.min(rect.bottom + 4, Math.max(8, window.innerHeight - 228));
      setSuggestRect({ left, top, width });
    };
    updateSuggestRect();
    window.addEventListener('resize', updateSuggestRect);
    window.addEventListener('scroll', updateSuggestRect, true);
    return () => {
      window.removeEventListener('resize', updateSuggestRect);
      window.removeEventListener('scroll', updateSuggestRect, true);
    };
  }, [editing, stockIndex, stockOptions.length]);

  const commit = (stock = null) => {
    const nextValue = String(stock?.name ?? editRef.current?.value ?? draft).trim();
    setEditing(false);
    setStockOptions([]);
    setSuggestRect(null);
    if (nextValue && (nextValue !== textValue || stock)) onCommit(nextValue, stock);
  };

  const cancel = () => {
    setEditing(false);
    setStockOptions([]);
    setSuggestRect(null);
    setDraft(textValue);
  };

  if (editing) {
    return (
      <span className="inlineRenameWrap">
        <input
          ref={editRef}
          className={`inlineRenameInput ${className}`.trim()}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onBlur={() => commit()}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === 'Enter') {
              event.preventDefault();
              commit();
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              cancel();
            }
          }}
        />
        {stockIndex && stockOptions.length && suggestRect ? createPortal(
          <div
            className="stockSuggestList inlineRenameSuggestList"
            style={{ left: suggestRect.left, top: suggestRect.top, width: suggestRect.width }}
          >
            {stockOptions.map((stock) => (
              <button
                type="button"
                key={stock.ticker}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => commit(stock)}
              >
                <b>{stock.name}</b>
                <span>{stock.ticker}</span>
                <small>{stock.board || stock.exchange}{stock.industry ? ` · ${stock.industry}` : ''}</small>
              </button>
            ))}
          </div>,
          document.body,
        ) : null}
      </span>
    );
  }

  return (
    <Tag
      ref={editRef}
      className={`renameText ${className}`.trim()}
      title={title}
      onDoubleClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDraft(textValue);
        setEditing(true);
      }}
      onPointerDown={(event) => {
        if (editing) event.stopPropagation();
      }}
      onClick={(event) => {
        if (editing) event.stopPropagation();
      }}
    >
      {children}
    </Tag>
  );
}

function RenameText({ as: Tag = 'span', item, onRename, children, className = '' }) {
  return (
    <InlineEditableText
      as={Tag}
      value={itemLabel(item)}
      className={className}
      title="双击重命名"
      stockIndex={item?.type === 'company'}
      onCommit={(label, stock) => onRename(item, label, stock)}
    >
      {children}
    </InlineEditableText>
  );
}

function LaneHeaderCell({ lane, deleteSymbol, onDeleteLane, onRenameLane, onCustomizeDeleteSymbol }) {
  return (
    <div className={`laneHeaderCell lane-${lane.tone}`} key={lane.id}>
      <InlineEditableText
        className="laneHeaderLabel"
        value={lane.label}
        title="双击重命名"
        onCommit={(label) => onRenameLane(lane, label)}
      >
        {lane.label}
      </InlineEditableText>
      <DeleteControl
        label={`删除${lane.label}列`}
        symbol={deleteSymbol}
        onDelete={() => onDeleteLane(lane)}
        onCustomize={onCustomizeDeleteSymbol}
      />
    </div>
  );
}

function PriorityDot({ item }) {
  if (item?.type !== 'company') return <span className="priorityDot priority-empty" aria-hidden="true" />;
  const importance = importanceLevel(item);
  const focusWatch = isFocusWatchCompany(item);
  const notStarted = isNotStartedCompany(item);
  return (
    <span className={`priorityDot priority-${importance} ${focusWatch ? 'focusWatchPriority' : ''} ${notStarted ? 'notStartedPriority' : ''}`} title={`重要性 ${importanceLabel(importance)}${focusWatch ? ' · 重点关注' : ''}${notStarted ? ' · 未启动' : ''}`} aria-label={`重要性 ${importanceLabel(importance)}${focusWatch ? '，重点关注' : ''}${notStarted ? '，未启动' : ''}`}>
      {focusWatch ? <i className="focusWatchDot" aria-hidden="true" /> : null}
      {notStarted ? <i className="notStartedDot" aria-hidden="true" /> : null}
      <span />
    </span>
  );
}

function CardImportanceSelect({ company, onChange }) {
  const importance = importanceLevel(company);
  const focusWatch = isFocusWatchCompany(company);
  const notStarted = isNotStartedCompany(company);
  return (
    <span className={`cardImportanceSelect priority-${importance} ${focusWatch ? 'focusWatchPriority' : ''} ${notStarted ? 'notStartedPriority' : ''}`} title={`重要性 ${importanceLabel(importance)}${focusWatch ? ' · 重点关注' : ''}${notStarted ? ' · 未启动' : ''}`}>
      <select
        aria-label={`${itemLabel(company)} 重要性分级`}
        value={importance}
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        onChange={(event) => {
          event.stopPropagation();
          onChange(company, event.target.value);
        }}
      >
        {IMPORTANCE_LEVELS.map((level) => (
          <option key={level.id} value={level.id}>{level.label}</option>
        ))}
      </select>
      <span className="priorityDot" aria-hidden="true">
        {focusWatch ? <i className="focusWatchDot" /> : null}
        {notStarted ? <i className="notStartedDot" /> : null}
        <span />
      </span>
    </span>
  );
}

function ImportanceValue({ importance }) {
  if (!importance) return null;
  return (
    <span className={`importanceValue priority-${importance}`}>
      <span>{importanceLabel(importance)}</span>
      <i aria-hidden="true" />
    </span>
  );
}

function EvidenceBadge({ evidence }) {
  const count = Number(evidence?.count || 0);
  return (
    <span className={`evidenceBadge evidence-${evidenceTone(evidence)}`}>
      {evidenceLabel(evidence)}
      {count ? ` · ${count}` : ''}
    </span>
  );
}

function CompanyCard({ company, onSelect, selectedId, searchFocusedIds, onDelete, onRename, onImportanceChange, onDragStart, onDragEnd, dragging }) {
  const metadata = itemMetadata(company);
  const ticker = metadata.ticker;
  const watch = metadata.watch_status;
  const importance = importanceLevel(company);
  const searchFocused = searchFocusedIds?.includes(company.id);
  const nameClass = companyNameClass(company);
  return (
    <article
      className={`companyCard company-${companyTone(company)} importance-${importance} ${selectedId === company.id ? 'selectedItem' : ''} ${searchFocused ? 'searchFocused' : ''} ${dragging ? 'companyDragging' : ''}`}
      data-node-id={company.id}
      draggable
      onDragStart={(event) => {
        event.stopPropagation();
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('application/x-ai-company-id', company.id);
        event.dataTransfer.setData('text/plain', itemLabel(company));
        onDragStart?.(company);
      }}
      onDragEnd={(event) => {
        event.stopPropagation();
        onDragEnd?.();
      }}
      onClick={() => onSelect(company.id)}
    >
      <div className="companyMain">
        <CardImportanceSelect company={company} onChange={onImportanceChange} />
        <span className="companyText">
          <RenameText as="b" item={company} onRename={onRename} className={nameClass}>{itemLabel(company)}</RenameText>
          <span>{ticker || watch || company.cycle_status}</span>
        </span>
      </div>
      <DeleteControl label={`删除 ${itemLabel(company)}`} onDelete={() => onDelete(company)} />
    </article>
  );
}

function SegmentBlock({ segment, open, onToggle, laneTone, onSelect, selectedId, searchFocusedIds, onAdd, onDelete, onRename, onImportanceChange, draggingCompanyId, dropTargetId, draggingSegmentId, onCompanyDragStart, onCompanyDragEnd, onCompanyDragOver, onCompanyDrop, onSegmentDragStart, onSegmentDragEnd }) {
  const searchFocused = searchFocusedIds?.includes(segment.id);
  const containsDraggedCompany = Boolean(draggingCompanyId && segment.companies.some((company) => company.id === draggingCompanyId));
  const canDropCompany = Boolean(draggingCompanyId && !containsDraggedCompany && isCompanyDropTarget(segment));
  const dropActive = canDropCompany && dropTargetId === segment.id;
  const segmentDragging = draggingSegmentId === segment.id;
  return (
    <div
      className={`stageBlock lane-${laneTone} ${selectedId === segment.id ? 'selectedItem' : ''} ${searchFocused ? 'searchFocused' : ''} ${canDropCompany ? 'companyDropTarget' : ''} ${dropActive ? 'companyDropActive' : ''} ${segmentDragging ? 'segmentDragging' : ''}`}
      data-node-id={segment.id}
      onDragEnter={(event) => {
        if (!canDropCompany) return;
        event.preventDefault();
        onCompanyDragOver?.(segment);
      }}
      onDragOver={(event) => {
        if (!canDropCompany) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        onCompanyDragOver?.(segment);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        onCompanyDragOver?.(null);
      }}
      onDrop={(event) => {
        if (!canDropCompany) return;
        event.preventDefault();
        const draggedId = event.dataTransfer.getData('application/x-ai-company-id') || draggingCompanyId;
        onCompanyDrop?.(draggedId, segment);
      }}
    >
      <button
        className="stageHead"
        draggable
        onDragStart={(event) => {
          if (!isMovableSegmentCard(segment)) {
            event.preventDefault();
            return;
          }
          if (event.target.closest('.headerActions')) {
            event.preventDefault();
            return;
          }
          event.stopPropagation();
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('application/x-ai-segment-id', segment.id);
          event.dataTransfer.setData('text/plain', itemLabel(segment));
          onSegmentDragStart?.(segment);
        }}
        onDragEnd={(event) => {
          event.stopPropagation();
          onSegmentDragEnd?.();
        }}
        onClick={() => { onSelect(segment.id); onToggle(); }}
      >
        <CollapseButton open={open} />
        <RenameText item={segment} onRename={onRename}>{itemLabel(segment)}</RenameText>
        <HeaderActions>
          <AddControl label={`添加公司到 ${itemLabel(segment)}`} onAdd={() => onAdd({ kind: 'company', parent: segment })} />
          <DeleteControl label={`删除 ${itemLabel(segment)}`} onDelete={() => onDelete(segment)} />
        </HeaderActions>
      </button>
      {open ? (
        <div className="companyStack">
          {segment.companies.length ? (
            segment.companies.map((company) => <CompanyCard company={company} key={company.id} onSelect={onSelect} selectedId={selectedId} searchFocusedIds={searchFocusedIds} onDelete={onDelete} onRename={onRename} onImportanceChange={onImportanceChange} onDragStart={onCompanyDragStart} onDragEnd={onCompanyDragEnd} dragging={draggingCompanyId === company.id} />)
          ) : (
            <p className="emptyText">暂无公司</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function StagePanel({ stage, disclosure, lanes, onSelect, selectedId, searchFocusedIds, onAdd, onDelete, onRename, onImportanceChange, draggingCompanyId, dropTargetId, draggingSegmentId, segmentDropTargetId, onCompanyDragStart, onCompanyDragEnd, onCompanyDragOver, onCompanyDrop, onSegmentDragStart, onSegmentDragEnd, onSegmentDragOver, onSegmentDrop }) {
  const stageKey = `stage:${stage.id}`;
  const stageOpen = disclosure.isOpen(stageKey);
  const stageKeys = keysForStage(stage, lanes);
  const searchFocused = searchFocusedIds?.includes(stage.id);
  return (
    <section className={`industryStage ${selectedId === stage.id ? 'selectedItem' : ''} ${searchFocused ? 'searchFocused' : ''}`} data-node-id={stage.id}>
      <button className="industryStageHead" onClick={() => { onSelect(stage.id); disclosure.setKeys(stageKeys, !stageOpen); }}>
        <CollapseButton open={stageOpen} />
        <RenameText item={stage} onRename={onRename}>{itemLabel(stage)}</RenameText>
        <HeaderActions>
          <AddControl label={`添加内容到 ${itemLabel(stage)}`} onAdd={() => onAdd({ kind: 'segment', parent: stage, lane: lanes[0]?.id })} />
          <DeleteControl label={`删除产业环节 ${itemLabel(stage)}`} onDelete={() => onDelete(stage)} />
        </HeaderActions>
        <small>{stage.company_count || 0} 公司</small>
      </button>
      {stageOpen ? (
        <div className="laneRow" style={{ gridTemplateColumns: `repeat(${lanes.length}, minmax(0, 1fr))` }}>
          {lanes.map((lane) => {
            const laneKey = `lane:${stage.id}:${lane.id}`;
            const laneOpen = disclosure.isOpen(laneKey);
            const segments = stage.lanes[lane.id] || [];
            const canDropSegment = Boolean(draggingSegmentId && !segments.some((segment) => segment.id === draggingSegmentId));
            const segmentDropKey = `${stage.id}:${lane.id}`;
            const segmentDropActive = canDropSegment && segmentDropTargetId === segmentDropKey;
            return (
              <section
                className={`laneColumn lane-${lane.tone} ${canDropSegment ? 'segmentDropTarget' : ''} ${segmentDropActive ? 'segmentDropActive' : ''}`}
                key={lane.id}
                onDragEnter={(event) => {
                  if (!canDropSegment) return;
                  event.preventDefault();
                  onSegmentDragOver?.(stage, lane);
                }}
                onDragOver={(event) => {
                  if (!canDropSegment) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  onSegmentDragOver?.(stage, lane);
                }}
                onDragLeave={(event) => {
                  if (event.currentTarget.contains(event.relatedTarget)) return;
                  onSegmentDragOver?.(null, null);
                }}
                onDrop={(event) => {
                  if (!canDropSegment) return;
                  event.preventDefault();
                  const draggedId = event.dataTransfer.getData('application/x-ai-segment-id') || draggingSegmentId;
                  onSegmentDrop?.(draggedId, stage, lane);
                }}
              >
                {laneOpen ? (
                  <div className="laneBody">
                    <div className="laneAdd">
                      <span aria-hidden="true" />
                      <HeaderActions>
                        <AddControl label={`添加${lane.label}内容到 ${itemLabel(stage)}`} onAdd={() => onAdd({ kind: 'segment', parent: stage, lane: lane.id })} />
                        <DeleteControl
                          label={`删除 ${itemLabel(stage)} 的${lane.label}内容`}
                          onDelete={() => onDelete({ label: `${itemLabel(stage)} · ${lane.label}`, items: segments })}
                        />
                      </HeaderActions>
                    </div>
                    {segments.length ? (
                      segments.map((segment) => {
                        const segmentKey = `segment:${segment.id}`;
                        return (
                          <SegmentBlock
                            key={segment.id}
                            segment={segment}
                            laneTone={lane.tone}
                            open={disclosure.isOpen(segmentKey)}
                            onToggle={() => disclosure.toggle(segmentKey)}
                            onSelect={onSelect}
                            selectedId={selectedId}
                            searchFocusedIds={searchFocusedIds}
                            onAdd={onAdd}
                            onDelete={onDelete}
                            onRename={onRename}
                            onImportanceChange={onImportanceChange}
                            draggingCompanyId={draggingCompanyId}
                            dropTargetId={dropTargetId}
                            draggingSegmentId={draggingSegmentId}
                            onCompanyDragStart={onCompanyDragStart}
                            onCompanyDragEnd={onCompanyDragEnd}
                            onCompanyDragOver={onCompanyDragOver}
                            onCompanyDrop={onCompanyDrop}
                            onSegmentDragStart={onSegmentDragStart}
                            onSegmentDragEnd={onSegmentDragEnd}
                          />
                        );
                      })
                    ) : null}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

function ChainSection({ chain, disclosure, lanes, customLanes, hiddenLaneIds, chainColorId, deleteSymbol, onSelect, selectedId, searchFocusedIds, onAdd, onDelete, onRename, onRenameLane, onAddLane, onDeleteLane, onChainColorChange, onCustomizeDeleteSymbol, onImportanceChange, draggingCompanyId, dropTargetId, draggingSegmentId, segmentDropTargetId, onCompanyDragStart, onCompanyDragEnd, onCompanyDragOver, onCompanyDrop, onSegmentDragStart, onSegmentDragEnd, onSegmentDragOver, onSegmentDrop }) {
  const chainKey = `chain:${chain.id}`;
  const chainOpen = disclosure.isOpen(chainKey);
  const chainTone = toneForChain(chain);
  const chainLanes = [...lanes, ...customLanes];
  const visibleLanes = chainLanes.filter((lane) => !hiddenLaneIds.includes(lane.id));
  const chainKeys = keysForChain(chain, visibleLanes);
  const chainColor = CHAIN_COLOR_SWATCHES.find((swatch) => swatch.id === chainColorId);
  const chainStyle = chainColor?.start ? {
    '--chain-color-start': chainColor.start,
    '--chain-color-mid': chainColor.mid,
    '--chain-color-end': chainColor.end,
    '--chain-color-text': chainColor.text,
  } : undefined;
  const toggleChain = () => {
    if (chainOpen) {
      disclosure.setKeys(chainKeys, false);
    } else {
      disclosure.setKeys(chainKeys, true);
    }
  };
  const searchFocused = searchFocusedIds?.includes(chain.id);
  return (
    <section
      className={`chainSection chain-${chainTone} ${chain.hasConcept ? 'chain-has-concept' : ''} ${chainColor?.start ? 'chain-custom-color' : ''} ${chainOpen ? 'chain-open' : 'chain-closed'} ${selectedId === chain.id ? 'selectedItem' : ''} ${searchFocused ? 'searchFocused' : ''}`}
      style={chainStyle}
      data-node-id={chain.id}
    >
      <button className="chainBar" onClick={() => { onSelect(chain.id); toggleChain(); }}>
        <CollapseButton open={chainOpen} />
        <RenameText item={chain} onRename={onRename}>{itemLabel(chain)}</RenameText>
        <small>{chain.stages.length} 层 · {chainSegmentCount(chain)} 环节 · {chainCompanyCount(chain)} 公司</small>
        <HeaderActions>
          <ColorControl label={`设置 ${itemLabel(chain)} 颜色`} selectedColorId={chainColorId} onChange={(colorId) => onChainColorChange(chain, colorId)} />
          <AddControl label={`添加产业环节到 ${itemLabel(chain)}`} onAdd={() => onAdd({ kind: 'stage', parent: chain })} />
          <DeleteControl label={`删除整个板块 ${itemLabel(chain)}`} onDelete={() => onDelete(chain)} />
        </HeaderActions>
      </button>

      {chainOpen ? (
        <>
          <div className="laneHeaderRow" style={{ gridTemplateColumns: `var(--stage-col) repeat(${visibleLanes.length}, minmax(0, 1fr))` }}>
            <div className="laneHeaderSpacer">
              <span>产业环节</span>
              <AddControl label={`给 ${itemLabel(chain)} 添加列`} onAdd={() => onAddLane(chain)} />
            </div>
            {visibleLanes.map((lane) => (
              <LaneHeaderCell
                key={lane.id}
                lane={lane}
                deleteSymbol={deleteSymbol}
                onDeleteLane={() => onDeleteLane(chain, lane, visibleLanes)}
                onRenameLane={onRenameLane}
                onCustomizeDeleteSymbol={onCustomizeDeleteSymbol}
              />
            ))}
          </div>
          <div className="industryStageGrid">
            {chain.stages.map((stage) => (
              <StagePanel key={stage.id} stage={stage} disclosure={disclosure} lanes={visibleLanes} onSelect={onSelect} selectedId={selectedId} searchFocusedIds={searchFocusedIds} onAdd={onAdd} onDelete={onDelete} onRename={onRename} onImportanceChange={onImportanceChange} draggingCompanyId={draggingCompanyId} dropTargetId={dropTargetId} draggingSegmentId={draggingSegmentId} segmentDropTargetId={segmentDropTargetId} onCompanyDragStart={onCompanyDragStart} onCompanyDragEnd={onCompanyDragEnd} onCompanyDragOver={onCompanyDragOver} onCompanyDrop={onCompanyDrop} onSegmentDragStart={onSegmentDragStart} onSegmentDragEnd={onSegmentDragEnd} onSegmentDragOver={onSegmentDragOver} onSegmentDrop={onSegmentDrop} />
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}

function IndustryMap({ themes, lanes, customLanesByChain, hiddenLaneIdsByChain, chainColors, deleteSymbol, expansionTarget, onExpansionStateChange, onSelect, selectedId, searchFocusedIds, onAdd, onDelete, onRename, onRenameLane, onAddLane, onDeleteLane, onChainColorChange, onCustomizeDeleteSymbol, onImportanceChange, onCompanyMove, onSegmentMove }) {
  const [draggingCompany, setDraggingCompany] = useState(null);
  const [dropTargetId, setDropTargetId] = useState('');
  const [draggingSegment, setDraggingSegment] = useState(null);
  const [segmentDropTargetId, setSegmentDropTargetId] = useState('');
  const draggingCompanyId = draggingCompany?.id || '';
  const draggingSegmentId = draggingSegment?.id || '';
  const draggingAny = Boolean(draggingCompanyId || draggingSegmentId);
  const visibleLanesForChain = (chain) => {
    const chainLanes = [...lanes, ...(customLanesByChain[chain.id] || [])];
    const hidden = hiddenLaneIdsByChain[chain.id] || [];
    return chainLanes.filter((lane) => !hidden.includes(lane.id));
  };
  const defaultOpenKeys = useMemo(() => {
    const keys = [];
    themes.forEach((theme, themeIndex) => {
      if (themeIndex > 0) return;
      keys.push(`theme:${theme.id}`);
    });
    return keys;
  }, [themes]);
  const disclosure = useDisclosure(defaultOpenKeys, INDUSTRY_DISCLOSURE_STORAGE_KEY);
  const allKeys = useMemo(() => themes.flatMap((theme) => [
    `theme:${theme.id}`,
    ...theme.chains.flatMap((chain) => keysForChain(chain, visibleLanesForChain(chain))),
  ]), [themes, lanes, customLanesByChain, hiddenLaneIdsByChain]);

  useEffect(() => {
    if (!expansionTarget || !allKeys.length) return;
    if (expansionTarget.keys) {
      disclosure.setKeys(expansionTarget.keys, true);
      return;
    }
    if (expansionTarget.expanded) {
      disclosure.setAll(allKeys, true);
    } else {
      disclosure.setAll(allKeys, false);
      disclosure.setKeys(allKeys.filter((key) => key.startsWith('theme:')), true);
    }
  }, [expansionTarget, allKeys]);

  useEffect(() => {
    onExpansionStateChange?.(allKeys.length > 0 && allKeys.every((key) => disclosure.isOpen(key)));
  }, [allKeys, disclosure.open, onExpansionStateChange]);

  useEffect(() => {
    if (!draggingAny) return undefined;
    const onDragOver = (event) => {
      const delta = dragEdgeScrollDelta(event.clientY);
      if (delta) scrollDragViewportBy(0, delta);
    };
    const onWheel = (event) => {
      if (!event.deltaX && !event.deltaY) return;
      event.preventDefault();
      scrollDragViewportBy(event.deltaX, event.deltaY);
    };
    window.addEventListener('dragover', onDragOver, true);
    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return () => {
      window.removeEventListener('dragover', onDragOver, true);
      window.removeEventListener('wheel', onWheel, { capture: true });
    };
  }, [draggingAny]);

  const clearCompanyDrag = () => {
    setDraggingCompany(null);
    setDropTargetId('');
  };

  const clearSegmentDrag = () => {
    setDraggingSegment(null);
    setSegmentDropTargetId('');
  };

  const dropCompanyOnSegment = (companyId, segment) => {
    const company = draggingCompany?.id === companyId ? draggingCompany : null;
    if (company && segment?.id) onCompanyMove?.(company, segment);
    clearCompanyDrag();
  };

  const dropSegmentOnLane = (segmentId, stage, lane) => {
    const segment = draggingSegment?.id === segmentId ? draggingSegment : null;
    if (segment && stage?.id && lane?.id) onSegmentMove?.(segment, stage, lane);
    clearSegmentDrag();
  };

  return (
    <div className="industryMap">
      {themes.map((theme) => {
        const themeKey = `theme:${theme.id}`;
        const themeOpen = disclosure.isOpen(themeKey);
        const themeNameKey = itemLabel(theme).replace(/\s+/g, '');
        const darkThemeBar = themeNameKey === 'AI算力' || themeNameKey === '医药';
        const chainRows = [];
        for (let index = 0; index < theme.chains.length; index += 3) {
          chainRows.push(theme.chains.slice(index, index + 3));
        }
        return (
          <section className="themeSection" key={theme.id} data-node-id={theme.id}>
            <button className={`themeBar ${darkThemeBar ? 'themeBarDark' : ''} ${selectedId === theme.id ? 'selectedItem' : ''} ${searchFocusedIds?.includes(theme.id) ? 'searchFocused' : ''}`} onClick={() => { onSelect(theme.id); disclosure.toggle(themeKey); }}>
              <CollapseButton open={themeOpen} />
              <RenameText item={theme} onRename={onRename}>{itemLabel(theme)}</RenameText>
              <span className="headerActions">
                <AddControl label={`添加产业链到 ${itemLabel(theme)}`} onAdd={() => onAdd({ kind: 'chain', parent: theme })} />
                <DeleteControl label={`删除大板块 ${itemLabel(theme)}`} onDelete={() => onDelete(theme)} />
              </span>
            </button>
            {themeOpen ? (
              <div className="chainRows">
                {chainRows.map((row, rowIndex) => {
                  const rowHasOpen = row.some((chain) => disclosure.isOpen(`chain:${chain.id}`));
                  return (
                    <div className={`chainGrid ${rowHasOpen ? 'row-has-open' : 'row-all-closed'}`} key={`${theme.id}:row:${rowIndex}`}>
                      {row.map((chain) => (
                        <ChainSection
                          chain={chain}
                          disclosure={disclosure}
                          lanes={lanes}
                          customLanes={customLanesByChain[chain.id] || []}
                          hiddenLaneIds={hiddenLaneIdsByChain[chain.id] || []}
                          chainColorId={chainColors[chain.id] || ''}
                          deleteSymbol={deleteSymbol}
                          key={chain.id}
                          onSelect={onSelect}
                          selectedId={selectedId}
                          searchFocusedIds={searchFocusedIds}
                          onAdd={onAdd}
                          onDelete={onDelete}
                          onRename={onRename}
                          onRenameLane={onRenameLane}
                          onAddLane={onAddLane}
                          onDeleteLane={onDeleteLane}
                          onChainColorChange={onChainColorChange}
                          onCustomizeDeleteSymbol={onCustomizeDeleteSymbol}
                          onImportanceChange={onImportanceChange}
                          draggingCompanyId={draggingCompanyId}
                          dropTargetId={dropTargetId}
                          draggingSegmentId={draggingSegmentId}
                          segmentDropTargetId={segmentDropTargetId}
                          onCompanyDragStart={(company) => {
                            clearSegmentDrag();
                            setDraggingCompany(company);
                            setDropTargetId('');
                          }}
                          onCompanyDragEnd={clearCompanyDrag}
                          onCompanyDragOver={(segment) => setDropTargetId(segment?.id || '')}
                          onCompanyDrop={dropCompanyOnSegment}
                          onSegmentDragStart={(segment) => {
                            clearCompanyDrag();
                            setDraggingSegment(segment);
                            setSegmentDropTargetId('');
                          }}
                          onSegmentDragEnd={clearSegmentDrag}
                          onSegmentDragOver={(stage, lane) => setSegmentDropTargetId(stage?.id && lane?.id ? `${stage.id}:${lane.id}` : '')}
                          onSegmentDrop={dropSegmentOnLane}
                        />
                      ))}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function HotRankingRail({ ranking, selectedItem, onSelect, collapsed, onToggle, sortMode, onSortModeChange }) {
  const themeLabel = itemLabel(ranking.theme);
  const companies = ranking.companies || [];
  return (
    <aside className={`hotRail ${collapsed ? 'hotRailCollapsed' : ''}`}>
      <div className="hotRailTitle">
        <button
          type="button"
          className="hotRailToggle"
          aria-label={collapsed ? `展开${themeLabel}热度排行榜` : `折叠${themeLabel}热度排行榜`}
          onClick={onToggle}
        >
          {collapsed ? '▶' : '◀'}
        </button>
        <span>{themeLabel}热榜</span>
        <b>{companies.length}</b>
        {collapsed ? null : (
          <select
            className="hotRankSortSelect"
            aria-label={`${themeLabel}热榜排序`}
            value={sortMode}
            onChange={(event) => onSortModeChange(event.target.value)}
          >
            {HOT_RANK_SORT_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        )}
      </div>
      {collapsed ? null : (
        <div className="hotRankList">
          {companies.length ? companies.map((company, index) => {
            const importance = importanceLevel(company);
            const metadata = itemMetadata(company);
            const selected = sameSharedEntity(company, selectedItem);
            const innovationTag = dualInnovationTag(company);
            const nameClass = companyNameClass(company);
            return (
              <button
                type="button"
                className={`hotRankItem ${selected ? 'selectedItem' : ''}`}
                key={company.entity_id || company.id}
                onClick={() => onSelect(company.id)}
              >
                <span className="hotRankNo">{String(index + 1).padStart(2, '0')}</span>
                <PriorityDot item={company} />
                <span className="hotRankText">
                  <span className="hotRankName">
                    <b className={nameClass}>{itemLabel(company)}</b>
                    {innovationTag ? <em>{innovationTag}</em> : null}
                  </span>
                  <small>{metadata.ticker || company.cycle_status || '未填代码'}</small>
                </span>
              <span className="hotRankMeta">
                <b>{importanceLabel(importance)}</b>
                <small>{Number(company.appearances || 0)} 次</small>
              </span>
            </button>
            );
          }) : <p className="hotRankEmpty">暂无公司</p>}
        </div>
      )}
    </aside>
  );
}

function HotRankingGroup({ rankings, collapsedByTheme, selectedItem, onSelect, onToggle, sortMode, onSortModeChange }) {
  return (
    <div className="hotRailGroup" aria-label="各大板块热度排行榜">
      {rankings.map((ranking) => (
        <HotRankingRail
          key={ranking.theme.id}
          ranking={ranking}
          selectedItem={selectedItem}
          onSelect={onSelect}
          collapsed={Boolean(collapsedByTheme[ranking.theme.id])}
          onToggle={() => onToggle(ranking.theme.id)}
          sortMode={sortMode}
          onSortModeChange={onSortModeChange}
        />
      ))}
    </div>
  );
}

function DetailRail({ selection, lanes, companyAppearances = [], onImportanceChange, savingImportance, onHoldingChange, savingHolding, onFocusWatchChange, savingFocusWatch, onNotStartedChange, savingNotStarted, onInfoSourceChange, savingInfoSource, onRename, onNoteChange, savingNote }) {
  const item = selection?.item;
  const parent = selection?.parent;
  const metadata = itemMetadata(item);
  const evidence = item?.relationEvidence || item?.evidence;
  const ticker = metadata.ticker;
  const watchStatus = metadata.watch_status;
  const importance = item?.type === 'company' ? importanceLevel(item) : '';
  const importanceText = importance ? importanceLabel(importance) : '';
  const holding = isHoldingCompany(item);
  const focusWatch = isFocusWatchCompany(item);
  const notStarted = isNotStartedCompany(item);
  const lane = item?.metadata?.lane;
  const sources = evidence?.sources || [];
  const claims = evidence?.claims || [];
  const companyCount = item?.stages ? chainCompanyCount(item) : item?.company_count ?? item?.companies?.length;
  const segmentCount = item?.stages ? chainSegmentCount(item) : item?.segment_count;
  const detailNameClass = item?.type === 'company' ? companyNameClass(item) : '';
  const innovationTag = item?.type === 'company' ? dualInnovationTag(item) : '';
  const [note, setNote] = useState('');
  const [focusReason, setFocusReason] = useState('');
  const [startupTime, setStartupTime] = useState('');
  const [infoSource, setInfoSource] = useState('');
  const noteTouchedRef = useRef(false);
  const focusReasonTouchedRef = useRef(false);
  const startupTimeTouchedRef = useRef(false);
  const infoSourceTouchedRef = useRef(false);
  const savedNote = metadata.note === undefined || metadata.note === null ? '' : String(metadata.note);
  const savedFocusReason = metadata.focus_reason === undefined || metadata.focus_reason === null ? '' : String(metadata.focus_reason);
  const savedStartupTime = metadata.startup_time === undefined || metadata.startup_time === null ? '' : String(metadata.startup_time);
  const savedInfoSource = metadata.info_source === undefined || metadata.info_source === null ? '' : String(metadata.info_source);

  useEffect(() => {
    noteTouchedRef.current = false;
    setNote(savedNote);
  }, [item?.id, savedNote]);

  useEffect(() => {
    focusReasonTouchedRef.current = false;
    setFocusReason(savedFocusReason);
  }, [item?.id, savedFocusReason]);

  useEffect(() => {
    startupTimeTouchedRef.current = false;
    setStartupTime(savedStartupTime);
  }, [item?.id, savedStartupTime]);

  useEffect(() => {
    infoSourceTouchedRef.current = false;
    setInfoSource(savedInfoSource);
  }, [item?.id, savedInfoSource]);

  useEffect(() => {
    if (!item?.id || !noteTouchedRef.current || note === savedNote) return undefined;
    const timer = window.setTimeout(() => {
      onNoteChange(item, note);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [item, note, savedNote, onNoteChange]);

  useEffect(() => {
    if (!item?.id || item.type !== 'company' || !focusReasonTouchedRef.current || focusReason === savedFocusReason) return undefined;
    const timer = window.setTimeout(() => {
      onFocusWatchChange(item, focusWatch, focusReason);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [item, focusWatch, focusReason, savedFocusReason, onFocusWatchChange]);

  useEffect(() => {
    if (!item?.id || item.type !== 'company' || !startupTimeTouchedRef.current || startupTime === savedStartupTime) return undefined;
    const timer = window.setTimeout(() => {
      onNotStartedChange(item, notStarted, startupTime);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [item, notStarted, startupTime, savedStartupTime, onNotStartedChange]);

  useEffect(() => {
    if (!item?.id || item.type !== 'company' || !infoSourceTouchedRef.current || infoSource === savedInfoSource) return undefined;
    const timer = window.setTimeout(() => {
      onInfoSourceChange(item, infoSource);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [item, infoSource, savedInfoSource, onInfoSourceChange]);

  if (!item) {
    return (
      <aside className="detailRail">
        <div className="detailPanelTitle">详细信息面板</div>
        <p className="detailEmpty">选择一个板块、产业或公司</p>
      </aside>
    );
  }

  return (
    <aside className="detailRail">
      <div className="detailPanelTitle">详细信息面板</div>
      <div className="detailKind">{selection.kind}</div>
      <RenameText as="h2" item={item} onRename={onRename} className={detailNameClass}>{itemLabel(item)}</RenameText>
      {innovationTag ? <div className={`detailInnovationTag detailInnovationTag-${innovationTag}`}>{innovationTag}</div> : null}
      {parent ? <p className="detailParent">{itemLabel(parent)}</p> : null}
      <div className="detailMetrics">
        {importanceText ? <div><span>重要性</span><b><ImportanceValue importance={importance} /></b></div> : null}
        {companyCount !== undefined ? <div><span>公司</span><b>{companyCount}</b></div> : null}
        {segmentCount !== undefined ? <div><span>环节</span><b>{segmentCount}</b></div> : null}
        {ticker ? <div><span>代码</span><b>{ticker}</b></div> : null}
      </div>
      <dl className="detailList">
        {lane ? <><dt>位置</dt><dd>{laneLabel(lanes, lane)}</dd></> : null}
        {innovationTag ? <><dt>上市板块</dt><dd><span className={`detailListTag detailInnovationTag-${innovationTag}`}>{innovationTag}</span></dd></> : null}
        {watchStatus ? <><dt>状态</dt><dd>{watchStatus}</dd></> : null}
        {importanceText ? <><dt>重要性</dt><dd><ImportanceValue importance={importance} /></dd></> : null}
        <dt>周期</dt><dd>{item.cycle_status || 'unknown'}</dd>
        <dt>证据</dt><dd>{evidenceLabel(evidence)}{Number(evidence?.count || 0) ? ` · ${evidence.count}` : ''}</dd>
      </dl>
      {item.type === 'company' ? (
        <>
          <section className="importanceEditor">
            <label htmlFor="importance-level">
              <span>重要性分级</span>
              <ImportanceValue importance={importance} />
            </label>
            <div className={`importanceSelect priority-${importance}`}>
              <select
                id="importance-level"
                value={importance}
                disabled={savingImportance}
                onChange={(event) => onImportanceChange(item, event.target.value)}
              >
                {IMPORTANCE_LEVELS.map((level) => (
                  <option key={level.id} value={level.id}>{level.label}</option>
                ))}
              </select>
              <span className="importanceSelectValue" aria-hidden="true">
                <span>{importanceText}</span>
                <i />
              </span>
            </div>
          </section>
          <section className="holdingEditor">
            <label className={`holdingToggle ${holding ? 'holdingActive' : ''}`}>
              <input
                type="checkbox"
                checked={holding}
                disabled={savingHolding}
                onChange={(event) => onHoldingChange(item, event.target.checked)}
              />
              <span>持有</span>
              <small>{savingHolding ? '保存中' : holding ? '已持有' : '未持有'}</small>
            </label>
          </section>
          <section className="infoSourceEditor">
            <label htmlFor="info-source">
              <span>信息来源</span>
              <small>{savingInfoSource ? '保存中' : infoSource === savedInfoSource ? '已自动保存' : '待保存'}</small>
            </label>
            <input
              id="info-source"
              type="text"
              value={infoSource}
              placeholder="填写信息来源..."
              disabled={savingInfoSource && !infoSourceTouchedRef.current}
              onChange={(event) => {
                infoSourceTouchedRef.current = true;
                setInfoSource(event.target.value);
              }}
            />
          </section>
          <section className="focusWatchEditor">
            <label className={`focusWatchToggle ${focusWatch ? 'focusWatchActive' : ''}`}>
              <input
                type="checkbox"
                checked={focusWatch}
                disabled={savingFocusWatch}
                onChange={(event) => onFocusWatchChange(item, event.target.checked, focusReason)}
              />
              <span>重点关注</span>
              <small>{savingFocusWatch ? '保存中' : focusWatch ? '已关注' : '未关注'}</small>
            </label>
            <textarea
              value={focusReason}
              placeholder="写入关注理由..."
              disabled={savingFocusWatch && !focusReasonTouchedRef.current}
              onChange={(event) => {
                focusReasonTouchedRef.current = true;
                setFocusReason(event.target.value);
              }}
            />
          </section>
          <section className="notStartedEditor">
            <label className={`notStartedToggle ${notStarted ? 'notStartedActive' : ''}`}>
              <input
                type="checkbox"
                checked={notStarted}
                disabled={savingNotStarted}
                onChange={(event) => onNotStartedChange(item, event.target.checked, startupTime)}
              />
              <span>待启动</span>
              <small>{savingNotStarted ? '保存中' : notStarted ? '待启动' : '已启动/未标记'}</small>
            </label>
            <label className="startupTimeField" htmlFor="startup-time">
              <span>启动时间</span>
              <input
                id="startup-time"
                type="text"
                value={startupTime}
                placeholder="填写启动时间..."
                disabled={savingNotStarted && !startupTimeTouchedRef.current}
                onChange={(event) => {
                  startupTimeTouchedRef.current = true;
                  setStartupTime(event.target.value);
                }}
              />
            </label>
          </section>
        </>
      ) : null}
      <section className="noteEditor">
        <label htmlFor="detail-note">
          <span>备注</span>
          <small>{savingNote ? '保存中' : note === savedNote ? '已自动保存' : '待保存'}</small>
        </label>
        <textarea
          id="detail-note"
          value={note}
          placeholder="写入备注..."
          onChange={(event) => {
            noteTouchedRef.current = true;
            setNote(event.target.value);
          }}
        />
      </section>
      {itemSummary(item) ? <p className="detailSummary">{itemSummary(item)}</p> : null}
      {claims.length ? (
        <section className="detailSection">
          <h3>证据说明</h3>
          {claims.map((claim) => <p key={claim}>{claim}</p>)}
        </section>
      ) : null}
      {sources.length ? (
        <section className="detailSection">
          <h3>来源</h3>
          {sources.map((source) => (
            <a href={source.url} key={source.id} target="_blank" rel="noreferrer">{source.title || source.publisher || source.id}</a>
          ))}
        </section>
      ) : null}
      {item.type === 'company' && companyAppearances.length ? (
        <section className="companyAppearanceSection">
          <h3>出现板块</h3>
          <div className="companyAppearanceList">
            {companyAppearances.map((appearance) => (
              <div className="companyAppearanceItem" key={appearance.path.join('/')}>
                <b>{itemLabel(appearance.chain)}</b>
                <span>{itemLabel(appearance.stage)} · {appearance.laneLabel} · {itemLabel(appearance.segment)}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </aside>
  );
}

function InlineStockSearch({ open, query, results, onQueryChange, onSelect, onOpen, onClose, onClearFocus, inputRef }) {
  const hasQuery = Boolean(query.trim());
  const formRef = useRef(null);
  const changeQuery = (nextQuery) => {
    onQueryChange(nextQuery);
    if (!nextQuery.trim()) onClearFocus();
  };

  return (
    <form
      ref={formRef}
      className="inlineStockSearch"
      onBlurCapture={() => {
        window.setTimeout(() => {
          if (!formRef.current?.contains(document.activeElement)) onClose();
        }, 0);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (results[0]) onSelect(results[0]);
      }}
    >
      <input
        ref={inputRef}
        value={query}
        onFocus={onOpen}
        onChange={(event) => {
          changeQuery(event.target.value);
          onOpen();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
        placeholder="搜索"
        aria-label="搜索页面关键词、名称、代码或备注"
      />
      {query ? (
        <button
          type="button"
          className="inlineStockSearchClear"
          aria-label="清空搜索"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            changeQuery('');
            onClose();
            inputRef.current?.focus();
          }}
        >
          ×
        </button>
      ) : null}
      {open && hasQuery ? (
        <div className="stockSearchResults">
          {results.length ? (
            results.map((result) => {
              const nameClass = isDualInnovationCompany(result.item) ? 'dualInnovationName' : '';
              return (
                <button type="button" key={result.item.entity_id || result.item.id} onMouseDown={(event) => event.preventDefault()} onClick={() => onSelect(result)}>
                  <b className={nameClass}>{itemLabel(result.item)}</b>
                  <span>{result.ticker || result.kind || result.item.cycle_status} · {result.appearances.length} 处</span>
                  <small>{result.appearances.slice(0, 3).map((appearance) => appearance.path).join('；')}</small>
                </button>
              );
            })
          ) : (
            <p>未找到匹配内容</p>
          )}
        </div>
      ) : null}
    </form>
  );
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function searchTermsForHighlight(query) {
  const full = String(query || '').trim();
  if (!full) return [];
  return [...new Set([full, ...full.split(/\s+/)].map((term) => term.trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
}

function HighlightText({ text, query }) {
  const value = String(text || '');
  const terms = searchTermsForHighlight(query);
  if (!value || !terms.length) return value;
  const pattern = new RegExp(`(${terms.map(escapeRegExp).join('|')})`, 'gi');
  return value.split(pattern).map((part, index) => (
    terms.some((term) => part.toLowerCase() === term.toLowerCase())
      ? <mark className="searchHighlight" key={`${part}:${index}`}>{part}</mark>
      : part
  ));
}

function noteSearchFieldText(value) {
  return searchTextForValue(value)
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .join(' ');
}

function noteSearchPreview(note, query) {
  const ai = note?.ai_output || {};
  const fields = [
    ai.summary,
    note?.summary,
    ai.detailed_summary,
    ai.key_points,
    ai.tags,
    ai.entities,
    ai.action_items,
    note?.raw_text,
  ].map(noteSearchFieldText).filter(Boolean);
  const terms = searchTermsForHighlight(query);
  const matched = fields.find((field) => terms.some((term) => field.toLowerCase().includes(term.toLowerCase()))) || fields[0] || '';
  const term = terms.find((item) => matched.toLowerCase().includes(item.toLowerCase()));
  if (!term || matched.length <= 120) return matched;
  const index = matched.toLowerCase().indexOf(term.toLowerCase());
  const start = Math.max(0, index - 36);
  const end = Math.min(matched.length, index + term.length + 72);
  return `${start > 0 ? '...' : ''}${matched.slice(start, end)}${end < matched.length ? '...' : ''}`;
}

function InlineNotesSearch({ open, query, results, loading, onQueryChange, onSelect, onOpen, onClose, inputRef }) {
  const hasQuery = Boolean(query.trim());
  const formRef = useRef(null);

  return (
    <form
      ref={formRef}
      className="inlineStockSearch inlineNotesSearch"
      onBlurCapture={() => {
        window.setTimeout(() => {
          if (!formRef.current?.contains(document.activeElement)) onClose();
        }, 0);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (results[0]) onSelect(results[0]);
      }}
    >
      <input
        ref={inputRef}
        value={query}
        onFocus={onOpen}
        onChange={(event) => {
          onQueryChange(event.target.value);
          onOpen();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
        placeholder="搜索笔记"
        aria-label="搜索所有笔记和笔记详情"
      />
      {query ? (
        <button
          type="button"
          className="inlineStockSearchClear"
          aria-label="清空笔记搜索"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            onQueryChange('');
            onClose();
            inputRef.current?.focus();
          }}
        >
          ×
        </button>
      ) : null}
      {open && hasQuery ? (
        <div className="stockSearchResults notesSearchResults">
          {loading ? (
            <p>搜索中...</p>
          ) : results.length ? (
            results.map((note) => {
              const preview = noteSearchPreview(note, query);
              return (
                <button type="button" key={note.id} onMouseDown={(event) => event.preventDefault()} onClick={() => onSelect(note)}>
                  <b><HighlightText text={noteTitle(note)} query={query} /></b>
                  <span>{noteSourceLabel(note.source)} · {formatNoteRecordTime(note, { seconds: false })}</span>
                  <small><HighlightText text={preview} query={query} /></small>
                </button>
              );
            })
          ) : (
            <p>未找到匹配笔记</p>
          )}
        </div>
      ) : null}
    </form>
  );
}

const ADD_CONFIG = {
  theme: { title: '添加大板块', type: 'market_theme', score: 72 },
  chain: { title: '添加产业链', type: 'chain', edgeLabel: '主题下属产业链', relationType: 'contains', score: 70 },
  stage: { title: '添加产业环节', type: 'stage', edgeLabel: '产业环节', relationType: 'contains', score: 65 },
  segment: { title: '添加上中下游内容', type: 'segment', edgeLabel: '细分环节', relationType: 'contains', score: 60 },
  company: { title: '添加公司', type: 'company', edgeLabel: '观察公司', relationType: 'maps_to_company', score: 50 },
};

function AddDialog({ request, lanes, saving, error, onClose, onSubmit }) {
  const [label, setLabel] = useState('');
  const [ticker, setTicker] = useState('');
  const [importance, setImportance] = useState('p3');
  const [stockQuery, setStockQuery] = useState('');
  const [stockOptions, setStockOptions] = useState([]);
  const [selectedStock, setSelectedStock] = useState(null);

  useEffect(() => {
    setLabel('');
    setTicker('');
    setImportance('p3');
    setStockQuery('');
    setStockOptions([]);
    setSelectedStock(null);
  }, [request]);

  useEffect(() => {
    if (request?.kind !== 'company' || !stockQuery.trim()) {
      setStockOptions([]);
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const result = await api(`/api/stocks/search?q=${encodeURIComponent(stockQuery.trim())}&limit=8`, {
          signal: controller.signal,
        });
        setStockOptions(result.stocks || []);
      } catch (err) {
        if (err.name !== 'AbortError') setStockOptions([]);
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [request?.kind, stockQuery]);

  if (!request) return null;

  const config = ADD_CONFIG[request.kind];
  const requestLaneLabel = request.lane ? laneLabel(lanes, request.lane) : '';
  const title = requestLaneLabel ? `${config.title} · ${requestLaneLabel}` : config.title;
  const pickStock = (stock) => {
    setSelectedStock(stock);
    setLabel(stock.name);
    setTicker(stock.ticker);
    setStockQuery('');
    setStockOptions([]);
  };

  return (
    <div className="modalLayer" role="presentation" onMouseDown={onClose}>
      <form
        className="addDialog"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit({ label, ticker, importance, stock: selectedStock });
        }}
      >
        <div className="addDialogHead">
          <div>
            <span>{title}</span>
            <b>{request.parent ? itemLabel(request.parent) : '与 AI 算力同级'}</b>
          </div>
          <button type="button" onClick={onClose}>×</button>
        </div>
        <label>
          <span>名称</span>
          <input
            autoFocus
            value={label}
            onChange={(event) => {
              setLabel(event.target.value);
              setSelectedStock(null);
              if (request.kind === 'company') setStockQuery(event.target.value);
            }}
            placeholder={request.kind === 'company' ? '输入名称 / 代码 / 首字母' : '输入名称'}
          />
        </label>
        {request.kind === 'company' && stockOptions.length ? (
          <div className="stockSuggestList">
            {stockOptions.map((stock) => (
              <button type="button" key={stock.ticker} onClick={() => pickStock(stock)}>
                <b>{stock.name}</b>
                <span>{stock.ticker}</span>
                <small>{stock.board || stock.exchange}{stock.industry ? ` · ${stock.industry}` : ''}</small>
              </button>
            ))}
          </div>
        ) : null}
        {request.kind === 'company' ? (
          <>
            <label>
              <span>代码</span>
              <input
                value={ticker}
                onChange={(event) => {
                  setTicker(event.target.value);
                  setSelectedStock(null);
                  setStockQuery(event.target.value);
                }}
                placeholder="可选，例如 SH688525"
              />
            </label>
            <label>
              <span>重要性</span>
              <select value={importance} onChange={(event) => setImportance(event.target.value)}>
                {IMPORTANCE_LEVELS.map((level) => <option key={level.id} value={level.id}>{level.label}</option>)}
              </select>
            </label>
          </>
        ) : null}
        {error ? <p className="addError">{error}</p> : null}
        <div className="addDialogActions">
          <button type="button" onClick={onClose}>取消</button>
          <button type="submit" disabled={saving}>{saving ? '保存中' : '保存'}</button>
        </div>
      </form>
    </div>
  );
}

function applySharedPatch(current, item, patch) {
  if (!current || !item?.id) return current;
  const patchEntity = (node) => {
    if (!sameSharedEntity(node, item)) return node;
    const nextNode = { ...node };
    if (patch.label !== undefined) {
      if (node.entity) {
        nextNode.entity = { ...node.entity, label: patch.label };
      } else {
        nextNode.label = patch.label;
      }
    }
    if (patch.metadata) {
      if (node.entity) {
        nextNode.entity = {
          ...node.entity,
          metadata: { ...(node.entity.metadata || {}), ...patch.metadata },
        };
      } else {
        nextNode.metadata = { ...(node.metadata || {}), ...patch.metadata };
      }
    }
    return nextNode;
  };
  return {
    ...current,
    nodes: (current.nodes || []).map(patchEntity),
  };
}

function moveCompanyNode(current, company, targetParent) {
  const targetParentId = realNodeId(targetParent);
  if (!current || !company?.id || !targetParentId) return current;
  const movingNode = (current.nodes || []).find((node) => node.id === company.id) || company;
  const oldParentId = movingNode.parent_id || company.parent_id || '';
  if (oldParentId === targetParentId) return current;
  const edgeId = `edge:${targetParentId}->${company.id}`;
  const hasTargetEdge = (current.edges || []).some((edge) => edge.source === targetParentId && edge.target === company.id);
  const nextEdges = (current.edges || []).filter((edge) => !(edge.source === oldParentId && edge.target === company.id));
  if (!hasTargetEdge) {
    nextEdges.push({
      id: edgeId,
      source: targetParentId,
      target: company.id,
      relation_type: 'maps_to_company',
      label: '观察公司',
      exposure_level: '',
      confidence: 'medium',
      review_status: 'confirmed',
      metadata: { moved: true },
    });
  }
  return {
    ...current,
    nodes: (current.nodes || []).map((node) => (node.id === company.id ? { ...node, parent_id: targetParentId } : node)),
    edges: nextEdges,
  };
}

function moveSegmentNode(current, segment, targetStage, targetLane) {
  if (!current || !segment?.id || !targetStage?.id || !targetLane?.id) return current;
  const movingNode = (current.nodes || []).find((node) => node.id === segment.id) || segment;
  const oldParentId = movingNode.parent_id || segment.parent_id || '';
  const oldLaneId = movingNode.metadata?.lane || segment.metadata?.lane || laneForStage(segment);
  if (oldParentId === targetStage.id && oldLaneId === targetLane.id) return current;
  const edgeId = `edge:${targetStage.id}->${segment.id}`;
  const hasTargetEdge = (current.edges || []).some((edge) => edge.source === targetStage.id && edge.target === segment.id);
  const nextEdges = (current.edges || []).filter((edge) => !(edge.source === oldParentId && edge.target === segment.id));
  if (!hasTargetEdge) {
    nextEdges.push({
      id: edgeId,
      source: targetStage.id,
      target: segment.id,
      relation_type: 'contains',
      label: '细分环节',
      exposure_level: '',
      confidence: 'medium',
      review_status: 'confirmed',
      metadata: { moved: true },
    });
  }
  return {
    ...current,
    nodes: (current.nodes || []).map((node) => {
      if (node.id !== segment.id) return node;
      return {
        ...node,
        parent_id: targetStage.id,
        metadata: { ...(node.metadata || {}), lane: targetLane.id },
      };
    }),
    edges: nextEdges,
  };
}

function moveDirectCompanyGroupNode(current, group, targetStage, targetLane) {
  if (!current || !isDirectCompanyGroup(group) || !targetStage?.id || !targetLane?.id) return current;
  const companyIds = new Set((group.companies || []).map((company) => company.id).filter(Boolean));
  if (!companyIds.size) return current;
  const nextEdges = (current.edges || []).filter((edge) => !companyIds.has(edge.target));
  companyIds.forEach((companyId) => {
    if (!nextEdges.some((edge) => edge.source === targetStage.id && edge.target === companyId)) {
      nextEdges.push({
        id: `edge:${targetStage.id}->${companyId}`,
        source: targetStage.id,
        target: companyId,
        relation_type: 'maps_to_company',
        label: '观察公司',
        exposure_level: '',
        confidence: 'medium',
        review_status: 'confirmed',
        metadata: { moved: true, moved_group: group.id },
      });
    }
  });
  return {
    ...current,
    nodes: (current.nodes || []).map((node) => {
      if (!companyIds.has(node.id)) return node;
      return {
        ...node,
        parent_id: targetStage.id,
        metadata: { ...(node.metadata || {}), lane: targetLane.id },
      };
    }),
    edges: nextEdges,
  };
}

const APP_NAV_ITEMS = [
  { id: 'industry', label: '产业链', short: '链' },
  { id: 'timeline', label: '时间轴', short: '时' },
  { id: 'notes', label: '笔记', short: '记' },
  { id: 'frontier', label: '前沿信息', short: '前' },
];

const APP_VIEW_META = {
  industry: { kicker: 'Industry Chain Map', title: 'AI 投研产业链层级图' },
  timeline: { kicker: 'Research Timeline', title: 'AI 投研时间轴' },
  notes: { kicker: 'Research Notes', title: '笔记' },
  frontier: { kicker: 'Frontier Intelligence', title: '前沿信息' },
};
const NOTES_STORAGE_KEY = 'ai-research-notes-v1';
const NOTES_TIMELINE_STATE_STORAGE_KEY = 'ai-research-notes-timeline-state-v1';
const NOTES_RANK_COLLAPSED_STORAGE_KEY = 'ai-research-notes-rank-collapsed-v1';
const NOTES_TIMELINE_ROW_ORDER_STORAGE_KEY = 'ai-research-notes-timeline-row-order-v1';
const NOTES_TIMELINE_NOTE_ORDER_STORAGE_KEY = 'ai-research-notes-timeline-note-order-v1';
const NOTES_TIMELINE_DEFAULT_ROW_ORDER = ['wechat', 'manual', 'other'];
const FRONTIER_STORAGE_KEY = 'ai-research-frontier-v1';
const FRONTIER_PANEL_WIDTH_STORAGE_KEY = 'ai-research-frontier-panel-width-v1';
const FRONTIER_CARD_COLLAPSED_STORAGE_KEY = 'ai-research-frontier-card-collapsed-v1';
const INVESTMENT_NEWS_SOURCE = 'investment_news';
const INVESTMENT_NEWS_LEGACY_SOURCE = 'vibe_research';
const INVESTMENT_NEWS_SOURCES = [INVESTMENT_NEWS_SOURCE, INVESTMENT_NEWS_LEGACY_SOURCE];
const INVESTMENT_NEWS_ORDER = ['ai', 'semi', 'macro'];

function clampFrontierPanelWidth(value) {
  if (typeof window === 'undefined') return value;
  const max = Math.max(360, window.innerWidth - 18);
  return Math.min(max, Math.max(360, Math.round(value)));
}

function readFrontierPanelWidth() {
  if (typeof window === 'undefined') return 760;
  const saved = Number(window.localStorage.getItem(FRONTIER_PANEL_WIDTH_STORAGE_KEY));
  if (Number.isFinite(saved) && saved > 0) return clampFrontierPanelWidth(saved);
  return clampFrontierPanelWidth(window.innerWidth * 0.5);
}

function readStoredList(key) {
  if (typeof window === 'undefined') return [];
  try {
    const saved = JSON.parse(window.localStorage.getItem(key) || '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function readFrontierCardCollapseState() {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(FRONTIER_CARD_COLLAPSED_STORAGE_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function saveStoredList(key, items) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(key, JSON.stringify(items));
}

function storedItemId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
}

function formatDateTimeLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day} ${hour}:${minute}`;
}

function todayLocalDate() {
  return dateKey(new Date());
}

function nodeTypeLabel(type) {
  if (type === 'theme') return '大板块';
  if (type === 'chain') return '板块';
  if (type === 'stage') return '产业环节';
  if (type === 'company') return '公司';
  if (type === 'segment') return '细分内容';
  return type || '内容';
}

function collectGraphNotes(graph) {
  return (graph?.nodes || [])
    .map((node) => {
      const metadata = itemMetadata(node);
      const note = String(metadata.note || '').trim();
      if (!note) return null;
      return {
        id: node.id,
        title: itemLabel(node),
        type: nodeTypeLabel(node.type),
        note,
        updatedAt: metadata.updated_at || metadata.modified_at || '',
      };
    })
    .filter(Boolean)
    .sort((a, b) => String(a.title).localeCompare(String(b.title), 'zh-Hans-CN'));
}

function collectFrontierSignals(graph) {
  return (graph?.nodes || [])
    .filter((node) => {
      const metadata = itemMetadata(node);
      const text = `${itemLabel(node)} ${itemSummary(node)} ${metadata.info_source || ''}`;
      return (
        node.cycle_status === 'emerging'
        || metadata.focus_watch === true
        || metadata.focus_watch === 1
        || String(metadata.focus_watch || '').toLowerCase() === 'true'
        || Number(node.focus_score || 0) >= 85
        || /前沿|突破|新技术|新架构|next|frontier|emerging/i.test(text)
      );
    })
    .map((node) => {
      const metadata = itemMetadata(node);
      return {
        id: node.id,
        title: itemLabel(node),
        type: nodeTypeLabel(node.type),
        summary: itemSummary(node),
        source: metadata.info_source || metadata.source || '',
        priority: node.type === 'company' ? importanceLabel(importanceLevel(node)) : '',
        score: Number(node.focus_score || 0),
      };
    })
    .sort((a, b) => b.score - a.score || String(a.title).localeCompare(String(b.title), 'zh-Hans-CN'))
    .slice(0, 18);
}

function dateKey(date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  const year = next.getFullYear();
  const month = String(next.getMonth() + 1).padStart(2, '0');
  const day = String(next.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(key, days) {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

function diffDays(start, end) {
  const [startYear, startMonth, startDay] = start.split('-').map(Number);
  const [endYear, endMonth, endDay] = end.split('-').map(Number);
  const startTime = new Date(startYear, startMonth - 1, startDay).getTime();
  const endTime = new Date(endYear, endMonth - 1, endDay).getTime();
  return Math.round((endTime - startTime) / 86400000);
}

function buildTimelineDays(start, end) {
  const length = Math.max(1, Math.min(TIMELINE_MAX_DAYS, diffDays(start, end) + 1));
  return Array.from({ length }, (_, index) => {
    const key = addDays(start, index);
    const [year, monthValue, dayValue] = key.split('-').map(Number);
    const date = new Date(year, monthValue - 1, dayValue);
    return {
      key,
      day: String(date.getDate()).padStart(2, '0'),
      month: String(date.getMonth() + 1).padStart(2, '0'),
      weekday: ['日', '一', '二', '三', '四', '五', '六'][date.getDay()],
    };
  });
}

const TIMELINE_CATEGORIES = [
  {
    id: 'policy',
    label: '政策与监管',
    muted: '宏观、监管、政策窗口',
    events: [
      { id: 'policy-1', start: '2026-07-02', end: '2026-07-03', title: '算力基础设施政策观察', meta: '政策' },
      { id: 'policy-2', start: '2026-07-09', end: '2026-07-09', title: '数据中心能耗口径跟踪', meta: '监管' },
    ],
  },
  {
    id: 'industry',
    label: '产业节点',
    muted: '供应链、价格、产能变化',
    events: [
      { id: 'industry-1', start: '2026-07-04', end: '2026-07-06', title: '光模块订单节奏复核', meta: '光模块' },
      { id: 'industry-2', start: '2026-07-08', end: '2026-07-10', title: 'HBM 供需更新', meta: '存储' },
      { id: 'industry-3', start: '2026-07-12', end: '2026-07-12', title: 'PCB 产能利用率跟踪', meta: 'PCB' },
    ],
  },
  {
    id: 'company',
    label: '公司动作',
    muted: '公告、调研、重点公司变化',
    events: [
      { id: 'company-1', start: '2026-07-03', end: '2026-07-05', title: '中际旭创重点跟踪', meta: 'P0' },
      { id: 'company-2', start: '2026-07-06', end: '2026-07-06', title: '新易盛调研纪要整理', meta: 'P1' },
      { id: 'company-3', start: '2026-07-10', end: '2026-07-11', title: '工业富联产线信息复核', meta: 'P1' },
    ],
  },
  {
    id: 'earnings',
    label: '财报与业绩',
    muted: '预告、财报、业绩会',
    events: [
      { id: 'earnings-1', start: '2026-07-05', end: '2026-07-08', title: '中报预告窗口', meta: '财报' },
      { id: 'earnings-2', start: '2026-07-13', end: '2026-07-13', title: '业绩弹性公司筛选', meta: '筛选' },
    ],
  },
];
const TIMELINE_STORAGE_KEY = 'ai-research-timeline-categories';
const TIMELINE_ZOOM_STORAGE_KEY = 'ai-research-timeline-day-width-v2';
const TIMELINE_RANGE_STORAGE_KEY = 'ai-research-timeline-range';
const TIMELINE_INDUSTRY_DATE_STORAGE_KEY = 'ai-research-timeline-industry-dates';
const TIMELINE_DISCLOSURE_STORAGE_KEY = 'ai-research-timeline-disclosure-v1';
const TIMELINE_SCROLL_STORAGE_KEY = 'ai-research-timeline-scroll-v1';
const TIMELINE_ZOOM_MIN = 1;
const TIMELINE_ZOOM_MAX = 180;
const TIMELINE_ZOOM_DEFAULT = 96;
const TIMELINE_MAX_DAYS = 730;
const TIMELINE_SIDEBAR_WIDTH = 260;
const TIMELINE_RIGHT_EDIT_GUTTER = 96;
const TIMELINE_DEFAULT_RANGE = { start: '2026-07-01', end: '2026-07-14' };

function cloneTimelineCategories() {
  return JSON.parse(JSON.stringify(TIMELINE_CATEGORIES));
}

function readTimelineCategories() {
  if (typeof window === 'undefined') return cloneTimelineCategories();
  try {
    const saved = JSON.parse(window.localStorage.getItem(TIMELINE_STORAGE_KEY) || 'null');
    const categories = Array.isArray(saved) ? saved : cloneTimelineCategories();
    return categories
      .filter((category) => category?.source !== 'industry')
      .map((category) => ({ ...category, source: 'manual', depth: category.depth || 0, parentId: category.parentId || '' }));
  } catch {
    return cloneTimelineCategories();
  }
}

function readTimelineIndustryDates() {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(TIMELINE_INDUSTRY_DATE_STORAGE_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function readTimelineDisclosure() {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(TIMELINE_DISCLOSURE_STORAGE_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function readTimelineScroll() {
  if (typeof window === 'undefined') return 0;
  const saved = Number(window.localStorage.getItem(TIMELINE_SCROLL_STORAGE_KEY));
  return Number.isFinite(saved) ? Math.max(0, saved) : 0;
}

function clampTimelineZoom(value) {
  if (value === null || value === undefined || value === '') return TIMELINE_ZOOM_DEFAULT;
  const next = Number(value);
  if (!Number.isFinite(next)) return TIMELINE_ZOOM_DEFAULT;
  return Math.max(TIMELINE_ZOOM_MIN, Math.min(TIMELINE_ZOOM_MAX, Number(next.toFixed(2))));
}

function readTimelineZoom() {
  if (typeof window === 'undefined') return TIMELINE_ZOOM_DEFAULT;
  return clampTimelineZoom(window.localStorage.getItem(TIMELINE_ZOOM_STORAGE_KEY));
}

function readTimelineRange() {
  if (typeof window === 'undefined') return TIMELINE_DEFAULT_RANGE;
  try {
    const saved = JSON.parse(window.localStorage.getItem(TIMELINE_RANGE_STORAGE_KEY) || 'null');
    const start = normalizeTimelineDate(saved?.start, TIMELINE_DEFAULT_RANGE.start.slice(0, 4));
    const end = normalizeTimelineDate(saved?.end, TIMELINE_DEFAULT_RANGE.start.slice(0, 4));
    if (!start || !end) return TIMELINE_DEFAULT_RANGE;
    return { start, end: end < start ? start : end };
  } catch {
    return TIMELINE_DEFAULT_RANGE;
  }
}

function normalizeTimelineDate(value, fallbackYear = new Date().getFullYear()) {
  const text = String(value ?? '').trim().replaceAll('/', '-');
  if (!text) return '';
  const digits = text.replace(/\D/g, '');
  const parts = text.split('-').map((part) => part.trim()).filter(Boolean);
  let year;
  let month;
  let day;
  if (digits.length === 8 && parts.length === 1) {
    year = Number(digits.slice(0, 4));
    month = Number(digits.slice(4, 6));
    day = Number(digits.slice(6, 8));
  } else if (digits.length === 6 && parts.length === 1) {
    year = 2000 + Number(digits.slice(0, 2));
    month = Number(digits.slice(2, 4));
    day = Number(digits.slice(4, 6));
  } else if (digits.length === 4 && parts.length === 1) {
    year = Number(fallbackYear);
    month = Number(digits.slice(0, 2));
    day = Number(digits.slice(2, 4));
  } else if (parts.length === 3) {
    [year, month, day] = parts.map(Number);
  } else if (parts.length === 2) {
    year = Number(fallbackYear);
    [month, day] = parts.map(Number);
  } else {
    return '';
  }
  if (![year, month, day].every(Number.isInteger)) return '';
  if (year < 1900 || month < 1 || month > 12 || day < 1) return '';
  const lastDayOfMonth = new Date(year, month, 0).getDate();
  const normalizedDay = Math.min(day, lastDayOfMonth);
  const date = new Date(year, month - 1, normalizedDay);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== normalizedDay) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(normalizedDay).padStart(2, '0')}`;
}

function timelineDateRange(id, overrides, fallbackStart, fallbackEnd) {
  const dates = hasManualTimelineDateOverride(overrides, id) ? overrides[id] : {};
  const start = normalizeTimelineDate(dates.start, fallbackStart.slice(0, 4)) || fallbackStart;
  const end = normalizeTimelineDate(dates.end, start.slice(0, 4)) || fallbackEnd;
  return { start, end: end < start ? start : end };
}

function hasManualTimelineDateOverride(overrides, id) {
  return Boolean(overrides?.[id]?.manual);
}

function buildIndustryTimelineCategories(themes, lanes, rangeStart, rangeEnd, dateOverrides) {
  const rows = [];
  const pushRow = ({ rawId, parentRawId = '', depth, label, muted, events = [], fallbackStart = rangeStart, fallbackEnd = rangeEnd }) => {
    const id = `industry-row:${rawId}`;
    const parentId = parentRawId ? `industry-row:${parentRawId}` : '';
    const rowRange = timelineDateRange(id, dateOverrides, fallbackStart, fallbackEnd);
    const row = {
      id,
      parentId,
      depth,
      label,
      muted,
      source: 'industry',
      start: rowRange.start,
      end: rowRange.end,
      events: events.map((event) => {
        const eventRange = timelineDateRange(event.id, dateOverrides, rowRange.start, rowRange.end);
        return { ...event, source: 'industry', start: eventRange.start, end: eventRange.end };
      }),
    };
    rows.push(row);
    return row;
  };

  themes.forEach((theme) => {
    const themeRow = pushRow({
      rawId: theme.id,
      depth: 0,
      label: itemLabel(theme),
      muted: `${theme.chains.length} 板块`,
    });
    theme.chains.forEach((chain) => {
      const chainRow = pushRow({
        rawId: chain.id,
        parentRawId: theme.id,
        depth: 1,
        label: itemLabel(chain),
        muted: `${chain.stages.length} 层 · ${chainSegmentCount(chain)} 环节 · ${chainCompanyCount(chain)} 公司`,
        fallbackStart: themeRow.start,
        fallbackEnd: themeRow.end,
      });
      chain.stages.forEach((stage) => {
        const stageRow = pushRow({
          rawId: stage.id,
          parentRawId: chain.id,
          depth: 2,
          label: itemLabel(stage),
          muted: `${stage.company_count || 0} 公司`,
          fallbackStart: chainRow.start,
          fallbackEnd: chainRow.end,
        });
        lanes.forEach((lane) => {
          const segments = stage.lanes?.[lane.id] || [];
          if (!segments.length) return;
          const laneRawId = `${stage.id}:${lane.id}`;
          const laneRow = pushRow({
            rawId: laneRawId,
            parentRawId: stage.id,
            depth: 3,
            label: lane.label,
            muted: `${segments.length} 环节`,
            fallbackStart: stageRow.start,
            fallbackEnd: stageRow.end,
          });
          segments.forEach((segment) => {
            pushRow({
              rawId: segment.id,
              parentRawId: laneRawId,
              depth: 4,
              label: itemLabel(segment),
              muted: `${segment.companies?.length || 0} 公司`,
              fallbackStart: laneRow.start,
              fallbackEnd: laneRow.end,
              events: (segment.companies || []).map((company) => {
                const metadata = itemMetadata(company);
                const ticker = metadata.ticker || metadata.stock_code || '';
                return {
                  id: `industry-event:${segment.id}:${company.id}`,
                  title: itemLabel(company),
                  meta: ticker || importanceLabel(importanceLevel(company)),
                };
              }),
            });
          });
        });
      });
    });
  });
  return rows;
}

function AppNavRail({ activeId, onSelect }) {
  return (
    <nav className="appNavRail" aria-label="主导航">
      <div className="appNavItems">
        {APP_NAV_ITEMS.map((item) => (
          <button
            type="button"
            key={item.id}
            className={`appNavItem ${activeId === item.id ? 'appNavItemActive' : ''}`}
            title={item.label}
            onClick={() => onSelect(item.id)}
          >
            <span>{item.short}</span>
            <small>{item.label}</small>
          </button>
        ))}
      </div>
    </nav>
  );
}

function TimelinePage({ themes = [], lanes = [], expansionTarget = null, onExpansionStateChange }) {
  const [closedCategories, setClosedCategories] = useState(readTimelineDisclosure);
  const [rangeStart, setRangeStart] = useState(() => readTimelineRange().start);
  const [rangeEnd, setRangeEnd] = useState(() => readTimelineRange().end);
  const [manualCategories, setManualCategories] = useState(readTimelineCategories);
  const [industryDateOverrides, setIndustryDateOverrides] = useState(readTimelineIndustryDates);
  const [dayWidth, setDayWidth] = useState(readTimelineZoom);
  const [dragState, setDragState] = useState(null);
  const [scrollThumb, setScrollThumb] = useState({ left: 0, width: 100 });
  const [scrollDragState, setScrollDragState] = useState(null);
  const [selectedTimelineItem, setSelectedTimelineItem] = useState({ kind: 'category', categoryId: '', eventId: '' });
  const [editingInfoDate, setEditingInfoDate] = useState(null);
  const [editingInfoDateValue, setEditingInfoDateValue] = useState('');
  const timelineBoardRef = useRef(null);
  const scrollControlRef = useRef(null);
  const zoomAnchorRef = useRef(null);
  const savedTimelineScrollRef = useRef(readTimelineScroll());
  const scrollRestoreDoneRef = useRef(false);
  const [timelineViewportWidth, setTimelineViewportWidth] = useState(0);
  const days = useMemo(() => buildTimelineDays(rangeStart, rangeEnd), [rangeStart, rangeEnd]);
  const dayCount = days.length;
  const timelineFitDayWidth = useMemo(() => (
    timelineViewportWidth
      ? Math.max(1, timelineViewportWidth / Math.max(1, dayCount))
      : TIMELINE_ZOOM_DEFAULT
  ), [timelineViewportWidth, dayCount]);
  const timelineDayWidth = Math.max(dayWidth, timelineFitDayWidth);
  const timelineTrackWidth = dayCount * timelineDayWidth;
  const timelineGridTemplate = useMemo(() => `repeat(${dayCount}, ${timelineDayWidth}px)`, [dayCount, timelineDayWidth]);
  const timelineLayoutTemplate = useMemo(() => `${TIMELINE_SIDEBAR_WIDTH}px ${timelineTrackWidth}px`, [timelineTrackWidth]);
  const timelineDateMode = timelineDayWidth < 26 ? 'tiny' : timelineDayWidth < 54 ? 'month' : 'full';
  const initialTimelineFitDoneRef = useRef(false);
  const industryCategories = useMemo(() => (
    buildIndustryTimelineCategories(themes, lanes, rangeStart, rangeEnd, industryDateOverrides)
  ), [themes, lanes, rangeStart, rangeEnd, industryDateOverrides]);
  const categories = useMemo(() => ([
    ...industryCategories,
    ...manualCategories.map((category) => ({ ...category, source: category.source || 'manual', depth: category.depth || 0, parentId: category.parentId || '' })),
  ]), [industryCategories, manualCategories]);
  const categoryById = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const childCountByCategory = useMemo(() => {
    const counts = {};
    categories.forEach((category) => {
      if (!category.parentId) return;
      counts[category.parentId] = (counts[category.parentId] || 0) + 1;
    });
    return counts;
  }, [categories]);
  const expandableCategoryIds = useMemo(() => (
    categories.filter((category) => childCountByCategory[category.id]).map((category) => category.id)
  ), [categories, childCountByCategory]);
  const visibleCategories = useMemo(() => categories.filter((category) => {
    let parentId = category.parentId;
    while (parentId) {
      if (closedCategories[parentId]) return false;
      parentId = categoryById.get(parentId)?.parentId;
    }
    return true;
  }), [categories, categoryById, closedCategories]);
  const selectedTimelineDetails = useMemo(() => {
    if (!categories.length) return null;
    if (selectedTimelineItem.kind === 'event') {
      const parent = categories.find((category) => (
        category.id === selectedTimelineItem.categoryId
        && category.events.some((item) => item.id === selectedTimelineItem.eventId)
      ));
      const item = parent?.events.find((event) => event.id === selectedTimelineItem.eventId);
      if (parent && item) {
        return {
          kind: 'event',
          label: item.title,
          muted: item.meta || parent.label,
          source: item.source || parent.source || 'manual',
          category: parent,
          item,
          parentLabel: parent.label,
          start: item.start,
          end: item.end,
          bounds: { start: parent.start || rangeStart, end: parent.end || rangeEnd },
          countLabel: '内容',
        };
      }
    }
    const category = categoryById.get(selectedTimelineItem.categoryId) || visibleCategories[0] || categories[0];
    if (!category) return null;
    const parent = categoryById.get(category.parentId);
    const bounds = {
      start: parent?.start || rangeStart,
      end: parent?.end || rangeEnd,
    };
    return {
      kind: 'category',
      label: category.label,
      muted: category.muted || '',
      source: category.source || 'manual',
      category,
      parentLabel: parent?.label || '时间轴',
      start: category.start || rangeStart,
      end: category.end || rangeEnd,
      bounds,
      countLabel: `${childCountByCategory[category.id] || 0} 子级 / ${category.events.length} 内容`,
    };
  }, [categories, categoryById, childCountByCategory, rangeEnd, rangeStart, selectedTimelineItem, visibleCategories]);
  const isTimelineGroupRow = (category) => Boolean(childCountByCategory[category.id]) && !category.events.length;
  const timelineRowHeight = (category) => (
    isTimelineGroupRow(category) ? 34 : Math.max(60, category.events.length * 30 + 34)
  );
  const timelineDescendantHeight = (category, categoryIndex) => {
    if (closedCategories[category.id]) return 0;
    const depth = category.depth || 0;
    let height = 0;
    for (let index = categoryIndex + 1; index < visibleCategories.length; index += 1) {
      const child = visibleCategories[index];
      if ((child.depth || 0) <= depth) break;
      height += timelineRowHeight(child) + 1;
    }
    return height;
  };
  const toggleCategory = (categoryId) => {
    setClosedCategories((current) => ({ ...current, [categoryId]: !current[categoryId] }));
  };
  const selectTimelineCategory = (categoryId) => {
    setSelectedTimelineItem({ kind: 'category', categoryId, eventId: '' });
  };
  const selectTimelineEvent = (categoryId, eventId) => {
    setSelectedTimelineItem({ kind: 'event', categoryId, eventId });
  };
  useEffect(() => {
    if (!categories.length) return;
    setSelectedTimelineItem((current) => {
      if (current.kind === 'event') {
        const found = categories.some((category) => (
          category.id === current.categoryId && category.events.some((item) => item.id === current.eventId)
        ));
        if (found) return current;
      }
      if (current.kind === 'category' && categoryById.has(current.categoryId)) return current;
      return { kind: 'category', categoryId: categories[0].id, eventId: '' };
    });
  }, [categories, categoryById]);
  useEffect(() => {
    if (rangeStart > rangeEnd) setRangeEnd(rangeStart);
  }, [rangeStart, rangeEnd]);
  useEffect(() => {
    window.localStorage.setItem(TIMELINE_STORAGE_KEY, JSON.stringify(manualCategories));
  }, [manualCategories]);
  useEffect(() => {
    window.localStorage.setItem(TIMELINE_INDUSTRY_DATE_STORAGE_KEY, JSON.stringify(industryDateOverrides));
  }, [industryDateOverrides]);
  useEffect(() => {
    const categoryIds = new Set(categories.map((category) => category.id));
    setClosedCategories((current) => {
      const next = Object.fromEntries(Object.entries(current).filter(([key]) => categoryIds.has(key)));
      if (Object.keys(next).length === Object.keys(current).length) return current;
      return next;
    });
  }, [categories]);
  useEffect(() => {
    window.localStorage.setItem(TIMELINE_DISCLOSURE_STORAGE_KEY, JSON.stringify(closedCategories));
  }, [closedCategories]);
  useEffect(() => {
    if (!expansionTarget || !expandableCategoryIds.length) return;
    const expandableIdSet = new Set(expandableCategoryIds);
    setClosedCategories((current) => {
      if (expansionTarget.expanded) {
        return Object.fromEntries(Object.entries(current).filter(([key]) => !expandableIdSet.has(key)));
      }
      return {
        ...current,
        ...Object.fromEntries(expandableCategoryIds.map((id) => [id, true])),
      };
    });
  }, [expansionTarget, expandableCategoryIds]);
  useEffect(() => {
    onExpansionStateChange?.(
      expandableCategoryIds.length === 0 || expandableCategoryIds.every((id) => !closedCategories[id]),
    );
  }, [closedCategories, expandableCategoryIds, onExpansionStateChange]);
  useEffect(() => {
    window.localStorage.setItem(TIMELINE_RANGE_STORAGE_KEY, JSON.stringify({ start: rangeStart, end: rangeEnd }));
  }, [rangeStart, rangeEnd]);
  useEffect(() => {
    window.localStorage.setItem(TIMELINE_ZOOM_STORAGE_KEY, String(dayWidth));
  }, [dayWidth]);
  useLayoutEffect(() => {
    const board = timelineBoardRef.current;
    if (!board) return undefined;
    const updateViewportWidth = () => {
      const sidebar = board.querySelector('.timelineCorner')?.getBoundingClientRect().width || 188;
      setTimelineViewportWidth(Math.max(1, board.clientWidth - sidebar));
    };
    updateViewportWidth();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateViewportWidth);
      return () => window.removeEventListener('resize', updateViewportWidth);
    }
    const observer = new ResizeObserver(updateViewportWidth);
    observer.observe(board);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    applyZoomAnchor();
    updateScrollThumb();
  }, [timelineDayWidth, dayCount, visibleCategories.length, timelineViewportWidth]);
  useLayoutEffect(() => {
    const board = timelineBoardRef.current;
    if (!board || !timelineViewportWidth || scrollRestoreDoneRef.current) return;
    scrollRestoreDoneRef.current = true;
    const { maxDateScroll } = timelineScrollMetrics();
    board.scrollLeft = Math.max(0, Math.min(maxDateScroll, savedTimelineScrollRef.current));
    updateScrollThumb();
  }, [timelineViewportWidth, timelineDayWidth, dayCount]);
  useLayoutEffect(() => {
    if (!timelineViewportWidth || initialTimelineFitDoneRef.current) return;
    initialTimelineFitDoneRef.current = true;
    const fitWidth = getFitDayWidthForRange(rangeStart, rangeEnd);
    if (dayWidth > fitWidth) {
      zoomAnchorRef.current = null;
      setDayWidth(fitWidth);
      window.requestAnimationFrame(() => {
        if (timelineBoardRef.current) timelineBoardRef.current.scrollLeft = 0;
        updateScrollThumb();
      });
    }
  }, [timelineViewportWidth]);
  useEffect(() => {
    if (!scrollDragState) return undefined;
    const onPointerMove = (event) => {
      const control = scrollControlRef.current;
      const board = timelineBoardRef.current;
      if (!control || !board) return;
      const rect = control.getBoundingClientRect();
      if (scrollDragState.mode === 'move') {
        scrollTimelineFromTrackPoint(event.clientX, scrollDragState.grabOffset);
        return;
      }
      const metrics = timelineScrollMetrics();
      const cursorX = Math.max(1, Math.min(rect.width, event.clientX - rect.left));
      const cursorRatio = cursorX / rect.width;
      let nextDayWidth = scrollDragState.startDayWidth;
      zoomAnchorRef.current = {
        mode: scrollDragState.mode,
        anchorDay: scrollDragState.mode === 'resize-left' ? scrollDragState.rightDay : scrollDragState.leftDay,
        leftScrollPinned: scrollDragState.mode === 'resize-right' ? scrollDragState.leftScrollPinned : null,
      };
      if (scrollDragState.mode === 'resize-left') {
        const denominator = scrollDragState.rightDay - dayCount * cursorRatio;
        if (denominator <= 0.1) return;
        nextDayWidth = metrics.dateViewportWidth / denominator;
      } else if (scrollDragState.leftScrollPinned !== null) {
        nextDayWidth = ((scrollDragState.leftScrollPinned + metrics.dateViewportWidth) * rect.width) / (dayCount * cursorX);
      } else {
        const denominator = dayCount * cursorRatio - scrollDragState.leftDay;
        if (denominator <= 0.1) return;
        nextDayWidth = metrics.dateViewportWidth / denominator;
      }
      setDayWidth(clampTimelineZoom(nextDayWidth));
    };
    const onPointerUp = () => setScrollDragState(null);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [scrollDragState]);
  const getFitDayWidthForRange = (nextStart, nextEnd) => {
    const nextDayCount = Math.max(1, Math.min(TIMELINE_MAX_DAYS, diffDays(nextStart, nextEnd) + 1));
    const board = timelineBoardRef.current;
    const viewport = timelineViewportWidth || Math.max(1, (board?.clientWidth || 0) - timelineSidebarWidth());
    if (!viewport) return TIMELINE_ZOOM_DEFAULT;
    return clampTimelineZoom(viewport / nextDayCount);
  };
  const fitTimelineToRange = (nextStart, nextEnd) => {
    zoomAnchorRef.current = null;
    setDayWidth(getFitDayWidthForRange(nextStart, nextEnd));
    window.requestAnimationFrame(() => {
      if (timelineBoardRef.current) timelineBoardRef.current.scrollLeft = 0;
      updateScrollThumb();
    });
  };
  const changeRangeStart = (nextStart) => {
    if (!nextStart) return;
    const normalizedEnd = nextStart > rangeEnd ? nextStart : rangeEnd;
    setRangeStart(nextStart);
    setRangeEnd(normalizedEnd);
    fitTimelineToRange(nextStart, normalizedEnd);
  };
  const changeRangeEnd = (nextEnd) => {
    if (!nextEnd) return;
    const normalizedEnd = nextEnd < rangeStart ? rangeStart : nextEnd;
    setRangeEnd(normalizedEnd);
    fitTimelineToRange(rangeStart, normalizedEnd);
  };
  const updateScrollThumb = () => {
    const metrics = timelineScrollMetrics();
    const width = Math.max(8, Math.min(100, (metrics.dateViewportWidth / metrics.dateTrackWidth) * 100));
    const left = metrics.maxDateScroll
      ? Math.min(100 - width, (metrics.dateScroll / metrics.maxDateScroll) * (100 - width))
      : 0;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(TIMELINE_SCROLL_STORAGE_KEY, String(metrics.dateScroll));
    }
    setScrollThumb({ left, width });
  };
  const timelineSidebarWidth = () => {
    const board = timelineBoardRef.current;
    return board?.querySelector('.timelineCorner')?.getBoundingClientRect().width || TIMELINE_SIDEBAR_WIDTH;
  };
  const timelineScrollMetrics = () => {
    const board = timelineBoardRef.current;
    const leftColumnWidth = timelineSidebarWidth();
    const dateTrackWidth = Math.max(1, timelineTrackWidth);
    const dateViewportWidth = Math.max(1, (board?.clientWidth || 1) - leftColumnWidth);
    const maxDateScroll = Math.max(0, dateTrackWidth - dateViewportWidth);
    const rawDateScroll = Math.max(0, board?.scrollLeft || 0);
    const dateScroll = Math.min(maxDateScroll, rawDateScroll);
    return { leftColumnWidth, dateTrackWidth, dateViewportWidth, maxDateScroll, dateScroll };
  };
  const scrollTimelineFromTrackPoint = (clientX, grabOffset = 0) => {
    const control = scrollControlRef.current;
    const board = timelineBoardRef.current;
    if (!control || !board) return;
    const rect = control.getBoundingClientRect();
    const metrics = timelineScrollMetrics();
    const thumbWidthPx = (scrollThumb.width / 100) * rect.width;
    const maxThumbLeftPx = Math.max(0, rect.width - thumbWidthPx);
    const nextThumbLeftPx = Math.max(0, Math.min(maxThumbLeftPx, clientX - rect.left - grabOffset));
    const nextDateScroll = maxThumbLeftPx ? (nextThumbLeftPx / maxThumbLeftPx) * metrics.maxDateScroll : 0;
    board.scrollLeft = Math.max(0, Math.min(metrics.maxDateScroll, nextDateScroll));
    updateScrollThumb();
  };
  const applyZoomAnchor = () => {
    const board = timelineBoardRef.current;
    const anchor = zoomAnchorRef.current;
    if (!board || !anchor) return;
    const { dateViewportWidth, maxDateScroll } = timelineScrollMetrics();
    const anchoredScrollLeft = anchor.mode === 'resize-left'
      ? anchor.anchorDay * timelineDayWidth - dateViewportWidth
      : anchor.leftScrollPinned ?? (anchor.anchorDay * timelineDayWidth);
    board.scrollLeft = Math.max(0, Math.min(maxDateScroll, anchoredScrollLeft));
    zoomAnchorRef.current = null;
  };
  const startScrollThumbDrag = (event, mode) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget?.setPointerCapture?.(event.pointerId);
    const control = scrollControlRef.current;
    const board = timelineBoardRef.current;
    if (!control || !board) return;
    const rect = control.getBoundingClientRect();
    const leftColumnWidth = timelineSidebarWidth();
    setScrollDragState({
      mode,
      startX: event.clientX,
      startDayWidth: timelineDayWidth,
      grabOffset: event.clientX - rect.left - (scrollThumb.left / 100) * rect.width,
      thumbWidth: scrollThumb.width,
      leftDay: Math.max(0, board.scrollLeft / timelineDayWidth),
      rightDay: Math.max(0, (board.scrollLeft + board.clientWidth - leftColumnWidth) / timelineDayWidth),
      leftScrollPinned: board.scrollLeft <= 0 ? 0 : null,
    });
  };
  const startScrollTrackDrag = (event) => {
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    event.currentTarget?.setPointerCapture?.(event.pointerId);
    const control = scrollControlRef.current;
    if (!control) return;
    const rect = control.getBoundingClientRect();
    const thumbWidthPx = (scrollThumb.width / 100) * rect.width;
    const grabOffset = thumbWidthPx / 2;
    scrollTimelineFromTrackPoint(event.clientX, grabOffset);
    setScrollDragState({
      mode: 'move',
      startX: event.clientX,
      startDayWidth: timelineDayWidth,
      grabOffset,
      thumbWidth: scrollThumb.width,
      leftDay: 0,
      rightDay: 0,
      leftScrollPinned: null,
    });
  };
  const editTimelineRangeDates = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const nextStart = normalizeTimelineDate(window.prompt('时间轴开始日期 YYYY-MM-DD', rangeStart), rangeStart.slice(0, 4));
    if (!nextStart) return;
    const nextEnd = normalizeTimelineDate(window.prompt('时间轴结束日期 YYYY-MM-DD', rangeEnd), nextStart.slice(0, 4));
    if (!nextEnd) return;
    const normalizedEnd = nextEnd < nextStart ? nextStart : nextEnd;
    setRangeStart(nextStart);
    setRangeEnd(normalizedEnd);
    fitTimelineToRange(nextStart, normalizedEnd);
  };
  const saveIndustryTimelineRange = (id, start, end, manual = true) => {
    setIndustryDateOverrides((current) => ({
      ...current,
      [id]: { start, end: end < start ? start : end, manual },
    }));
  };
  const timelineBoundsForCategory = (category) => {
    const parent = categoryById.get(category?.parentId);
    return {
      start: parent?.start || rangeStart,
      end: parent?.end || rangeEnd,
    };
  };
  const clampTimelineRangeToBounds = (range, bounds) => {
    const fallbackStart = bounds.start || rangeStart;
    const fallbackEnd = bounds.end || rangeEnd;
    let start = range.start || fallbackStart;
    let end = range.end || start;
    if (end < start) end = start;
    if (start < fallbackStart) start = fallbackStart;
    if (end > fallbackEnd) end = fallbackEnd;
    if (start > fallbackEnd) start = fallbackEnd;
    if (end < fallbackStart) end = fallbackStart;
    if (end < start) end = start;
    return { start, end };
  };
  const shiftTimelineRange = (start, end, shiftDays, bounds = { start: rangeStart, end: rangeEnd }) => {
    const duration = Math.max(0, diffDays(start, end));
    const startIndex = diffDays(rangeStart, start);
    const minStartIndex = Math.max(0, diffDays(rangeStart, bounds.start));
    const maxStartIndex = Math.max(minStartIndex, Math.min(dayCount - 1, diffDays(rangeStart, bounds.end)) - duration);
    const nextStartIndex = Math.max(minStartIndex, Math.min(maxStartIndex, startIndex + shiftDays));
    return {
      start: addDays(rangeStart, nextStartIndex),
      end: addDays(rangeStart, nextStartIndex + duration),
    };
  };
  const collectTimelineCascadeSnapshots = (rootCategoryId) => {
    const affectedCategoryIds = new Set([rootCategoryId]);
    let changed = true;
    while (changed) {
      changed = false;
      categories.forEach((category) => {
        if (category.parentId && affectedCategoryIds.has(category.parentId) && !affectedCategoryIds.has(category.id)) {
          affectedCategoryIds.add(category.id);
          changed = true;
        }
      });
    }
    const affectedCategories = categories.filter((category) => affectedCategoryIds.has(category.id));
    return {
      rootCategoryId,
      categories: affectedCategories.map((category) => ({
        id: category.id,
        parentId: category.parentId,
        source: category.source,
        manual: category.id === rootCategoryId || category.source !== 'industry' || hasManualTimelineDateOverride(industryDateOverrides, category.id),
        start: category.start || rangeStart,
        end: category.end || rangeEnd,
      })),
      events: affectedCategories.flatMap((category) => (category.events || []).map((event) => ({
        id: event.id,
        categoryId: category.id,
        categorySource: category.source,
        source: event.source,
        manual: event.source !== 'industry' || category.source !== 'industry' || hasManualTimelineDateOverride(industryDateOverrides, event.id),
        start: event.start,
        end: event.end,
      }))),
    };
  };
  const applyTimelineSnapshotUpdates = (snapshots, categoryUpdates, eventUpdates) => {
    setIndustryDateOverrides((current) => {
      const next = { ...current };
      snapshots.categories.forEach((category) => {
        if (category.source !== 'industry') return;
        if (category.manual && categoryUpdates.has(category.id)) {
          next[category.id] = { ...categoryUpdates.get(category.id), manual: true };
        } else if (!category.manual) {
          delete next[category.id];
        }
      });
      snapshots.events.forEach((event) => {
        if (event.categorySource !== 'industry' && event.source !== 'industry') return;
        if (event.manual && eventUpdates.has(event.id)) {
          next[event.id] = { ...eventUpdates.get(event.id), manual: true };
        } else if (!event.manual) {
          delete next[event.id];
        }
      });
      return next;
    });
    setManualCategories((current) => current.map((category) => {
      const snapshot = snapshots.categories.find((item) => item.id === category.id);
      const categoryUpdate = snapshot?.manual ? categoryUpdates.get(category.id) : null;
      const nextEvents = category.events.map((event) => (
        snapshots.events.find((item) => item.id === event.id)?.manual && eventUpdates.has(event.id)
          ? { ...event, ...eventUpdates.get(event.id) }
          : event
      ));
      return categoryUpdate ? { ...category, ...categoryUpdate, events: nextEvents } : { ...category, events: nextEvents };
    }));
  };
  const moveTimelineCategoryCascade = (snapshots, shiftDays) => {
    if (!snapshots) return;
    const categoryUpdates = new Map();
    snapshots.categories.forEach((category) => {
      const bounds = category.parentId
        ? categoryUpdates.get(category.parentId) || timelineBoundsForCategory(categoryById.get(category.id))
        : { start: rangeStart, end: rangeEnd };
      categoryUpdates.set(category.id, shiftTimelineRange(category.start, category.end, shiftDays, bounds));
    });
    const eventUpdates = new Map(snapshots.events.map((event) => [
      event.id,
      shiftTimelineRange(event.start, event.end, shiftDays, categoryUpdates.get(event.categoryId) || { start: rangeStart, end: rangeEnd }),
    ]));
    applyTimelineSnapshotUpdates(snapshots, categoryUpdates, eventUpdates);
  };
  const resizeTimelineCategoryCascade = (rootCategoryId, snapshots, rootRange, rootBoundsOverride = null) => {
    if (!snapshots) return;
    const snapshotByCategoryId = new Map(snapshots.categories.map((category) => [category.id, category]));
    const rangeWithinChangingBounds = (range, newBounds, oldBounds, manual) => {
      if (!manual) return { start: newBounds.start, end: newBounds.end };
      const next = {
        start: range.start,
        end: range.end,
      };
      if (oldBounds?.start && range.start === oldBounds.start) next.start = newBounds.start;
      if (oldBounds?.end && range.end === oldBounds.end) next.end = newBounds.end;
      return clampTimelineRangeToBounds(next, newBounds);
    };
    const categoryUpdates = new Map();
    snapshots.categories.forEach((category) => {
      if (category.id === rootCategoryId) {
        categoryUpdates.set(category.id, clampTimelineRangeToBounds(
          rootRange,
          rootBoundsOverride || timelineBoundsForCategory(categoryById.get(category.id)),
        ));
        return;
      }
      const parentBounds = categoryUpdates.get(category.parentId) || timelineBoundsForCategory(categoryById.get(category.id));
      const oldParentBounds = snapshotByCategoryId.get(category.parentId) || timelineBoundsForCategory(categoryById.get(category.id));
      categoryUpdates.set(category.id, rangeWithinChangingBounds(category, parentBounds, oldParentBounds, category.manual));
    });
    const eventUpdates = new Map(snapshots.events.map((event) => [
      event.id,
      rangeWithinChangingBounds(
        event,
        categoryUpdates.get(event.categoryId) || { start: rangeStart, end: rangeEnd },
        snapshotByCategoryId.get(event.categoryId) || { start: rangeStart, end: rangeEnd },
        event.manual,
      ),
    ]));
    applyTimelineSnapshotUpdates(snapshots, categoryUpdates, eventUpdates);
  };
  const updateTimelineCategory = (categoryId, updater) => {
    const currentCategory = categoryById.get(categoryId);
    if (currentCategory?.source === 'industry') {
      const nextCategory = updater(currentCategory);
      saveIndustryTimelineRange(categoryId, nextCategory.start || rangeStart, nextCategory.end || rangeEnd);
      return;
    }
    setManualCategories((current) => current.map((category) => (
      category.id === categoryId ? updater(category) : category
    )));
  };
  const updateEvent = (categoryId, eventId, updater) => {
    const currentCategory = categoryById.get(categoryId);
    const currentEvent = currentCategory?.events.find((event) => event.id === eventId);
    if (currentCategory?.source === 'industry' || currentEvent?.source === 'industry') {
      if (!currentEvent) return;
      const nextEvent = clampTimelineRangeToBounds(updater(currentEvent), {
        start: currentCategory.start || rangeStart,
        end: currentCategory.end || rangeEnd,
      });
      saveIndustryTimelineRange(eventId, nextEvent.start, nextEvent.end);
      return;
    }
    setManualCategories((current) => current.map((category) => (
      category.id !== categoryId
        ? category
        : {
            ...category,
            events: category.events.map((event) => (
              event.id === eventId
                ? clampTimelineRangeToBounds(updater(event), { start: category.start || rangeStart, end: category.end || rangeEnd })
                : event
            )),
          }
    )));
  };
  const moveTimelineEvent = (eventId, targetCategoryId, targetIndex, updater) => {
    setManualCategories((current) => {
      let sourceCategoryId = '';
      let nextEvent = null;
      current.forEach((category) => {
        const found = category.events.find((item) => item.id === eventId);
        if (found) {
          sourceCategoryId = category.id;
          nextEvent = updater(found);
        }
      });
      if (!sourceCategoryId || !nextEvent) return current;
      const normalizedTargetCategoryId = current.some((category) => category.id === targetCategoryId)
        ? targetCategoryId
        : sourceCategoryId;
      return current.map((category) => {
        if (category.id === sourceCategoryId && category.id === normalizedTargetCategoryId) {
          const events = category.events.filter((item) => item.id !== eventId);
          const index = Math.max(0, Math.min(events.length, targetIndex));
          events.splice(index, 0, clampTimelineRangeToBounds(nextEvent, { start: category.start || rangeStart, end: category.end || rangeEnd }));
          return { ...category, events };
        }
        if (category.id === sourceCategoryId) {
          return { ...category, events: category.events.filter((item) => item.id !== eventId) };
        }
        if (category.id === normalizedTargetCategoryId) {
          const events = [...category.events];
          const index = Math.max(0, Math.min(events.length, targetIndex));
          events.splice(index, 0, clampTimelineRangeToBounds(nextEvent, { start: category.start || rangeStart, end: category.end || rangeEnd }));
          return { ...category, events };
        }
        return category;
      });
    });
  };
  const addTimelineEvent = (category) => {
    if (category.source === 'industry') return;
    const title = window.prompt('添加时间轴内容', '');
    if (!title?.trim()) return;
    setManualCategories((current) => current.map((item) => (
      item.id !== category.id
        ? item
        : {
            ...item,
            events: [
              ...item.events,
              {
                id: `${item.id}-${Date.now()}`,
                start: days[0]?.key || rangeStart,
                end: days[0]?.key || rangeStart,
                title: title.trim(),
                meta: '手动',
              },
            ],
          }
    )));
  };
  const addTimelineCategory = () => {
    const label = window.prompt('新增时间轴分类', '');
    const name = label?.trim();
    if (!name) return;
    setManualCategories((current) => [
      ...current,
      {
        id: `timeline-category-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        label: name,
        muted: '双击修改说明',
        source: 'manual',
        parentId: '',
        depth: 0,
        start: rangeStart,
        end: rangeEnd,
        events: [],
      },
    ]);
  };
  const changeTimelineCategoryDate = (category, field, value, boundsOverride = null) => {
    if (!value) return;
    const currentStart = category.start || rangeStart;
    const currentEnd = category.end || rangeEnd;
    const nextRange = field === 'start'
      ? { start: value, end: value > currentEnd ? value : currentEnd }
      : { start: value < currentStart ? value : currentStart, end: value };
    resizeTimelineCategoryCascade(category.id, collectTimelineCascadeSnapshots(category.id), nextRange, boundsOverride);
  };
  const editTimelineCategoryDates = (event, category) => {
    event.preventDefault();
    event.stopPropagation();
    const currentStart = category.start || rangeStart;
    const currentEnd = category.end || rangeEnd;
    const nextStart = normalizeTimelineDate(window.prompt('分类开始日期 YYYY-MM-DD', currentStart), rangeStart.slice(0, 4));
    if (!nextStart) return;
    const nextEnd = normalizeTimelineDate(window.prompt('分类结束日期 YYYY-MM-DD', currentEnd), nextStart.slice(0, 4));
    if (!nextEnd) return;
    resizeTimelineCategoryCascade(category.id, collectTimelineCascadeSnapshots(category.id), {
      start: nextStart,
      end: nextEnd < nextStart ? nextStart : nextEnd,
    });
  };
  const deleteTimelineCategory = (event, category) => {
    event.preventDefault();
    event.stopPropagation();
    if (category.source === 'industry') return;
    const ok = window.confirm(`删除「${category.label}」分类和其中 ${category.events.length} 条内容？`);
    if (!ok) return;
    setManualCategories((current) => current.filter((item) => item.id !== category.id));
    setClosedCategories((current) => {
      const next = { ...current };
      delete next[category.id];
      return next;
    });
  };
  const deleteTimelineEvent = (event, category, item) => {
    event.preventDefault();
    event.stopPropagation();
    if (category.source === 'industry' || item.source === 'industry') return;
    const ok = window.confirm(`删除「${item.title}」？`);
    if (!ok) return;
    setManualCategories((current) => current.map((categoryItem) => (
      categoryItem.id === category.id
        ? { ...categoryItem, events: categoryItem.events.filter((eventItem) => eventItem.id !== item.id) }
        : categoryItem
    )));
  };
  const renameTimelineCategory = (event, category, field) => {
    event.preventDefault();
    event.stopPropagation();
    const currentValue = category[field] || '';
    const nextValue = window.prompt(field === 'label' ? '重命名分类' : '修改分类说明', currentValue);
    const value = nextValue?.trim();
    if (!value || value === currentValue) return;
    if (category.source === 'industry') return;
    setManualCategories((current) => current.map((item) => (item.id === category.id ? { ...item, [field]: value } : item)));
  };
  const renameTimelineCategoryValue = (category, field, value) => {
    const nextValue = String(value ?? '').trim();
    const currentValue = category[field] || '';
    if (!nextValue || nextValue === currentValue || category.source === 'industry') return;
    setManualCategories((current) => current.map((item) => (item.id === category.id ? { ...item, [field]: nextValue } : item)));
  };
  const renameTimelineEvent = (event, category, item, field) => {
    event.preventDefault();
    event.stopPropagation();
    if (category.source === 'industry' || item.source === 'industry') return;
    const currentValue = item[field] || '';
    const nextValue = window.prompt(field === 'title' ? '重命名时间轴内容' : '修改内容分类', currentValue);
    const value = nextValue?.trim();
    if (!value || value === currentValue) return;
    updateEvent(category.id, item.id, (current) => ({ ...current, [field]: value }));
  };
  const renameTimelineEventValue = (category, item, field, value) => {
    if (category.source === 'industry' || item.source === 'industry') return;
    const nextValue = String(value ?? '').trim();
    const currentValue = item[field] || '';
    if (!nextValue || nextValue === currentValue) return;
    updateEvent(category.id, item.id, (current) => ({ ...current, [field]: nextValue }));
  };
  const editTimelineEventDates = (event, category, item) => {
    event.preventDefault();
    event.stopPropagation();
    const nextStart = normalizeTimelineDate(window.prompt('内容开始日期 YYYY-MM-DD', item.start), rangeStart.slice(0, 4));
    if (!nextStart) return;
    const nextEnd = normalizeTimelineDate(window.prompt('内容结束日期 YYYY-MM-DD', item.end), nextStart.slice(0, 4));
    if (!nextEnd) return;
    updateEvent(category.id, item.id, (current) => ({
      ...current,
      start: nextStart,
      end: nextEnd < nextStart ? nextStart : nextEnd,
    }));
  };
  const changeSelectedTimelineDate = (field, value) => {
    if (!selectedTimelineDetails || !value) return;
    const fallbackYear = selectedTimelineDetails.start.slice(0, 4) || rangeStart.slice(0, 4);
    const normalizedValue = normalizeTimelineDate(value, fallbackYear);
    if (!normalizedValue) return;
    if (selectedTimelineDetails.kind === 'category') {
      const category = selectedTimelineDetails.category;
      const currentStart = selectedTimelineDetails.start;
      const currentEnd = selectedTimelineDetails.end;
      const nextRange = field === 'start'
        ? { start: normalizedValue, end: normalizedValue > currentEnd ? normalizedValue : currentEnd }
        : { start: normalizedValue < currentStart ? normalizedValue : currentStart, end: normalizedValue };
      if (!category.parentId) {
        const nextRangeStart = nextRange.start < rangeStart ? nextRange.start : rangeStart;
        const nextRangeEnd = nextRange.end > rangeEnd ? nextRange.end : rangeEnd;
        if (nextRangeStart !== rangeStart || nextRangeEnd !== rangeEnd) {
          setRangeStart(nextRangeStart);
          setRangeEnd(nextRangeEnd);
          fitTimelineToRange(nextRangeStart, nextRangeEnd);
        }
        changeTimelineCategoryDate(category, field, normalizedValue, { start: nextRangeStart, end: nextRangeEnd });
        return;
      }
      changeTimelineCategoryDate(category, field, normalizedValue);
      return;
    }
    const currentStart = selectedTimelineDetails.start;
    const currentEnd = selectedTimelineDetails.end;
    const nextRange = field === 'start'
      ? { start: normalizedValue, end: normalizedValue > currentEnd ? normalizedValue : currentEnd }
      : { start: normalizedValue < currentStart ? normalizedValue : currentStart, end: normalizedValue };
    updateEvent(selectedTimelineDetails.category.id, selectedTimelineDetails.item.id, (current) => ({
      ...current,
      ...nextRange,
    }));
  };
  const beginInfoDateEdit = (field, value) => {
    setEditingInfoDate({ field });
    setEditingInfoDateValue(value);
  };
  const commitInfoDateEdit = (field = editingInfoDate?.field, valueOverride = editingInfoDateValue) => {
    if (!field) return;
    const fallbackYear = selectedTimelineDetails?.start?.slice(0, 4) || rangeStart.slice(0, 4);
    const normalizedValue = normalizeTimelineDate(valueOverride, fallbackYear);
    if (normalizedValue) changeSelectedTimelineDate(field, normalizedValue);
    setEditingInfoDate(null);
    setEditingInfoDateValue('');
  };
  const cancelInfoDateEdit = () => {
    setEditingInfoDate(null);
    setEditingInfoDateValue('');
  };
  const renderInfoDateField = (field, label, value, bounds) => {
    const editing = editingInfoDate?.field === field;
    return (
      <label>
        <span>{label}</span>
        <div className="timelineInfoDateValue">
          <input
            className="timelineInfoDateInput"
            type="text"
            inputMode="numeric"
            value={editing ? editingInfoDateValue : value}
            placeholder="YYYY-MM-DD"
            onFocus={() => beginInfoDateEdit(field, value)}
            onChange={(event) => {
              setEditingInfoDate({ field });
              setEditingInfoDateValue(event.target.value);
            }}
            onBlur={(event) => commitInfoDateEdit(field, event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                commitInfoDateEdit(field, event.currentTarget.value);
                event.currentTarget.blur();
              }
              if (event.key === 'Escape') {
                cancelInfoDateEdit();
                event.currentTarget.blur();
              }
            }}
          />
          <small>{bounds}</small>
        </div>
      </label>
    );
  };

  useEffect(() => {
    if (!dragState) return undefined;
    const isCategoryRangeDrag = dragState.mode.startsWith('category-range');
    const targetCategoryFromPointer = (clientY) => {
      if (dragState.mode !== 'move') return dragState.categoryId;
      const tracks = Array.from(document.querySelectorAll('.timelineTrack[data-category-id]'));
      if (!tracks.length) return dragState.categoryId;
      const directHit = tracks.find((track) => {
        const rect = track.getBoundingClientRect();
        return clientY >= rect.top && clientY <= rect.bottom;
      });
      if (directHit?.dataset.categoryId) return directHit.dataset.categoryId;
      return tracks
        .map((track) => {
          const rect = track.getBoundingClientRect();
          return {
            id: track.dataset.categoryId,
            distance: Math.abs(clientY - (rect.top + rect.height / 2)),
          };
        })
        .sort((left, right) => left.distance - right.distance)[0]?.id || dragState.categoryId;
    };
    const targetIndexFromPointer = (clientY, categoryId) => {
      const track = Array.from(document.querySelectorAll('.timelineTrack[data-category-id]'))
        .find((item) => item.dataset.categoryId === categoryId);
      if (!track) return Number.MAX_SAFE_INTEGER;
      const eventElements = Array.from(track.querySelectorAll('.timelineEvent'))
        .filter((item) => !item.classList.contains('timelineEventDragging'));
      const index = eventElements.findIndex((item) => {
        const rect = item.getBoundingClientRect();
        return clientY < rect.top + rect.height / 2;
      });
      return index === -1 ? eventElements.length : index;
    };
    const onPointerMove = (event) => {
      const deltaDays = Math.round((event.clientX - dragState.startX) / dragState.dayWidth);
      if (isCategoryRangeDrag) {
        if (dragState.mode === 'category-range-move') {
          moveTimelineCategoryCascade(dragState.cascadeSnapshots, deltaDays);
          return;
        }
        const rootCategory = categoryById.get(dragState.categoryId);
        const bounds = timelineBoundsForCategory(rootCategory);
        const startIndex = diffDays(rangeStart, dragState.originalStart);
        const endIndex = diffDays(rangeStart, dragState.originalEnd);
        const minIndex = Math.max(0, diffDays(rangeStart, bounds.start));
        const maxIndex = Math.min(dayCount - 1, diffDays(rangeStart, bounds.end));
        const nextRootRange = dragState.mode === 'category-range-resize-start'
          ? {
              start: addDays(rangeStart, Math.max(minIndex, Math.min(endIndex, startIndex + deltaDays))),
              end: dragState.originalEnd,
            }
          : {
              start: dragState.originalStart,
              end: addDays(rangeStart, Math.max(startIndex, Math.min(maxIndex, endIndex + deltaDays))),
            };
        resizeTimelineCategoryCascade(dragState.categoryId, dragState.cascadeSnapshots, nextRootRange);
        return;
      }
      const targetCategoryId = targetCategoryFromPointer(event.clientY);
      const targetIndex = targetIndexFromPointer(event.clientY, targetCategoryId);
      const update = (item) => {
        const duration = Math.max(0, diffDays(dragState.originalStart, dragState.originalEnd));
        const startIndex = diffDays(rangeStart, dragState.originalStart);
        const endIndex = diffDays(rangeStart, dragState.originalEnd);
        if (dragState.mode === 'move') {
          const nextStartIndex = Math.max(0, Math.min(dayCount - duration - 1, startIndex + deltaDays));
          return { ...item, start: addDays(rangeStart, nextStartIndex), end: addDays(rangeStart, nextStartIndex + duration) };
        }
        if (dragState.mode === 'resize-start') {
          const nextStartIndex = Math.max(0, Math.min(endIndex, startIndex + deltaDays));
          return { ...item, start: addDays(rangeStart, nextStartIndex) };
        }
        const nextEndIndex = Math.max(startIndex, Math.min(dayCount - 1, endIndex + deltaDays));
        return { ...item, end: addDays(rangeStart, nextEndIndex) };
      };
      if (dragState.mode === 'move') {
        if (dragState.source === 'industry') {
          updateEvent(dragState.categoryId, dragState.eventId, update);
        } else {
          moveTimelineEvent(dragState.eventId, targetCategoryId, targetIndex, update);
        }
      } else {
        updateEvent(dragState.categoryId, dragState.eventId, update);
      }
    };
    const onPointerUp = () => setDragState(null);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [dragState, rangeStart, dayCount]);

  const startDrag = (event, category, item, mode) => {
    event.preventDefault();
    event.stopPropagation();
    selectTimelineEvent(category.id, item.id);
    setDragState({
      mode,
      categoryId: category.id,
      eventId: item.id,
      source: item.source || category.source || 'manual',
      startX: event.clientX,
      dayWidth: timelineDayWidth,
      originalStart: item.start,
      originalEnd: item.end,
    });
  };
  const startCategoryRangeDrag = (event, category, mode) => {
    event.preventDefault();
    event.stopPropagation();
    selectTimelineCategory(category.id);
    setDragState({
      mode,
      categoryId: category.id,
      startX: event.clientX,
      dayWidth: timelineDayWidth,
      originalStart: category.start || rangeStart,
      originalEnd: category.end || rangeEnd,
      cascadeSnapshots: mode.startsWith('category-range') ? collectTimelineCascadeSnapshots(category.id) : null,
    });
  };

  return (
    <section className="timelinePage">
      <div className="timelineToolbar">
        <div>
          <span>Timeline</span>
          <b>横向时间轴</b>
        </div>
        <div className="timelineRangeEditor">
          <label>
            <span>开始</span>
            <input
              type="date"
              value={rangeStart}
              onInput={(event) => changeRangeStart(event.target.value)}
              onChange={(event) => changeRangeStart(event.target.value)}
            />
          </label>
          <label>
            <span>结束</span>
            <input
              type="date"
              value={rangeEnd}
              min={rangeStart}
              onInput={(event) => changeRangeEnd(event.target.value)}
              onChange={(event) => changeRangeEnd(event.target.value)}
            />
          </label>
        </div>
        <div className="timelineScale">
          <span>Day</span>
          <b className="timelineDateEditable" onDoubleClick={editTimelineRangeDates}>{rangeStart} 至 {rangeEnd}</b>
        </div>
      </div>
      <div className="timelineBoard" ref={timelineBoardRef} onScroll={updateScrollThumb}>
        <div className="timelineHeader" style={{ gridTemplateColumns: timelineLayoutTemplate }}>
          <div className="timelineCorner">
            <span>分类</span>
            <button type="button" className="timelineAddCategory" onClick={addTimelineCategory}>＋</button>
          </div>
          <div
            className={`timelineDays timelineDays-${timelineDateMode}`}
            style={{
              gridTemplateColumns: timelineGridTemplate,
              width: `${timelineTrackWidth}px`,
            }}
          >
            {days.map((day, index) => {
              const isFirstMonthDay = index === 0 || days[index - 1]?.month !== day.month;
              const compactLabel = isFirstMonthDay ? (timelineDateMode === 'month' ? `${Number(day.month)}月` : day.month) : '';
              return (
              <div className="timelineDay" key={day.key} title={`${day.month}.${day.day} 周${day.weekday}`}>
                <b>
                  {timelineDateMode === 'full'
                    ? `${day.month}.${day.day}`
                    : compactLabel}
                </b>
                {timelineDateMode === 'full' ? <span>周{day.weekday}</span> : null}
              </div>
              );
            })}
          </div>
        </div>
        <div className="timelineRows">
          {visibleCategories.map((category, categoryIndex) => {
            const closed = Boolean(closedCategories[category.id]);
            const categoryStart = category.start || rangeStart;
            const categoryEnd = category.end || rangeEnd;
            const hasChildren = Boolean(childCountByCategory[category.id]);
            const canEditContent = category.source !== 'industry';
            const isGroupRow = isTimelineGroupRow(category);
            const rowHeight = timelineRowHeight(category);
            const descendantHeight = hasChildren ? timelineDescendantHeight(category, categoryIndex) : 0;
            const isCategorySelected = selectedTimelineItem.kind === 'category' && selectedTimelineItem.categoryId === category.id;
            return (
              <section
                className={`timelineCategory timelineCategoryDepth${Math.min(4, category.depth || 0)} ${isGroupRow ? 'timelineCategoryGroup' : 'timelineCategoryLeaf'} ${category.source === 'industry' ? 'timelineCategorySynced' : 'timelineCategoryManual'} ${closed ? 'timelineCategoryClosed' : ''} ${isCategorySelected ? 'timelineCategorySelected' : ''}`}
                key={category.id}
                style={{ gridTemplateColumns: timelineLayoutTemplate }}
              >
                <div
                  className="timelineCategoryHead"
                  style={{ '--timeline-depth': Math.min(4, category.depth || 0) }}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    selectTimelineCategory(category.id);
                    if (hasChildren) toggleCategory(category.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      selectTimelineCategory(category.id);
                      if (hasChildren) toggleCategory(category.id);
                    }
                  }}
                >
                  <span className={`timelineTriangle ${hasChildren ? '' : 'timelineTriangleEmpty'}`}>{hasChildren ? (closed ? '▶' : '▼') : ''}</span>
                  <span
                    className="timelineCategoryText"
                    onClick={(event) => {
                      event.stopPropagation();
                      selectTimelineCategory(category.id);
                    }}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    <InlineEditableText
                      as="b"
                      className="timelineEditableText"
                      value={category.label}
                      onCommit={(value) => renameTimelineCategoryValue(category, 'label', value)}
                    >
                      {category.label}
                    </InlineEditableText>
                    <InlineEditableText
                      as="small"
                      className="timelineEditableText"
                      value={category.muted}
                      onCommit={(value) => renameTimelineCategoryValue(category, 'muted', value)}
                    >
                      {category.muted}
                    </InlineEditableText>
                    <span className="timelineCategoryDates">
                      <label>
                        <span>起</span>
                        <input
                          type="date"
                          value={categoryStart}
                          min={rangeStart}
                          max={categoryEnd}
                          onFocus={() => selectTimelineCategory(category.id)}
                          onInput={(event) => changeTimelineCategoryDate(category, 'start', event.target.value)}
                          onChange={(event) => changeTimelineCategoryDate(category, 'start', event.target.value)}
                        />
                      </label>
                      <label>
                        <span>止</span>
                        <input
                          type="date"
                          value={categoryEnd}
                          min={categoryStart}
                          max={rangeEnd}
                          onFocus={() => selectTimelineCategory(category.id)}
                          onInput={(event) => changeTimelineCategoryDate(category, 'end', event.target.value)}
                          onChange={(event) => changeTimelineCategoryDate(category, 'end', event.target.value)}
                        />
                      </label>
                    </span>
                  </span>
                  <span className="timelineCategoryActions">
                    <em>{category.events.length}</em>
                    {canEditContent ? (
                      <span
                        role="button"
                        tabIndex={0}
                        className="timelineDeleteCategory"
                        aria-label={`删除${category.label}`}
                        onClick={(event) => deleteTimelineCategory(event, category)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') deleteTimelineCategory(event, category);
                        }}
                      >
                        −
                      </span>
                    ) : null}
                  </span>
                </div>
                {closed ? null : (
                  <div
                    className="timelineTrack"
                    data-category-id={category.id}
                    style={{
                      gridTemplateColumns: timelineGridTemplate,
                      width: `${timelineTrackWidth}px`,
                      minHeight: `${rowHeight}px`,
                    }}
                  >
                    {days.map((day) => <div className="timelineCell" key={`${category.id}:${day.key}`} />)}
                    {(() => {
                      const rawStartIndex = diffDays(rangeStart, categoryStart);
                      const rawEndIndex = diffDays(rangeStart, categoryEnd);
                      if (rawEndIndex < 0 || rawStartIndex >= dayCount) return null;
                      const startIndex = Math.max(0, rawStartIndex);
                      const endIndex = Math.min(dayCount - 1, rawEndIndex);
                      const spanDays = endIndex - startIndex + 1;
                      const rangeWidthPx = spanDays * timelineDayWidth;
                      const touchesRightEdge = endIndex >= dayCount - 1;
                      return (
                        <>
                          {descendantHeight ? (
                            <div
                              className="timelineCategoryRangeShell"
                              style={{
                                left: `${startIndex * timelineDayWidth}px`,
                                width: `${spanDays * timelineDayWidth}px`,
                                height: `${Math.max(18, rowHeight + descendantHeight - 10)}px`,
                              }}
                            />
                          ) : null}
                          <div
                            className={`timelineCategoryRange ${touchesRightEdge ? 'timelineRangeTouchesRight' : ''} ${rangeWidthPx < 140 ? 'timelineCategoryRangeCompact' : ''} ${dragState?.categoryId === category.id && dragState?.mode.startsWith('category-range') ? 'timelineCategoryRangeDragging' : ''}`}
                            style={{
                              left: `${startIndex * timelineDayWidth}px`,
                              width: `${spanDays * timelineDayWidth}px`,
                            }}
                            onPointerDown={(event) => startCategoryRangeDrag(event, category, 'category-range-move')}
                          >
                            <button className="timelineCategoryRangeHandle timelineCategoryRangeLeft" type="button" aria-label="调整分类开始时间" onPointerDown={(event) => startCategoryRangeDrag(event, category, 'category-range-resize-start')} />
                            <span
                              className="timelineDateEditable"
                              onDoubleClick={(event) => editTimelineCategoryDates(event, category)}
                            >
                              {categoryStart}{categoryEnd !== categoryStart ? ` - ${categoryEnd}` : ''}
                            </span>
                            <button className="timelineCategoryRangeHandle timelineCategoryRangeRight" type="button" aria-label="调整分类结束时间" onPointerDown={(event) => startCategoryRangeDrag(event, category, 'category-range-resize-end')} />
                          </div>
                        </>
                      );
                    })()}
                    {canEditContent ? <button type="button" className="timelineAddEvent" onClick={() => addTimelineEvent(category)}>＋</button> : null}
                    {category.events.map((item, index) => {
                      const rawStartIndex = diffDays(rangeStart, item.start);
                      const rawEndIndex = diffDays(rangeStart, item.end);
                      if (rawEndIndex < 0 || rawStartIndex >= dayCount) return null;
                      const startIndex = Math.max(0, rawStartIndex);
                      const endIndex = Math.min(dayCount - 1, rawEndIndex);
                      const spanDays = endIndex - startIndex + 1;
                      const eventWidthPx = spanDays * timelineDayWidth;
                      const densityClass = eventWidthPx < 96 ? 'timelineEventTiny' : eventWidthPx < 170 ? 'timelineEventCompact' : '';
                      const eventTouchesRightEdge = endIndex >= dayCount - 1;
                      const isEventSelected = selectedTimelineItem.kind === 'event'
                        && selectedTimelineItem.categoryId === category.id
                        && selectedTimelineItem.eventId === item.id;
                      return (
                        <article
                          className={`timelineEvent ${eventTouchesRightEdge ? 'timelineEventTouchesRight' : ''} ${item.source === 'industry' ? 'timelineEventSynced' : 'timelineEventManual'} ${densityClass} ${dragState?.eventId === item.id ? 'timelineEventDragging' : ''} ${isEventSelected ? 'timelineEventSelected' : ''}`}
                          key={item.id}
                          style={{
                            left: `${startIndex * timelineDayWidth}px`,
                            width: `${spanDays * timelineDayWidth}px`,
                            top: `${30 + index * 30}px`,
                          }}
                          onPointerDown={(event) => startDrag(event, category, item, 'move')}
                        >
                          <button className="timelineResize timelineResizeLeft" type="button" aria-label="调整开始时间" onPointerDown={(event) => startDrag(event, category, item, 'resize-start')} />
                          <InlineEditableText
                            className="timelineEditableText"
                            value={item.meta}
                            onCommit={(value) => renameTimelineEventValue(category, item, 'meta', value)}
                          >
                            {item.meta}
                          </InlineEditableText>
                          <InlineEditableText
                            as="b"
                            className="timelineEditableText"
                            value={item.title}
                            onCommit={(value) => renameTimelineEventValue(category, item, 'title', value)}
                          >
                            {item.title}
                          </InlineEditableText>
                          <small
                            className="timelineDateEditable"
                            onDoubleClick={(event) => editTimelineEventDates(event, category, item)}
                          >
                            {item.start}{item.end !== item.start ? ` - ${item.end}` : ''}
                          </small>
                          {item.source === 'industry' ? null : (
                            <button
                              className="timelineDeleteEvent"
                              type="button"
                              aria-label="删除时间轴内容"
                              onPointerDown={(event) => event.stopPropagation()}
                              onClick={(event) => deleteTimelineEvent(event, category, item)}
                            >
                              ×
                            </button>
                          )}
                          <button className="timelineResize timelineResizeRight" type="button" aria-label="调整结束时间" onPointerDown={(event) => startDrag(event, category, item, 'resize-end')} />
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
      <div className="timelineScrollControl">
        <div className="timelineScrollSpacer" />
        <div className="timelineScrollTrack" ref={scrollControlRef} onPointerDown={startScrollTrackDrag}>
          <div
            className="timelineScrollThumb"
            style={{ left: `${scrollThumb.left}%`, width: `${scrollThumb.width}%` }}
            onPointerDown={(event) => startScrollThumbDrag(event, 'move')}
          >
            <button
              type="button"
              className="timelineScrollHandle timelineScrollHandleLeft"
              aria-label="调整可视开始时间"
              onPointerDown={(event) => startScrollThumbDrag(event, 'resize-left')}
            />
            <button
              type="button"
              className="timelineScrollHandle timelineScrollHandleRight"
              aria-label="调整可视结束时间"
              onPointerDown={(event) => startScrollThumbDrag(event, 'resize-right')}
            />
          </div>
        </div>
      </div>
      <aside className="timelineInfoPanel">
        <div className="timelineInfoHeader">
          <span>详细信息面板</span>
          <b>{selectedTimelineDetails?.label || '未选择'}</b>
        </div>
        {selectedTimelineDetails ? (
          <div className="timelineInfoBody">
            <dl className="timelineInfoMeta">
              <div>
                <dt>类型</dt>
                <dd>{selectedTimelineDetails.kind === 'category' ? '分类' : '内容'}</dd>
              </div>
              <div>
                <dt>上级</dt>
                <dd>{selectedTimelineDetails.parentLabel}</dd>
              </div>
              <div>
                <dt>来源</dt>
                <dd>{selectedTimelineDetails.source === 'industry' ? '产业链同步' : '手动'}</dd>
              </div>
              <div>
                <dt>数量</dt>
                <dd>{selectedTimelineDetails.countLabel}</dd>
              </div>
            </dl>
            <div className="timelineInfoDates">
              {renderInfoDateField('start', '开始', selectedTimelineDetails.start, `${selectedTimelineDetails.bounds.start} - ${selectedTimelineDetails.end}`)}
              {renderInfoDateField('end', '结束', selectedTimelineDetails.end, `${selectedTimelineDetails.start} - ${selectedTimelineDetails.bounds.end}`)}
            </div>
            <div className="timelineInfoSummary">
              <span>{selectedTimelineDetails.muted}</span>
            </div>
          </div>
        ) : (
          <div className="timelineInfoEmpty">未选择</div>
        )}
      </aside>
    </section>
  );
}

function monthKeyFor(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function shiftMonth(monthKey, delta) {
  const [year, month] = monthKey.split('-').map(Number);
  return monthKeyFor(new Date(year, month - 1 + delta, 1));
}

function monthTitle(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  return `${year}年${month}月`;
}

function noteTitle(note) {
  return note?.title || note?.ai_output?.short_title || note?.summary || note?.raw_text?.slice(0, 18) || '未命名笔记';
}

function noteRawText(note) {
  return note?.raw_text || note?.normalized_text || note?.summary || '暂无原文';
}

function notePriorityLevel(note) {
  return normalizeImportance(note?.priority || note?.metadata?.priority || note?.ai_output?.importance_level) || 'p3';
}

function parseNoteDateTime(value) {
  if (!value) return null;
  const text = String(value).trim();
  if (!text) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(text)
    ? `${text.replace(' ', 'T')}Z`
    : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(text)
      ? `${text}Z`
      : text;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

function noteReceivedTime(note) {
  const date = parseNoteDateTime(note?.received_at);
  return date ? date.getTime() : 0;
}

function formatNoteRecordTime(note, options = {}) {
  const date = parseNoteDateTime(note?.received_at);
  if (!date) return note?.received_at || '无记录时间';
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: options.seconds === false ? undefined : '2-digit',
    hour12: false,
  }).formatToParts(date).reduce((acc, part) => {
    acc[part.type] = part.value;
    return acc;
  }, {});
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  const time = options.seconds === false
    ? `${parts.hour}:${parts.minute}`
    : `${parts.hour}:${parts.minute}:${parts.second}`;
  return options.date === false ? time : `${day} ${time}`;
}

function noteSourceLabel(source) {
  const value = String(source || '').toLowerCase();
  if (value === 'wechat') return '微信输入';
  if (value === 'manual') return '手动补记';
  return 'Investment News 今日要点';
}

function noteSourceMuted(source) {
  const value = String(source || '').toLowerCase();
  if (value === 'wechat') return 'ClawBot 自动记录';
  if (value === 'manual') return 'Web 手动记录';
  return 'Investment News 自动汇总';
}

function noteStatusLabel(note) {
  if (note?.ai_status === 'done') return '已整理';
  if (note?.ai_status === 'failed') return '处理失败';
  return '待整理';
}

function noteDateKey(note) {
  return note?.note_date || String(note?.received_at || '').slice(0, 10);
}

const NOTE_RANK_MODES = [
  { id: 'tags', label: '标签', short: '标' },
  { id: 'entities', label: '实体', short: '实' },
  { id: 'priority', label: '分级', short: '级' },
  { id: 'source', label: '来源', short: '源' },
];

function noteRankText(value, fallback) {
  const text = String(value || '').trim();
  return text || fallback;
}

function noteRankValues(note, mode) {
  if (mode === 'tags') {
    const tags = note?.ai_output?.tags || [];
    return tags.length
      ? tags.map((tag) => ({ key: noteRankText(tag, '未分类'), label: noteRankText(tag, '未分类') }))
      : [{ key: '未分类', label: '未分类' }];
  }
  if (mode === 'entities') {
    const entities = note?.ai_output?.entities || [];
    return entities.length
      ? entities.map((entity) => {
          const name = noteRankText(entity?.name || entity, '无实体');
          const type = noteRankText(entity?.type, '');
          return { key: name, label: name, muted: type };
        })
      : [{ key: '无实体', label: '无实体' }];
  }
  if (mode === 'priority') {
    const level = notePriorityLevel(note);
    return [{ key: level, label: importanceLabel(level) }];
  }
  if (mode === 'source') {
    const source = String(note?.source || 'other').toLowerCase();
    const key = source === 'wechat' || source === 'manual' ? source : 'other';
    return [{ key, label: noteSourceLabel(key) }];
  }
  return [];
}

function buildNoteRankItems(notes, mode) {
  const itemMap = new Map();
  notes.forEach((note) => {
    noteRankValues(note, mode).forEach((value) => {
      if (!itemMap.has(value.key)) {
        itemMap.set(value.key, {
          key: value.key,
          label: value.label,
          muted: value.muted || '',
          count: 0,
          latestAt: 0,
          notes: [],
        });
      }
      const item = itemMap.get(value.key);
      item.count += 1;
      item.latestAt = Math.max(item.latestAt, noteReceivedTime(note));
      item.notes.push(note);
      if (!item.muted && value.muted) item.muted = value.muted;
    });
  });
  return Array.from(itemMap.values())
    .sort((a, b) => b.count - a.count || b.latestAt - a.latestAt || a.label.localeCompare(b.label, 'zh-Hans-CN'))
    .slice(0, 24);
}

function noteMatchesRankFilter(note, filter) {
  if (!filter?.mode || !filter?.key) return true;
  return noteRankValues(note, filter.mode).some((value) => value.key === filter.key);
}

function monthRangeForDate(value) {
  const date = parseNoteDateTime(value) || new Date();
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  return { start: dateKey(start), end: dateKey(end) };
}

function readNotesTimelineState() {
  const fallbackRange = monthRangeForDate(new Date());
  const fallback = {
    month: fallbackRange.start.slice(0, 7),
    rangeStart: fallbackRange.start,
    rangeEnd: fallbackRange.end,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const saved = JSON.parse(window.localStorage.getItem(NOTES_TIMELINE_STATE_STORAGE_KEY) || 'null');
    const savedMonth = /^\d{4}-\d{2}$/.test(saved?.month || '') ? saved.month : fallback.month;
    const bounds = monthRangeForDate(`${savedMonth}-01`);
    const savedStart = /^\d{4}-\d{2}-\d{2}$/.test(saved?.rangeStart || '') ? saved.rangeStart : bounds.start;
    const savedEnd = /^\d{4}-\d{2}-\d{2}$/.test(saved?.rangeEnd || '') ? saved.rangeEnd : bounds.end;
    const rangeStart = savedStart < bounds.start || savedStart > bounds.end ? bounds.start : savedStart;
    const rangeEnd = savedEnd < rangeStart ? rangeStart : (savedEnd > bounds.end ? bounds.end : savedEnd);
    return { month: savedMonth, rangeStart, rangeEnd };
  } catch {
    return fallback;
  }
}

function readNotesTimelineNoteOrder() {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(NOTES_TIMELINE_NOTE_ORDER_STORAGE_KEY) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).map(([key, ids]) => [
      key,
      Array.isArray(ids) ? ids.map((id) => String(id)).filter(Boolean) : [],
    ]));
  } catch {
    return {};
  }
}

function readNotesTimelineRowOrder() {
  if (typeof window === 'undefined') return NOTES_TIMELINE_DEFAULT_ROW_ORDER;
  try {
    const saved = JSON.parse(window.localStorage.getItem(NOTES_TIMELINE_ROW_ORDER_STORAGE_KEY) || '[]');
    const order = Array.isArray(saved) ? saved.map((id) => String(id)).filter(Boolean) : [];
    return [
      ...order.filter((id, index) => order.indexOf(id) === index),
      ...NOTES_TIMELINE_DEFAULT_ROW_ORDER.filter((id) => !order.includes(id)),
    ];
  } catch {
    return NOTES_TIMELINE_DEFAULT_ROW_ORDER;
  }
}

function readNotesRankCollapsed() {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(NOTES_RANK_COLLAPSED_STORAGE_KEY) === '1';
}

function buildMonthWeeks(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  const first = new Date(year, month - 1, 1);
  const startOffset = (first.getDay() + 6) % 7;
  const start = new Date(year, month - 1, 1 - startOffset);
  return Array.from({ length: 6 }, (_, weekIndex) => (
    Array.from({ length: 7 }, (_, dayIndex) => {
      const date = new Date(start);
      date.setDate(start.getDate() + weekIndex * 7 + dayIndex);
      const key = dateKey(date);
      return {
        key,
        day: date.getDate(),
        inMonth: date.getMonth() === month - 1,
      };
    })
  ));
}

function NotesPage({ searchTarget }) {
  const initialTimelineState = useMemo(() => readNotesTimelineState(), []);
  const [month, setMonth] = useState(() => initialTimelineState.month);
  const [rangeStart, setRangeStart] = useState(() => initialTimelineState.rangeStart);
  const [rangeEnd, setRangeEnd] = useState(() => initialTimelineState.rangeEnd);
  const [notes, setNotes] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [selectedNote, setSelectedNote] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [draftText, setDraftText] = useState('');
  const [savingNoteId, setSavingNoteId] = useState('');
  const [processingNoteId, setProcessingNoteId] = useState('');
  const [notesRankMode, setNotesRankMode] = useState('tags');
  const [activeNoteRankFilter, setActiveNoteRankFilter] = useState(null);
  const [notesRankCollapsed, setNotesRankCollapsed] = useState(readNotesRankCollapsed);
  const [expandedTimelineNoteIds, setExpandedTimelineNoteIds] = useState(() => new Set());
  const [notesTimelineRowOrder, setNotesTimelineRowOrder] = useState(readNotesTimelineRowOrder);
  const [notesTimelineNoteOrder, setNotesTimelineNoteOrder] = useState(readNotesTimelineNoteOrder);
  const [draggingTimelineRowId, setDraggingTimelineRowId] = useState('');
  const [timelineRowDropTargetId, setTimelineRowDropTargetId] = useState('');
  const [draggingTimelineNote, setDraggingTimelineNote] = useState(null);
  const [timelineNoteDropTarget, setTimelineNoteDropTarget] = useState(null);
  const notesTimelineBoardRef = useRef(null);
  const notesScrollTrackRef = useRef(null);
  const [notesViewportWidth, setNotesViewportWidth] = useState(980);
  const notesTimelineSidebarWidth = 190;
  const monthBounds = useMemo(() => monthRangeForDate(`${month}-01`), [month]);
  const clampedRangeStart = rangeStart < monthBounds.start || rangeStart > monthBounds.end ? monthBounds.start : rangeStart;
  const normalizedRangeEnd = rangeEnd < clampedRangeStart ? clampedRangeStart : (rangeEnd > monthBounds.end ? monthBounds.end : rangeEnd);
  const days = useMemo(() => buildTimelineDays(clampedRangeStart, normalizedRangeEnd), [clampedRangeStart, normalizedRangeEnd]);
  const visibleDayCount = Math.max(1, days.length);
  const notesAvailableWidth = Math.max(1, notesViewportWidth - notesTimelineSidebarWidth);
  const notesTimelineDayWidth = Math.max(1, Math.floor(notesAvailableWidth / visibleDayCount));
  const notesTimelineDateMode = notesTimelineDayWidth < 30 ? 'tiny' : notesTimelineDayWidth < 58 ? 'compact' : 'full';
  const notesTimelineCardOverhang = 460;
  const notesTimelineNoteStep = 38;
  const notesTimelineCollapsedNoteHeight = 32;
  const notesTimelineExpandedCardWidth = 420;
  const notesTimelineNoteGap = 6;
  const notesTimelineDayFooterHeight = 16;
  const notesTimelineDayGroupGap = 14;
  const notesTimelineTrackWidth = days.length * notesTimelineDayWidth + notesTimelineCardOverhang;
  const notesTimelineGridTemplate = `repeat(${days.length}, ${notesTimelineDayWidth}px)`;
  const notesTimelineLayoutTemplate = `${notesTimelineSidebarWidth}px ${notesTimelineTrackWidth}px`;
  const timelineExpandedNoteHeight = useCallback((note) => {
    const raw = noteRawText(note);
    const charsPerLine = 38;
    const lineCount = raw.split(/\r?\n/).reduce((total, line) => (
      total + Math.max(1, Math.ceil(Array.from(line || ' ').length / charsPerLine))
    ), 0);
    return Math.max(76, 39 + lineCount * 14 + 16);
  }, []);
  const notesInRangeAll = useMemo(() => notes.filter((note) => {
    const key = noteDateKey(note);
    return key >= clampedRangeStart && key <= normalizedRangeEnd;
  }), [notes, clampedRangeStart, normalizedRangeEnd]);
  const notesRankItems = useMemo(() => buildNoteRankItems(notesInRangeAll, notesRankMode), [notesInRangeAll, notesRankMode]);
  const rankedNotes = useMemo(() => (
    activeNoteRankFilter ? notes.filter((note) => noteMatchesRankFilter(note, activeNoteRankFilter)) : notes
  ), [activeNoteRankFilter, notes]);
  const notesInRange = useMemo(() => rankedNotes.filter((note) => {
    const key = noteDateKey(note);
    return key >= clampedRangeStart && key <= normalizedRangeEnd;
  }), [rankedNotes, clampedRangeStart, normalizedRangeEnd]);
  const noteRows = useMemo(() => {
    const order = [
      ...notesTimelineRowOrder.filter((id, index) => notesTimelineRowOrder.indexOf(id) === index),
      ...NOTES_TIMELINE_DEFAULT_ROW_ORDER.filter((id) => !notesTimelineRowOrder.includes(id)),
    ];
    const rowMap = new Map(order.map((id) => [id, {
      id,
      label: noteSourceLabel(id),
      muted: noteSourceMuted(id),
      notes: [],
    }]));
    rankedNotes.forEach((note) => {
      const source = String(note.source || 'other').toLowerCase();
      const rowId = source === 'wechat' || source === 'manual' ? source : 'other';
      if (!rowMap.has(rowId)) {
        rowMap.set(rowId, {
          id: rowId,
          label: noteSourceLabel(rowId),
          muted: noteSourceMuted(rowId),
          notes: [],
        });
      }
      rowMap.get(rowId).notes.push(note);
    });
    return Array.from(rowMap.values())
      .sort((a, b) => {
        const aIndex = order.indexOf(a.id);
        const bIndex = order.indexOf(b.id);
        return (aIndex === -1 ? Number.MAX_SAFE_INTEGER : aIndex) - (bIndex === -1 ? Number.MAX_SAFE_INTEGER : bIndex);
      })
      .map((row) => {
        const visibleNotes = row.notes.filter((note) => {
          const key = noteDateKey(note);
          return key >= clampedRangeStart && key <= normalizedRangeEnd;
        });
        const notesByDay = visibleNotes.reduce((grouped, note) => {
          const key = noteDateKey(note);
          grouped[key] = [...(grouped[key] || []), note];
          return grouped;
        }, {});
        Object.keys(notesByDay).forEach((key) => {
          const order = notesTimelineNoteOrder[`${row.id}:${key}`] || [];
          notesByDay[key].sort((a, b) => {
            const aIndex = order.indexOf(a.id);
            const bIndex = order.indexOf(b.id);
            if (aIndex >= 0 && bIndex >= 0) return aIndex - bIndex;
            if (aIndex >= 0) return -1;
            if (bIndex >= 0) return 1;
            return (
              noteReceivedTime(a) - noteReceivedTime(b)
              || String(a.source_message_id || a.id || '').localeCompare(String(b.source_message_id || b.id || ''))
            );
          });
        });
        const dayOffsets = {};
        const dayFooters = {};
        const noteTops = {};
        let rowStackHeight = 0;
        days.forEach((day) => {
          const stackNotes = notesByDay[day.key] || [];
          dayOffsets[day.key] = rowStackHeight;
          if (stackNotes.length > 0) {
            let dayStackHeight = 0;
            stackNotes.forEach((note) => {
              noteTops[note.id] = rowStackHeight + dayStackHeight;
              const noteHeight = expandedTimelineNoteIds.has(note.id) ? timelineExpandedNoteHeight(note) : notesTimelineCollapsedNoteHeight;
              dayStackHeight += noteHeight + notesTimelineNoteGap;
            });
            dayFooters[day.key] = rowStackHeight + dayStackHeight + 1;
            rowStackHeight += dayStackHeight + notesTimelineDayFooterHeight + notesTimelineDayGroupGap;
          }
        });
        return {
          ...row,
          visibleNotes,
          notesByDay,
          dayOffsets,
          dayFooters,
          noteTops,
          rowHeight: Math.max(112, 26 + Math.max(notesTimelineNoteStep, rowStackHeight) + 16),
        };
      });
  }, [clampedRangeStart, days, expandedTimelineNoteIds, normalizedRangeEnd, rankedNotes, notesTimelineCollapsedNoteHeight, notesTimelineDayFooterHeight, notesTimelineDayGroupGap, notesTimelineNoteGap, notesTimelineNoteStep, notesTimelineNoteOrder, notesTimelineRowOrder, timelineExpandedNoteHeight]);
  const noteStats = useMemo(() => ({
    total: notes.length,
    rangeTotal: notesInRange.length,
    pending: notes.filter((note) => note.ai_status !== 'done').length,
    done: notes.filter((note) => note.ai_status === 'done').length,
  }), [notes, notesInRange]);
  useEffect(() => {
    if (!activeNoteRankFilter) return;
    if (notesRankMode !== activeNoteRankFilter.mode) return;
    const stillExists = notesRankItems.some((item) => item.key === activeNoteRankFilter.key);
    if (!stillExists) setActiveNoteRankFilter(null);
  }, [activeNoteRankFilter, notesRankItems, notesRankMode]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_RANK_COLLAPSED_STORAGE_KEY, notesRankCollapsed ? '1' : '0');
  }, [notesRankCollapsed]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_NOTE_ORDER_STORAGE_KEY, JSON.stringify(notesTimelineNoteOrder));
  }, [notesTimelineNoteOrder]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_ROW_ORDER_STORAGE_KEY, JSON.stringify(notesTimelineRowOrder));
  }, [notesTimelineRowOrder]);

  const reorderTimelineRow = useCallback((visibleRowIds, draggedId, targetId) => {
    if (!draggedId || !targetId || draggedId === targetId) return;
    setNotesTimelineRowOrder((current) => {
      const visibleSet = new Set(visibleRowIds);
      const savedOrder = current.filter((id) => visibleSet.has(id));
      const merged = [...savedOrder, ...visibleRowIds.filter((id) => !savedOrder.includes(id))];
      const nextOrder = merged.filter((id) => id !== draggedId);
      const targetIndex = nextOrder.indexOf(targetId);
      nextOrder.splice(targetIndex >= 0 ? targetIndex : nextOrder.length, 0, draggedId);
      return [
        ...nextOrder,
        ...current.filter((id) => !visibleSet.has(id) && !nextOrder.includes(id)),
        ...NOTES_TIMELINE_DEFAULT_ROW_ORDER.filter((id) => !nextOrder.includes(id) && !current.includes(id)),
      ];
    });
  }, []);

  const reorderTimelineNote = useCallback((groupKey, visibleIds, draggedId, targetId) => {
    if (!groupKey || !draggedId || !targetId || draggedId === targetId) return;
    setNotesTimelineNoteOrder((current) => {
      const visibleSet = new Set(visibleIds);
      const savedOrder = (current[groupKey] || []).filter((id) => visibleSet.has(id));
      const merged = [...savedOrder, ...visibleIds.filter((id) => !savedOrder.includes(id))];
      const nextOrder = merged.filter((id) => id !== draggedId);
      const targetIndex = nextOrder.indexOf(targetId);
      nextOrder.splice(targetIndex >= 0 ? targetIndex : nextOrder.length, 0, draggedId);
      return { ...current, [groupKey]: nextOrder };
    });
  }, []);

  const monthDayCount = Math.max(1, diffDays(monthBounds.start, monthBounds.end) + 1);
  const selectedStartIndex = Math.max(0, Math.min(monthDayCount - 1, diffDays(monthBounds.start, clampedRangeStart)));
  const selectedEndIndex = Math.max(selectedStartIndex, Math.min(monthDayCount - 1, diffDays(monthBounds.start, normalizedRangeEnd)));
  const selectedSpanDays = selectedEndIndex - selectedStartIndex + 1;
  const notesScrollThumb = {
    left: (selectedStartIndex / monthDayCount) * 100,
    width: (selectedSpanDays / monthDayCount) * 100,
  };

  const changeNotesRangeStart = (value) => {
    const next = normalizeTimelineDate(value, monthBounds.start.slice(0, 4));
    if (!next) return;
    const clamped = next < monthBounds.start ? monthBounds.start : (next > monthBounds.end ? monthBounds.end : next);
    setRangeStart(clamped);
    if (normalizedRangeEnd < clamped) setRangeEnd(clamped);
  };

  const changeNotesRangeEnd = (value) => {
    const next = normalizeTimelineDate(value, monthBounds.end.slice(0, 4));
    if (!next) return;
    const clamped = next < monthBounds.start ? monthBounds.start : (next > monthBounds.end ? monthBounds.end : next);
    setRangeEnd(clamped < clampedRangeStart ? clampedRangeStart : clamped);
  };

  const shiftNotesRange = (direction) => {
    const nextMonth = shiftMonth(month, direction);
    const range = monthRangeForDate(`${nextMonth}-01`);
    setMonth(nextMonth);
    setRangeStart(range.start);
    setRangeEnd(range.end);
  };

  const jumpNotesToCurrentMonth = () => {
    const range = monthRangeForDate(new Date());
    setMonth(range.start.slice(0, 7));
    setRangeStart(range.start);
    setRangeEnd(range.end);
  };

  const updateNotesScrollThumb = useCallback(() => {}, []);

  const setNotesRangeFromPointer = useCallback((clientX, mode, dragState = null) => {
    const track = notesScrollTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const pointerIndex = Math.max(0, Math.min(monthDayCount - 1, Math.round(((clientX - rect.left) / Math.max(1, rect.width)) * monthDayCount)));
    if (mode === 'resize-left') {
      const nextStart = Math.min(pointerIndex, selectedEndIndex);
      setRangeStart(addDays(monthBounds.start, nextStart));
      return;
    }
    if (mode === 'resize-right') {
      const nextEnd = Math.max(pointerIndex, selectedStartIndex);
      setRangeEnd(addDays(monthBounds.start, nextEnd));
      return;
    }
    const startIndex = dragState?.startIndex ?? selectedStartIndex;
    const span = dragState?.span ?? selectedSpanDays;
    const grabOffsetDays = dragState?.grabOffsetDays ?? Math.floor(span / 2);
    const nextStart = Math.max(0, Math.min(monthDayCount - span, pointerIndex - grabOffsetDays));
    setRangeStart(addDays(monthBounds.start, nextStart));
    setRangeEnd(addDays(monthBounds.start, nextStart + span - 1));
  }, [monthBounds.start, monthDayCount, selectedEndIndex, selectedSpanDays, selectedStartIndex]);

  const startNotesScrollTrackDrag = (event) => {
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    event.currentTarget?.setPointerCapture?.(event.pointerId);
    const dragState = { span: selectedSpanDays, grabOffsetDays: Math.floor(selectedSpanDays / 2), startIndex: selectedStartIndex };
    setNotesRangeFromPointer(event.clientX, 'move', dragState);
    const onPointerMove = (moveEvent) => setNotesRangeFromPointer(moveEvent.clientX, 'move', dragState);
    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const startNotesScrollThumbDrag = (event) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget?.setPointerCapture?.(event.pointerId);
    const track = notesScrollTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const pointerIndex = Math.max(0, Math.min(monthDayCount - 1, Math.round(((event.clientX - rect.left) / Math.max(1, rect.width)) * monthDayCount)));
    const dragState = {
      span: selectedSpanDays,
      grabOffsetDays: Math.max(0, Math.min(selectedSpanDays - 1, pointerIndex - selectedStartIndex)),
      startIndex: selectedStartIndex,
    };
    const onPointerMove = (moveEvent) => {
      setNotesRangeFromPointer(moveEvent.clientX, 'move', dragState);
    };
    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const startNotesRangeHandleDrag = (event, mode) => {
    event.preventDefault();
    event.stopPropagation();
    const onPointerMove = (moveEvent) => {
      setNotesRangeFromPointer(moveEvent.clientX, mode);
    };
    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const loadNotes = useCallback((options = {}) => {
    const silent = Boolean(options.silent);
    if (!silent) {
      setLoading(true);
      setError('');
    }
    return api(`/api/notes?start=${encodeURIComponent(monthBounds.start)}&end=${encodeURIComponent(monthBounds.end)}&limit=500`, { cache: 'no-store' })
      .then((data) => {
        const nextNotes = data.notes || [];
        setNotes(nextNotes);
        setSelectedId((currentId) => (
          currentId && nextNotes.some((note) => {
            const key = noteDateKey(note);
            return note.id === currentId && key >= clampedRangeStart && key <= normalizedRangeEnd;
          })
            ? currentId
            : nextNotes.find((note) => {
                const key = noteDateKey(note);
                return key >= clampedRangeStart && key <= normalizedRangeEnd;
              })?.id || ''
        ));
      })
      .catch((err) => {
        if (!silent) setError(err.message);
      })
      .finally(() => {
        if (!silent) setLoading(false);
      });
  }, [clampedRangeStart, monthBounds.end, monthBounds.start, normalizedRangeEnd]);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_STATE_STORAGE_KEY, JSON.stringify({
      month,
      rangeStart: clampedRangeStart,
      rangeEnd: normalizedRangeEnd,
    }));
  }, [clampedRangeStart, month, normalizedRangeEnd]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(updateNotesScrollThumb);
    const updateNotesViewportWidth = () => {
      const board = notesTimelineBoardRef.current;
      if (board) setNotesViewportWidth(board.clientWidth || 980);
    };
    updateNotesViewportWidth();
    window.addEventListener('resize', updateNotesScrollThumb);
    window.addEventListener('resize', updateNotesViewportWidth);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', updateNotesScrollThumb);
      window.removeEventListener('resize', updateNotesViewportWidth);
    };
  }, [notes, clampedRangeStart, normalizedRangeEnd, updateNotesScrollThumb, notesViewportWidth]);

  useEffect(() => {
    const refreshMs = 5000;
    const timer = window.setInterval(() => {
      loadNotes({ silent: true });
    }, refreshMs);
    const refreshOnFocus = () => loadNotes({ silent: true });
    const refreshOnVisibility = () => {
      if (document.visibilityState === 'visible') refreshOnFocus();
    };
    window.addEventListener('focus', refreshOnFocus);
    document.addEventListener('visibilitychange', refreshOnVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshOnFocus);
      document.removeEventListener('visibilitychange', refreshOnVisibility);
    };
  }, [loadNotes]);

  useEffect(() => {
    if (!selectedId) {
      setSelectedNote(null);
      return;
    }
    api(`/api/notes/${encodeURIComponent(selectedId)}`, { cache: 'no-store' })
      .then(setSelectedNote)
      .catch(() => {
        setSelectedNote(notes.find((note) => note.id === selectedId) || null);
      });
  }, [selectedId, notes]);

  useEffect(() => {
    const note = searchTarget?.note;
    if (!note?.id) return;
    const key = noteDateKey(note) || todayLocalDate();
    const nextRange = monthRangeForDate(key);
    setNotes((current) => [note, ...current.filter((item) => item.id !== note.id)]);
    setSelectedNote(note);
    setSelectedId(note.id);
    setMonth(nextRange.start.slice(0, 7));
    setRangeStart(nextRange.start);
    setRangeEnd(nextRange.end);
  }, [searchTarget]);

  const addManualNote = (event) => {
    event.preventDefault();
    const rawText = draftText.trim();
    if (!rawText) return;
    apiPost('/api/notes', {
      source: 'manual',
      raw_text: rawText,
      note_date: todayLocalDate(),
    })
      .then((note) => {
        setDraftText('');
        const key = noteDateKey(note);
        if (key >= clampedRangeStart && key <= normalizedRangeEnd) {
          setNotes((current) => [note, ...current.filter((item) => item.id !== note.id)]);
          setSelectedId(note.id);
        } else {
          const nextRange = monthRangeForDate(key);
          setRangeStart(nextRange.start);
          setRangeEnd(nextRange.end);
        }
      })
      .catch((err) => setError(err.message));
  };

  const mergeNote = (nextNote) => {
    if (!nextNote?.id) return;
    setSelectedNote(nextNote);
    setNotes((current) => current.map((note) => (note.id === nextNote.id ? nextNote : note)));
    const key = noteDateKey(nextNote);
    if (key && (key < monthBounds.start || key > monthBounds.end)) {
      const nextRange = monthRangeForDate(key);
      setMonth(nextRange.start.slice(0, 7));
      setRangeStart(nextRange.start);
      setRangeEnd(nextRange.end);
    }
  };

  const patchSelectedNote = (patch) => {
    if (!selectedNote?.id) return Promise.resolve(null);
    setSavingNoteId(selectedNote.id);
    return fetch(`/api/notes/${encodeURIComponent(selectedNote.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || response.statusText);
        mergeNote(data);
        return data;
      })
      .catch((err) => {
        setError(err.message);
        throw err;
      })
      .finally(() => setSavingNoteId(''));
  };

  const processSelectedNote = () => {
    if (!selectedNote?.id) return;
    setProcessingNoteId(selectedNote.id);
    setError('');
    apiPost(`/api/notes/${encodeURIComponent(selectedNote.id)}/process`, {})
      .then((data) => {
        if (data.note) mergeNote(data.note);
      })
      .catch((err) => setError(err.message))
      .finally(() => setProcessingNoteId(''));
  };

  const archiveSelectedNote = () => {
    patchSelectedNote({ status: 'archived' }).catch(() => {});
  };

  const toggleTimelineNoteRaw = (noteId) => {
    if (!noteId) return;
    setExpandedTimelineNoteIds((current) => {
      const next = new Set(current);
      if (next.has(noteId)) {
        next.delete(noteId);
      } else {
        next.add(noteId);
      }
      return next;
    });
  };

  const deleteNote = (noteToDelete, options = {}) => {
    if (!noteToDelete?.id) return;
    if (options.confirm !== false) {
      const ok = window.confirm(`删除笔记「${noteTitle(noteToDelete)}」？`);
      if (!ok) return;
    }
    fetch(`/api/notes/${encodeURIComponent(noteToDelete.id)}`, { method: 'DELETE' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || response.statusText);
        setNotes((current) => current.filter((note) => note.id !== noteToDelete.id));
        setExpandedTimelineNoteIds((current) => {
          if (!current.has(noteToDelete.id)) return current;
          const next = new Set(current);
          next.delete(noteToDelete.id);
          return next;
        });
        setSelectedNote((current) => (current?.id === noteToDelete.id ? null : current));
        setSelectedId((current) => (current === noteToDelete.id ? '' : current));
      })
      .catch((err) => setError(err.message));
  };

  const deleteSelectedNote = () => {
    deleteNote(selectedNote);
  };

  const ai = selectedNote?.ai_output;
  const activeNoteSearchQuery = searchTarget?.query || '';
  const keyPoints = ai?.key_points || [];
  const detailedSummary = ai?.detailed_summary || '';
  const tags = ai?.tags || [];
  const entities = ai?.entities || [];
  const actions = ai?.action_items || [];
  const links = selectedNote?.links || [];

  return (
    <section className={`notesPage ${notesRankCollapsed ? 'notesPageRankCollapsed' : ''}`}>
      <aside className="notesRankRail">
        <div className="notesRankTabs" aria-label="笔记分类排行切换">
          <button
            type="button"
            className="notesRankCollapseButton"
            onClick={() => setNotesRankCollapsed((current) => !current)}
            title={notesRankCollapsed ? '展开分类排行' : '折叠分类排行'}
            aria-label={notesRankCollapsed ? '展开分类排行' : '折叠分类排行'}
          >
            {notesRankCollapsed ? '›' : '‹'}
          </button>
          {NOTE_RANK_MODES.map((mode) => (
            <button
              type="button"
              key={mode.id}
              className={notesRankMode === mode.id ? 'notesRankTabActive' : ''}
              onClick={() => {
                setNotesRankMode(mode.id);
                setActiveNoteRankFilter(null);
              }}
              title={mode.label}
              aria-label={mode.label}
            >
              {mode.short}
            </button>
          ))}
        </div>
        <div className="notesRankPanel">
          <div className="notesRankHead">
            <span>{NOTE_RANK_MODES.find((mode) => mode.id === notesRankMode)?.label || '分类'}排行</span>
            <b>{notesRankItems.length}</b>
          </div>
          {activeNoteRankFilter ? (
            <button type="button" className="notesRankFilter" onClick={() => setActiveNoteRankFilter(null)}>
              <span>{activeNoteRankFilter.label}</span>
              <small>清除筛选</small>
            </button>
          ) : null}
          <div className="notesRankList">
            {notesRankItems.length ? notesRankItems.map((item, index) => {
              const active = activeNoteRankFilter?.mode === notesRankMode && activeNoteRankFilter?.key === item.key;
              return (
                <button
                  type="button"
                  key={`${notesRankMode}:${item.key}`}
                  className={active ? 'notesRankItem notesRankItemActive' : 'notesRankItem'}
                  onClick={() => setActiveNoteRankFilter(active ? null : { mode: notesRankMode, key: item.key, label: item.label })}
                >
                  <em>{String(index + 1).padStart(2, '0')}</em>
                  <span>{item.label}</span>
                  <b>{item.count}</b>
                  {item.muted ? <small>{item.muted}</small> : null}
                </button>
              );
            }) : (
              <div className="notesRankEmpty">当前范围暂无分类</div>
            )}
          </div>
        </div>
      </aside>
      <div className="notesMain">
        <div className="notesToolbar">
          <button type="button" aria-label="上一段" onClick={() => shiftNotesRange(-1)}>‹</button>
          <b>{monthTitle(month)}</b>
          <div className="notesRangeEditor">
            <label>
              <span>开始</span>
              <input type="date" value={clampedRangeStart} min={monthBounds.start} max={normalizedRangeEnd} onInput={(event) => changeNotesRangeStart(event.target.value)} onChange={(event) => changeNotesRangeStart(event.target.value)} />
            </label>
            <label>
              <span>结束</span>
              <input type="date" value={normalizedRangeEnd} min={clampedRangeStart} max={monthBounds.end} onInput={(event) => changeNotesRangeEnd(event.target.value)} onChange={(event) => changeNotesRangeEnd(event.target.value)} />
            </label>
          </div>
          <button type="button" aria-label="下一段" onClick={() => shiftNotesRange(1)}>›</button>
          <button type="button" onClick={jumpNotesToCurrentMonth}>本月</button>
          <button type="button" onClick={() => loadNotes()}>{loading ? '刷新中' : '刷新'}</button>
          <span className="notesStatusSummary">
            本月 {noteStats.total} · 当前范围 {noteStats.rangeTotal} · 待整理 {noteStats.pending} · 已整理 {noteStats.done}
          </span>
        </div>
        {error ? <div className="notesError">{error}</div> : null}
        <form className="noteQuickCapture" onSubmit={addManualNote}>
          <textarea
            value={draftText}
            onChange={(event) => setDraftText(event.target.value)}
            placeholder="手动补记一条笔记..."
            aria-label="手动补记"
            rows={2}
          />
          <button type="submit">保存</button>
        </form>
        <div className="notesTimelineBoard" ref={notesTimelineBoardRef} onScroll={updateNotesScrollThumb}>
          <div className="notesTimelineHeader" style={{ gridTemplateColumns: notesTimelineLayoutTemplate }}>
            <div className="notesTimelineCorner">
              <span>分类</span>
              <b>{noteRows.length}</b>
            </div>
            <div className={`notesTimelineDays notesTimelineDays-${notesTimelineDateMode}`} style={{ gridTemplateColumns: notesTimelineGridTemplate, width: `${notesTimelineTrackWidth}px` }}>
              {days.map((day) => (
                <div className="notesTimelineDay" key={day.key} title={`${day.month}.${day.day} 周${day.weekday}`}>
                  <b>{notesTimelineDateMode === 'full' ? `${day.month}.${day.day}` : day.day}</b>
                  {notesTimelineDateMode === 'full' ? <span>周{day.weekday}</span> : null}
                </div>
              ))}
            </div>
          </div>
          <div className="notesTimelineRows">
            {noteRows.map((row) => (
              <section className="notesTimelineRow" key={row.id} style={{ gridTemplateColumns: notesTimelineLayoutTemplate }}>
                <div
                  className={`notesTimelineRowHead ${draggingTimelineRowId === row.id ? 'notesTimelineRowHeadDragging' : ''} ${timelineRowDropTargetId === row.id ? 'notesTimelineRowHeadDropTarget' : ''}`}
                  draggable
                  title="拖拽调整分类顺序"
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('application/x-ai-note-row-id', row.id);
                    setDraggingTimelineRowId(row.id);
                  }}
                  onDragOver={(event) => {
                    const draggedId = event.dataTransfer.getData('application/x-ai-note-row-id') || draggingTimelineRowId;
                    if (!draggedId || draggedId === row.id) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    setTimelineRowDropTargetId(row.id);
                  }}
                  onDragLeave={() => {
                    setTimelineRowDropTargetId((current) => (current === row.id ? '' : current));
                  }}
                  onDrop={(event) => {
                    const draggedId = event.dataTransfer.getData('application/x-ai-note-row-id') || draggingTimelineRowId;
                    if (draggedId && draggedId !== row.id) {
                      event.preventDefault();
                      event.stopPropagation();
                      reorderTimelineRow(noteRows.map((item) => item.id), draggedId, row.id);
                    }
                    setDraggingTimelineRowId('');
                    setTimelineRowDropTargetId('');
                  }}
                  onDragEnd={() => {
                    setDraggingTimelineRowId('');
                    setTimelineRowDropTargetId('');
                  }}
                >
                  <b>{row.label}</b>
                  <small>{row.muted}</small>
                  <em>{row.notes.length}</em>
                </div>
                <div
                  className="notesTimelineTrack"
                  style={{
                    gridTemplateColumns: notesTimelineGridTemplate,
                    width: `${notesTimelineTrackWidth}px`,
                    minHeight: `${row.rowHeight}px`,
                  }}
                >
                  {days.map((day) => <div className="notesTimelineCell" key={`${row.id}:${day.key}`} />)}
                  {days.flatMap((day, dayIndex) => {
                    const groupKey = `${row.id}:${day.key}`;
                    const groupNoteIds = (row.notesByDay[day.key] || []).map((note) => note.id);
                    return (row.notesByDay[day.key] || []).map((note, noteIndex) => (
                    (() => {
                      const priority = notePriorityLevel(note);
                      const priorityLabel = importanceLabel(priority);
                      const title = noteTitle(note);
                      const titleWidth = Array.from(title).reduce((width, char) => width + (/[\u4e00-\u9fff]/.test(char) ? 13 : 7), 32);
                      const baseWidth = Math.max(88, notesTimelineDayWidth - Math.min(16, Math.max(2, notesTimelineDayWidth * 0.16)));
                      const expandedWidth = Math.min(360, Math.max(baseWidth, titleWidth));
                      const rawExpanded = expandedTimelineNoteIds.has(note.id);
                      const noteHeight = rawExpanded ? timelineExpandedNoteHeight(note) : notesTimelineCollapsedNoteHeight;
                      const cardWidth = rawExpanded ? Math.max(notesTimelineExpandedCardWidth, expandedWidth) : expandedWidth;
                      const noteTop = row.noteTops[note.id] ?? row.dayOffsets[day.key] ?? 0;
                      const dragActive = draggingTimelineNote?.id === note.id;
                      const dragTarget = timelineNoteDropTarget?.id === note.id && timelineNoteDropTarget?.groupKey === groupKey;
                      const toggleRaw = (event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        setSelectedId(note.id);
                        toggleTimelineNoteRaw(note.id);
                      };
                      return (
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={rawExpanded}
                      draggable
                      className={`notesTimelineNote ${rawExpanded ? 'notesTimelineNoteExpanded' : ''} ${selectedId === note.id ? 'notesTimelineNoteSelected' : ''} ${dragActive ? 'notesTimelineNoteDragging' : ''} ${dragTarget ? 'notesTimelineNoteDropTarget' : ''} notesTimelineNote-${note.ai_status || 'pending'} priority-${priority}`}
                      key={note.id}
                      style={{
                        left: `${dayIndex * notesTimelineDayWidth + Math.min(8, Math.max(1, notesTimelineDayWidth * 0.08))}px`,
                        top: `${10 + noteTop}px`,
                        width: `${cardWidth}px`,
                        height: `${noteHeight}px`,
                        zIndex: rawExpanded ? 80 + dayIndex : 2 + dayIndex,
                      }}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('application/x-ai-note-id', note.id);
                        event.dataTransfer.setData('application/x-ai-note-group', groupKey);
                        setDraggingTimelineNote({ id: note.id, groupKey });
                      }}
                      onDragOver={(event) => {
                        const draggedGroup = event.dataTransfer.getData('application/x-ai-note-group') || draggingTimelineNote?.groupKey;
                        const draggedId = event.dataTransfer.getData('application/x-ai-note-id') || draggingTimelineNote?.id;
                        if (draggedGroup !== groupKey || !draggedId || draggedId === note.id) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        setTimelineNoteDropTarget({ id: note.id, groupKey });
                      }}
                      onDragLeave={() => {
                        setTimelineNoteDropTarget((current) => (current?.id === note.id ? null : current));
                      }}
                      onDrop={(event) => {
                        const draggedId = event.dataTransfer.getData('application/x-ai-note-id') || draggingTimelineNote?.id;
                        const draggedGroup = event.dataTransfer.getData('application/x-ai-note-group') || draggingTimelineNote?.groupKey;
                        if (draggedGroup === groupKey && draggedId && draggedId !== note.id) {
                          event.preventDefault();
                          event.stopPropagation();
                          reorderTimelineNote(groupKey, groupNoteIds, draggedId, note.id);
                        }
                        setDraggingTimelineNote(null);
                        setTimelineNoteDropTarget(null);
                      }}
                      onDragEnd={() => {
                        setDraggingTimelineNote(null);
                        setTimelineNoteDropTarget(null);
                      }}
                      onClick={() => setSelectedId(note.id)}
                      onDoubleClick={toggleRaw}
                      onKeyDown={(event) => {
                        if (event.key === 'Backspace' || event.key === 'Delete') {
                          event.preventDefault();
                          event.stopPropagation();
                          deleteNote(note, { confirm: false });
                          return;
                        }
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelectedId(note.id);
                        }
                      }}
                      title={`${priorityLabel} · ${noteStatusLabel(note)} · ${formatNoteRecordTime(note)} · 双击展开原文`}
                    >
                      <div className="notesTimelineNoteHead">
                        <b className="notesTimelineNoteTitle" onClick={toggleRaw}>{title}</b>
                      </div>
                      <span className="notesTimelineNoteMeta">
                        <span className="notesTimelineNoteExpandGlyph" onClick={toggleRaw} title={rawExpanded ? '收起原文' : '展开原文'}>
                          {rawExpanded ? '-' : '+'}
                        </span>
                        <time dateTime={note.received_at || ''}>{formatNoteRecordTime(note, { date: false, seconds: false })}</time>
                      </span>
                      {rawExpanded ? <p className="notesTimelineNoteRaw">{noteRawText(note)}</p> : null}
                    </div>
                      );
                    })()
                  ));
                  })}
                  {days.map((day, dayIndex) => (row.notesByDay[day.key] || []).length ? (
                    <div
                      className="notesTimelineDayFooter"
                      key={`${row.id}:${day.key}:footer`}
                      style={{
                        left: `${dayIndex * notesTimelineDayWidth + Math.min(8, Math.max(1, notesTimelineDayWidth * 0.08))}px`,
                        top: `${10 + (row.dayFooters[day.key] || 0)}px`,
                        width: `${Math.max(74, Math.min(116, notesTimelineDayWidth - 12))}px`,
                      }}
                      title={`${day.month}.${day.day} 周${day.weekday}`}
                    >
                      {day.month}.{day.day}
                    </div>
                  ) : null)}
                </div>
              </section>
            ))}
            {notesInRange.length ? null : (
              <div className="notesTimelineEmptyOverlay" style={{ left: `${notesTimelineSidebarWidth}px`, width: `${notesTimelineTrackWidth}px` }}>
                当前范围还没有笔记
              </div>
            )}
          </div>
        </div>
        <div className="notesTimelineScrollControl">
          <div className="notesTimelineScrollSpacer" />
          <div className="timelineScrollTrack" ref={notesScrollTrackRef} onPointerDown={startNotesScrollTrackDrag}>
            <div
              className="timelineScrollThumb"
              style={{ left: `${notesScrollThumb.left}%`, width: `${notesScrollThumb.width}%` }}
              onPointerDown={startNotesScrollThumbDrag}
            >
              <button
                type="button"
                className="timelineScrollHandle timelineScrollHandleLeft"
                aria-label="调整笔记开始时间"
                onPointerDown={(event) => startNotesRangeHandleDrag(event, 'resize-left')}
              />
              <button
                type="button"
                className="timelineScrollHandle timelineScrollHandleRight"
                aria-label="调整笔记结束时间"
                onPointerDown={(event) => startNotesRangeHandleDrag(event, 'resize-right')}
              />
            </div>
          </div>
        </div>
      </div>
      <aside className="noteDetailRail">
        <div className="detailPanelTitle">笔记详情</div>
        {selectedNote ? (
          <>
            <div className="noteDetailHeader">
              <span>{selectedNote.source}</span>
              <input
                className="noteTitleInput"
                value={noteTitle(selectedNote)}
                onChange={(event) => setSelectedNote((current) => ({ ...current, title: event.target.value }))}
                onBlur={(event) => patchSelectedNote({ title: event.target.value.trim() }).catch(() => {})}
                aria-label="笔记主题"
              />
              <small>{selectedNote.note_date} · {selectedNote.ai_status}</small>
              <time dateTime={selectedNote.received_at || ''}>
                记录时间：{formatNoteRecordTime(selectedNote)}
              </time>
            </div>
            <div className="noteDetailActions">
              <button type="button" onClick={processSelectedNote} disabled={Boolean(processingNoteId)}>
                {processingNoteId === selectedNote.id ? '整理中' : selectedNote.ai_status === 'done' ? '重新整理' : '整理'}
              </button>
              <button type="button" onClick={archiveSelectedNote} disabled={savingNoteId === selectedNote.id}>归档</button>
              <button type="button" onClick={deleteSelectedNote}>删除</button>
            </div>
            <div className="noteEditGrid">
              <label>
                <span>日期</span>
                <input
                  type="date"
                  value={selectedNote.note_date || ''}
                  onChange={(event) => setSelectedNote((current) => ({ ...current, note_date: event.target.value }))}
                  onBlur={(event) => patchSelectedNote({ note_date: event.target.value }).catch(() => {})}
                />
              </label>
              <label>
                <span>状态</span>
                <select
                  value={selectedNote.status || 'raw_imported'}
                  onChange={(event) => patchSelectedNote({ status: event.target.value }).catch(() => {})}
                >
                  <option value="raw_imported">新入库</option>
                  <option value="processed">已处理</option>
                  <option value="useful">有用</option>
                  <option value="later">稍后</option>
                  <option value="archived">归档</option>
                  <option value="ignored">忽略</option>
                </select>
              </label>
              <label>
                <span>分级</span>
                <select
                  className={`notePrioritySelect priority-${notePriorityLevel(selectedNote)}`}
                  value={notePriorityLevel(selectedNote)}
                  onChange={(event) => patchSelectedNote({ priority: importanceLabel(event.target.value) }).catch(() => {})}
                >
                  {IMPORTANCE_LEVELS.map((level) => (
                    <option key={level.id} value={level.id}>{level.label}</option>
                  ))}
                </select>
              </label>
              <label className="noteEditGridWide">
                <span>详细记录时间</span>
                <input value={formatNoteRecordTime(selectedNote)} readOnly />
              </label>
            </div>
            {ai ? (
              <details className="noteDetailSection noteAiPanel" open>
                <summary className="noteAiPanelHead">
                  <span>DeepSeek 整理</span>
                  <span>{ai.importance_level || importanceLabel(notePriorityLevel(selectedNote))}{ai.confidence ? ` · ${ai.confidence}` : ''}</span>
                </summary>
                <div className="noteAiSummaryBlock">
                  <small>摘要</small>
                  {ai.short_title ? <b className="noteAiSummaryTitle"><HighlightText text={ai.short_title} query={activeNoteSearchQuery} /></b> : null}
                  {ai.summary ? <p><HighlightText text={ai.summary} query={activeNoteSearchQuery} /></p> : <p><HighlightText text={selectedNote.summary || '暂无摘要'} query={activeNoteSearchQuery} /></p>}
                </div>
                {keyPoints.length ? (
                  <div className="noteAiSubBlock">
                    <small>关键要点</small>
                    <ul className="noteInsightList">
                      {keyPoints.map((point, index) => <li key={`${point}:${index}`}><HighlightText text={point} query={activeNoteSearchQuery} /></li>)}
                    </ul>
                  </div>
                ) : null}
                {detailedSummary ? (
                  <div className="noteAiSubBlock noteAiDetailBlock">
                    <small>详细整理</small>
                    <p><HighlightText text={detailedSummary} query={activeNoteSearchQuery} /></p>
                  </div>
                ) : null}
              </details>
            ) : null}
            {!ai && selectedNote.summary ? (
              <section className="noteDetailSection">
                <h3>摘要</h3>
                <p><HighlightText text={selectedNote.summary} query={activeNoteSearchQuery} /></p>
              </section>
            ) : null}
            {tags.length ? (
              <section className="noteDetailSection">
                <h3>标签</h3>
                <div className="notePills">{tags.map((tag) => <span key={tag}><HighlightText text={tag} query={activeNoteSearchQuery} /></span>)}</div>
              </section>
            ) : null}
            {entities.length ? (
              <section className="noteDetailSection">
                <h3>实体</h3>
                <div className="noteEntityList">
                  {entities.map((entity, index) => (
                    <span key={`${entity.name || entity}:${index}`}><HighlightText text={entity.name || entity} query={activeNoteSearchQuery} /><small><HighlightText text={entity.type || ''} query={activeNoteSearchQuery} /></small></span>
                  ))}
                </div>
              </section>
            ) : null}
            {actions.length ? (
              <section className="noteDetailSection">
                <h3>待验证</h3>
                {actions.map((item) => <p key={item}><HighlightText text={item} query={activeNoteSearchQuery} /></p>)}
              </section>
            ) : null}
            {links.length ? (
              <section className="noteDetailSection">
                <h3>关联图谱</h3>
                {links.map((link) => <p key={link.id}>{link.node_label || link.node_id}<small>{link.node_type}</small></p>)}
              </section>
            ) : null}
            <details className="noteDetailSection noteRawDetails">
              <summary>原文</summary>
              <textarea
                className="noteRawEditor"
                value={selectedNote.raw_text || ''}
                onChange={(event) => setSelectedNote((current) => ({ ...current, raw_text: event.target.value }))}
                onBlur={(event) => patchSelectedNote({ raw_text: event.target.value, ai_status: 'pending' }).catch(() => {})}
                rows={7}
              />
            </details>
          </>
        ) : (
          <div className="detailEmpty">选择一条笔记</div>
        )}
      </aside>
    </section>
  );
}

function investmentNewsTitle(note) {
  const metadata = note?.metadata || {};
  const rawTitle = String(metadata.industry_name || note?.title || note?.ai_output?.short_title || 'Investment News').trim();
  return rawTitle.replace(/\s*·\s*\d{4}-\d{2}-\d{2}\s*$/, '').trim() || 'Investment News';
}

function investmentNewsGeneratedAt(note) {
  return String(note?.metadata?.generated_at || note?.received_at || note?.note_date || '').trim();
}

function investmentNewsPoints(note) {
  const raw = String(note?.raw_text || note?.normalized_text || note?.summary || '');
  const points = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^[-•]\s+/.test(line))
    .map((line) => line.replace(/^[-•]\s+/, '').trim())
    .filter(Boolean);
  if (points.length) return points;
  const keyPoints = note?.ai_output?.key_points;
  if (Array.isArray(keyPoints) && keyPoints.length) {
    return keyPoints.map((point) => String(point || '').trim()).filter(Boolean);
  }
  return String(note?.summary || '').split(/[；;。]\s*/).map((line) => line.trim()).filter(Boolean);
}

function investmentNewsBody(note) {
  const points = investmentNewsPoints(note);
  if (points.length) return points.map((point) => `- ${point}`).join('\n');
  return String(note?.summary || note?.raw_text || '').trim();
}

function investmentNewsPointItems(note) {
  return investmentNewsPoints(note).map((point) => {
    const text = String(point || '').trim();
    const match = text.match(/\s+·\s+((?:\d{2}-\d{2}\s+\d{2}:\d{2})|时间未知)\s*$/);
    if (!match) return { time: '', text };
    return {
      time: match[1],
      text: text.slice(0, match.index).trim(),
    };
  }).filter((item) => item.text);
}

function investmentNewsPointSortValue(day, time) {
  const dayText = String(day || '');
  const timeText = String(time || '');
  const match = `${dayText} ${timeText}`.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})$/);
  if (!match) return 0;
  return Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
  );
}

function investmentNewsPointDayGroups(note) {
  const fallbackYear = String(note?.note_date || '').slice(0, 4) || String(new Date().getFullYear());
  const groups = new Map();
  investmentNewsPointItems(note).forEach((item) => {
    const match = item.time.match(/^(\d{2})-(\d{2})\s+(\d{2}:\d{2})$/);
    const day = match ? `${fallbackYear}-${match[1]}-${match[2]}` : '时间未知';
    if (!groups.has(day)) groups.set(day, []);
    const point = { ...item, sourceTime: item.time, time: match ? match[3] : item.time };
    groups.get(day).push({
      ...point,
      sortValue: investmentNewsPointSortValue(day, point.time),
    });
  });
  return Array.from(groups.entries())
    .map(([day, points]) => ({
      day,
      points: [...points].sort((a, b) => (b.sortValue || 0) - (a.sortValue || 0)),
      sortValue: Math.max(...points.map((point) => point.sortValue || 0), 0),
    }))
    .sort((a, b) => (b.sortValue || 0) - (a.sortValue || 0));
}

function normalizeNewsText(text) {
  return String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function investmentNewsImportanceScore(point, card) {
  const text = String(point?.text || '');
  const normalized = normalizeNewsText(text);
  let score = 0;
  if (text.length >= 24) score += 1;
  if (text.length >= 42) score += 1;
  if (point?.sourceItem?.url) score += 1;
  if (/发布|推出|开源|量产|扩建|投产|收购|并购|合作|订单|中标|融资|IPO|上市|裁员|迁至|禁令|制裁|诉讼|法院|监管|政策|新规|降息|加息|通胀|利润|营收|财报|业绩|预期|目标价|投资|破产|重组|更名|突破|刷新|创纪录/.test(text)) score += 3;
  if (/AI|GPU|HBM|芯片|半导体|大模型|模型|机器人|数据中心|服务器|存储|电池|光模块|电网|算力|英伟达|台积电|三星|美光|微软|OpenAI|Anthropic|DeepSeek|华为/.test(text)) score += 2;
  if (/需求|产能|供应链|价格|成本|资本|市场|产业|布局|增长|下滑|瓶颈|风险|影响/.test(text)) score += 1;
  if (/盘中|涨幅达|跌幅达|打开涨停|午评|ETF午盘|快讯|简讯|小盘股|异动|热门中概股|收评|早评|提示/.test(text)) score -= 4;
  if (/股价|上涨|下跌|涨超|跌超|暴涨|暴跌/.test(text) && !/利润|营收|业绩|订单|收购|裁员|政策|禁令|诉讼|产能/.test(text)) score -= 2;
  if (normalized.length < 16) score -= 2;
  if (card?.key === 'macro' && /盘中|涨停|跌停|ETF|个股/.test(text)) score -= 2;
  return score;
}

function compactInvestmentNewsPoints(points, card) {
  if (points.length <= 1) return points;
  const keepCount = Math.max(1, Math.ceil(points.length / 2));
  const selected = new Set(points
    .map((point, index) => ({
      point,
      index,
      score: investmentNewsImportanceScore(point, card),
    }))
    .sort((a, b) => (
      b.score - a.score
      || (b.point.sortValue || 0) - (a.point.sortValue || 0)
      || a.index - b.index
    ))
    .slice(0, keepCount)
    .map((item) => item.point.key));
  return points.filter((point) => selected.has(point.key));
}

function matchInvestmentSourceItem(note, point) {
  const items = Array.isArray(note?.metadata?.source_items) ? note.metadata.source_items : [];
  if (!items.length) return null;
  const pointText = normalizeNewsText(point?.text);
  const sameTime = items.filter((item) => !point?.sourceTime || item.time === point.sourceTime);
  const candidates = sameTime.length ? sameTime : items;
  const matched = candidates.find((item) => {
    const zh = normalizeNewsText(item.zh || item.title);
    if (!zh || !pointText) return false;
    return pointText.includes(zh.slice(0, 12)) || zh.includes(pointText.slice(0, 12));
  });
  return matched || candidates[0] || null;
}

function isInvestmentNewsNote(note) {
  return INVESTMENT_NEWS_SOURCES.includes(note?.source)
    || String(note?.raw_text || '').startsWith('Investment News 今日要点');
}

function investmentNewsRank(note) {
  const key = String(note?.metadata?.industry_key || '').trim();
  const index = INVESTMENT_NEWS_ORDER.indexOf(key);
  return index === -1 ? INVESTMENT_NEWS_ORDER.length : index;
}

function investmentNewsSourceRank(note) {
  return note?.source === INVESTMENT_NEWS_SOURCE ? 0 : 1;
}

function investmentNewsIdentity(note) {
  const key = String(note?.metadata?.industry_key || investmentNewsTitle(note)).trim();
  return `${note?.note_date || ''}:${key}`;
}

function investmentNewsCardKey(note) {
  return String(note?.metadata?.industry_key || investmentNewsTitle(note)).trim();
}

function investmentNewsCardDayGroups(card) {
  const groups = new Map();
  (card.notes || []).forEach((note) => {
    investmentNewsPointDayGroups(note).forEach((group) => {
      if (!groups.has(group.day)) groups.set(group.day, []);
      group.points.forEach((point, index) => {
        const sourceItem = matchInvestmentSourceItem(note, point);
        groups.get(group.day).push({
          key: `${card.key}:${note.id}:${group.day}:${index}`,
          note,
          title: card.title,
          sourceItem,
          day: group.day,
          time: point.time,
          text: point.text,
          sortValue: point.sortValue || investmentNewsPointSortValue(group.day, point.time),
        });
      });
    });
  });
  return Array.from(groups.entries())
    .map(([day, points]) => {
      const byPoint = new Map();
      points
        .sort((a, b) => (
          (b.sortValue || 0) - (a.sortValue || 0)
          || String(b.note?.received_at || '').localeCompare(String(a.note?.received_at || ''))
        ))
        .forEach((point) => {
          const key = `${point.time}:${normalizeNewsText(point.text)}`;
          if (!byPoint.has(key)) byPoint.set(key, point);
        });
      const dedupedPoints = Array.from(byPoint.values());
      const compactedPoints = compactInvestmentNewsPoints(dedupedPoints, card);
      return {
        day,
        points: compactedPoints,
        originalCount: dedupedPoints.length,
        sortValue: Math.max(...compactedPoints.map((point) => point.sortValue || 0), 0),
      };
    })
    .filter((group) => group.points.length)
    .sort((a, b) => (b.sortValue || 0) - (a.sortValue || 0));
}

function frontierItemFromInvestmentNews(note) {
  const title = investmentNewsTitle(note);
  return {
    id: storedItemId('frontier-news'),
    sourceNoteId: note.id,
    title,
    source: 'Investment News',
    priority: note.priority || 'P3',
    status: '跟踪中',
    body: investmentNewsBody(note),
    createdAt: new Date().toISOString(),
  };
}

const FRONTIER_STATUSES = ['待验证', '跟踪中', '已吸收'];
const FRONTIER_PRIORITIES = ['P0', 'P1', 'P2', 'P3'];

function FrontierInfoPage({ graph }) {
  const frontierPageRef = useRef(null);
  const [frontierPanelWidth, setFrontierPanelWidth] = useState(readFrontierPanelWidth);
  const [collapsedFrontierCards, setCollapsedFrontierCards] = useState(readFrontierCardCollapseState);
  const [collapsedNewsDays, setCollapsedNewsDays] = useState(readFrontierNewsDayCollapseState);
  const [selectedInvestmentNewsKey, setSelectedInvestmentNewsKey] = useState('');
  const [investmentItemAnalysis, setInvestmentItemAnalysis] = useState({});
  const [investmentItemAnalysisLoading, setInvestmentItemAnalysisLoading] = useState(false);
  const [investmentItemAnalysisError, setInvestmentItemAnalysisError] = useState('');
  const [items, setItems] = useState(() => readStoredList(FRONTIER_STORAGE_KEY));
  const [investmentNotes, setInvestmentNotes] = useState([]);
  const [investmentNewsLoading, setInvestmentNewsLoading] = useState(false);
  const [investmentNewsSyncing, setInvestmentNewsSyncing] = useState(false);
  const [investmentNewsResending, setInvestmentNewsResending] = useState(false);
  const [investmentPushStatus, setInvestmentPushStatus] = useState(null);
  const [investmentNewsError, setInvestmentNewsError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [draft, setDraft] = useState({
    title: '',
    source: '',
    priority: 'P2',
    status: '跟踪中',
    body: '',
  });
  const startFrontierResize = useCallback((event) => {
    event.preventDefault();
    const board = frontierPageRef.current;
    const left = board?.getBoundingClientRect().left ?? 0;
    const move = (moveEvent) => {
      const nextWidth = clampFrontierPanelWidth(moveEvent.clientX - left);
      setFrontierPanelWidth(nextWidth);
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      const current = frontierPageRef.current?.getBoundingClientRect().width || frontierPanelWidth;
      window.localStorage.setItem(FRONTIER_PANEL_WIDTH_STORAGE_KEY, String(clampFrontierPanelWidth(current)));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop, { once: true });
  }, [frontierPanelWidth]);
  const graphSignals = useMemo(() => collectFrontierSignals(graph), [graph]);
  const filteredItems = useMemo(() => (
    statusFilter === 'all' ? items : items.filter((item) => item.status === statusFilter)
  ), [items, statusFilter]);
  const investmentNewsCards = useMemo(() => (
    Array.from(Array.from(investmentNotes
      .filter(isInvestmentNewsNote)
      .sort((a, b) => (
        String(b.note_date || '').localeCompare(String(a.note_date || ''))
        || investmentNewsRank(a) - investmentNewsRank(b)
        || investmentNewsSourceRank(a) - investmentNewsSourceRank(b)
        || String(b.received_at || '').localeCompare(String(a.received_at || ''))
      ))
      .reduce((map, note) => {
        const key = investmentNewsIdentity(note);
        if (!map.has(key)) map.set(key, note);
        return map;
      }, new Map()).values())
      .reduce((map, note) => {
        const key = investmentNewsCardKey(note);
        const current = map.get(key) || {
          id: `investment-news-card:${key}`,
          key,
          title: investmentNewsTitle(note),
          rank: investmentNewsRank(note),
          notes: [],
        };
        current.notes.push(note);
        map.set(key, current);
        return map;
      }, new Map()).values())
      .map((card) => ({
        ...card,
        notes: [...card.notes].sort((a, b) => (
          String(b.note_date || '').localeCompare(String(a.note_date || ''))
          || investmentNewsSourceRank(a) - investmentNewsSourceRank(b)
          || String(b.received_at || '').localeCompare(String(a.received_at || ''))
        )),
      }))
      .sort((a, b) => (
        a.rank - b.rank
        || String(a.title).localeCompare(String(b.title), 'zh-Hans-CN')
      ))
      .slice(0, 12)
  ), [investmentNotes]);
  const investmentNewsSelections = useMemo(() => (
    investmentNewsCards.flatMap((card) => investmentNewsCardDayGroups(card).flatMap((group) => group.points))
  ), [investmentNewsCards]);
  const selectedInvestmentNews = useMemo(() => (
    investmentNewsSelections.find((item) => item.key === selectedInvestmentNewsKey)
      || investmentNewsSelections[0]
      || null
  ), [investmentNewsSelections, selectedInvestmentNewsKey]);
  const investmentPushFailedItems = useMemo(() => (
    Array.isArray(investmentPushStatus?.items)
      ? investmentPushStatus.items.filter((item) => item.status !== 'sent')
      : []
  ), [investmentPushStatus]);
  const investmentPushHasProblem = Boolean(
    investmentPushFailedItems.length
      || investmentPushStatus?.failed_count
      || investmentPushStatus?.pending_count
      || investmentPushStatus?.last_send_status?.error
  );
  const investmentPushProblemText = investmentPushFailedItems
    .map((item) => item.industry_name || item.industry_key || item.key)
    .filter(Boolean)
    .slice(0, 3)
    .join('、');
  const importedInvestmentIds = useMemo(() => new Set(items.map((item) => item.sourceNoteId).filter(Boolean)), [items]);

  const loadInvestmentNews = useCallback(() => {
    setInvestmentNewsLoading(true);
    setInvestmentNewsError('');
    Promise.all([
      api(`/api/notes?source=${encodeURIComponent(INVESTMENT_NEWS_SOURCES.join(','))}&limit=80`, { cache: 'no-store' }),
      api('/api/investment-news/push-status', { cache: 'no-store' }).catch(() => null),
    ])
      .then(([payload, pushPayload]) => {
        setInvestmentNotes(Array.isArray(payload.notes) ? payload.notes : []);
        if (pushPayload?.ok) setInvestmentPushStatus(pushPayload.status);
      })
      .catch((err) => setInvestmentNewsError(err.message || 'Investment News 加载失败'))
      .finally(() => setInvestmentNewsLoading(false));
  }, []);

  const syncInvestmentNews = useCallback(() => {
    setInvestmentNewsSyncing(true);
    setInvestmentNewsError('');
    apiPost('/api/investment-news/sync', { send_wechat: false })
      .then(loadInvestmentNews)
      .catch((err) => setInvestmentNewsError(err.message || 'Investment News 同步失败'))
      .finally(() => setInvestmentNewsSyncing(false));
  }, [loadInvestmentNews]);

  const resendInvestmentNews = useCallback(() => {
    setInvestmentNewsResending(true);
    setInvestmentNewsError('');
    apiPost('/api/investment-news/resend', { force: true })
      .then(loadInvestmentNews)
      .catch((err) => setInvestmentNewsError(err.message || '微信补发失败'))
      .finally(() => setInvestmentNewsResending(false));
  }, [loadInvestmentNews]);

  useEffect(() => {
    saveStoredList(FRONTIER_STORAGE_KEY, items);
  }, [items]);

  useEffect(() => {
    loadInvestmentNews();
  }, [loadInvestmentNews]);

  useEffect(() => {
    if (!investmentNewsSelections.length) {
      if (selectedInvestmentNewsKey) setSelectedInvestmentNewsKey('');
      return;
    }
    if (!investmentNewsSelections.some((item) => item.key === selectedInvestmentNewsKey)) {
      setSelectedInvestmentNewsKey(investmentNewsSelections[0].key);
    }
  }, [investmentNewsSelections, selectedInvestmentNewsKey]);

  useEffect(() => {
    if (!selectedInvestmentNews?.key) {
      setInvestmentItemAnalysisLoading(false);
      setInvestmentItemAnalysisError('');
      return;
    }
    if (investmentItemAnalysis[selectedInvestmentNews.key]) {
      setInvestmentItemAnalysisLoading(false);
      setInvestmentItemAnalysisError('');
      return;
    }
    let cancelled = false;
    setInvestmentItemAnalysisLoading(true);
    setInvestmentItemAnalysisError('');
    apiPost('/api/investment-news/analyze-item', {
      title: selectedInvestmentNews.title,
      day: selectedInvestmentNews.day,
      time: selectedInvestmentNews.time,
      text: selectedInvestmentNews.text,
      source: selectedInvestmentNews.sourceItem?.source || '',
      url: selectedInvestmentNews.sourceItem?.url || '',
      source_title: selectedInvestmentNews.sourceItem?.zh || selectedInvestmentNews.sourceItem?.title || '',
      source_summary: selectedInvestmentNews.sourceItem?.summary || '',
    })
      .then((payload) => {
        if (cancelled) return;
        setInvestmentItemAnalysis((current) => ({
          ...current,
          [selectedInvestmentNews.key]: payload || {},
        }));
      })
      .catch((err) => {
        if (!cancelled) setInvestmentItemAnalysisError(err.message || 'DeepSeek 单条分析失败');
      })
      .finally(() => {
        if (!cancelled) setInvestmentItemAnalysisLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [investmentItemAnalysis, selectedInvestmentNews]);

  const updateDraft = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }));
  };

  const addFrontierItem = (event) => {
    event.preventDefault();
    const title = draft.title.trim();
    const body = draft.body.trim();
    if (!title && !body) return;
    setItems((current) => [
      {
        id: storedItemId('frontier'),
        title: title || '未命名信息',
        source: draft.source.trim(),
        priority: draft.priority,
        status: draft.status,
        body,
        createdAt: new Date().toISOString(),
      },
      ...current,
    ]);
    setDraft({ title: '', source: '', priority: 'P2', status: '跟踪中', body: '' });
  };

  const setItemStatus = (id, status) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, status } : item)));
  };

  const deleteItem = (id) => {
    setItems((current) => current.filter((item) => item.id !== id));
  };

  const addInvestmentNewsToPool = (note) => {
    setItems((current) => {
      if (current.some((item) => item.sourceNoteId === note.id)) return current;
      return [frontierItemFromInvestmentNews(note), ...current];
    });
  };

  const toggleInvestmentNewsDay = (day) => {
    setCollapsedNewsDays((current) => {
      const next = { ...current, [day]: !current[day] };
      window.localStorage.setItem(FRONTIER_NEWS_DAY_COLLAPSE_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const toggleFrontierCardCollapsed = (cardKey) => {
    setCollapsedFrontierCards((current) => {
      const next = { ...current, [cardKey]: !current[cardKey] };
      window.localStorage.setItem(FRONTIER_CARD_COLLAPSED_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const selectedAnalysisPayload = selectedInvestmentNews?.key ? investmentItemAnalysis[selectedInvestmentNews.key] : null;
  const selectedAnalysis = selectedAnalysisPayload?.analysis || null;
  const selectedArticle = selectedAnalysisPayload?.item || null;

  return (
    <section className="simplePage">
      <div className="frontierWorkspace">
        <div
          className="simpleBoard frontierPageBoard"
          ref={frontierPageRef}
          style={{ width: `${frontierPanelWidth}px` }}
        >
          <section className="simpleListPanel frontierInvestmentPanel">
            <div className="panelHead frontierInvestmentHead">
              <div>
                <b>Investment News 今日要点</b>
                <small>资讯雷达同步 · 公开 RSS + DeepSeek 提炼</small>
              </div>
              <div className="frontierInvestmentActions">
                <button type="button" className="frontierRefreshButton" onClick={syncInvestmentNews} disabled={investmentNewsSyncing}>
                  {investmentNewsSyncing ? '同步中' : '同步'}
                </button>
                <button type="button" className="frontierRefreshButton" onClick={loadInvestmentNews} disabled={investmentNewsLoading}>
                  {investmentNewsLoading ? '刷新中' : '刷新'}
                </button>
              </div>
            </div>
            <div className={`frontierPushStatus ${investmentPushHasProblem ? 'frontierPushStatusFail' : investmentPushStatus?.last_send_status?.ok ? 'frontierPushStatusOk' : investmentPushStatus?.last_send_status?.requires_login ? 'frontierPushStatusLogin' : ''}`}>
              <span>
                {investmentPushHasProblem
                  ? `微信推送未完成${investmentPushProblemText ? ` · ${investmentPushProblemText}` : ''}`
                  : investmentPushStatus?.last_send_status?.ok
                  ? `微信推送正常 · ${investmentPushStatus.last_send_status.at || ''}`
                  : investmentPushStatus?.last_send_status?.requires_login
                    ? '微信推送需要重新登录'
                    : investmentPushStatus?.last_send_status?.error
                      ? '微信推送失败'
                      : '微信推送状态待检测'}
              </span>
              <small>
                待发 {investmentPushStatus?.pending_count || 0} · 失败 {investmentPushStatus?.failed_count || 0}
                {investmentPushStatus?.send_cooldown_until ? ` · 暂停到 ${investmentPushStatus.send_cooldown_until}` : ''}
              </small>
              <button type="button" onClick={resendInvestmentNews} disabled={investmentNewsResending}>
                {investmentNewsResending ? '补发中' : '补发微信'}
              </button>
            </div>
            {investmentNewsError ? (
              <div className="emptyState">{investmentNewsError}</div>
            ) : investmentNewsLoading && !investmentNewsCards.length ? (
              <div className="emptyState">正在读取 Investment News</div>
            ) : investmentNewsCards.length ? (
              <div className="frontierNewsFeed">
                {investmentNewsCards.map((card) => {
                  const title = card.title;
                  const pointGroups = investmentNewsCardDayGroups(card);
                  const cardKey = card.key;
                  const cardCollapsed = Boolean(collapsedFrontierCards[cardKey]);
                  return (
                    <article className={`frontierNewsCard ${cardCollapsed ? 'frontierNewsCardCollapsed' : ''}`} key={card.id}>
                      {cardCollapsed ? (
                        <>
                          <button
                            type="button"
                            className="frontierNewsCardCollapseButton"
                            onClick={() => toggleFrontierCardCollapsed(cardKey)}
                            title={`展开 ${title}`}
                            aria-label={`展开 ${title}`}
                          >
                            <span aria-hidden="true" />
                          </button>
                          <div className="frontierNewsCardCollapsedTitle">{title}</div>
                        </>
                      ) : (
                        <>
                          <div className="frontierNewsCardHead">
                            <button
                              type="button"
                              className="frontierNewsCardCollapseButton"
                              onClick={() => toggleFrontierCardCollapsed(cardKey)}
                              title={`折叠 ${title}`}
                              aria-label={`折叠 ${title}`}
                            >
                              <span aria-hidden="true" />
                            </button>
                            <b>{title}</b>
                          </div>
                          <div className="frontierNewsPointGroups">
                            {pointGroups.map((group) => {
                              const collapseKey = `${card.key}:${group.day}`;
                              const collapsed = Boolean(collapsedNewsDays[collapseKey]);
                              return (
                                <section className={`frontierNewsPointDay ${collapsed ? 'isCollapsed' : ''}`} key={collapseKey}>
                                  <button
                                    type="button"
                                    className="frontierNewsPointDayDivider"
                                    onClick={() => toggleInvestmentNewsDay(collapseKey)}
                                    aria-expanded={!collapsed}
                                  >
                                    <span>{collapsed ? '›' : '⌄'}</span>
                                    <b>{group.day}</b>
                                    <small>{group.originalCount > group.points.length ? `${group.points.length}/${group.originalCount} 条` : `${group.points.length} 条`}</small>
                                  </button>
                                  {!collapsed ? (
                                    <ul>
                                      {group.points.map((point) => {
                                        const selectionKey = point.key;
                                        const selected = selectedInvestmentNews?.key === selectionKey;
                                        return (
                                          <li key={selectionKey}>
                                            <button
                                              type="button"
                                              className={`frontierNewsPointButton ${selected ? 'isSelected' : ''}`}
                                              onClick={() => setSelectedInvestmentNewsKey(selectionKey)}
                                            >
                                              {point.time ? <span className="frontierNewsPointTime">{point.time}</span> : null}
                                              <span className="frontierNewsPointText">{point.text}</span>
                                            </button>
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  ) : null}
                                </section>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="emptyState">暂无 Investment News 今日要点</div>
            )}
          </section>
          <div
            className="frontierResizeHandle"
            role="separator"
            aria-orientation="vertical"
            aria-label="调整今日要点宽度"
            onPointerDown={startFrontierResize}
          />
        </div>
        <aside className="frontierDetailPanel frontierDeepseekPanel">
          <div className="frontierDetailHead">
            <b>DeepSeek 提要</b>
            <small>{selectedInvestmentNews?.title || '未选择信息'}</small>
          </div>
          {selectedInvestmentNews ? (
            <div className="frontierDetailBody">
              <section className="frontierSelectedQuote">
                <small>{selectedInvestmentNews.day} {selectedInvestmentNews.time || ''}</small>
                <p>{selectedInvestmentNews.text}</p>
              </section>
              {investmentItemAnalysisLoading ? (
                <div className="emptyState">DeepSeek 正在分析这条信息</div>
              ) : null}
              {investmentItemAnalysisError ? (
                <section className="frontierAiBlock frontierAiErrorBlock">
                  <b>分析失败</b>
                  <p>{investmentItemAnalysisError}</p>
                </section>
              ) : null}
              <section className="frontierAiBlock frontierAiSummaryBlock">
                <b>摘要</b>
                <p>{selectedAnalysis?.summary || (investmentItemAnalysisLoading ? '等待单条分析结果' : '暂无这条信息的单独摘要')}</p>
              </section>
              <section className="frontierAiBlock">
                <b>影响</b>
                {(selectedAnalysis?.implications || []).length ? (
                  <ul>
                    {selectedAnalysis.implications.map((point, index) => <li key={index}>{point}</li>)}
                  </ul>
                ) : <p>暂无这条信息的单独影响提炼</p>}
              </section>
              <section className="frontierAiBlock">
                <b>分析</b>
                <p>{selectedAnalysis?.analysis || '暂无这条信息的单独分析'}</p>
              </section>
              {(selectedAnalysis?.watch_points || []).length ? (
                <section className="frontierAiBlock">
                  <b>后续跟踪</b>
                  <ul>
                    {selectedAnalysis.watch_points.map((action, index) => <li key={index}>{action}</li>)}
                  </ul>
                </section>
              ) : null}
            </div>
          ) : (
            <div className="emptyState">选择一条信息</div>
          )}
        </aside>
        <aside className="frontierDetailPanel frontierRawPanel">
          <div className="frontierDetailHead">
            <b>正文</b>
            <small>{selectedInvestmentNews ? `${selectedInvestmentNews.day} ${selectedInvestmentNews.time || ''}` : '未选择信息'}</small>
          </div>
          {selectedInvestmentNews ? (
            <div className="frontierDetailBody">
              <section className="frontierRawSelected">
                <b>{selectedInvestmentNews.text}</b>
              </section>
              <section className="frontierAiBlock">
                <b>RSS 摘要</b>
                {selectedInvestmentNews.sourceItem?.zh || selectedInvestmentNews.sourceItem?.title ? (
                  <p>{selectedInvestmentNews.sourceItem.zh || selectedInvestmentNews.sourceItem.title}</p>
                ) : null}
                <p>{selectedInvestmentNews.sourceItem?.summary || '这个 RSS 源没有提供摘要。'}</p>
                {(selectedArticle?.url || selectedInvestmentNews.sourceItem?.url) ? (
                  <a className="frontierSourceLink" href={selectedArticle?.url || selectedInvestmentNews.sourceItem.url} target="_blank" rel="noreferrer">打开原文链接</a>
                ) : null}
              </section>
              <details className="frontierAiBlock frontierRawDetails">
                <summary>原文正文</summary>
                {investmentItemAnalysisLoading ? (
                  <p>正在抓取原文并分析...</p>
                ) : selectedArticle?.article_text ? (
                  <pre>{selectedArticle.article_text}</pre>
                ) : (
                  <p>
                    {selectedArticle?.article_error
                      ? `原文抓取失败：${selectedArticle.article_error}`
                      : '尚未抓取到原文正文。'}
                    {selectedInvestmentNews.sourceItem?.summary ? ` RSS 摘要：${selectedInvestmentNews.sourceItem.summary}` : ''}
                  </p>
                )}
              </details>
              <section className="frontierAiBlock">
                <b>分析依据</b>
                <p>{selectedArticle?.article_status || '等待原文抓取'}</p>
                <p>{selectedArticle?.source || selectedInvestmentNews.sourceItem?.source || selectedInvestmentNews.title}</p>
                <p>{selectedInvestmentNews.day} {selectedInvestmentNews.time || ''}</p>
              </section>
            </div>
          ) : (
            <div className="emptyState">选择一条信息</div>
          )}
        </aside>
      </div>
    </section>
  );
}

function App() {
  const [graph, setGraph] = useState(null);
  const [error, setError] = useState('');
  const [lanePrefs, setLanePrefs] = useState(readLanePrefs);
  const [selectedId, setSelectedId] = useState('');
  const [savingImportance, setSavingImportance] = useState(false);
  const [savingHolding, setSavingHolding] = useState(false);
  const [savingFocusWatch, setSavingFocusWatch] = useState(false);
  const [savingNotStarted, setSavingNotStarted] = useState(false);
  const [savingInfoSource, setSavingInfoSource] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [addRequest, setAddRequest] = useState(null);
  const [savingAdd, setSavingAdd] = useState(false);
  const [addError, setAddError] = useState('');
  const [allExpanded, setAllExpanded] = useState(false);
  const [expansionTarget, setExpansionTarget] = useState(null);
  const [timelineAllExpanded, setTimelineAllExpanded] = useState(false);
  const [timelineExpansionTarget, setTimelineExpansionTarget] = useState(null);
  const [stockSearchOpen, setStockSearchOpen] = useState(false);
  const [stockSearchQuery, setStockSearchQuery] = useState('');
  const [noteSearchOpen, setNoteSearchOpen] = useState(false);
  const [noteSearchQuery, setNoteSearchQuery] = useState('');
  const [noteSearchResults, setNoteSearchResults] = useState([]);
  const [noteSearchLoading, setNoteSearchLoading] = useState(false);
  const [noteSearchTarget, setNoteSearchTarget] = useState(null);
  const [searchFocusedIds, setSearchFocusedIds] = useState([]);
  const [collapsedHotRailIds, setCollapsedHotRailIds] = useState(readHotRailCollapseState);
  const [hotRankSortMode, setHotRankSortMode] = useState('default');
  const [activeNav, setActiveNav] = useState('industry');
  const [industryRefreshKey, setIndustryRefreshKey] = useState(0);
  const [timelineRefreshKey, setTimelineRefreshKey] = useState(0);
  const stockSearchInputRef = useRef(null);
  const noteSearchInputRef = useRef(null);

  const load = () => api('/api/graph', { cache: 'no-store' })
    .then((nextGraph) => {
      setGraph(nextGraph);
      return nextGraph;
    })
    .catch((err) => {
      setError(err.message);
      return null;
    });

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      const isFindShortcut = (event.ctrlKey || event.metaKey) && (event.key?.toLowerCase() === 'f' || event.code === 'KeyF');
      if (isFindShortcut) {
        event.preventDefault();
        event.stopPropagation();
        if (activeNav === 'notes') {
          setNoteSearchOpen(true);
          setNoteSearchQuery('');
          setNoteSearchTarget(null);
          window.setTimeout(() => noteSearchInputRef.current?.focus(), 0);
          return;
        }
        setStockSearchOpen(true);
        setStockSearchQuery('');
        window.setTimeout(() => stockSearchInputRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [activeNav]);

  const lanes = useMemo(() => LANES.map((lane) => ({ ...lane, label: lanePrefs.labels[lane.id] || lane.label })), [lanePrefs.labels]);
  const customLanesByChain = useMemo(() => Object.fromEntries(Object.entries(lanePrefs.customLanesByChain || {}).map(([chainId, chainLanes]) => [
    chainId,
    (Array.isArray(chainLanes) ? chainLanes : []).map((lane, index) => ({
      id: lane.id,
      label: lanePrefs.labels[lane.id] || lane.label,
      tone: lane.tone || CUSTOM_LANE_TONES[index % CUSTOM_LANE_TONES.length],
      custom: true,
    })),
  ])), [lanePrefs.customLanesByChain, lanePrefs.labels]);
  const configuredLanes = useMemo(() => [
    ...lanes,
    ...Object.values(customLanesByChain).flat(),
  ], [lanes, customLanesByChain]);
  const hiddenLaneIdsByChain = lanePrefs.hiddenLaneIdsByChain || {};
  const chainColors = lanePrefs.chainColors || {};
  const themes = useMemo(() => (graph ? buildIndustryMap(graph, configuredLanes) : []), [graph, configuredLanes]);
  const selection = useMemo(() => findSelection(themes, selectedId), [themes, selectedId]);
  const companyAppearances = useMemo(() => collectCompanyAppearances(themes, selection?.item, configuredLanes), [themes, selection?.item, configuredLanes]);
  const hotRankings = useMemo(() => collectHotRankings(themes, hotRankSortMode), [themes, hotRankSortMode]);
  const stockResults = useMemo(() => stockSearchResults(themes, stockSearchQuery, configuredLanes), [themes, stockSearchQuery, configuredLanes]);
  const activeViewMeta = APP_VIEW_META[activeNav] || APP_VIEW_META.industry;

  useEffect(() => {
    const query = noteSearchQuery.trim();
    if (!query) {
      setNoteSearchResults([]);
      setNoteSearchLoading(false);
      setNoteSearchTarget(null);
      return undefined;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setNoteSearchLoading(true);
      api(`/api/notes?q=${encodeURIComponent(query)}&limit=80`, { cache: 'no-store' })
        .then((data) => {
          if (!cancelled) setNoteSearchResults(data.notes || []);
        })
        .catch((err) => {
          if (!cancelled) setError(err.message);
        })
        .finally(() => {
          if (!cancelled) setNoteSearchLoading(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [noteSearchQuery]);

  const toggleHotRail = (themeId) => {
    setCollapsedHotRailIds((current) => ({ ...current, [themeId]: !current[themeId] }));
  };
  const toggleAllSections = () => {
    if (activeNav === 'timeline') {
      const nextExpanded = !timelineAllExpanded;
      setTimelineAllExpanded(nextExpanded);
      setTimelineExpansionTarget({ expanded: nextExpanded, nonce: Date.now() });
      return;
    }
    const nextExpanded = !allExpanded;
    setAllExpanded(nextExpanded);
    setExpansionTarget({ expanded: nextExpanded, nonce: Date.now() });
  };
  const refreshCurrentView = () => {
    if (activeNav === 'timeline') {
      setTimelineRefreshKey((value) => value + 1);
      return;
    }
    setStockSearchOpen(false);
    setStockSearchQuery('');
    setSearchFocusedIds([]);
    setAddRequest(null);
    setExpansionTarget(null);
    load()
      .then((nextGraph) => {
        if (nextGraph) setIndustryRefreshKey((value) => value + 1);
      });
  };
  const selectStockSearchResult = (result) => {
    setSelectedId(result.item.id);
    setSearchFocusedIds(result.nodeIds);
    setExpansionTarget({ keys: result.expansionKeys, nonce: Date.now() });
    setStockSearchOpen(false);
  };
  const selectNoteSearchResult = (note) => {
    if (!note?.id) return;
    setNoteSearchTarget({ note, query: noteSearchQuery.trim(), nonce: Date.now() });
    setNoteSearchOpen(false);
  };

  useEffect(() => {
    if (!searchFocusedIds.length) return undefined;
    const timer = window.setTimeout(() => {
      const target = Array.from(document.querySelectorAll('[data-node-id]')).find((element) => searchFocusedIds.includes(element.dataset.nodeId));
      target?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchFocusedIds, expansionTarget]);

  useEffect(() => {
    window.localStorage.setItem(LANE_PREFS_KEY, JSON.stringify(lanePrefs));
  }, [lanePrefs]);

  useEffect(() => {
    window.localStorage.setItem(HOT_RAIL_COLLAPSE_STORAGE_KEY, JSON.stringify(collapsedHotRailIds));
  }, [collapsedHotRailIds]);

  const renameLane = (lane, nextLabel = null) => {
    const currentLabel = lane.label;
    const label = nextLabel === null ? window.prompt('重命名列名', currentLabel)?.trim() : String(nextLabel).trim();
    if (!label || label === currentLabel) return;
    setLanePrefs((current) => ({
      ...current,
      labels: { ...current.labels, [lane.id]: label },
    }));
  };

  const customizeDeleteSymbol = () => {
    const nextSymbol = window.prompt('自定义删除符号', lanePrefs.deleteSymbol);
    const symbol = nextSymbol?.trim();
    if (!symbol || symbol === lanePrefs.deleteSymbol) return;
    setLanePrefs((current) => ({ ...current, deleteSymbol: symbol.slice(0, 4) }));
  };

  const addLane = (chain) => {
    const nextLabel = window.prompt(`给「${itemLabel(chain)}」添加列`, '新增列');
    const label = nextLabel?.trim();
    if (!label) return;
    const id = customLaneId();
    const newLane = {
      id,
      label,
      tone: CUSTOM_LANE_TONES[(customLanesByChain[chain.id] || []).length % CUSTOM_LANE_TONES.length],
      custom: true,
    };
    setLanePrefs((current) => ({
      ...current,
      labels: { ...current.labels, [id]: label },
      customLanes: [],
      customLanesByChain: {
        ...(current.customLanesByChain || {}),
        [chain.id]: [
          ...(current.customLanesByChain?.[chain.id] || []),
          {
            id: newLane.id,
            label: newLane.label,
            tone: newLane.tone,
          },
        ],
      },
      hiddenLaneIds: [],
    }));
    setExpansionTarget({
      keys: keysForChain(chain, [...lanes, ...(customLanesByChain[chain.id] || []), newLane]),
      nonce: Date.now(),
    });
  };

  const deleteLane = (chain, lane, visibleLanes) => {
    if (visibleLanes.length <= 1) {
      window.alert('至少保留一列');
      return;
    }
    const ok = window.confirm(`只隐藏「${itemLabel(chain)}」里的「${lane.label}」这一列？不会删除数据库内容。`);
    if (!ok) return;
    setLanePrefs((current) => ({
      ...current,
      hiddenLaneIds: [],
      hiddenLaneIdsByChain: {
        ...(current.hiddenLaneIdsByChain || {}),
        [chain.id]: [...new Set([...(current.hiddenLaneIdsByChain?.[chain.id] || []), lane.id])],
      },
    }));
  };

  const updateChainColor = (chain, colorId) => {
    setLanePrefs((current) => {
      const nextColors = { ...(current.chainColors || {}) };
      if (colorId) {
        nextColors[chain.id] = colorId;
      } else {
        delete nextColors[chain.id];
      }
      return { ...current, chainColors: nextColors };
    });
  };

  const updateCompanyImportance = async (company, importance) => {
    if (!company?.id) return;
    setSavingImportance(true);
    const previousGraph = graph;
    setGraph((current) => applySharedPatch(current, company, { metadata: { importance_level: importance } }));
    try {
      const response = await fetch(`/api/nodes/${encodeURIComponent(company.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ metadata: { importance_level: importance } }),
      });
      if (!response.ok) throw new Error(await response.text());
    } catch (err) {
      setGraph(previousGraph);
      setError(err.message);
    } finally {
      setSavingImportance(false);
    }
  };

  const updateCompanyHolding = async (company, holding) => {
    if (!company?.id) return;
    setSavingHolding(true);
    const previousGraph = graph;
    setGraph((current) => applySharedPatch(current, company, { metadata: { holding } }));
    try {
      const response = await fetch(`/api/nodes/${encodeURIComponent(company.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ metadata: { holding } }),
      });
      if (!response.ok) throw new Error(await response.text());
    } catch (err) {
      setGraph(previousGraph);
      setError(err.message);
    } finally {
      setSavingHolding(false);
    }
  };

  const updateCompanyFocusWatch = async (company, focusWatch, focusReason) => {
    if (!company?.id) return;
    const reasonText = String(focusReason ?? '');
    setSavingFocusWatch(true);
    const previousGraph = graph;
    setGraph((current) => applySharedPatch(current, company, { metadata: { focus_watch: focusWatch, focus_reason: reasonText } }));
    try {
      const response = await fetch(`/api/nodes/${encodeURIComponent(company.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ metadata: { focus_watch: focusWatch, focus_reason: reasonText } }),
      });
      if (!response.ok) throw new Error(await response.text());
    } catch (err) {
      setGraph(previousGraph);
      setError(err.message);
    } finally {
      setSavingFocusWatch(false);
    }
  };

  const updateCompanyNotStarted = async (company, notStarted, startupTime = itemMetadata(company).startup_time || '') => {
    if (!company?.id) return;
    const startupTimeText = String(startupTime ?? '');
    setSavingNotStarted(true);
    const previousGraph = graph;
    setGraph((current) => applySharedPatch(current, company, { metadata: { not_started: notStarted, startup_time: startupTimeText } }));
    try {
      const response = await fetch(`/api/nodes/${encodeURIComponent(company.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ metadata: { not_started: notStarted, startup_time: startupTimeText } }),
      });
      if (!response.ok) throw new Error(await response.text());
    } catch (err) {
      setGraph(previousGraph);
      setError(err.message);
    } finally {
      setSavingNotStarted(false);
    }
  };

  const updateCompanyInfoSource = async (company, infoSource) => {
    if (!company?.id) return;
    const infoSourceText = String(infoSource ?? '');
    setSavingInfoSource(true);
    const previousGraph = graph;
    setGraph((current) => applySharedPatch(current, company, { metadata: { info_source: infoSourceText } }));
    try {
      const response = await fetch(`/api/nodes/${encodeURIComponent(company.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ metadata: { info_source: infoSourceText } }),
      });
      if (!response.ok) throw new Error(await response.text());
    } catch (err) {
      setGraph(previousGraph);
      setError(err.message);
    } finally {
      setSavingInfoSource(false);
    }
  };

  const updateNodeNote = async (item, note) => {
    if (!item?.id) return;
    const noteText = String(note ?? '');
    setSavingNote(true);
    const previousGraph = graph;
    setGraph((current) => applySharedPatch(current, item, { metadata: { note: noteText } }));
    try {
      const response = await fetch(`/api/nodes/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ metadata: { note: noteText } }),
      });
      if (!response.ok) throw new Error(await response.text());
    } catch (err) {
      setGraph(previousGraph);
      setError(err.message);
    } finally {
      setSavingNote(false);
    }
  };

  const moveCompanyToSegment = async (company, segment) => {
    const targetParentId = realNodeId(segment);
    if (!company?.id || !targetParentId || !isCompanyDropTarget(segment)) return;
    const currentNode = (graph?.nodes || []).find((node) => node.id === company.id);
    if ((currentNode?.parent_id || company.parent_id) === targetParentId) return;
    const previousGraph = graph;
    setGraph((current) => moveCompanyNode(current, currentNode || company, segment));
    setSelectedId(company.id);
    try {
      const response = await fetch(`/api/nodes/${encodeURIComponent(company.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parent_id: targetParentId }),
      });
      if (!response.ok) throw new Error(await response.text());
    } catch (err) {
      setGraph(previousGraph);
      setError(err.message);
    }
  };

  const moveSegmentToLane = async (segment, stage, lane) => {
    if (!segment?.id || !stage?.id || !lane?.id || !isMovableSegmentCard(segment)) return;
    if (isDirectCompanyGroup(segment)) {
      const currentLane = segment.metadata?.lane || laneForStage(stage);
      if ((segment.parent_id || realNodeId(segment)) === stage.id && currentLane === lane.id) return;
      const previousGraph = graph;
      setGraph((current) => moveDirectCompanyGroupNode(current, segment, stage, lane));
      try {
        await Promise.all((segment.companies || []).map(async (company) => {
          const response = await fetch(`/api/nodes/${encodeURIComponent(company.id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ parent_id: stage.id, metadata: { lane: lane.id } }),
          });
          if (!response.ok) throw new Error(await response.text());
        }));
        await load();
      } catch (err) {
        setGraph(previousGraph);
        setError(err.message);
      }
      return;
    }
    const currentNode = (graph?.nodes || []).find((node) => node.id === segment.id);
    const currentLane = currentNode?.metadata?.lane || segment.metadata?.lane || laneForStage(segment);
    if ((currentNode?.parent_id || segment.parent_id) === stage.id && currentLane === lane.id) return;
    const previousGraph = graph;
    setGraph((current) => moveSegmentNode(current, currentNode || segment, stage, lane));
    setSelectedId(segment.id);
    try {
      const response = await fetch(`/api/nodes/${encodeURIComponent(segment.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parent_id: stage.id, metadata: { lane: lane.id } }),
      });
      if (!response.ok) throw new Error(await response.text());
    } catch (err) {
      setGraph(previousGraph);
      setError(err.message);
    }
  };

  const openAddDialog = (request) => {
    setAddError('');
    setAddRequest(request);
  };

  const addParentId = (request) => {
    const parent = request?.parent;
    if (!parent) return null;
    return realNodeId(parent) || null;
  };

  const createCustomItem = async ({ label, ticker, importance, stock }) => {
    const name = label.trim();
    const parentId = addParentId(addRequest);
    if (!name || !addRequest) {
      setAddError('请填写名称');
      return;
    }
    const config = ADD_CONFIG[addRequest.kind];
    const nodeId = customId(config.type);
    const metadata = { custom: true };
    if (addRequest.lane) metadata.lane = addRequest.lane;
    if (ticker.trim()) metadata.ticker = ticker.trim();
    if (addRequest.kind === 'company') {
      metadata.importance_level = importance;
      metadata.watch_status = 'custom';
      metadata.mapping_status = 'manual';
      if (stock) {
        Object.assign(metadata, stockMetadataFromIndex(stock));
      }
    }
    setSavingAdd(true);
    setAddError('');
    try {
      const created = await apiPost('/api/nodes', {
        id: nodeId,
        type: config.type,
        label: name,
        parent_id: parentId,
        summary: `${name} 为手动添加的自定义${config.title.replace('添加', '')}。`,
        focus_score: config.score,
        status: 'confirmed',
        confidence: 'medium',
        freshness: 'current',
        cycle_status: addRequest.kind === 'company' ? 'emerging' : 'active',
        metadata,
      });
      if (parentId) {
        await apiPost('/api/edges', {
          id: `edge:${parentId}->${created.id}`,
          source: parentId,
          target: created.id,
          relation_type: config.relationType,
          label: config.edgeLabel,
          confidence: 'medium',
          review_status: 'confirmed',
          metadata: { custom: true },
        });
      }
      await load();
      setSelectedId(created.id);
      setAddRequest(null);
    } catch (err) {
      setAddError(err.message);
    } finally {
      setSavingAdd(false);
    }
  };

  const deleteItem = async (item) => {
    if (isDirectCompanyGroup(item)) {
      const targets = (item.companies || []).filter((company) => company?.id);
      if (!targets.length) {
        window.alert('这一组暂无公司');
        return;
      }
      const ok = window.confirm(`删除「${itemLabel(item)}」下的全部公司？`);
      if (!ok) return;
      try {
        await Promise.all(targets.map(async (company) => {
          const response = await fetch(`/api/nodes/${encodeURIComponent(company.id)}`, { method: 'DELETE' });
          if (!response.ok) throw new Error(await response.text());
        }));
        if (targets.some((company) => company.id === selectedId)) setSelectedId('');
        await load();
      } catch (err) {
        setError(err.message);
      }
      return;
    }
    if (Array.isArray(item?.items)) {
      const targets = Array.from(new Map(item.items
        .flatMap((child) => (child.kind === 'direct' ? child.companies || [] : [child]))
        .filter((child) => child?.id)
        .map((child) => [child.id, child])).values());
      if (!targets.length) {
        window.alert('这一列暂无可删除内容');
        return;
      }
      const ok = window.confirm(`删除「${itemLabel(item)}」下的全部内容？其下级公司也会一起删除。`);
      if (!ok) return;
      try {
        await Promise.all(targets.map(async (child) => {
          const response = await fetch(`/api/nodes/${encodeURIComponent(child.id)}`, { method: 'DELETE' });
          if (!response.ok) throw new Error(await response.text());
        }));
        if (targets.some((child) => child.id === selectedId)) setSelectedId('');
        await load();
      } catch (err) {
        setError(err.message);
      }
      return;
    }
    if (!item?.id) return;
    const ok = window.confirm(`删除${deleteKindLabel(item)}「${itemLabel(item)}」？其下级内容也会一起删除。`);
    if (!ok) return;
    try {
      const response = await fetch(`/api/nodes/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
      if (!response.ok) throw new Error(await response.text());
      if (selectedId === item.id) setSelectedId('');
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const renameItem = async (item, nextLabel = null, stock = null) => {
    if (!item?.id) return;
    const currentLabel = itemLabel(item);
    const label = nextLabel === null ? window.prompt('重命名', currentLabel)?.trim() : String(nextLabel).trim();
    const metadata = stock ? stockMetadataFromIndex(stock) : null;
    if (!label || (label === currentLabel && !metadata)) return;
    const previousGraph = graph;
    setGraph((current) => applySharedPatch(current, item, { label, ...(metadata ? { metadata } : {}) }));
    try {
      const response = await fetch(`/api/nodes/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label, ...(metadata ? { metadata } : {}) }),
      });
      if (!response.ok) throw new Error(await response.text());
    } catch (err) {
      setGraph(previousGraph);
      setError(err.message);
    }
  };

  if (error) {
    return <main className="appShell"><div className="errorBox">{error}</div></main>;
  }
  if (!graph) {
    return <main className="appShell"><div className="loading">加载产业链...</div></main>;
  }

  return (
    <main className="appShell appShellWithNav">
      <AppNavRail activeId={activeNav} onSelect={setActiveNav} />
      <section className="appView">
        <header className="topbar">
          <div>
            <p>{activeViewMeta.kicker}</p>
            <h1>{activeViewMeta.title}</h1>
          </div>
          <div className="topbarActions">
            {activeNav === 'industry' ? <button className="topbarIconButton" aria-label="添加大板块" title="添加大板块" onClick={() => openAddDialog({ kind: 'theme' })}>＋</button> : null}
            {activeNav === 'industry' ? (
              <InlineStockSearch
                open={stockSearchOpen}
                query={stockSearchQuery}
                results={stockResults}
                onQueryChange={setStockSearchQuery}
                onSelect={selectStockSearchResult}
                onOpen={() => setStockSearchOpen(true)}
                onClose={() => setStockSearchOpen(false)}
                onClearFocus={() => setSearchFocusedIds([])}
                inputRef={stockSearchInputRef}
              />
            ) : null}
            {activeNav === 'industry' || activeNav === 'timeline' ? (
              <button onClick={toggleAllSections}>
                {(activeNav === 'timeline' ? timelineAllExpanded : allExpanded) ? '全部折叠' : '全部展开'}
              </button>
            ) : null}
            {activeNav === 'notes' ? (
              <InlineNotesSearch
                open={noteSearchOpen}
                query={noteSearchQuery}
                results={noteSearchResults}
                loading={noteSearchLoading}
                onQueryChange={setNoteSearchQuery}
                onSelect={selectNoteSearchResult}
                onOpen={() => setNoteSearchOpen(true)}
                onClose={() => setNoteSearchOpen(false)}
                inputRef={noteSearchInputRef}
              />
            ) : null}
            <button onClick={refreshCurrentView}>刷新</button>
          </div>
        </header>
        {activeNav === 'timeline' ? (
          <TimelinePage
            key={timelineRefreshKey}
            themes={themes}
            lanes={configuredLanes}
            expansionTarget={timelineExpansionTarget}
            onExpansionStateChange={setTimelineAllExpanded}
          />
        ) : activeNav === 'notes' ? (
          <NotesPage graph={graph} searchTarget={noteSearchTarget} />
        ) : activeNav === 'frontier' ? (
          <FrontierInfoPage graph={graph} />
        ) : (
          <>
            <div className="layout">
              <HotRankingGroup
                rankings={hotRankings}
                collapsedByTheme={collapsedHotRailIds}
                selectedItem={selection?.item}
                onSelect={setSelectedId}
                onToggle={toggleHotRail}
                sortMode={hotRankSortMode}
                onSortModeChange={setHotRankSortMode}
              />
              <IndustryMap
                key={industryRefreshKey}
                themes={themes}
                lanes={lanes}
                customLanesByChain={customLanesByChain}
                hiddenLaneIdsByChain={hiddenLaneIdsByChain}
                chainColors={chainColors}
                deleteSymbol={lanePrefs.deleteSymbol}
                expansionTarget={expansionTarget}
                onExpansionStateChange={setAllExpanded}
                onSelect={setSelectedId}
                selectedId={selection?.item?.id}
                searchFocusedIds={searchFocusedIds}
                onAdd={openAddDialog}
                onDelete={deleteItem}
                onRename={renameItem}
                onRenameLane={renameLane}
                onAddLane={addLane}
                onDeleteLane={deleteLane}
                onChainColorChange={updateChainColor}
                onCustomizeDeleteSymbol={customizeDeleteSymbol}
                onImportanceChange={updateCompanyImportance}
                onCompanyMove={moveCompanyToSegment}
                onSegmentMove={moveSegmentToLane}
              />
              <DetailRail
                selection={selection}
                lanes={configuredLanes}
                companyAppearances={companyAppearances}
                onImportanceChange={updateCompanyImportance}
                savingImportance={savingImportance}
                onHoldingChange={updateCompanyHolding}
                savingHolding={savingHolding}
                onFocusWatchChange={updateCompanyFocusWatch}
                savingFocusWatch={savingFocusWatch}
                onNotStartedChange={updateCompanyNotStarted}
                savingNotStarted={savingNotStarted}
                onInfoSourceChange={updateCompanyInfoSource}
                savingInfoSource={savingInfoSource}
                onRename={renameItem}
                onNoteChange={updateNodeNote}
                savingNote={savingNote}
              />
            </div>
            <AddDialog request={addRequest} lanes={configuredLanes} saving={savingAdd} error={addError} onClose={() => setAddRequest(null)} onSubmit={createCustomItem} />
          </>
        )}
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
