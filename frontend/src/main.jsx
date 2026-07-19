import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { api, apiPost } from './api/client.js';
import { APP_NAV_ITEMS, APP_VIEW_META, updateViewLocation, viewFromLocation } from './app/navigation.js';
import KlinePage from './features/market/KlinePage.jsx';
import LandingPage from './features/landing/LandingPage.jsx';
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
    laneLabelsByChain: {},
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
    const baseLaneIds = new Set(LANES.map((lane) => lane.id));
    const customLabels = Object.fromEntries(
      Object.entries(saved.labels || {}).filter(([laneId]) => !baseLaneIds.has(laneId)),
    );
    return {
      labels: { ...defaults.labels, ...customLabels },
      laneLabelsByChain: saved.laneLabelsByChain && typeof saved.laneLabelsByChain === 'object' ? saved.laneLabelsByChain : defaults.laneLabelsByChain,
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
    innovationNameClass(item),
    isHoldingCompany(item) ? 'companyHoldingName' : '',
  ].filter(Boolean).join(' ');
}

function innovationNameClass(item) {
  const tag = dualInnovationTag(item);
  if (tag === '科创') return 'sciTechInnovationName';
  if (tag === '创业') return 'growthEnterpriseName';
  return '';
}

function innovationNameColor(tag) {
  if (tag === '科创') return '#6c6f73';
  if (tag === '创业') return '#a2a6ac';
  return undefined;
}

function dualInnovationTag(item) {
  if (!item) return '';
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
  if (item.type !== 'company') return [];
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

function industryResultsForNoteLabel(themes, label, lanes = LANES) {
  const normalize = (value) => String(value || '')
    .toLowerCase()
    .replace(/[\s·，。！？、：:；;（）()【】\[\]《》<>“”'"—_-]+/g, '');
  const noteText = normalize(label);
  const coreText = (value) => normalize(value)
    .replace(/^ai/, '')
    .replace(/\d{2,4}年/g, '')
    .replace(/\d{1,2}月(?:上旬|中旬|下旬|月初|月底)?/g, '')
    .replace(/\d{1,2}[日号]/g, '')
    .replace(/(?:高|中|低|底)?(?:风险|机会|机遇)/g, '')
    .replace(/产业链|大板块|板块|产业|主题|环节/g, '')
    .replace(/上市|预警|提示|概念|关注|相关/g, '');
  const noteCore = coreText(label);
  if (!noteText) return null;
  const candidates = [];
  const addCandidate = (item, kind, expansionKeys, kindRank) => {
    const itemText = normalize(itemLabel(item));
    const itemCore = coreText(itemLabel(item));
    if (itemText.length < 2) return;
    const exact = itemText === noteText;
    const itemInNote = noteText.includes(itemText);
    const noteInItem = noteText.length >= 2 && itemText.includes(noteText);
    const coreExact = noteCore.length >= 2 && itemCore === noteCore;
    const coreItemInNote = itemCore.length >= 2 && noteCore.includes(itemCore);
    const coreNoteInItem = noteCore.length >= 2 && itemCore.includes(noteCore);
    if (!exact && !itemInNote && !noteInItem && !coreExact && !coreItemInNote && !coreNoteInItem) return;
    candidates.push({
      item,
      kind,
      nodeIds: [item.id],
      expansionKeys,
      matchRank: exact ? 0 : coreExact ? 1 : itemInNote ? 2 : noteInItem ? 3 : coreItemInNote ? 4 : 5,
      labelLength: itemCore.length || itemText.length,
      kindRank,
    });
  };
  themes.forEach((theme) => {
    addCandidate(theme, '主题', [`theme:${theme.id}`], 3);
    theme.chains.forEach((chain) => {
      addCandidate(chain, '板块', [`theme:${theme.id}`, ...keysForChain(chain, lanes)], 0);
      chain.stages.forEach((stage) => {
        addCandidate(stage, '产业', [
          `theme:${theme.id}`,
          `chain:${chain.id}`,
          ...keysForStage(stage, lanes),
        ], 1);
        Object.entries(stage.lanes).forEach(([laneId, segments]) => {
          segments.forEach((segment) => {
            if (segment.kind !== 'direct') {
              addCandidate(segment, '环节', [
                `theme:${theme.id}`,
                `chain:${chain.id}`,
                `stage:${stage.id}`,
                `lane:${stage.id}:${laneId}`,
                `segment:${segment.id}`,
              ], 2);
            }
            (segment.companies || []).forEach((company) => {
              addCandidate(company, '公司', [
                `theme:${theme.id}`,
                ...keysForChain(chain, lanes),
                `stage:${stage.id}`,
                `lane:${stage.id}:${laneId}`,
                `segment:${segment.id}`,
              ], 4);
            });
          });
        });
      });
    });
  });
  const sorted = candidates.sort((a, b) => (
    a.matchRank - b.matchRank
    || b.labelLength - a.labelLength
    || a.kindRank - b.kindRank
  ));
  return sorted.filter((candidate, index) => (
    sorted.findIndex((item) => item.item.id === candidate.item.id) === index
  ));
}

function industryResultForNoteLabel(themes, label, lanes = LANES) {
  return industryResultsForNoteLabel(themes, label, lanes)[0] || null;
}

function industryCycleSearchOptions(themes) {
  const options = new Map();
  const add = (item, kind, path) => {
    const label = String(itemLabel(item) || '').trim();
    if (!label) return;
    const key = `${kind}:${label}`;
    if (!options.has(key)) options.set(key, { label, kind, path });
  };
  themes.forEach((theme) => theme.chains.forEach((chain) => chain.stages.forEach((stage) => {
    const basePath = `${itemLabel(theme)} / ${itemLabel(chain)}`;
    add(stage, '产业环节', `${basePath} / ${itemLabel(stage)}`);
    Object.values(stage.lanes).flat().forEach((segment) => {
      if (segment.kind !== 'direct') add(segment, '细分内容', `${basePath} / ${itemLabel(stage)} / ${itemLabel(segment)}`);
      (segment.companies || []).forEach((company) => add(company, '公司', `${basePath} / ${itemLabel(company)}`));
    });
  })));
  return Array.from(options.values()).sort((a, b) => (
    a.kind.localeCompare(b.kind, 'zh-Hans-CN') || a.label.localeCompare(b.label, 'zh-Hans-CN')
  ));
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
            const directGroupLabels = itemMetadata(stage).direct_group_labels || {};
            lanes[lane].push({
              id: `${stage.id}:${lane}:direct-companies`,
              label: directGroupLabels[lane] || `${itemLabel(stage)}公司`,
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
  return <span className="collapseIcon" aria-hidden="true">{open ? '▾' : '▸'}</span>;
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

function InlineEditableText({ as: Tag = 'span', value, onCommit, children, className = '', style, title = '双击修改', stockIndex = false }) {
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
      style={style}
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

function RenameText({ as: Tag = 'span', item, onRename, children, className = '', style }) {
  return (
    <InlineEditableText
      as={Tag}
      value={itemLabel(item)}
      className={className}
      style={style}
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

function TimelineImportanceControl({ importance, label, onChange }) {
  return (
    <span className={`cardImportanceSelect timelineImportanceControl priority-${importance}`} title={`时间轴分级 ${importanceLabel(importance)}`}>
      <select
        aria-label={label}
        value={importance}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        onChange={(event) => {
          event.stopPropagation();
          onChange(event.target.value);
        }}
      >
        {IMPORTANCE_LEVELS.map((level) => <option key={level.id} value={level.id}>{level.label}</option>)}
      </select>
      <span className="priorityDot" aria-hidden="true"><span /></span>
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
  const innovationTag = dualInnovationTag(company);
  const dualInnovation = Boolean(innovationTag);
  const nameClass = isHoldingCompany(company) ? 'companyHoldingName' : '';
  return (
    <article
      role="button"
      tabIndex={0}
      aria-label={`查看 ${itemLabel(company)}`}
      className={`companyCard company-${companyTone(company)} importance-${importance} ${dualInnovation ? 'dualInnovationCompany' : ''} ${selectedId === company.id ? 'selectedItem' : ''} ${searchFocused ? 'searchFocused' : ''} ${dragging ? 'companyDragging' : ''}`}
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
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onSelect(company.id);
      }}
    >
      <div className="companyMain">
        <CardImportanceSelect company={company} onChange={onImportanceChange} />
        <span className="companyText">
          <RenameText
            as="b"
            item={company}
            onRename={onRename}
            className={nameClass}
            style={dualInnovation ? { color: innovationNameColor(innovationTag) } : undefined}
          >
            {itemLabel(company)}
          </RenameText>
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
        aria-expanded={open}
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
    <section className={`industryStage ${stageOpen ? 'industry-stage-open' : 'industry-stage-closed'} ${selectedId === stage.id ? 'selectedItem' : ''} ${searchFocused ? 'searchFocused' : ''}`} data-node-id={stage.id}>
      <button className="industryStageHead" aria-expanded={stageOpen} onClick={() => { onSelect(stage.id); disclosure.setKeys(stageKeys, !stageOpen); }}>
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
      <button className="chainBar" aria-expanded={chainOpen} onClick={() => { onSelect(chain.id); toggleChain(); }}>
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
                onRenameLane={(laneToRename, label) => onRenameLane(chain, laneToRename, label)}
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

function IndustryMap({ themes, lanes, laneLabelsByChain, customLanesByChain, hiddenLaneIdsByChain, chainColors, deleteSymbol, expansionTarget, onExpansionStateChange, onSelect, selectedId, searchFocusedIds, onAdd, onDelete, onRename, onRenameLane, onAddLane, onDeleteLane, onChainColorChange, onCustomizeDeleteSymbol, onImportanceChange, onCompanyMove, onSegmentMove }) {
  const [draggingCompany, setDraggingCompany] = useState(null);
  const [dropTargetId, setDropTargetId] = useState('');
  const [draggingSegment, setDraggingSegment] = useState(null);
  const [segmentDropTargetId, setSegmentDropTargetId] = useState('');
  const draggingCompanyId = draggingCompany?.id || '';
  const draggingSegmentId = draggingSegment?.id || '';
  const draggingAny = Boolean(draggingCompanyId || draggingSegmentId);
  const lanesForChain = (chain) => {
    const labels = laneLabelsByChain[chain.id] || {};
    return lanes.map((lane) => ({ ...lane, label: labels[lane.id] || lane.label }));
  };
  const visibleLanesForChain = (chain) => {
    const chainLanes = [...lanesForChain(chain), ...(customLanesByChain[chain.id] || [])];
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
  const handledExpansionNonceRef = useRef(null);
  const allKeys = useMemo(() => themes.flatMap((theme) => [
    `theme:${theme.id}`,
    ...theme.chains.flatMap((chain) => keysForChain(chain, visibleLanesForChain(chain))),
  ]), [themes, lanes, laneLabelsByChain, customLanesByChain, hiddenLaneIdsByChain]);

  useEffect(() => {
    if (!expansionTarget || !allKeys.length) return;
    if (handledExpansionNonceRef.current === expansionTarget.nonce) return;
    handledExpansionNonceRef.current = expansionTarget.nonce;
    if (expansionTarget.keys) {
      if (expansionTarget.exclusive) disclosure.setAll(allKeys, false);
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
            <button className={`themeBar ${darkThemeBar ? 'themeBarDark' : ''} ${selectedId === theme.id ? 'selectedItem' : ''} ${searchFocusedIds?.includes(theme.id) ? 'searchFocused' : ''}`} aria-expanded={themeOpen} onClick={() => { onSelect(theme.id); disclosure.toggle(themeKey); }}>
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
                          lanes={lanesForChain(chain)}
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
            const nameClass = isHoldingCompany(company) ? 'companyHoldingName' : '';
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
                    <b className={nameClass} style={innovationTag ? { color: innovationNameColor(innovationTag) } : undefined}>{itemLabel(company)}</b>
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
  const noteItemIdRef = useRef(null);
  const focusReasonTouchedRef = useRef(false);
  const startupTimeTouchedRef = useRef(false);
  const infoSourceTouchedRef = useRef(false);
  const savedNote = metadata.note === undefined || metadata.note === null ? '' : String(metadata.note);
  const savedFocusReason = metadata.focus_reason === undefined || metadata.focus_reason === null ? '' : String(metadata.focus_reason);
  const savedStartupTime = metadata.startup_time === undefined || metadata.startup_time === null ? '' : String(metadata.startup_time);
  const savedInfoSource = metadata.info_source === undefined || metadata.info_source === null ? '' : String(metadata.info_source);

  useEffect(() => {
    const nextItemId = item?.id || '';
    if (noteItemIdRef.current !== nextItemId) {
      noteItemIdRef.current = nextItemId;
      noteTouchedRef.current = false;
      setNote(savedNote);
      return;
    }
    if (noteTouchedRef.current) {
      if (note === savedNote) noteTouchedRef.current = false;
      return;
    }
    if (note !== savedNote) setNote(savedNote);
  }, [item?.id, note, savedNote]);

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
              const nameClass = innovationNameClass(result.item);
              const appearances = result.appearances || [];
              return (
                <button type="button" key={result.item.entity_id || result.item.id} onMouseDown={(event) => event.preventDefault()} onClick={() => onSelect(result)}>
                  <b className={nameClass}>{itemLabel(result.item)}</b>
                  <span>{result.ticker || result.kind || result.item.cycle_status} · {appearances.length || 1} 处</span>
                  {appearances.length ? <small>{appearances.slice(0, 3).map((appearance) => appearance.path).join('；')}</small> : null}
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

function AutoGrowingTextarea({ value, ...props }) {
  const textareaRef = useRef(null);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [value]);

  return <textarea {...props} ref={textareaRef} value={value} />;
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
  const stockListRef = useRef(null);
  const [label, setLabel] = useState('');
  const [ticker, setTicker] = useState('');
  const [importance, setImportance] = useState('p3');
  const [stockQuery, setStockQuery] = useState('');
  const [stockOptions, setStockOptions] = useState([]);
  const [stockActiveIndex, setStockActiveIndex] = useState(-1);
  const [selectedStock, setSelectedStock] = useState(null);

  useEffect(() => {
    setLabel('');
    setTicker('');
    setImportance('p3');
    setStockQuery('');
    setStockOptions([]);
    setStockActiveIndex(-1);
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
        const options = result.stocks || [];
        setStockOptions(options);
        setStockActiveIndex(options.length ? 0 : -1);
      } catch (err) {
        if (err.name !== 'AbortError') {
          setStockOptions([]);
          setStockActiveIndex(-1);
        }
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [request?.kind, stockQuery]);

  useEffect(() => {
    if (stockActiveIndex < 0) return;
    stockListRef.current?.querySelector(`[data-stock-index="${stockActiveIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [stockActiveIndex]);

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
    setStockActiveIndex(-1);
  };
  const submitStock = (stock) => {
    if (!stock || saving) return;
    onSubmit({ label: stock.name, ticker: stock.ticker, importance, stock });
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
            onKeyDown={(event) => {
              if (event.nativeEvent?.isComposing) return;
              if (request.kind !== 'company' || !stockOptions.length) return;
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setStockActiveIndex((current) => (current + 1 + stockOptions.length) % stockOptions.length);
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setStockActiveIndex((current) => (current - 1 + stockOptions.length) % stockOptions.length);
              } else if (event.key === 'Enter' && stockActiveIndex >= 0) {
                event.preventDefault();
                submitStock(stockOptions[stockActiveIndex]);
              }
            }}
            placeholder={request.kind === 'company' ? '输入名称 / 代码 / 首字母' : '输入名称'}
          />
        </label>
        {request.kind === 'company' && stockOptions.length ? (
          <div className="stockSuggestList" ref={stockListRef}>
            {stockOptions.map((stock, index) => (
              <button
                type="button"
                key={stock.ticker}
                data-stock-index={index}
                className={index === stockActiveIndex ? 'stockSuggestItemActive' : ''}
                onMouseEnter={() => setStockActiveIndex(index)}
                onClick={() => pickStock(stock)}
              >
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

const NOTES_STORAGE_KEY = 'ai-research-notes-v1';
const NOTES_TIMELINE_STATE_STORAGE_KEY = 'ai-research-notes-timeline-state-v1';
const NOTES_RANK_COLLAPSED_STORAGE_KEY = 'ai-research-notes-rank-collapsed-v1';
const NOTES_RANK_WIDTH_STORAGE_KEY = 'ai-research-notes-rank-width-v1';
const NOTES_TIMELINE_ROW_ORDER_STORAGE_KEY = 'ai-research-notes-timeline-row-order-v1';
const NOTES_TIMELINE_NOTE_ORDER_STORAGE_KEY = 'ai-research-notes-timeline-note-order-v1';
const NOTES_TIMELINE_CUSTOM_CATEGORIES_STORAGE_KEY = 'ai-research-notes-timeline-custom-categories-v1';
const NOTES_TIMELINE_CATEGORY_ASSIGNMENTS_STORAGE_KEY = 'ai-research-notes-timeline-category-assignments-v1';
const NOTES_TIMELINE_COLLAPSED_ROWS_STORAGE_KEY = 'ai-research-notes-timeline-collapsed-rows-v1';
const NOTES_TIMELINE_CATEGORY_LABELS_STORAGE_KEY = 'ai-research-notes-timeline-category-labels-v1';
const NOTES_TIMELINE_CATEGORY_COLORS_STORAGE_KEY = 'ai-research-notes-timeline-category-colors-v1';
const NOTES_TIMELINE_CATEGORY_CURVES_STORAGE_KEY = 'ai-research-notes-timeline-category-curves-v1';
const NOTES_TIMELINE_CATEGORY_LINE_STYLES_STORAGE_KEY = 'ai-research-notes-timeline-category-line-styles-v1';
const NOTES_TIMELINE_CATEGORY_CURVE_VISIBILITY_STORAGE_KEY = 'ai-research-notes-timeline-category-curve-visibility-v1';
const NOTES_RISK_LEVELS_STORAGE_KEY = 'ai-research-notes-risk-levels-v1';
const NOTES_RISK_RANGES_STORAGE_KEY = 'ai-research-notes-risk-ranges-v1';
const NOTES_MARKET_KLINE_STORAGE_KEY = 'ai-research-notes-market-kline-v1';
const SHARED_UI_PREFERENCE_KEYS = [
  LANE_PREFS_KEY,
  NOTES_MARKET_KLINE_STORAGE_KEY,
];

const NOTE_CATEGORY_COLOR_PALETTE = ['#6e91ba', '#8e7cc3', '#4fa886', '#c58b45', '#c7678f', '#4d9dac', '#aa774f', '#7a8ea8'];
const CURVE_LINE_STYLES = [
  { id: 'solid', label: '实线', dashArray: '' },
  { id: 'long-dash', label: '长虚线', dashArray: '12 7' },
  { id: 'short-dash', label: '短虚线', dashArray: '6 4' },
  { id: 'dotted', label: '点线', dashArray: '1 5' },
  { id: 'dash-dot', label: '点划线', dashArray: '11 5 2 5' },
];

function normalizedCurveLineStyle(value) {
  return CURVE_LINE_STYLES.some((style) => style.id === value) ? value : 'solid';
}

function curveLineDashArray(value) {
  return CURVE_LINE_STYLES.find((style) => style.id === normalizedCurveLineStyle(value))?.dashArray || '';
}

function defaultNoteCategoryColor(categoryId) {
  const value = String(categoryId || 'other');
  const hash = Array.from(value).reduce((total, char) => ((total * 31) + char.charCodeAt(0)) >>> 0, 0);
  return NOTE_CATEGORY_COLOR_PALETTE[hash % NOTE_CATEGORY_COLOR_PALETTE.length];
}

function normalizedNoteCategoryColor(categoryId, colors, categoryLabel = '') {
  const color = String(colors?.[categoryId] || '');
  if (/^#[0-9a-f]{6}$/i.test(color)) return color;
  if (isRiskNoteCategory(categoryLabel)) return '#f17bc1';
  if (isCycleNoteCategory(categoryLabel)) return '#eecb53';
  if (isEventNoteCategory(categoryLabel)) return '#ff5d68';
  return defaultNoteCategoryColor(categoryId);
}

function noteCategoryCurveSetting(note, categoryId) {
  const saved = note?.metadata?.timeline_category_curves?.[categoryId] || {};
  const fallback = noteDateKey(note);
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(saved.start_date || '') ? saved.start_date : fallback;
  const savedEndDate = /^\d{4}-\d{2}-\d{2}$/.test(saved.end_date || '') ? saved.end_date : startDate;
  return {
    start_date: startDate,
    end_date: savedEndDate >= startDate ? savedEndDate : startDate,
    importance: Math.max(0, Math.min(3, Number(saved.importance) || 0)),
  };
}

function noteCustomCurve(note, fallbackColor = '#8fa8e8') {
  const saved = note?.metadata?.custom_curve || {};
  const color = /^#[0-9a-f]{6}$/i.test(saved.color || '') ? saved.color : fallbackColor;
  const points = (Array.isArray(saved.points) ? saved.points : [])
    .map((point, index) => ({
      id: String(point?.id || `point-${index}`),
      date: String(point?.date || '').slice(0, 10),
      value: Math.max(-6, Math.min(6, Number(point?.value) || 0)),
    }))
    .filter((point) => /^\d{4}-\d{2}-\d{2}$/.test(point.date))
    .sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id));
  return { enabled: saved.enabled === true, color, lineStyle: normalizedCurveLineStyle(saved.lineStyle), points };
}

function persistSharedUiPreference(key, value) {
  window.localStorage.setItem(key, value);
  void apiPost('/api/ui-preferences', { preferences: { [key]: value } }).catch(() => {});
}

async function synchronizeSharedUiPreferences() {
  const localPreferences = Object.fromEntries(
    SHARED_UI_PREFERENCE_KEYS
      .map((key) => [key, window.localStorage.getItem(key)])
      .filter(([, value]) => value !== null),
  );
  const result = await api('/api/ui-preferences', { cache: 'no-store' });
  const remotePreferences = result?.preferences && typeof result.preferences === 'object'
    ? result.preferences
    : {};
  for (const key of SHARED_UI_PREFERENCE_KEYS) {
    if (typeof remotePreferences[key] === 'string') {
      window.localStorage.setItem(key, remotePreferences[key]);
    }
  }
  const missingRemotePreferences = Object.fromEntries(
    Object.entries(localPreferences).filter(([key]) => typeof remotePreferences[key] !== 'string'),
  );
  if (Object.keys(missingRemotePreferences).length) {
    await apiPost('/api/ui-preferences', { preferences: missingRemotePreferences });
  }
}
const NOTES_MARKET_INDEX_OPTIONS = [
  { secid: '1.000001', name: '上证指数', kind: 'index' },
  { secid: '0.399001', name: '深证成指', kind: 'index' },
  { secid: '0.399006', name: '创业板指', kind: 'index' },
  { secid: '1.000688', name: '科创50', kind: 'index' },
  { secid: '1.000300', name: '沪深300', kind: 'index' },
];
const NOTES_TIMELINE_DEFAULT_ROW_ORDER = ['wechat', 'manual', 'other'];
const FRONTIER_STORAGE_KEY = 'ai-research-frontier-v1';
const FRONTIER_PANEL_WIDTH_STORAGE_KEY = 'ai-research-frontier-panel-width-v1';
const FRONTIER_CARD_COLLAPSED_STORAGE_KEY = 'ai-research-frontier-card-collapsed-v1';
const FRONTIER_TAB_LABELS_STORAGE_KEY = 'ai-research-frontier-tab-labels-v1';
const INVESTMENT_NEWS_SOURCE = 'investment_news';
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

const CHINA_PUBLIC_HOLIDAY_RANGES = [
  { start: '2025-01-01', end: '2025-01-01', name: '元旦' },
  { start: '2025-01-28', end: '2025-02-04', name: '春节' },
  { start: '2025-04-04', end: '2025-04-06', name: '清明节' },
  { start: '2025-05-01', end: '2025-05-05', name: '劳动节' },
  { start: '2025-05-31', end: '2025-06-02', name: '端午节' },
  { start: '2025-10-01', end: '2025-10-08', name: '国庆中秋' },
  { start: '2026-01-01', end: '2026-01-03', name: '元旦' },
  { start: '2026-02-15', end: '2026-02-23', name: '春节' },
  { start: '2026-04-04', end: '2026-04-06', name: '清明节' },
  { start: '2026-05-01', end: '2026-05-05', name: '劳动节' },
  { start: '2026-06-19', end: '2026-06-21', name: '端午节' },
  { start: '2026-09-25', end: '2026-09-27', name: '中秋节' },
  { start: '2026-10-01', end: '2026-10-07', name: '国庆节' },
];

const CHINA_ADJUSTED_WORKDAYS = new Set([
  '2025-01-26', '2025-02-08', '2025-04-27', '2025-09-28', '2025-10-11',
  '2026-01-04', '2026-02-14', '2026-02-28', '2026-05-09', '2026-09-20', '2026-10-10',
]);

function chinaTimelineCalendarInfo(key, date) {
  const holiday = CHINA_PUBLIC_HOLIDAY_RANGES.find((range) => key >= range.start && key <= range.end) || null;
  const adjustedWorkday = CHINA_ADJUSTED_WORKDAYS.has(key);
  const naturalWeekend = date.getDay() === 0 || date.getDay() === 6;
  return {
    holidayName: holiday?.name || '',
    isHoliday: Boolean(holiday),
    isWeekend: naturalWeekend && !adjustedWorkday && !holiday,
    isAdjustedWorkday: adjustedWorkday,
  };
}

function buildTimelineDays(start, end) {
  const length = Math.max(1, Math.min(TIMELINE_MAX_DAYS, diffDays(start, end) + 1));
  return Array.from({ length }, (_, index) => {
    const key = addDays(start, index);
    const [year, monthValue, dayValue] = key.split('-').map(Number);
    const date = new Date(year, monthValue - 1, dayValue);
    const calendarInfo = chinaTimelineCalendarInfo(key, date);
    return {
      key,
      day: String(date.getDate()).padStart(2, '0'),
      month: String(date.getMonth() + 1).padStart(2, '0'),
      weekday: ['日', '一', '二', '三', '四', '五', '六'][date.getDay()],
      ...calendarInfo,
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
const TIMELINE_IMPORTANCE_STORAGE_KEY = 'ai-research-timeline-importance-v1';
const TIMELINE_COMPANY_START_STORAGE_KEY = 'ai-research-timeline-company-start-v1';
const TIMELINE_COMPANY_END_STORAGE_KEY = 'ai-research-timeline-company-end-v1';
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

function readTimelineImportance() {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(TIMELINE_IMPORTANCE_STORAGE_KEY) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter(([, level]) => /^p[0-4]$/.test(level)));
  } catch {
    return {};
  }
}

function readTimelineCompanyStarts() {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(TIMELINE_COMPANY_START_STORAGE_KEY) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter(([, date]) => /^\d{4}-\d{2}-\d{2}$/.test(date)));
  } catch {
    return {};
  }
}

function readTimelineCompanyEnds() {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(TIMELINE_COMPANY_END_STORAGE_KEY) || '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter(([, date]) => /^\d{4}-\d{2}-\d{2}$/.test(date)));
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

function buildIndustryTimelineCategories(themes, lanes, rangeStart, rangeEnd, dateOverrides, importanceOverrides, companyStartOverrides, companyEndOverrides) {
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
        const sharedStart = normalizeTimelineDate(companyStartOverrides[event.companyStartKey], rangeStart.slice(0, 4));
        const sharedEnd = normalizeTimelineDate(companyEndOverrides[event.companyStartKey], rangeStart.slice(0, 4));
        const start = sharedStart
          ? (sharedStart < rowRange.start ? rowRange.start : sharedStart > rowRange.end ? rowRange.end : sharedStart)
          : eventRange.start;
        const resolvedEnd = sharedEnd || eventRange.end;
        const end = resolvedEnd < start ? start : resolvedEnd > rowRange.end ? rowRange.end : resolvedEnd;
        return { ...event, source: 'industry', start, end };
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
                const eventId = `industry-event:${segment.id}:${company.id}`;
                const importanceKey = company.entity_id || company.id;
                const companyStartKey = String(itemLabel(company)).trim();
                const importanceExplicit = Object.prototype.hasOwnProperty.call(importanceOverrides, importanceKey);
                const importance = importanceOverrides[importanceKey] || 'p5';
                return {
                  id: eventId,
                  title: itemLabel(company),
                  meta: importanceLabel(importance),
                  importance,
                  importanceKey,
                  companyStartKey,
                  importanceExplicit,
                };
              }),
            });
          });
        });
      });
    });
  });
  const summarizedEventsByParent = new Map();
  [...rows].reverse().forEach((row) => {
    row.summaryEvents = Array.from(new Map([
      ...row.events.filter((event) => event.importanceExplicit),
      ...(summarizedEventsByParent.get(row.id) || []),
    ].map((event) => [event.importanceKey || event.title || event.id, event])).values());
    if (row.parentId && row.summaryEvents.length) {
      summarizedEventsByParent.set(row.parentId, [
        ...(summarizedEventsByParent.get(row.parentId) || []),
        ...row.summaryEvents,
      ]);
    }
  });
  return rows;
}

function AppNavRail({ activeId, onSelect }) {
  return (
    <nav className="appNavRail" aria-label="主导航">
      <div className="appNavItems">
        <a className="appNavHome" href="#/" title="返回官网首页" aria-label="返回官网首页">CM</a>
        {APP_NAV_ITEMS.map((item) => (
          <button
            type="button"
            key={item.id}
            className={`appNavItem ${activeId === item.id ? 'appNavItemActive' : ''}`}
            title={item.label}
            aria-current={activeId === item.id ? 'page' : undefined}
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

function TimelinePage({ themes = [], lanes = [], expansionTarget = null, searchTarget = null, onExpansionStateChange }) {
  const [closedCategories, setClosedCategories] = useState(readTimelineDisclosure);
  const [rangeStart, setRangeStart] = useState(() => readTimelineRange().start);
  const [rangeEnd, setRangeEnd] = useState(() => readTimelineRange().end);
  const [manualCategories, setManualCategories] = useState(readTimelineCategories);
  const [industryDateOverrides, setIndustryDateOverrides] = useState(readTimelineIndustryDates);
  const [timelineImportanceOverrides, setTimelineImportanceOverrides] = useState(readTimelineImportance);
  const [timelineCompanyStarts, setTimelineCompanyStarts] = useState(readTimelineCompanyStarts);
  const [timelineCompanyEnds, setTimelineCompanyEnds] = useState(readTimelineCompanyEnds);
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
  const hasSavedTimelineZoomRef = useRef(
    typeof window !== 'undefined' && window.localStorage.getItem(TIMELINE_ZOOM_STORAGE_KEY) !== null,
  );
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
  const timelineDateMode = timelineDayWidth < 10 ? 'tiny' : timelineDayWidth < 42 ? 'month' : 'full';
  const timelineCompactDateStep = timelineDayWidth >= 30 ? 1
    : timelineDayWidth >= 18 ? 3
      : timelineDayWidth >= 10 ? 7
        : 14;
  const initialTimelineFitDoneRef = useRef(false);
  const industryCategories = useMemo(() => (
    buildIndustryTimelineCategories(
      themes,
      lanes,
      rangeStart,
      rangeEnd,
      industryDateOverrides,
      timelineImportanceOverrides,
      timelineCompanyStarts,
      timelineCompanyEnds,
    )
  ), [themes, lanes, rangeStart, rangeEnd, industryDateOverrides, timelineImportanceOverrides, timelineCompanyStarts, timelineCompanyEnds]);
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
          importance: item.importance || '',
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
  const changeTimelineImportance = (importanceKey, importance) => {
    if (!importanceKey || !/^p[0-5]$/.test(importance)) return;
    setTimelineImportanceOverrides((current) => {
      if (importance === 'p5') {
        if (!Object.prototype.hasOwnProperty.call(current, importanceKey)) return current;
        const next = { ...current };
        delete next[importanceKey];
        return next;
      }
      return { ...current, [importanceKey]: importance };
    });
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
    window.localStorage.setItem(TIMELINE_IMPORTANCE_STORAGE_KEY, JSON.stringify(timelineImportanceOverrides));
  }, [timelineImportanceOverrides]);
  useEffect(() => {
    window.localStorage.setItem(TIMELINE_COMPANY_START_STORAGE_KEY, JSON.stringify(timelineCompanyStarts));
  }, [timelineCompanyStarts]);
  useEffect(() => {
    window.localStorage.setItem(TIMELINE_COMPANY_END_STORAGE_KEY, JSON.stringify(timelineCompanyEnds));
  }, [timelineCompanyEnds]);
  useEffect(() => {
    setTimelineCompanyStarts((current) => {
      const next = { ...current };
      let changed = false;
      categories.forEach((category) => {
        category.events.forEach((event) => {
          if (!event.companyStartKey || next[event.companyStartKey]) return;
          const savedRange = industryDateOverrides[event.id];
          if (!savedRange?.manual || !savedRange.start) return;
          next[event.companyStartKey] = savedRange.start;
          changed = true;
        });
      });
      return changed ? next : current;
    });
  }, [categories, industryDateOverrides]);
  useEffect(() => {
    setTimelineCompanyEnds((current) => {
      const next = { ...current };
      let changed = false;
      categories.forEach((category) => {
        category.events.forEach((event) => {
          if (!event.companyStartKey || next[event.companyStartKey]) return;
          const savedRange = industryDateOverrides[event.id];
          if (!savedRange?.manual || !savedRange.end) return;
          next[event.companyStartKey] = savedRange.end;
          changed = true;
        });
      });
      return changed ? next : current;
    });
  }, [categories, industryDateOverrides]);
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
    const result = searchTarget?.result;
    if (!result?.item || !categories.length) return;

    const nodeIds = new Set([result.item.id, ...(result.nodeIds || [])].filter(Boolean));
    let targetCategory = categories.find((category) => nodeIds.has(category.id.replace(/^industry-row:/, '')));
    let targetEvent = null;
    if (result.item.type === 'company' || result.kind === '公司') {
      for (const category of categories) {
        const event = category.events.find((item) => (
          [...nodeIds].some((nodeId) => item.id.endsWith(`:${nodeId}`))
        ));
        if (event) {
          targetCategory = category;
          targetEvent = event;
          break;
        }
      }
    }
    if (!targetCategory) return;

    const ancestorIds = [];
    let parentId = targetCategory.parentId;
    while (parentId) {
      ancestorIds.push(parentId);
      parentId = categoryById.get(parentId)?.parentId || '';
    }
    setClosedCategories((current) => {
      const next = { ...current };
      [...ancestorIds, targetCategory.id].forEach((id) => delete next[id]);
      return next;
    });
    setSelectedTimelineItem(targetEvent
      ? { kind: 'event', categoryId: targetCategory.id, eventId: targetEvent.id }
      : { kind: 'category', categoryId: targetCategory.id, eventId: '' });

    window.setTimeout(() => {
      const targetId = targetEvent?.id || targetCategory.id;
      const target = Array.from(document.querySelectorAll('[data-timeline-item-id]'))
        .find((element) => element.dataset.timelineItemId === targetId);
      target?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    }, 120);
  }, [searchTarget, categories, categoryById]);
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
    if (hasSavedTimelineZoomRef.current) {
      updateScrollThumb();
      return;
    }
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
      const startChanged = nextEvent.start !== currentEvent.start;
      const endChanged = nextEvent.end !== currentEvent.end;
      if (startChanged && currentEvent.companyStartKey) {
        setTimelineCompanyStarts((current) => ({
          ...current,
          [currentEvent.companyStartKey]: nextEvent.start,
        }));
      }
      if (endChanged && currentEvent.companyStartKey) {
        setTimelineCompanyEnds((current) => ({
          ...current,
          [currentEvent.companyStartKey]: nextEvent.end,
        }));
      }
      setIndustryDateOverrides((current) => ({
        ...current,
        [eventId]: { start: nextEvent.start, end: nextEvent.end, manual: true },
      }));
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
              const dayNumber = Number(day.day);
              const showCompactDate = isFirstMonthDay || (dayNumber - 1) % timelineCompactDateStep === 0;
              const compactLabel = showCompactDate ? `${Number(day.month)}.${dayNumber}` : '';
              return (
              <div
                className={`timelineDay ${day.isHoliday ? 'timelineDayHoliday' : day.isWeekend ? 'timelineDayWeekend' : day.isAdjustedWorkday ? 'timelineDayAdjustedWorkday' : ''}`}
                key={day.key}
                title={`${day.month}.${day.day} 周${day.weekday}${day.holidayName ? ` · ${day.holidayName}` : day.isAdjustedWorkday ? ' · 调休上班' : day.isWeekend ? ' · 周末' : ''}`}
              >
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
                data-timeline-item-id={category.id}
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
                {closed ? (
                  <div
                    className="timelineTrack timelineCollapsedTrack"
                    data-category-id={category.id}
                    style={{
                      gridTemplateColumns: timelineGridTemplate,
                      width: `${timelineTrackWidth}px`,
                    }}
                  >
                    {days.map((day) => <div className={`timelineCell ${day.isHoliday ? 'timelineCellHoliday' : day.isWeekend ? 'timelineCellWeekend' : ''}`} key={`${category.id}:collapsed:${day.key}`} />)}
                    {(category.summaryEvents || []).map((item) => {
                      const rawStartIndex = diffDays(rangeStart, item.start);
                      const rawEndIndex = diffDays(rangeStart, item.end);
                      if (rawEndIndex < 0 || rawStartIndex >= dayCount) return null;
                      const startIndex = Math.max(0, rawStartIndex);
                      const endIndex = Math.min(dayCount - 1, rawEndIndex);
                      return (
                        <div
                          className={`timelineCollapsedGradient timelineImportance-${item.importance || 'p5'}`}
                          key={`${category.id}:summary:${item.id}`}
                          style={{
                            left: `${startIndex * timelineDayWidth}px`,
                            width: `${(endIndex - startIndex + 1) * timelineDayWidth}px`,
                          }}
                        />
                      );
                    })}
                  </div>
                ) : (
                  <div
                    className="timelineTrack"
                    data-category-id={category.id}
                    style={{
                      gridTemplateColumns: timelineGridTemplate,
                      width: `${timelineTrackWidth}px`,
                      minHeight: `${rowHeight}px`,
                    }}
                  >
                    {days.map((day) => <div className={`timelineCell ${day.isHoliday ? 'timelineCellHoliday' : day.isWeekend ? 'timelineCellWeekend' : ''}`} key={`${category.id}:${day.key}`} />)}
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
                          className={`timelineEvent ${eventTouchesRightEdge ? 'timelineEventTouchesRight' : ''} ${item.source === 'industry' ? 'timelineEventSynced' : 'timelineEventManual'} ${item.importanceExplicit ? `timelineImportance-${item.importance}` : ''} ${densityClass} ${dragState?.eventId === item.id ? 'timelineEventDragging' : ''} ${isEventSelected ? 'timelineEventSelected' : ''}`}
                          key={item.id}
                          data-timeline-item-id={item.id}
                          style={{
                            left: `${startIndex * timelineDayWidth}px`,
                            width: `${spanDays * timelineDayWidth}px`,
                            top: `${30 + index * 30}px`,
                          }}
                          onPointerDown={(event) => startDrag(event, category, item, 'move')}
                        >
                          <button className="timelineResize timelineResizeLeft" type="button" aria-label="调整开始时间" onPointerDown={(event) => startDrag(event, category, item, 'resize-start')} />
                          {item.source === 'industry' ? (
                            <TimelineImportanceControl
                              importance={item.importance || 'p5'}
                              label={`${item.title} 时间轴分级`}
                              onChange={(importance) => changeTimelineImportance(item.importanceKey, importance)}
                            />
                          ) : (
                            <InlineEditableText
                              className="timelineEditableText"
                              value={item.meta}
                              onCommit={(value) => renameTimelineEventValue(category, item, 'meta', value)}
                            >
                              {item.meta}
                            </InlineEditableText>
                          )}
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
              {selectedTimelineDetails.importance ? (
                <div>
                  <dt>分级</dt>
                  <dd className={`timelineInfoImportance timelineImportance-${selectedTimelineDetails.importance}`}>
                    {selectedTimelineDetails.kind === 'event' && selectedTimelineDetails.source === 'industry' ? (
                      <TimelineImportanceControl
                        importance={selectedTimelineDetails.importance}
                        label={`${selectedTimelineDetails.label} 详细信息分级`}
                        onChange={(importance) => {
                          changeTimelineImportance(selectedTimelineDetails.item.importanceKey, importance);
                        }}
                      />
                    ) : importanceLabel(selectedTimelineDetails.importance)}
                  </dd>
                </div>
              ) : null}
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
  return '其他输入';
}

function noteSourceMuted(source) {
  const value = String(source || '').toLowerCase();
  if (value === 'wechat') return 'ClawBot 自动记录';
  if (value === 'manual') return 'Web 手动记录';
  return '其他来源';
}

function noteStatusLabel(note) {
  if (note?.ai_status === 'done') return '已整理';
  if (note?.ai_status === 'failed') return '处理失败';
  return '待整理';
}

function noteDateKey(note) {
  return note?.note_date || String(note?.received_at || '').slice(0, 10);
}

function noteTimelineRange(note, riskRange = null) {
  const fallback = noteDateKey(note);
  const customCurve = note?.metadata?.custom_curve || {};
  const customCurveDates = customCurve.enabled === true && Array.isArray(customCurve.points)
    ? customCurve.points
      .map((point) => String(point?.date || '').slice(0, 10))
      .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
      .sort()
    : [];
  const ranges = [
    [riskRange?.start, riskRange?.end],
    [note?.metadata?.event_start_date, note?.metadata?.event_end_date],
    [note?.metadata?.cycle_start_date, note?.metadata?.cycle_end_date],
    [customCurveDates[0], customCurveDates.at(-1)],
  ]
    .map(([start, end]) => {
      const normalizedStart = String(start || '').slice(0, 10);
      const normalizedEnd = String(end || normalizedStart).slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(normalizedStart)
        ? { start: normalizedStart, end: normalizedEnd >= normalizedStart ? normalizedEnd : normalizedStart }
        : null;
    })
    .filter(Boolean);
  if (!ranges.length) return { start: fallback, end: fallback };
  return {
    start: ranges.map((range) => range.start).sort()[0],
    end: ranges.map((range) => range.end).sort().at(-1),
  };
}

const NOTE_RANK_MODES = [
  { id: 'priority', label: '分级', short: '级' },
  { id: 'tags', label: '标签', short: '标' },
  { id: 'entities', label: '实体', short: '实' },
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
  if (mode === 'priority') {
    return [...notes]
      .sort((a, b) => (
        Number(notePriorityLevel(a).slice(1)) - Number(notePriorityLevel(b).slice(1))
        || noteReceivedTime(b) - noteReceivedTime(a)
        || noteTitle(a).localeCompare(noteTitle(b), 'zh-Hans-CN')
      ))
      .map((note) => ({
        key: note.id,
        label: noteTitle(note),
        muted: `${formatNoteRecordTime(note, { seconds: false })} · ${noteSourceLabel(note.source)}`,
        count: 1,
        badge: notePriorityLevel(note).toUpperCase(),
        note,
      }));
  }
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
    showGlobalRange: true,
    manualGlobalBounds: null,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const saved = JSON.parse(window.localStorage.getItem(NOTES_TIMELINE_STATE_STORAGE_KEY) || 'null');
    const savedMonth = /^\d{4}-\d{2}$/.test(saved?.month || '') ? saved.month : fallback.month;
    const rangeStart = /^\d{4}-\d{2}-\d{2}$/.test(saved?.rangeStart || '') ? saved.rangeStart : fallback.rangeStart;
    const savedEnd = /^\d{4}-\d{2}-\d{2}$/.test(saved?.rangeEnd || '') ? saved.rangeEnd : fallback.rangeEnd;
    const rangeEnd = savedEnd < rangeStart ? rangeStart : savedEnd;
    const manualStart = /^\d{4}-\d{2}-\d{2}$/.test(saved?.manualGlobalBounds?.start || '') ? saved.manualGlobalBounds.start : '';
    const manualEnd = /^\d{4}-\d{2}-\d{2}$/.test(saved?.manualGlobalBounds?.end || '') ? saved.manualGlobalBounds.end : '';
    const manualGlobalBounds = manualStart && manualEnd && manualEnd >= manualStart
      ? { start: manualStart, end: manualEnd }
      : null;
    const showGlobalRange = saved?.showGlobalRange === true || !manualGlobalBounds;
    return { month: savedMonth, rangeStart, rangeEnd, showGlobalRange, manualGlobalBounds };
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

function readNotesTimelineCustomCategories() {
  if (typeof window === 'undefined') return [];
  try {
    const saved = JSON.parse(window.localStorage.getItem(NOTES_TIMELINE_CUSTOM_CATEGORIES_STORAGE_KEY) || '[]');
    return Array.isArray(saved)
      ? saved.filter((item) => item?.id && item?.label).map((item) => ({
          id: String(item.id),
          label: String(item.label),
          muted: String(item.muted || '自定义分类'),
        }))
      : [];
  } catch {
    return [];
  }
}

function readNotesTimelineObject(storageKey) {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function readNotesRankCollapsed() {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(NOTES_RANK_COLLAPSED_STORAGE_KEY) === '1';
}

function readNotesRankWidth() {
  if (typeof window === 'undefined') return 238;
  const value = Number(window.localStorage.getItem(NOTES_RANK_WIDTH_STORAGE_KEY));
  return Number.isFinite(value) ? Math.max(180, Math.min(420, value)) : 238;
}

function normalizeMarketBoardName(value) {
  const name = String(value || '').trim();
  return name.replace(/[ⅠⅡⅢⅣⅤⅥ]+$/u, '').trim() || name;
}

function readNotesMarketKlineState() {
  const fallback = { visible: true, curvesVisible: true, curveOpacity: 100, instrument: NOTES_MARKET_INDEX_OPTIONS[0], boards: [], boardQuery: '' };
  if (typeof window === 'undefined') return fallback;
  try {
    const saved = JSON.parse(window.localStorage.getItem(NOTES_MARKET_KLINE_STORAGE_KEY) || 'null');
    const instrument = saved?.instrument?.secid && saved?.instrument?.name
      ? { secid: String(saved.instrument.secid), name: String(saved.instrument.name), kind: String(saved.instrument.kind || 'index') }
      : fallback.instrument;
    if (instrument.kind !== 'index') instrument.name = normalizeMarketBoardName(instrument.name);
    const savedBoards = Array.isArray(saved?.boards)
      ? saved.boards
        .filter((item) => item?.secid && item?.name)
        .map((item) => ({ secid: String(item.secid), name: normalizeMarketBoardName(item.name), kind: String(item.kind || 'sector') }))
      : [];
    if (instrument.kind !== 'index' && !savedBoards.some((item) => item.secid === instrument.secid)) savedBoards.unshift(instrument);
    const savedCurveOpacity = Number(saved?.curveOpacity);
    return {
      visible: saved?.visible !== false,
      curvesVisible: saved?.curvesVisible !== false,
      curveOpacity: Number.isFinite(savedCurveOpacity) ? Math.max(10, Math.min(100, savedCurveOpacity)) : fallback.curveOpacity,
      instrument,
      boards: Array.from(new Map(savedBoards.map((item) => [item.secid, item])).values()),
      boardQuery: '',
    };
  } catch {
    return fallback;
  }
}

function noteRiskLevel(noteId, riskLevels) {
  const value = Number(riskLevels?.[noteId]);
  return value >= -3 && value <= 3 ? value : 0;
}

function isRiskNoteCategory(value) {
  return String(value || '').trim().includes('风险');
}

function isEventNoteCategory(value) {
  return /重要事件|事件/.test(String(value || '').trim());
}

function noteEventSetting(note) {
  const metadata = note?.metadata || {};
  const rawStartDate = String(metadata.event_start_date || '');
  const rawEndDate = String(metadata.event_end_date || '');
  const validStartDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStartDate) ? rawStartDate : '';
  const validEndDate = /^\d{4}-\d{2}-\d{2}$/.test(rawEndDate) ? rawEndDate : '';
  const rawImportance = Math.max(0, Math.min(3, Number(metadata.event_importance) || 0));
  const hasLegacyEvent = Boolean(validStartDate || validEndDate || rawImportance > 0);
  const enabled = metadata.event_enabled === false
    ? false
    : metadata.event_enabled === true || hasLegacyEvent;
  const fallbackDate = noteDateKey(note) || todayLocalDate();
  const startDate = validStartDate || (validEndDate && validEndDate < fallbackDate ? validEndDate : fallbackDate);
  const endDate = validEndDate && validEndDate >= startDate ? validEndDate : startDate;
  return {
    enabled,
    startDate,
    endDate,
    importance: enabled ? rawImportance : 0,
  };
}

function compactNoteEventDate(setting) {
  const compact = (value) => String(value || '').slice(5).replace('-', '.');
  if (!setting?.startDate) return '';
  return setting.endDate && setting.endDate !== setting.startDate
    ? `${compact(setting.startDate)}–${compact(setting.endDate)}`
    : compact(setting.startDate);
}

function isCycleNoteCategory(value) {
  return /产业链?周期|产业周期|周期/.test(String(value || '').trim());
}

function riskLevelFromNoteText(text) {
  const value = String(text || '');
  if (/高机会|高机遇/.test(value)) return -3;
  if (/中机会|中机遇/.test(value)) return -2;
  if (/低机会|低机遇|底机会/.test(value)) return -1;
  if (/高风险/.test(value)) return 3;
  if (/中风险/.test(value)) return 2;
  if (/低风险/.test(value)) return 1;
  if (/风险期/.test(value)) return 1;
  if (/机会期/.test(value)) return -1;
  if (/^\s*风险/.test(value)) return 1;
  if (/^\s*(?:机会|机遇)/.test(value)) return -1;
  return 0;
}

function validLocalDateKey(year, month, day) {
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (
    date.getFullYear() !== Number(year)
    || date.getMonth() !== Number(month) - 1
    || date.getDate() !== Number(day)
  ) return '';
  return dateKey(date);
}

function noteRecordedAtDate(note, fallbackDate = new Date()) {
  const receivedAt = String(note?.received_at || '').trim();
  if (!receivedAt) return fallbackDate;
  const parsed = new Date(receivedAt);
  return Number.isNaN(parsed.getTime()) ? fallbackDate : parsed;
}

function noteDateHintFromText(text, fallbackDate = new Date()) {
  const value = String(text || '');
  const fullDateMatch = value.match(/((?:19|20)\d{2})\s*[年\-/.]\s*(\d{1,2})\s*[月\-/.]\s*(\d{1,2})\s*日?/);
  if (fullDateMatch) {
    const parsed = validLocalDateKey(fullDateMatch[1], fullDateMatch[2], fullDateMatch[3]);
    if (parsed) return parsed;
  }
  const shortDateMatch = value.match(/(?:^|[^\d])(\d{1,2})\s*(?:月|[\-/.])\s*(\d{1,2})\s*日?(?:[^\d]|$)/);
  if (shortDateMatch) {
    const parsed = validLocalDateKey(fallbackDate.getFullYear(), shortDateMatch[1], shortDateMatch[2]);
    if (parsed) return parsed;
  }
  const weekMatch = value.match(/(下周|下星期)\s*([1-7一二三四五六日天])/);
  if (weekMatch) {
    const weekdayMap = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
    const targetWeekday = Number(weekMatch[2]) || weekdayMap[weekMatch[2]];
    const currentWeekday = fallbackDate.getDay() || 7;
    const date = new Date(fallbackDate);
    date.setDate(date.getDate() + (7 - currentWeekday + targetWeekday));
    return dateKey(date);
  }
  const dayOfMonthMatch = value.match(/(?:^|[^\d])([12]?\d|3[01])\s*号(?:[^\d]|$)/);
  if (dayOfMonthMatch) {
    const parsed = validLocalDateKey(fallbackDate.getFullYear(), fallbackDate.getMonth() + 1, dayOfMonthMatch[1]);
    if (parsed) return parsed;
  }
  const relativeDays = [
    { pattern: /后天/, offset: 2 },
    { pattern: /明天/, offset: 1 },
    { pattern: /今天|今日/, offset: 0 },
    { pattern: /昨天|昨日/, offset: -1 },
    { pattern: /前天/, offset: -2 },
  ];
  const relative = relativeDays.find((item) => item.pattern.test(value));
  if (relative) {
    const date = new Date(fallbackDate);
    date.setDate(date.getDate() + relative.offset);
    return dateKey(date);
  }
  return '';
}

function noteDateRangeHintFromText(text, fallbackDate = new Date()) {
  const value = String(text || '');
  const compactRiskMonthRange = value.match(/(?:^|[^\d])(\d{1,2})\s*[-—~～至到]\s*(\d{1,2})\s*月\s*(?:低|中|高)?(?:风险|机会)期/);
  if (compactRiskMonthRange) {
    const startMonth = Number(compactRiskMonthRange[1]);
    const endMonth = Number(compactRiskMonthRange[2]);
    const startYear = fallbackDate.getFullYear();
    const endYear = endMonth < startMonth ? startYear + 1 : startYear;
    const start = validLocalDateKey(startYear, startMonth, 1);
    const end = validLocalDateKey(endYear, endMonth, new Date(endYear, endMonth, 0).getDate());
    if (start && end) return { start, end };
  }
  const shorthandMonthRange = value.match(/(?:^|[^\d])(\d{1,2})\s*[-—~～至到]\s*(\d{1,2})\s*月?\s*(?:底|月底)/);
  if (shorthandMonthRange) {
    const startMonth = Number(shorthandMonthRange[1]);
    const endMonth = Number(shorthandMonthRange[2]);
    const startYear = fallbackDate.getFullYear();
    const endYear = endMonth < startMonth ? startYear + 1 : startYear;
    const start = validLocalDateKey(startYear, startMonth, 1);
    const end = validLocalDateKey(endYear, endMonth, new Date(endYear, endMonth, 0).getDate());
    if (start && end) return { start, end };
  }
  const crossMonthMatch = value.match(/(?:((?:19|20)\d{2})\s*年\s*)?(\d{1,2})\s*月\s*(上旬|中旬|下旬)?\s*(?:到|至|—|-)\s*(?:((?:19|20)\d{2})\s*年\s*)?(\d{1,2})\s*月\s*(上旬|中旬|下旬)?/);
  if (crossMonthMatch) {
    const startYear = Number(crossMonthMatch[1]) || fallbackDate.getFullYear();
    const startMonth = Number(crossMonthMatch[2]);
    const startPeriod = crossMonthMatch[3] || '';
    const endYear = Number(crossMonthMatch[4]) || startYear;
    const endMonth = Number(crossMonthMatch[5]);
    const endPeriod = crossMonthMatch[6] || '';
    const periodStart = startPeriod === '中旬' ? 11 : startPeriod === '下旬' ? 21 : 1;
    const endMonthLastDay = new Date(endYear, endMonth, 0).getDate();
    const periodEnd = endPeriod === '上旬' ? 10 : endPeriod === '中旬' ? 20 : endMonthLastDay;
    const start = validLocalDateKey(startYear, startMonth, periodStart);
    const end = validLocalDateKey(endYear, endMonth, periodEnd);
    if (start && end) return { start, end };
  }
  const monthPeriodMatch = value.match(/(?:((?:19|20)\d{2})\s*年\s*)?(\d{1,2})\s*月\s*(上旬|中旬|下旬)/);
  if (monthPeriodMatch) {
    const year = Number(monthPeriodMatch[1]) || fallbackDate.getFullYear();
    const month = Number(monthPeriodMatch[2]);
    const period = monthPeriodMatch[3];
    const lastDay = new Date(year, month, 0).getDate();
    const bounds = period === '上旬'
      ? { start: 1, end: 10 }
      : period === '中旬'
        ? { start: 11, end: 20 }
        : { start: 21, end: lastDay };
    const start = validLocalDateKey(year, month, bounds.start);
    const end = validLocalDateKey(year, month, bounds.end);
    if (start && end) return { start, end };
  }
  if (/(下周|下星期)(?!\s*[1-7一二三四五六日天])/.test(value)) {
    const currentWeekday = fallbackDate.getDay() || 7;
    const start = new Date(fallbackDate);
    start.setDate(start.getDate() + (8 - currentWeekday));
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    return { start: dateKey(start), end: dateKey(end) };
  }
  const date = noteDateHintFromText(value, fallbackDate);
  return date ? { start: date, end: date } : null;
}

function noteDateFromText(text, fallbackDate = new Date()) {
  return noteDateRangeHintFromText(text, fallbackDate)?.start || dateKey(fallbackDate);
}

function smoothChartPath(points) {
  if (!points.length) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const previous = points[Math.max(0, index - 1)];
    const current = points[index];
    const next = points[index + 1];
    const after = points[Math.min(points.length - 1, index + 2)];
    const controlOneX = current.x + (next.x - previous.x) / 6;
    const controlOneY = current.y + (next.y - previous.y) / 6;
    const controlTwoX = next.x - (after.x - current.x) / 6;
    const controlTwoY = next.y - (after.y - current.y) / 6;
    path += ` C ${controlOneX} ${controlOneY}, ${controlTwoX} ${controlTwoY}, ${next.x} ${next.y}`;
  }
  return path;
}

function smoothMonotoneChartPath(points) {
  if (!points.length) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  const slopeBetween = (left, right) => {
    const span = right.x - left.x;
    return span > 0 ? (right.y - left.y) / span : null;
  };
  const monotoneTangent = (leftSlope, rightSlope, fallback) => {
    const left = Number.isFinite(leftSlope) ? leftSlope : fallback;
    const right = Number.isFinite(rightSlope) ? rightSlope : fallback;
    if (!Number.isFinite(left) || !Number.isFinite(right) || left * right <= 0) return 0;
    return (2 * left * right) / (left + right);
  };
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const current = points[index];
    const next = points[index + 1];
    const span = next.x - current.x;
    if (span <= 0) {
      path += ` L ${next.x} ${next.y}`;
      continue;
    }
    const segmentSlope = (next.y - current.y) / span;
    const previousSlope = index > 0 ? slopeBetween(points[index - 1], current) : segmentSlope;
    const followingSlope = index + 2 < points.length ? slopeBetween(next, points[index + 2]) : segmentSlope;
    let startTangent = monotoneTangent(previousSlope, segmentSlope, segmentSlope);
    let endTangent = monotoneTangent(segmentSlope, followingSlope, segmentSlope);
    if (Math.abs(segmentSlope) < 1e-9) {
      startTangent = 0;
      endTangent = 0;
    } else {
      const startRatio = startTangent / segmentSlope;
      const endRatio = endTangent / segmentSlope;
      const tangentLength = startRatio * startRatio + endRatio * endRatio;
      if (tangentLength > 9) {
        const scale = 3 / Math.sqrt(tangentLength);
        startTangent = scale * startRatio * segmentSlope;
        endTangent = scale * endRatio * segmentSlope;
      }
    }
    const controlSpan = span / 3;
    path += ` C ${current.x + controlSpan} ${current.y + startTangent * controlSpan}, ${next.x - controlSpan} ${next.y - endTangent * controlSpan}, ${next.x} ${next.y}`;
  }
  return path;
}

function smoothChartAreaPath(topPoints, bottomPoints) {
  if (!topPoints.length || !bottomPoints.length) return '';
  const bottomReversePath = smoothChartPath([...bottomPoints].reverse()).replace(/^M\s+/, 'L ');
  return `${smoothChartPath(topPoints)} ${bottomReversePath} Z`;
}

function collectChartPeakSignals(chartData, field, valueSign = 1) {
  const peaks = [];
  let index = 0;
  while (index < chartData.length) {
    const value = Number(chartData[index]?.[field] || 0);
    let runEnd = index;
    while (runEnd + 1 < chartData.length && Number(chartData[runEnd + 1]?.[field] || 0) === value) runEnd += 1;
    const previous = index > 0 ? Number(chartData[index - 1]?.[field] || 0) : -1;
    const next = runEnd + 1 < chartData.length ? Number(chartData[runEnd + 1]?.[field] || 0) : -1;
    if (value > 0 && value > previous && value > next) {
      const peakIndex = (index + runEnd) / 2;
      peaks.push({ index: peakIndex, startIndex: index, endIndex: runEnd, magnitude: value, value: value * valueSign });
    }
    index = runEnd + 1;
  }
  return peaks;
}

function NotesRiskChart({
  days,
  notes,
  eventNotes,
  cycleNotes,
  categoryCurves = [],
  customCurves = [],
  selectedCustomCurveNode,
  onCustomCurvePointAdd,
  onCustomCurvePointPreview,
  onCustomCurvePointCommit,
  onCustomCurvePointSelect,
  highlightedNoteId,
  onCurveNoteHighlight,
  onEventDoubleClick,
  riskLevels,
  riskRanges,
  riskCurveStyle = {},
  cycleCurveStyle = {},
  viewportWidth,
  sidebarWidth,
  dayWidth,
  marketCandles = [],
  marketInstrument,
  marketVisible,
  curvesVisible,
  curveOpacity,
  marketLoading,
  marketError,
  marketBoardOptions = [],
  marketSavedBoards = [],
  marketBoardQuery,
  onMarketIndexChange,
  onMarketBoardChange,
  onMarketBoardSearchChange,
  onMarketBoardAdd,
  onMarketBoardRemove,
  onMarketVisibleChange,
  onCurvesVisibleChange,
  onCurveOpacityChange,
}) {
  const [addingMarketBoard, setAddingMarketBoard] = useState(false);
  const [addingMarketBoardPending, setAddingMarketBoardPending] = useState(false);
  const submitMarketBoard = async () => {
    if (addingMarketBoardPending || !String(marketBoardQuery || '').trim()) return;
    setAddingMarketBoardPending(true);
    try {
      if (await onMarketBoardAdd?.(marketBoardQuery)) setAddingMarketBoard(false);
    } finally {
      setAddingMarketBoardPending(false);
    }
  };
  const width = Math.max(320, viewportWidth || 1000);
  const height = 168;
  const padding = { top: 20, bottom: 28 };
  const riskCurveColor = /^#[0-9a-f]{6}$/i.test(riskCurveStyle?.color || '') ? riskCurveStyle.color : '#f17bc1';
  const riskCurveDashArray = curveLineDashArray(riskCurveStyle?.lineStyle);
  const cycleCurveColor = /^#[0-9a-f]{6}$/i.test(cycleCurveStyle?.color || '') ? cycleCurveStyle.color : '#eecb53';
  const cycleCurveDashArray = curveLineDashArray(cycleCurveStyle?.lineStyle);
  const chartData = useMemo(() => days.map((day) => {
    const dayNotes = notes.filter((note) => {
      const range = riskRanges?.[note.id];
      const start = range?.start || noteDateKey(note);
      const end = range?.end || start;
      return day.key >= start && day.key <= end;
    });
    const levels = dayNotes.map((note) => noteRiskLevel(note.id, riskLevels));
    const risk = levels.filter((level) => level > 0).reduce((sum, level) => sum + level, 0);
    const opportunity = levels.filter((level) => level < 0).reduce((sum, level) => sum + Math.abs(level), 0);
    const cycleLevel = (cycleNotes || [])
      .filter((note) => {
        const start = note?.metadata?.cycle_start_date || noteDateKey(note);
        const end = note?.metadata?.cycle_end_date || start;
        return day.key >= start && day.key <= end;
      })
      .reduce((sum, note) => sum + Math.max(0, Math.min(3, Number(note?.metadata?.cycle_level) || 0)), 0);
    return { ...day, risk, opportunity, cycleLevel, net: risk - opportunity, count: dayNotes.length };
  }), [cycleNotes, days, notes, riskLevels, riskRanges]);
  const categoryCurveSeries = useMemo(() => categoryCurves.map((curve) => ({
    ...curve,
    values: days.map((day) => (curve.notes || []).reduce((sum, note) => {
      const setting = noteCategoryCurveSetting(note, curve.id);
      return day.key >= setting.start_date && day.key <= setting.end_date
        ? sum + setting.importance
        : sum;
    }, 0)),
  })), [categoryCurves, days]);
  const peakRisk = Math.max(0, ...chartData.map((day) => day.risk));
  const peakOpportunity = Math.max(0, ...chartData.map((day) => day.opportunity));
  const peakCycleLevel = Math.max(0, ...chartData.map((day) => day.cycleLevel));
  const peakCategoryLevel = Math.max(0, ...categoryCurveSeries.flatMap((curve) => curve.values));
  const peakCustomLevel = Math.max(0, ...customCurves.flatMap((curve) => curve.points.map((point) => Math.abs(point.value))));
  const scaleMax = Math.max(customCurves.length ? 6 : 1, peakRisk, peakOpportunity, peakCycleLevel, peakCategoryLevel, peakCustomLevel);
  const totalRisk = chartData.reduce((sum, day) => sum + day.risk, 0);
  const totalOpportunity = chartData.reduce((sum, day) => sum + day.opportunity, 0);
  const netScore = totalRisk - totalOpportunity;
  const plotHeight = height - padding.top - padding.bottom;
  const zeroY = padding.top + plotHeight / 2;
  const xForIndex = (index) => Math.min(width, sidebarWidth + dayWidth * (index + 0.5));
  const yForValue = (value) => zeroY - (value / scaleMax) * (plotHeight / 2);
  const zeroPoints = chartData.map((_, index) => ({ x: xForIndex(index), y: zeroY }));
  const riskPoints = chartData.map((day, index) => ({ x: xForIndex(index), y: yForValue(-day.risk) }));
  const opportunityPoints = chartData.map((day, index) => ({ x: xForIndex(index), y: yForValue(day.opportunity) }));
  const cyclePoints = chartData.map((day, index) => ({ x: xForIndex(index), y: yForValue(day.cycleLevel) }));
  const categoryCurvePoints = categoryCurveSeries.map((curve) => ({
    ...curve,
    points: curve.values.map((value, index) => ({ x: xForIndex(index), y: yForValue(value) })),
  }));
  const dayIndexByKey = new Map(days.map((day, index) => [day.key, index]));
  const customCurveRenderData = customCurves.map((curve) => {
    const allRenderPoints = curve.points.map((point) => ({
      ...point,
      x: sidebarWidth + dayWidth * (diffDays(days[0]?.key || point.date, point.date) + 0.5),
      y: yForValue(point.value),
    }));
    return {
      ...curve,
      allRenderPoints,
      renderPoints: allRenderPoints.filter((point) => dayIndexByKey.has(point.date)),
    };
  });
  const singlePointCustomCurveRenderData = customCurveRenderData.filter((curve) => curve.allRenderPoints.length === 1 && curve.renderPoints.length === 1);
  const customCurvePlotRight = Math.min(width, sidebarWidth + dayWidth * chartData.length);
  const customCurvePointFromPointer = (event) => {
    const svg = event.currentTarget.ownerSVGElement || event.currentTarget;
    const rect = svg?.getBoundingClientRect();
    if (!rect?.width || !rect?.height || !days.length) return null;
    const chartX = ((event.clientX - rect.left) / rect.width) * width;
    const chartY = ((event.clientY - rect.top) / rect.height) * height;
    const dayIndex = Math.max(0, Math.min(days.length - 1, Math.round((chartX - sidebarWidth) / dayWidth - 0.5)));
    const rawValue = ((zeroY - chartY) / (plotHeight / 2)) * scaleMax;
    return {
      date: days[dayIndex]?.key,
      value: Math.round(Math.max(-6, Math.min(6, rawValue)) * 10) / 10,
    };
  };
  const addCustomCurvePointNextTo = (curve, anchorPoint) => {
    const usedDates = new Set(curve.points.map((point) => point.date));
    const anchorIndex = dayIndexByKey.get(anchorPoint.date) ?? 0;
    let candidateDate = '';
    for (let distance = 1; distance < days.length && !candidateDate; distance += 1) {
      const nextDate = days[anchorIndex + distance]?.key;
      const previousDate = days[anchorIndex - distance]?.key;
      if (nextDate && !usedDates.has(nextDate)) candidateDate = nextDate;
      else if (previousDate && !usedDates.has(previousDate)) candidateDate = previousDate;
    }
    if (!candidateDate) {
      candidateDate = addDays(anchorPoint.date, 1);
      while (usedDates.has(candidateDate)) candidateDate = addDays(candidateDate, 1);
    }
    onCustomCurvePointAdd?.(curve.note.id, { date: candidateDate, value: anchorPoint.value });
  };
  const startCustomCurvePointDrag = (event, curve, point) => {
    event.preventDefault();
    event.stopPropagation();
    onCustomCurvePointSelect?.(curve.note.id, point.id);
    let latestPoint = { date: point.date, value: point.value };
    const sourceTarget = event.currentTarget;
    const pointerPoint = (pointerEvent) => customCurvePointFromPointer({
      clientX: pointerEvent.clientX,
      clientY: pointerEvent.clientY,
      currentTarget: sourceTarget,
    });
    const onPointerMove = (moveEvent) => {
      const next = pointerPoint(moveEvent);
      if (!next?.date) return;
      latestPoint = next;
      onCustomCurvePointPreview?.(curve.note.id, point.id, next);
    };
    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      onCustomCurvePointCommit?.(curve.note.id, point.id, latestPoint);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };
  const visibleMarketCandles = marketVisible
    ? marketCandles.filter((candle) => dayIndexByKey.has(candle.date))
    : [];
  const marketLow = visibleMarketCandles.length ? Math.min(...visibleMarketCandles.map((candle) => Number(candle.low))) : 0;
  const marketHigh = visibleMarketCandles.length ? Math.max(...visibleMarketCandles.map((candle) => Number(candle.high))) : 0;
  const marketSpan = Math.max(0.0001, marketHigh - marketLow);
  const marketTop = padding.top + 3;
  const marketBottom = height - padding.bottom - 2;
  const marketY = (value) => marketBottom - ((Number(value) - marketLow) / marketSpan) * (marketBottom - marketTop);
  // Keep every candle proportional to the timeline's current day slot. A fixed
  // upper bound made candles stay narrow while the date axis zoomed, leaving
  // increasingly large visual gaps between adjacent trading days.
  const marketBodyWidth = Math.max(0.6, dayWidth * 0.78);
  const marketCandleMarks = visibleMarketCandles.map((candle) => {
    const dayIndex = dayIndexByKey.get(candle.date);
    const openY = marketY(candle.open);
    const closeY = marketY(candle.close);
    return {
      ...candle,
      x: xForIndex(dayIndex),
      openY,
      closeY,
      highY: marketY(candle.high),
      lowY: marketY(candle.low),
      bodyY: Math.min(openY, closeY),
      bodyHeight: Math.max(1, Math.abs(closeY - openY)),
      rising: Number(candle.close) >= Number(candle.open),
    };
  });
  const eventDots = days.flatMap((day, dayIndex) => {
    const dayEvents = (eventNotes || [])
      .filter((note) => {
        const setting = noteEventSetting(note);
        return setting.importance > 0 && setting.startDate === day.key;
      })
      .sort((a, b) => noteEventSetting(b).importance - noteEventSetting(a).importance);
    const verticalSpacing = dayEvents.length > 1
      ? Math.min(10, Math.max(4, (zeroY - padding.top - 15) / (dayEvents.length - 1)))
      : 0;
    return dayEvents.map((note, eventIndex) => {
      const eventSetting = noteEventSetting(note);
      return {
        note,
        eventSetting,
        x: xForIndex(dayIndex),
        y: zeroY - 10 - eventIndex * verticalSpacing,
        markerWidth: 2.2 + eventSetting.importance * 0.75,
        markerHeight: 2.6 + eventSetting.importance * 1.1,
      };
    });
  });
  const highlightedNote = [...(notes || []), ...(eventNotes || []), ...(cycleNotes || [])]
    .find((note) => note.id === highlightedNoteId);
  const highlightedRiskLevel = highlightedNote ? noteRiskLevel(highlightedNote.id, riskLevels) : 0;
  const highlightedRiskRange = highlightedNote ? riskRanges?.[highlightedNote.id] : null;
  const highlightedRiskStart = highlightedRiskRange?.start || (highlightedNote ? noteDateKey(highlightedNote) : '');
  const highlightedRiskEnd = highlightedRiskRange?.end || highlightedRiskStart;
  const highlightedCycleLevel = Math.max(0, Math.min(3, Number(highlightedNote?.metadata?.cycle_level) || 0));
  const highlightedCycleStart = highlightedNote?.metadata?.cycle_start_date || (highlightedNote ? noteDateKey(highlightedNote) : '');
  const highlightedCycleEnd = highlightedNote?.metadata?.cycle_end_date || highlightedCycleStart;
  const highlightedRiskPoints = chartData.map((day, index) => ({
    x: xForIndex(index),
    y: yForValue(day.key >= highlightedRiskStart && day.key <= highlightedRiskEnd ? -highlightedRiskLevel : 0),
  }));
  const highlightedCyclePoints = chartData.map((day, index) => ({
    x: xForIndex(index),
    y: yForValue(day.key >= highlightedCycleStart && day.key <= highlightedCycleEnd ? highlightedCycleLevel : 0),
  }));
  const highlightNotesAtCurvePoint = (event, curveType, curveConfig = null) => {
    const svg = event.currentTarget.ownerSVGElement;
    const rect = svg?.getBoundingClientRect();
    if (!rect?.width || !days.length) return;
    const chartX = ((event.clientX - rect.left) / rect.width) * width;
    const dayIndex = Math.max(0, Math.min(days.length - 1, Math.round((chartX - sidebarWidth) / dayWidth - 0.5)));
    const dayKey = days[dayIndex]?.key;
    if (!dayKey) return;
    const activeInRange = (note, startField, endField) => {
      const start = note?.metadata?.[startField] || noteDateKey(note);
      const end = note?.metadata?.[endField] || start;
      return dayKey >= start && dayKey <= end;
    };
    let linkedNotes = [];
    if (curveType === 'risk' || curveType === 'opportunity') {
      linkedNotes = (notes || []).filter((note) => {
        const range = riskRanges?.[note.id];
        const start = range?.start || noteDateKey(note);
        const end = range?.end || start;
        const level = noteRiskLevel(note.id, riskLevels);
        return dayKey >= start && dayKey <= end && (curveType === 'risk' ? level > 0 : level < 0);
      });
    } else if (curveType === 'event') {
      linkedNotes = (eventNotes || []).filter((note) => {
        const setting = noteEventSetting(note);
        return setting.enabled && dayKey >= setting.startDate && dayKey <= setting.endDate;
      });
    } else if (curveType === 'cycle') {
      linkedNotes = (cycleNotes || []).filter((note) => Number(note?.metadata?.cycle_level) > 0 && activeInRange(note, 'cycle_start_date', 'cycle_end_date'));
    } else if (curveType === 'category' && curveConfig) {
      linkedNotes = (curveConfig.notes || []).filter((note) => {
        const setting = noteCategoryCurveSetting(note, curveConfig.id);
        return setting.importance > 0 && dayKey >= setting.start_date && dayKey <= setting.end_date;
      });
    }
    onCurveNoteHighlight?.({
      ids: linkedNotes.map((note) => note.id),
      tone: curveType,
      ...(curveConfig?.color ? { color: curveConfig.color } : {}),
    });
  };
  const clearCurveNoteHighlight = () => onCurveNoteHighlight?.({ ids: [], tone: '' });
  const riskPeakSignals = collectChartPeakSignals(chartData, 'risk', -1);
  const opportunityPeakSignals = collectChartPeakSignals(chartData, 'opportunity', 1);
  const tickIndexes = Array.from(new Set([0, Math.floor((chartData.length - 1) / 2), chartData.length - 1])).filter((index) => index >= 0);
  const balanceStatus = netScore > 0 ? `风险占优 +${netScore}` : netScore < 0 ? `机会占优 ${netScore}` : '风险机会平衡';

  return (
    <section className="notesRiskOverview" aria-label={`笔记风险机会趋势，风险${totalRisk}，机会${totalOpportunity}，净值${netScore}`}>
      <div className="notesRiskHead">
        <div>
          <b>全局风险提示</b>
          <span>{balanceStatus} · 风险 +{totalRisk} · 机会 -{totalOpportunity} · 风险类型 {notes.length} 条</span>
        </div>
        <div className="notesRiskLegend" aria-label="图例">
          <span><i className="notesRiskLegendCycle" style={{ background: cycleCurveColor }} />产业链周期 1～3级</span>
          <span><i className="notesRiskLegendEvent" />事件倒三角 1～3级</span>
          <span><i className="notesRiskLegendHigh" style={{ background: riskCurveColor }} />↓ +1～+3 风险</span>
          <span><i className="notesRiskLegendBase" />↑ -1～-3 机会</span>
          {categoryCurves.map((curve) => <span key={curve.id}><i style={{ background: curve.color }} />{curve.label}</span>)}
          {customCurves.map((curve) => <span key={`custom-${curve.note.id}`}><i className="notesRiskLegendCustom" style={{ background: curve.color }} />{curve.label} · 自定义</span>)}
        </div>
      </div>
      <aside className="notesMarketControls" style={{ width: `${Math.max(96, sidebarWidth - 16)}px` }}>
        <label>
          <span>大盘</span>
          <select value={marketInstrument?.kind === 'index' ? marketInstrument.secid : ''} onChange={(event) => onMarketIndexChange?.(event.target.value)}>
            <option value="" disabled>选择指数</option>
            {NOTES_MARKET_INDEX_OPTIONS.map((item) => <option key={item.secid} value={item.secid}>{item.name}</option>)}
          </select>
        </label>
        <label className="notesMarketBoardSelect">
          <span>板块</span>
          <select
            value={marketInstrument?.kind !== 'index' ? marketInstrument?.secid || '' : ''}
            onChange={(event) => onMarketBoardChange?.(event.target.value)}
          >
            <option value="">{marketSavedBoards.length ? '选择板块' : '先添加板块'}</option>
            {marketSavedBoards.map((item) => <option key={item.secid} value={item.secid}>{item.name}</option>)}
          </select>
          <button type="button" aria-label="添加板块" title="搜索并添加板块" onClick={() => setAddingMarketBoard((current) => !current)}>＋</button>
          <button
            type="button"
            aria-label="删除当前板块"
            title={marketInstrument?.kind !== 'index' ? `删除 ${marketInstrument?.name || '当前板块'}` : '请先选择要删除的板块'}
            disabled={marketInstrument?.kind === 'index' || !marketInstrument?.secid}
            onClick={() => onMarketBoardRemove?.(marketInstrument.secid)}
          >－</button>
        </label>
        {addingMarketBoard ? (
          <div className="notesMarketBoardAdder">
            <input
              list="notes-market-board-options"
              value={marketBoardQuery || ''}
              onChange={(event) => onMarketBoardSearchChange?.(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                submitMarketBoard();
              }}
              placeholder="搜索板块名称"
              autoFocus
            />
            <button type="button" disabled={addingMarketBoardPending || !String(marketBoardQuery || '').trim()} onClick={submitMarketBoard}>
              {addingMarketBoardPending ? '搜索中' : '添加'}
            </button>
          <datalist id="notes-market-board-options">
            {marketBoardOptions.map((item) => <option key={item.secid} value={item.name}>{item.kind === 'concept' ? '概念' : '行业'}</option>)}
          </datalist>
          </div>
        ) : null}
        <button type="button" onClick={() => onMarketVisibleChange?.(!marketVisible)}>{marketVisible ? '隐藏 K线' : '显示 K线'}</button>
        <button type="button" onClick={() => onCurvesVisibleChange?.(!curvesVisible)}>{curvesVisible ? '隐藏曲线' : '显示曲线'}</button>
        <label className="notesMarketOpacityControl">
          <span>透明</span>
          <input
            type="range"
            min="10"
            max="100"
            step="5"
            value={curveOpacity}
            aria-label="曲线透明度"
            onChange={(event) => onCurveOpacityChange?.(Number(event.target.value))}
          />
          <output>{curveOpacity}%</output>
        </label>
        <small title={marketError || marketInstrument?.name || ''}>
          {marketLoading ? '行情载入中…' : marketError ? '行情暂不可用' : marketInstrument?.name || '未选择行情'}
        </small>
      </aside>
      <svg className="notesRiskChart" viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby="notes-risk-chart-title notes-risk-chart-desc" preserveAspectRatio="none">
        <title id="notes-risk-chart-title">笔记风险趋势图</title>
        <desc id="notes-risk-chart-desc">黄色曲线表示产业链周期，橙色倒三角表示事件，风险曲线位于零轴下方且风险越高越红，绿色机会位于零轴上方。</desc>
        <defs>
          <linearGradient id="notes-risk-base-fill" gradientUnits="userSpaceOnUse" x1="0" y1={zeroY} x2="0" y2={padding.top}>
            <stop offset="0%" stopColor="#2f7659" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#58d69a" stopOpacity="0.48" />
          </linearGradient>
          <linearGradient id="notes-risk-high-fill" gradientUnits="userSpaceOnUse" x1="0" y1={zeroY} x2="0" y2={height - padding.bottom}>
            <stop offset="0%" stopColor={riskCurveColor} stopOpacity="0.1" />
            <stop offset="72%" stopColor={riskCurveColor} stopOpacity="0.55" />
            <stop offset="100%" stopColor="#ff263d" stopOpacity="0.68" />
          </linearGradient>
          <linearGradient id="notes-risk-high-line" gradientUnits="userSpaceOnUse" x1="0" y1={zeroY} x2="0" y2={height - padding.bottom}>
            <stop offset="0%" stopColor={riskCurveColor} />
            <stop offset="76%" stopColor={riskCurveColor} />
            <stop offset="100%" stopColor="#ff263d" />
          </linearGradient>
          <linearGradient id="notes-risk-cycle-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={cycleCurveColor} stopOpacity="0.5" />
            <stop offset="100%" stopColor={cycleCurveColor} stopOpacity="0.08" />
          </linearGradient>
          <clipPath id="notes-risk-custom-curve-clip">
            <rect x={sidebarWidth} y="0" width={Math.max(0, customCurvePlotRight - sidebarWidth)} height={height} />
          </clipPath>
        </defs>
        {[-1, -0.5, 0, 0.5, 1].map((ratio) => (
          ratio === 0 && !curvesVisible
            ? null
            : <line key={ratio} className={ratio === 0 ? 'notesRiskZeroLine' : 'notesRiskGridLine'} x1={sidebarWidth} x2={Math.min(width, sidebarWidth + dayWidth * chartData.length)} y1={yForValue(scaleMax * ratio)} y2={yForValue(scaleMax * ratio)} />
        ))}
        {marketCandleMarks.length ? (
          <g className="notesMarketKlineLayer" aria-label={`${marketInstrument?.name || '行情'} 日K线`}>
            {marketCandleMarks.map((candle) => (
              <g className={candle.rising ? 'notesMarketCandle notesMarketCandleUp' : 'notesMarketCandle notesMarketCandleDown'} key={candle.date}>
                <line x1={candle.x} x2={candle.x} y1={candle.highY} y2={candle.lowY} />
                <rect x={candle.x - marketBodyWidth / 2} y={candle.bodyY} width={marketBodyWidth} height={candle.bodyHeight}>
                  <title>{`${candle.date} ${marketInstrument?.name || ''}：开 ${candle.open}，高 ${candle.high}，低 ${candle.low}，收 ${candle.close}`}</title>
                </rect>
              </g>
            ))}
          </g>
        ) : null}
        {curvesVisible ? (
          <g className="notesRiskCurveLayers" style={{ opacity: Math.max(0.1, Math.min(1, Number(curveOpacity) / 100)) }}>
            <path className="notesRiskCycleArea" d={smoothChartAreaPath(cyclePoints, zeroPoints)} />
            <path className="notesRiskCycleLine" d={smoothChartPath(cyclePoints)} style={{ stroke: cycleCurveColor, strokeDasharray: cycleCurveDashArray || undefined, strokeOpacity: 0.82 }} />
            {categoryCurvePoints.filter((curve) => curve.values.some((value) => value > 0)).map((curve) => (
              <path
                className="notesRiskCategoryCurveLine"
                d={smoothChartPath(curve.points)}
                key={`category-curve-${curve.id}`}
                style={{ stroke: curve.color, strokeDasharray: curveLineDashArray(curve.lineStyle) || undefined }}
              />
            ))}
            {singlePointCustomCurveRenderData.map((curve) => (
              <line
                className="notesRiskCustomCurveSingleGuide"
                key={`custom-curve-single-guide-${curve.note.id}`}
                x1={sidebarWidth}
                x2={customCurvePlotRight}
                y1={curve.renderPoints[0].y}
                y2={curve.renderPoints[0].y}
                style={{ stroke: curve.color }}
              />
            ))}
            {customCurveRenderData.filter((curve) => curve.allRenderPoints.length >= 2).map((curve) => (
              <path
                className="notesRiskCustomCurveLine"
                d={smoothMonotoneChartPath(curve.allRenderPoints)}
                key={`custom-curve-${curve.note.id}`}
                clipPath="url(#notes-risk-custom-curve-clip)"
                style={{ stroke: curve.color, strokeDasharray: curveLineDashArray(curve.lineStyle) || undefined }}
              />
            ))}
            <path className="notesRiskHighArea" d={smoothChartAreaPath(zeroPoints, riskPoints)} />
            <path className="notesRiskBaseArea" d={smoothChartAreaPath(opportunityPoints, zeroPoints)} />
            <path className="notesRiskHighLine" d={smoothChartPath(riskPoints)} style={{ strokeDasharray: riskCurveDashArray || undefined }} />
            <path className="notesRiskBaseLine" d={smoothChartPath(opportunityPoints)} style={{ strokeDasharray: riskCurveDashArray || undefined }} />
            {highlightedRiskLevel > 0 ? <path className="notesRiskHoverArea notesRiskHoverAreaRisk" d={smoothChartAreaPath(zeroPoints, highlightedRiskPoints)} style={{ fill: riskCurveColor }} /> : null}
            {highlightedRiskLevel < 0 ? <path className="notesRiskHoverArea notesRiskHoverAreaOpportunity" d={smoothChartAreaPath(highlightedRiskPoints, zeroPoints)} /> : null}
            {highlightedCycleLevel > 0 ? <path className="notesRiskHoverArea notesRiskHoverAreaCycle" d={smoothChartAreaPath(highlightedCyclePoints, zeroPoints)} style={{ fill: cycleCurveColor }} /> : null}
            {customCurveRenderData
              .filter((curve) => curve.note.id === highlightedNoteId && curve.allRenderPoints.length >= 2)
              .map((curve) => (
                <path
                  className="notesRiskCustomCurveHighlighted"
                  d={smoothMonotoneChartPath(curve.allRenderPoints)}
                  key={`custom-curve-highlight-${curve.note.id}`}
                  clipPath="url(#notes-risk-custom-curve-clip)"
                  style={{
                    stroke: curve.color,
                    strokeDasharray: curveLineDashArray(curve.lineStyle) || undefined,
                    '--custom-curve-color': curve.color,
                  }}
                />
              ))}
            <path className="notesRiskCurveHitArea" d={smoothChartPath(riskPoints)} onPointerMove={(event) => highlightNotesAtCurvePoint(event, 'risk')} onPointerLeave={clearCurveNoteHighlight} />
            <path className="notesRiskCurveHitArea" d={smoothChartPath(opportunityPoints)} onPointerMove={(event) => highlightNotesAtCurvePoint(event, 'opportunity')} onPointerLeave={clearCurveNoteHighlight} />
            <path className="notesRiskCurveHitArea" d={smoothChartPath(cyclePoints)} onPointerMove={(event) => highlightNotesAtCurvePoint(event, 'cycle')} onPointerLeave={clearCurveNoteHighlight} />
            {categoryCurvePoints.filter((curve) => curve.values.some((value) => value > 0)).map((curve) => (
              <path
                className="notesRiskCurveHitArea"
                d={smoothChartPath(curve.points)}
                key={`category-curve-hit-${curve.id}`}
                onPointerMove={(event) => highlightNotesAtCurvePoint(event, 'category', curve)}
                onPointerLeave={clearCurveNoteHighlight}
              />
            ))}
            {singlePointCustomCurveRenderData.map((curve) => (
              <line
                className="notesRiskCustomCurveHitArea"
                key={`custom-curve-single-hit-${curve.note.id}`}
                x1={sidebarWidth}
                x2={customCurvePlotRight}
                y1={curve.renderPoints[0].y}
                y2={curve.renderPoints[0].y}
                onDoubleClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  const point = customCurvePointFromPointer(event);
                  if (point?.date) onCustomCurvePointAdd?.(curve.note.id, point);
                }}
              >
                <title>当前只有一个可见节点，双击虚线添加第二个节点</title>
              </line>
            ))}
            {customCurveRenderData.filter((curve) => curve.allRenderPoints.length >= 2).map((curve) => (
              <path
                className="notesRiskCustomCurveHitArea"
                d={smoothMonotoneChartPath(curve.allRenderPoints)}
                key={`custom-curve-hit-${curve.note.id}`}
                clipPath="url(#notes-risk-custom-curve-clip)"
                onDoubleClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  const point = customCurvePointFromPointer(event);
                  if (point?.date) onCustomCurvePointAdd?.(curve.note.id, point);
                }}
              >
                <title>双击添加节点</title>
              </path>
            ))}
            {riskPeakSignals.map((peakSignal) => (
              <g className="notesRiskPeakMarker notesRiskPeakMarkerRisk" aria-label={`风险峰值 ${peakSignal.magnitude}`} key={`risk-peak-${peakSignal.index}`}>
                <line x1={xForIndex(peakSignal.index)} x2={xForIndex(peakSignal.index)} y1={yForValue(peakSignal.value)} y2={height + 48} style={{ stroke: riskCurveColor }} />
              </g>
            ))}
            {opportunityPeakSignals.map((peakSignal) => (
              <g className="notesRiskPeakMarker notesRiskPeakMarkerOpportunity" aria-label={`机会峰值 ${peakSignal.magnitude}`} key={`opportunity-peak-${peakSignal.index}`}>
                <line x1={xForIndex(peakSignal.index)} x2={xForIndex(peakSignal.index)} y1={yForValue(peakSignal.value)} y2={height + 48} />
              </g>
            ))}
            {chartData.map((day, index) => (
              <circle className="notesRiskHitPoint" key={day.key} cx={xForIndex(index)} cy={yForValue(-day.net)} r="9">
                <title>{day.key}：{day.count} 条笔记，风险 +{day.risk}，机会 -{day.opportunity}，净值 {day.net > 0 ? `+${day.net}` : day.net}</title>
              </circle>
            ))}
          </g>
        ) : null}
        {tickIndexes.map((index) => (
          <text className="notesRiskAxisLabel" key={chartData[index]?.key} x={xForIndex(index)} y={height - 7} textAnchor="middle">
            {chartData[index]?.key?.slice(5)}
          </text>
        ))}
        {curvesVisible ? eventDots.map(({ note, eventSetting, x, y, markerWidth, markerHeight }) => (
          <polygon
            className={`notesRiskEventMarker notesRiskEventMarker-${eventSetting.importance} ${highlightedNoteId === note.id ? 'notesRiskEventMarkerHighlighted' : ''}`}
            key={`event-dot-${note.id}`}
            points={`${x - markerWidth},${y - markerHeight / 2} ${x + markerWidth},${y - markerHeight / 2} ${x},${y + markerHeight / 2}`}
            onPointerEnter={() => onCurveNoteHighlight?.({ ids: [note.id], tone: 'event' })}
            onPointerLeave={clearCurveNoteHighlight}
            onDoubleClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onEventDoubleClick?.(note);
            }}
          >
            <title>{`${noteTitle(note)} · ${eventSetting.startDate}${eventSetting.endDate !== eventSetting.startDate ? ` 至 ${eventSetting.endDate}` : ''} · ${eventSetting.importance}级 · 双击定位标签`}</title>
          </polygon>
        )) : null}
        {curvesVisible ? customCurveRenderData.flatMap((curve) => curve.renderPoints.map((point) => (
          <g
            className="notesRiskCustomCurveNodeLayer"
            key={`custom-curve-node-${curve.note.id}-${point.id}`}
            style={{ '--custom-curve-color': curve.color }}
          >
            <circle
              className="notesRiskCustomCurveNodeHit"
              cx={point.x}
              cy={point.y}
              r="9"
              onPointerDown={(event) => startCustomCurvePointDrag(event, curve, point)}
              onClick={(event) => {
                event.stopPropagation();
                onCustomCurvePointSelect?.(curve.note.id, point.id);
              }}
              onDoubleClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                addCustomCurvePointNextTo(curve, point);
              }}
            >
              <title>{`${curve.label} · ${point.date} · ${point.value}级；拖拽调整，点击查看详情${curve.allRenderPoints.length === 1 ? '，双击添加第二个节点' : ''}`}</title>
            </circle>
            <circle
              className={`notesRiskCustomCurveNode ${selectedCustomCurveNode?.noteId === curve.note.id && selectedCustomCurveNode?.nodeId === point.id ? 'notesRiskCustomCurveNodeSelected' : ''}`}
              cx={point.x}
              cy={point.y}
              r={selectedCustomCurveNode?.noteId === curve.note.id && selectedCustomCurveNode?.nodeId === point.id ? 4.2 : 2}
            />
          </g>
        ))) : null}
      </svg>
    </section>
  );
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

function NotesPage({ searchTarget, onOpenIndustryLabel, industryCycleOptions = [] }) {
  const initialTimelineState = useMemo(() => readNotesTimelineState(), []);
  const initialMarketKlineState = useMemo(() => readNotesMarketKlineState(), []);
  const [month, setMonth] = useState(() => initialTimelineState.month);
  const [rangeStart, setRangeStart] = useState(() => initialTimelineState.rangeStart);
  const [rangeEnd, setRangeEnd] = useState(() => initialTimelineState.rangeEnd);
  const [showGlobalRange, setShowGlobalRange] = useState(() => initialTimelineState.showGlobalRange);
  const [manualGlobalBounds, setManualGlobalBounds] = useState(() => initialTimelineState.manualGlobalBounds);
  const [marketKlineState, setMarketKlineState] = useState(initialMarketKlineState);
  const [marketInstruments, setMarketInstruments] = useState(NOTES_MARKET_INDEX_OPTIONS);
  const [marketCandles, setMarketCandles] = useState([]);
  const [marketKlineLoading, setMarketKlineLoading] = useState(false);
  const [marketKlineError, setMarketKlineError] = useState('');
  const [marketKlineRefreshKey, setMarketKlineRefreshKey] = useState(0);
  const [notes, setNotes] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [selectedNote, setSelectedNote] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notesOverview, setNotesOverview] = useState(null);
  const [notesOverviewLoading, setNotesOverviewLoading] = useState(false);
  const [notesOverviewError, setNotesOverviewError] = useState('');
  const [draggingOverviewLabel, setDraggingOverviewLabel] = useState(null);
  const [overviewLabelDropTarget, setOverviewLabelDropTarget] = useState('');
  const notesOverviewAutoRequestedRef = useRef(false);
  const [addingNoteCategoryId, setAddingNoteCategoryId] = useState('');
  const [categoryNoteDraft, setCategoryNoteDraft] = useState('');
  const [savingNoteId, setSavingNoteId] = useState('');
  const [processingNoteId, setProcessingNoteId] = useState('');
  const [noteCompanyRequest, setNoteCompanyRequest] = useState(null);
  const [savingNoteCompany, setSavingNoteCompany] = useState(false);
  const [noteCompanyError, setNoteCompanyError] = useState('');
  const [expandedNoteCompanyIds, setExpandedNoteCompanyIds] = useState([]);
  const [notesRankMode, setNotesRankMode] = useState('priority');
  const [activeNoteRankFilter, setActiveNoteRankFilter] = useState(null);
  const [notesRankCollapsed, setNotesRankCollapsed] = useState(readNotesRankCollapsed);
  const [notesRankWidth, setNotesRankWidth] = useState(readNotesRankWidth);
  const [notesTimelineRowOrder, setNotesTimelineRowOrder] = useState(readNotesTimelineRowOrder);
  const [notesTimelineNoteOrder, setNotesTimelineNoteOrder] = useState(readNotesTimelineNoteOrder);
  const [notesTimelineCustomCategories, setNotesTimelineCustomCategories] = useState(readNotesTimelineCustomCategories);
  const [notesTimelineCategoryAssignments, setNotesTimelineCategoryAssignments] = useState(() => (
    readNotesTimelineObject(NOTES_TIMELINE_CATEGORY_ASSIGNMENTS_STORAGE_KEY)
  ));
  const [notesTimelineCollapsedRows, setNotesTimelineCollapsedRows] = useState(() => (
    readNotesTimelineObject(NOTES_TIMELINE_COLLAPSED_ROWS_STORAGE_KEY)
  ));
  const [notesTimelineCategoryLabels, setNotesTimelineCategoryLabels] = useState(() => (
    readNotesTimelineObject(NOTES_TIMELINE_CATEGORY_LABELS_STORAGE_KEY)
  ));
  const [notesTimelineCategoryColors, setNotesTimelineCategoryColors] = useState(() => (
    readNotesTimelineObject(NOTES_TIMELINE_CATEGORY_COLORS_STORAGE_KEY)
  ));
  const [notesTimelineCategoryCurves, setNotesTimelineCategoryCurves] = useState(() => (
    readNotesTimelineObject(NOTES_TIMELINE_CATEGORY_CURVES_STORAGE_KEY)
  ));
  const [notesTimelineCategoryLineStyles, setNotesTimelineCategoryLineStyles] = useState(() => (
    readNotesTimelineObject(NOTES_TIMELINE_CATEGORY_LINE_STYLES_STORAGE_KEY)
  ));
  const [notesTimelineCategoryCurveVisibility, setNotesTimelineCategoryCurveVisibility] = useState(() => (
    readNotesTimelineObject(NOTES_TIMELINE_CATEGORY_CURVE_VISIBILITY_STORAGE_KEY)
  ));
  const [selectedTimelineCategoryId, setSelectedTimelineCategoryId] = useState('');
  const [notesRiskLevels, setNotesRiskLevels] = useState(() => (
    readNotesTimelineObject(NOTES_RISK_LEVELS_STORAGE_KEY)
  ));
  const [notesRiskRanges, setNotesRiskRanges] = useState(() => (
    readNotesTimelineObject(NOTES_RISK_RANGES_STORAGE_KEY)
  ));
  const [draggingTimelineRowId, setDraggingTimelineRowId] = useState('');
  const [timelineRowDropTargetId, setTimelineRowDropTargetId] = useState('');
  const [draggingTimelineNote, setDraggingTimelineNote] = useState(null);
  const [timelineNoteDropTarget, setTimelineNoteDropTarget] = useState(null);
  const [highlightedTimelineNoteId, setHighlightedTimelineNoteId] = useState('');
  const [curveLinkedNotes, setCurveLinkedNotes] = useState({ ids: [], tone: '' });
  const [selectedCustomCurveNode, setSelectedCustomCurveNode] = useState(null);
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const customCurveSaveQueueRef = useRef({});
  const rawTextSaveTimerRef = useRef(null);
  const rawTextSaveQueueRef = useRef(Promise.resolve());
  const latestRawTextRef = useRef({ noteId: '', text: '', dirty: false });
  const notesTimelineBoardRef = useRef(null);
  const notesScrollTrackRef = useRef(null);
  const riskDateSyncRef = useRef(new Set());
  const marketKlineForceRefreshRef = useRef(false);
  const showGlobalRangeRef = useRef(initialTimelineState.showGlobalRange);
  const [notesViewportWidth, setNotesViewportWidth] = useState(980);
  const [notesScrollControlPosition, setNotesScrollControlPosition] = useState({ left: 0, top: 0, width: 0, visible: false });

  useEffect(() => {
    const collapseCompanyLists = (event) => {
      if (event.target.closest?.('.notesTimelineNoteCompanyToggle, .notesTimelineNoteCompanyPopover')) return;
      setExpandedNoteCompanyIds([]);
    };
    document.addEventListener('pointerdown', collapseCompanyLists);
    return () => document.removeEventListener('pointerdown', collapseCompanyLists);
  }, []);

  useEffect(() => {
    const flushLatestRawText = () => {
      const draft = latestRawTextRef.current;
      if (!draft.dirty || !draft.noteId) return;
      fetch(`/api/notes/${encodeURIComponent(draft.noteId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw_text: draft.text, ai_status: 'pending' }),
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener('pagehide', flushLatestRawText);
    return () => {
      if (rawTextSaveTimerRef.current) window.clearTimeout(rawTextSaveTimerRef.current);
      flushLatestRawText();
      window.removeEventListener('pagehide', flushLatestRawText);
    };
  }, []);

  useEffect(() => {
    if (!selectedCustomCurveNode) return undefined;
    const clearCustomCurveNodeSelection = (event) => {
      if (event.target.closest?.('.notesRiskCustomCurveNodeLayer, .noteDetailGroupCustomCurve')) return;
      setSelectedCustomCurveNode(null);
    };
    document.addEventListener('pointerdown', clearCustomCurveNodeSelection);
    return () => document.removeEventListener('pointerdown', clearCustomCurveNodeSelection);
  }, [selectedCustomCurveNode]);
  const notesTimelineSidebarWidth = 190;
  const dataGlobalBounds = useMemo(() => {
    const noteIds = new Set(notes.map((note) => note.id));
    const keys = notes.map(noteDateKey).filter(Boolean);
    notes.forEach((note) => {
      const eventDate = String(note?.metadata?.event_start_date || '');
      if (/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) keys.push(eventDate);
      const eventEndDate = String(note?.metadata?.event_end_date || '');
      if (/^\d{4}-\d{2}-\d{2}$/.test(eventEndDate)) keys.push(eventEndDate);
      const cycleDate = String(note?.metadata?.cycle_start_date || '');
      if (/^\d{4}-\d{2}-\d{2}$/.test(cycleDate)) keys.push(cycleDate);
      const cycleEndDate = String(note?.metadata?.cycle_end_date || '');
      if (/^\d{4}-\d{2}-\d{2}$/.test(cycleEndDate)) keys.push(cycleEndDate);
      Object.values(note?.metadata?.timeline_category_curves || {}).forEach((curve) => {
        const curveStartDate = String(curve?.start_date || '');
        const curveEndDate = String(curve?.end_date || '');
        if (/^\d{4}-\d{2}-\d{2}$/.test(curveStartDate)) keys.push(curveStartDate);
        if (/^\d{4}-\d{2}-\d{2}$/.test(curveEndDate)) keys.push(curveEndDate);
      });
      (note?.metadata?.custom_curve?.points || []).forEach((point) => {
        const pointDate = String(point?.date || '');
        if (/^\d{4}-\d{2}-\d{2}$/.test(pointDate)) keys.push(pointDate);
      });
    });
    Object.entries(notesRiskRanges).forEach(([noteId, range]) => {
      if (!noteIds.has(noteId)) return;
      if (range?.start) keys.push(range.start);
      if (range?.end) keys.push(range.end);
    });
    if (!keys.length) return monthRangeForDate(new Date());
    keys.sort();
    return { start: keys[0], end: keys[keys.length - 1] };
  }, [notes, notesRiskRanges]);
  const globalBounds = manualGlobalBounds || dataGlobalBounds;
  const clampedRangeStart = rangeStart;
  const normalizedRangeEnd = rangeEnd < clampedRangeStart ? clampedRangeStart : rangeEnd;
  useEffect(() => {
    if (!showGlobalRange || !showGlobalRangeRef.current) return;
    setRangeStart(globalBounds.start);
    setRangeEnd(globalBounds.end);
    setMonth(globalBounds.start.slice(0, 7));
  }, [globalBounds.end, globalBounds.start, showGlobalRange]);
  const days = useMemo(() => buildTimelineDays(clampedRangeStart, normalizedRangeEnd), [clampedRangeStart, normalizedRangeEnd]);
  const visibleDayCount = Math.max(1, days.length);
  const notesAvailableWidth = Math.max(1, notesViewportWidth - notesTimelineSidebarWidth);
  const notesTimelineDayWidth = Math.max(1, Math.floor(notesAvailableWidth / visibleDayCount));
  const notesTimelineDateMode = notesTimelineDayWidth < 30 ? 'tiny' : notesTimelineDayWidth < 58 ? 'compact' : 'full';
  const notesTimelineCardOverhang = 460;
  const notesTimelineNoteStep = 38;
  const notesTimelineCollapsedNoteHeight = 32;
  const notesTimelineNoteGap = 6;
  const notesTimelineDayFooterHeight = 16;
  const notesTimelineDayGroupGap = 14;
  const notesTimelineTrackWidth = days.length * notesTimelineDayWidth + notesTimelineCardOverhang;
  const notesTimelineGridTemplate = `repeat(${days.length}, ${notesTimelineDayWidth}px)`;
  const notesTimelineLayoutTemplate = `${notesTimelineSidebarWidth}px ${notesTimelineTrackWidth}px`;
  const notesInRangeAll = useMemo(() => notes.filter((note) => {
    const range = notesRiskRanges[note.id];
    const timelineRange = noteTimelineRange(note, range);
    return timelineRange.end >= clampedRangeStart && timelineRange.start <= normalizedRangeEnd;
  }), [notes, notesRiskRanges, clampedRangeStart, normalizedRangeEnd]);
  const notesRankItems = useMemo(() => buildNoteRankItems(
    notesRankMode === 'priority' ? notes : notesInRangeAll,
    notesRankMode,
  ), [notes, notesInRangeAll, notesRankMode]);
  const rankedNotes = useMemo(() => (
    activeNoteRankFilter ? notes.filter((note) => noteMatchesRankFilter(note, activeNoteRankFilter)) : notes
  ), [activeNoteRankFilter, notes]);
  const notesInRange = useMemo(() => rankedNotes.filter((note) => {
    const range = notesRiskRanges[note.id];
    const timelineRange = noteTimelineRange(note, range);
    return timelineRange.end >= clampedRangeStart && timelineRange.start <= normalizedRangeEnd;
  }), [rankedNotes, notesRiskRanges, clampedRangeStart, normalizedRangeEnd]);
  const eventNotesInRange = useMemo(() => notes.filter((note) => {
    const setting = noteEventSetting(note);
    return setting.enabled && setting.endDate >= clampedRangeStart && setting.startDate <= normalizedRangeEnd;
  }), [clampedRangeStart, normalizedRangeEnd, notes]);
  const cycleNotesInRange = useMemo(() => notes.filter((note) => {
    const cycleStartDate = String(note?.metadata?.cycle_start_date || noteDateKey(note) || '');
    const cycleEndDate = String(note?.metadata?.cycle_end_date || cycleStartDate);
    const cycleLevel = Number(note?.metadata?.cycle_level) || 0;
    return cycleLevel > 0 && cycleEndDate >= clampedRangeStart && cycleStartDate <= normalizedRangeEnd;
  }), [clampedRangeStart, normalizedRangeEnd, notes]);
  const marketBoardOptions = useMemo(() => marketInstruments.filter((item) => item.kind !== 'index'), [marketInstruments]);

  useEffect(() => {
    persistSharedUiPreference(NOTES_MARKET_KLINE_STORAGE_KEY, JSON.stringify(marketKlineState));
  }, [marketKlineState]);

  useEffect(() => {
    let cancelled = false;
    api('/api/market/instruments?limit=1200', { cache: 'no-store' })
      .then((data) => {
        if (cancelled) return;
        const instruments = Array.isArray(data.instruments) ? data.instruments : [];
        setMarketInstruments(instruments.length ? instruments : NOTES_MARKET_INDEX_OPTIONS);
      })
      .catch((err) => {
        if (!cancelled) setMarketKlineError(err.message);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const query = marketKlineState.boardQuery.trim();
    if (query.length < 2) return undefined;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api(`/api/market/instruments?q=${encodeURIComponent(query)}&limit=30`, { cache: 'no-store' })
        .then((data) => {
          if (cancelled) return;
          const matches = Array.isArray(data.instruments) ? data.instruments : [];
          if (matches.length) {
            setMarketInstruments((current) => Array.from(new Map([...matches, ...current].map((item) => [item.secid, item])).values()));
          }
        })
        .catch(() => {});
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [marketKlineState.boardQuery]);

  useEffect(() => {
    if (!marketKlineState.visible || !marketKlineState.instrument?.secid) {
      setMarketCandles([]);
      return undefined;
    }
    let cancelled = false;
    const forceRefresh = marketKlineForceRefreshRef.current;
    marketKlineForceRefreshRef.current = false;
    setMarketKlineLoading(true);
    setMarketKlineError('');
    api(`/api/market/kline?secid=${encodeURIComponent(marketKlineState.instrument.secid)}&start=${encodeURIComponent(clampedRangeStart)}&end=${encodeURIComponent(normalizedRangeEnd)}${forceRefresh ? '&refresh=1' : ''}`, { cache: 'no-store' })
      .then((data) => {
        if (cancelled) return;
        const nextCandles = Array.isArray(data.candles) ? data.candles : [];
        setMarketCandles(nextCandles);
        if (!nextCandles.length && marketKlineState.instrument.kind !== 'index') {
          api(`/api/market/instruments?q=${encodeURIComponent(marketKlineState.instrument.name)}&limit=30`, { cache: 'no-store' })
            .then((searchData) => {
              if (cancelled) return;
              const replacement = (Array.isArray(searchData.instruments) ? searchData.instruments : [])
                .find((item) => item.kind !== 'index' && item.secid !== marketKlineState.instrument.secid);
              if (!replacement) {
                setMarketKlineError(`“${marketKlineState.instrument.name}”暂无可用 K线数据`);
                return;
              }
              setMarketKlineState((current) => ({
                ...current,
                instrument: { ...replacement, name: current.instrument.name },
                boards: [
                  ...(current.boards || []).filter((item) => item.secid !== current.instrument.secid && item.name !== current.instrument.name),
                  { ...replacement, name: current.instrument.name },
                ],
              }));
            })
            .catch((searchError) => {
              if (!cancelled) setMarketKlineError(searchError.message);
            });
        }
        if (data.series?.name) {
          setMarketKlineState((current) => current.instrument.secid === marketKlineState.instrument.secid
            ? { ...current, instrument: { ...current.instrument, name: current.instrument.kind === 'index' ? data.series.name : current.instrument.name } }
            : current);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setMarketCandles([]);
          setMarketKlineError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setMarketKlineLoading(false);
      });
    return () => { cancelled = true; };
  }, [clampedRangeStart, marketKlineRefreshKey, marketKlineState.instrument?.secid, marketKlineState.visible, normalizedRangeEnd]);

  useEffect(() => {
    if (!marketKlineState.visible || !marketKlineState.instrument?.secid) return undefined;
    const refreshMarketKline = () => setMarketKlineRefreshKey((current) => current + 1);
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refreshMarketKline();
    };
    const timer = window.setInterval(refreshMarketKline, 60 * 1000);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [marketKlineState.instrument?.secid, marketKlineState.visible]);

  const refreshNotesAndMarket = () => {
    marketKlineForceRefreshRef.current = true;
    setMarketKlineRefreshKey((current) => current + 1);
    loadNotes();
  };

  const focusTimelineEventNote = useCallback((note) => {
    if (!note?.id) return;
    const noteDate = noteTimelineRange(note).start;
    const assignedRowId = notesTimelineCategoryAssignments[note.id];
    const source = String(note.source || 'other').toLowerCase();
    const sourceRowId = source === 'wechat' || source === 'manual' ? source : 'other';
    const rowId = assignedRowId || sourceRowId;
    setActiveNoteRankFilter(null);
    setSelectedTimelineCategoryId('');
    setSelectedId(note.id);
    setHighlightedTimelineNoteId(note.id);
    setNotesTimelineCollapsedRows((current) => ({ ...current, [rowId]: false }));
    if (noteDate && (noteDate < clampedRangeStart || noteDate > normalizedRangeEnd)) {
      const spanDays = Math.max(1, diffDays(clampedRangeStart, normalizedRangeEnd) + 1);
      showGlobalRangeRef.current = false;
      setShowGlobalRange(false);
      setMonth(noteDate.slice(0, 7));
      setRangeStart(noteDate);
      setRangeEnd(addDays(noteDate, spanDays - 1));
    }
    window.setTimeout(() => {
      const escapedId = window.CSS?.escape ? window.CSS.escape(note.id) : note.id.replace(/([:#.])/g, '\\$1');
      const target = notesTimelineBoardRef.current?.querySelector(`[data-note-id="${escapedId}"]`);
      target?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
      target?.focus({ preventScroll: true });
    }, 120);
    window.setTimeout(() => {
      setHighlightedTimelineNoteId((current) => (current === note.id ? '' : current));
    }, 2200);
  }, [clampedRangeStart, normalizedRangeEnd, notesTimelineCategoryAssignments]);

  const selectMarketIndex = (secid) => {
    const instrument = NOTES_MARKET_INDEX_OPTIONS.find((item) => item.secid === secid);
    if (!instrument) return;
    setMarketKlineState((current) => ({ ...current, visible: true, instrument, boardQuery: '' }));
  };

  const changeMarketBoardSearch = (boardQuery) => setMarketKlineState((current) => ({ ...current, boardQuery }));

  const addMarketBoard = async (query) => {
    const normalizedQuery = String(query || '').trim().toLowerCase();
    if (!normalizedQuery) return false;
    const pickInstrument = (items) => items.find((item) => (
      item.name.toLowerCase() === normalizedQuery || item.secid.toLowerCase() === normalizedQuery
    )) || items.find((item) => (
      item.name.toLowerCase().includes(normalizedQuery) || normalizedQuery.includes(item.name.toLowerCase())
    ));
    let instrument = pickInstrument(marketBoardOptions);
    if (!instrument) {
      try {
        const data = await api(`/api/market/instruments?q=${encodeURIComponent(normalizedQuery)}&limit=30`, { cache: 'no-store' });
        const matches = (Array.isArray(data.instruments) ? data.instruments : []).filter((item) => item.kind !== 'index');
        instrument = pickInstrument(matches) || matches[0];
        if (matches.length) {
          setMarketInstruments((current) => Array.from(new Map([...matches, ...current].map((item) => [item.secid, item])).values()));
        }
      } catch (err) {
        setMarketKlineError(err.message);
        return false;
      }
    }
    if (!instrument) {
      setMarketKlineError(`没有找到“${query}”对应的可用板块指数`);
      return false;
    }
    setMarketKlineError('');
    setMarketKlineState((current) => ({
      ...current,
      visible: true,
      instrument,
      boards: [
        ...(current.boards || []).filter((item) => item.secid !== instrument.secid && item.name !== instrument.name),
        instrument,
      ],
      boardQuery: '',
    }));
    return true;
  };

  const selectMarketBoard = (secid) => {
    const instrument = (marketKlineState.boards || []).find((item) => item.secid === secid);
    if (!instrument) return;
    setMarketKlineState((current) => ({ ...current, visible: true, instrument, boardQuery: '' }));
  };

  const removeMarketBoard = (secid) => {
    setMarketKlineState((current) => {
      const boards = (current.boards || []).filter((item) => item.secid !== secid);
      const removingCurrent = current.instrument?.secid === secid;
      return {
        ...current,
        boards,
        boardQuery: '',
        instrument: removingCurrent ? NOTES_MARKET_INDEX_OPTIONS[0] : current.instrument,
      };
    });
  };
  const noteRows = useMemo(() => {
    const order = [
      ...notesTimelineRowOrder.filter((id, index) => notesTimelineRowOrder.indexOf(id) === index),
      ...notesTimelineCustomCategories.map((category) => category.id).filter((id) => !notesTimelineRowOrder.includes(id)),
      ...NOTES_TIMELINE_DEFAULT_ROW_ORDER.filter((id) => !notesTimelineRowOrder.includes(id)),
    ];
    const validCategoryIds = new Set(order);
    const categoryById = new Map(notesTimelineCustomCategories.map((category) => [category.id, category]));
    const riskCategoryId = order.find((id) => {
      const label = categoryById.get(id)?.label || notesTimelineCategoryLabels[id] || noteSourceLabel(id);
      return isRiskNoteCategory(label);
    }) || '';
    const rowMap = new Map(order.map((id) => {
      const customCategory = categoryById.get(id);
      const label = customCategory?.label || notesTimelineCategoryLabels[id] || noteSourceLabel(id);
      return [id, {
        id,
        label,
        muted: customCategory?.muted || noteSourceMuted(id),
        custom: Boolean(customCategory),
        color: normalizedNoteCategoryColor(id, notesTimelineCategoryColors, label),
        curveEnabled: Boolean(notesTimelineCategoryCurves[id]),
        curveVisible: notesTimelineCategoryCurveVisibility[id] !== false,
        lineStyle: normalizedCurveLineStyle(notesTimelineCategoryLineStyles[id]),
        notes: [],
      }];
    }));
    rankedNotes.forEach((note) => {
      const source = String(note.source || 'other').toLowerCase();
      const sourceRowId = source === 'wechat' || source === 'manual' ? source : 'other';
      const assignedRowId = notesTimelineCategoryAssignments[note.id];
      const isWechatRiskInput = source === 'wechat' && /^\s*(?:风险|机会|机遇)/.test(note.raw_text || note.normalized_text || '');
      const rowId = validCategoryIds.has(assignedRowId)
        ? assignedRowId
        : isWechatRiskInput && riskCategoryId
          ? riskCategoryId
          : sourceRowId;
      if (!rowMap.has(rowId)) {
        const label = noteSourceLabel(rowId);
        rowMap.set(rowId, {
          id: rowId,
          label,
          muted: noteSourceMuted(rowId),
          color: normalizedNoteCategoryColor(rowId, notesTimelineCategoryColors, label),
          curveEnabled: Boolean(notesTimelineCategoryCurves[rowId]),
          curveVisible: notesTimelineCategoryCurveVisibility[rowId] !== false,
          lineStyle: normalizedCurveLineStyle(notesTimelineCategoryLineStyles[rowId]),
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
          const range = notesRiskRanges[note.id];
          const timelineRange = noteTimelineRange(note, range);
          return timelineRange.end >= clampedRangeStart && timelineRange.start <= normalizedRangeEnd;
        });
        const notesByDay = visibleNotes.reduce((grouped, note) => {
          const range = notesRiskRanges[note.id];
          const timelineStart = noteTimelineRange(note, range).start;
          const key = timelineStart < clampedRangeStart ? clampedRangeStart : timelineStart;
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
        let maxRowStackHeight = 0;
        days.forEach((day, dayIndex) => {
          if (dayIndex > 0 && dayIndex % 5 === 0) rowStackHeight = 0;
          const stackNotes = notesByDay[day.key] || [];
          dayOffsets[day.key] = rowStackHeight;
          if (stackNotes.length > 0) {
            let dayStackHeight = 0;
            stackNotes.forEach((note) => {
              noteTops[note.id] = rowStackHeight + dayStackHeight;
              dayStackHeight += notesTimelineCollapsedNoteHeight + notesTimelineNoteGap;
            });
            dayFooters[day.key] = rowStackHeight + dayStackHeight + 1;
            rowStackHeight += dayStackHeight + notesTimelineDayFooterHeight + notesTimelineDayGroupGap;
            maxRowStackHeight = Math.max(maxRowStackHeight, rowStackHeight);
          }
        });
        return {
          ...row,
          collapsed: Boolean(notesTimelineCollapsedRows[row.id]),
          visibleNotes,
          notesByDay,
          dayOffsets,
          dayFooters,
          noteTops,
          rowHeight: notesTimelineCollapsedRows[row.id]
            ? 56
            : Math.max(112, 26 + Math.max(notesTimelineNoteStep, maxRowStackHeight) + 16),
        };
      });
  }, [clampedRangeStart, days, normalizedRangeEnd, rankedNotes, notesRiskRanges, notesTimelineCategoryAssignments, notesTimelineCategoryColors, notesTimelineCategoryCurves, notesTimelineCategoryCurveVisibility, notesTimelineCategoryLabels, notesTimelineCategoryLineStyles, notesTimelineCollapsedNoteHeight, notesTimelineCollapsedRows, notesTimelineCustomCategories, notesTimelineDayFooterHeight, notesTimelineDayGroupGap, notesTimelineNoteGap, notesTimelineNoteStep, notesTimelineNoteOrder, notesTimelineRowOrder]);
  const selectedTimelineCategory = useMemo(() => (
    noteRows.find((row) => row.id === selectedTimelineCategoryId) || null
  ), [noteRows, selectedTimelineCategoryId]);
  const riskTimelineCategoryStyle = noteRows.find((row) => isRiskNoteCategory(row.label)) || null;
  const cycleTimelineCategoryStyle = noteRows.find((row) => isCycleNoteCategory(row.label)) || null;
  const enabledTimelineCategoryCurves = useMemo(() => (
    noteRows
      .filter((row) => row.curveEnabled && row.curveVisible)
      .map((row) => ({ id: row.id, label: row.label, color: row.color, lineStyle: row.lineStyle, notes: row.notes }))
  ), [noteRows]);
  const enabledNoteCustomCurves = useMemo(() => noteRows.flatMap((row) => (
    row.curveVisible ? row.notes
      .map((note) => ({
        note,
        categoryId: row.id,
        label: noteTitle(note),
        ...noteCustomCurve(note, row.color),
      }))
      .filter((curve) => curve.enabled)
      : []
  )), [noteRows]);
  const riskCategoryNotes = useMemo(() => {
    const byId = new Map();
    noteRows
      .filter((row) => isRiskNoteCategory(row.label))
      .forEach((row) => row.visibleNotes.forEach((note) => byId.set(note.id, note)));
    return Array.from(byId.values());
  }, [noteRows]);
  const visibleRiskCategoryNotes = useMemo(() => {
    const visibleIds = new Set(noteRows
      .filter((row) => row.curveVisible && isRiskNoteCategory(row.label))
      .flatMap((row) => row.visibleNotes.map((note) => note.id)));
    return riskCategoryNotes.filter((note) => visibleIds.has(note.id));
  }, [noteRows, riskCategoryNotes]);
  const visibleEventNotesInRange = useMemo(() => {
    const visibleIds = new Set(noteRows
      .filter((row) => row.curveVisible)
      .flatMap((row) => row.notes.map((note) => note.id)));
    return eventNotesInRange.filter((note) => visibleIds.has(note.id));
  }, [eventNotesInRange, noteRows]);
  const visibleCycleNotesInRange = useMemo(() => {
    const visibleIds = new Set(noteRows
      .filter((row) => row.curveVisible && isCycleNoteCategory(row.label))
      .flatMap((row) => row.notes.map((note) => note.id)));
    return cycleNotesInRange.filter((note) => visibleIds.has(note.id));
  }, [cycleNotesInRange, noteRows]);
  const riskPeakDates = useMemo(() => {
    const peakData = days.map((day) => {
      let risk = 0;
      let opportunity = 0;
      visibleRiskCategoryNotes.forEach((note) => {
        const range = notesRiskRanges[note.id];
        const start = range?.start || noteDateKey(note);
        const end = range?.end || start;
        if (day.key < start || day.key > end) return;
        const level = noteRiskLevel(note.id, notesRiskLevels);
        if (level > 0) risk += level;
        if (level < 0) opportunity += Math.abs(level);
      });
      return { date: day.key, risk, opportunity };
    });
    return {
      risk: collectChartPeakSignals(peakData, 'risk').flatMap((peak) => (
        peakData.slice(peak.startIndex, peak.endIndex + 1).map((day) => day.date)
      )),
      opportunity: collectChartPeakSignals(peakData, 'opportunity').flatMap((peak) => (
        peakData.slice(peak.startIndex, peak.endIndex + 1).map((day) => day.date)
      )),
    };
  }, [days, notesRiskLevels, notesRiskRanges, visibleRiskCategoryNotes]);

  useEffect(() => {
    setNotesRiskLevels((current) => {
      let changed = false;
      const next = { ...current };
      riskCategoryNotes.forEach((note) => {
        if (noteRiskLevel(note.id, current) !== 0) return;
        const inferred = riskLevelFromNoteText(note.raw_text || note.normalized_text || note.title || note.summary || '');
        if (!inferred) return;
        next[note.id] = inferred;
        changed = true;
      });
      return changed ? next : current;
    });
  }, [riskCategoryNotes]);

  useEffect(() => {
    riskCategoryNotes.forEach((note) => {
      if (!note?.id) return;
      const savedRange = notesRiskRanges[note.id];
      if (riskDateSyncRef.current.has(note.id)) return;
      const recordedAt = noteRecordedAtDate(note);
      const titleRange = noteDateRangeHintFromText(note.title || '', recordedAt);
      const contentRange = noteDateRangeHintFromText(note.raw_text || note.normalized_text || note.summary || '', recordedAt);
      if (savedRange?.start && savedRange?.end && !titleRange && !contentRange) {
        riskDateSyncRef.current.add(note.id);
        return;
      }
      const inferredRange = titleRange || contentRange;
      if (!inferredRange) return;
      if (savedRange?.start === inferredRange.start && savedRange?.end === inferredRange.end) {
        riskDateSyncRef.current.add(note.id);
        return;
      }
      const inferredDate = inferredRange.start;
      setNotesRiskRanges((current) => {
        const saved = current[note.id];
        if (saved?.start === inferredRange.start && saved?.end === inferredRange.end) return current;
        return { ...current, [note.id]: inferredRange };
      });
      if (inferredDate === noteDateKey(note)) {
        riskDateSyncRef.current.add(note.id);
        return;
      }
      riskDateSyncRef.current.add(note.id);
      fetch(`/api/notes/${encodeURIComponent(note.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note_date: inferredDate }),
      })
        .then(async (response) => {
          const updatedNote = await response.json();
          if (!response.ok) throw new Error(updatedNote.error || response.statusText);
          setNotes((current) => current.map((item) => (item.id === updatedNote.id ? updatedNote : item)));
          setSelectedNote((current) => (current?.id === updatedNote.id ? updatedNote : current));
        })
        .catch((err) => {
          riskDateSyncRef.current.delete(note.id);
          setError(err.message);
        });
    });
  }, [notesRiskRanges, riskCategoryNotes]);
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
    window.localStorage.setItem(NOTES_RANK_WIDTH_STORAGE_KEY, String(notesRankWidth));
  }, [notesRankWidth]);

  const startNotesRankResize = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = notesRankWidth;
    const onPointerMove = (moveEvent) => {
      setNotesRankWidth(Math.max(180, Math.min(420, startWidth + moveEvent.clientX - startX)));
    };
    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_NOTE_ORDER_STORAGE_KEY, JSON.stringify(notesTimelineNoteOrder));
  }, [notesTimelineNoteOrder]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_ROW_ORDER_STORAGE_KEY, JSON.stringify(notesTimelineRowOrder));
  }, [notesTimelineRowOrder]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_CUSTOM_CATEGORIES_STORAGE_KEY, JSON.stringify(notesTimelineCustomCategories));
  }, [notesTimelineCustomCategories]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_CATEGORY_ASSIGNMENTS_STORAGE_KEY, JSON.stringify(notesTimelineCategoryAssignments));
  }, [notesTimelineCategoryAssignments]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_COLLAPSED_ROWS_STORAGE_KEY, JSON.stringify(notesTimelineCollapsedRows));
  }, [notesTimelineCollapsedRows]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_CATEGORY_LABELS_STORAGE_KEY, JSON.stringify(notesTimelineCategoryLabels));
  }, [notesTimelineCategoryLabels]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_CATEGORY_COLORS_STORAGE_KEY, JSON.stringify(notesTimelineCategoryColors));
  }, [notesTimelineCategoryColors]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_CATEGORY_CURVES_STORAGE_KEY, JSON.stringify(notesTimelineCategoryCurves));
  }, [notesTimelineCategoryCurves]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_CATEGORY_LINE_STYLES_STORAGE_KEY, JSON.stringify(notesTimelineCategoryLineStyles));
  }, [notesTimelineCategoryLineStyles]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_CATEGORY_CURVE_VISIBILITY_STORAGE_KEY, JSON.stringify(notesTimelineCategoryCurveVisibility));
  }, [notesTimelineCategoryCurveVisibility]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_RISK_LEVELS_STORAGE_KEY, JSON.stringify(notesRiskLevels));
  }, [notesRiskLevels]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_RISK_RANGES_STORAGE_KEY, JSON.stringify(notesRiskRanges));
  }, [notesRiskRanges]);

  const changeNoteRiskLevel = (noteId, value) => {
    const level = Math.max(-3, Math.min(3, Number(value) || 0));
    setNotesRiskLevels((current) => ({ ...current, [noteId]: level }));
  };

  const patchNoteEvent = (note, eventPatch = {}) => {
    if (!note?.id) return;
    const currentSetting = noteEventSetting(note);
    const eventEnabled = eventPatch.event_enabled !== false;
    const eventStartDate = String(eventPatch.event_start_date || currentSetting.startDate || noteDateKey(note) || todayLocalDate());
    const requestedEndDate = String(eventPatch.event_end_date || currentSetting.endDate || eventStartDate);
    const eventEndDate = requestedEndDate >= eventStartDate ? requestedEndDate : eventStartDate;
    const requestedImportance = Object.prototype.hasOwnProperty.call(eventPatch, 'event_importance')
      ? Number(eventPatch.event_importance)
      : currentSetting.importance;
    const eventImportance = eventEnabled ? Math.max(0, Math.min(3, Number.isFinite(requestedImportance) ? requestedImportance : 0)) : 0;
    const metadataPatch = {
      event_enabled: eventEnabled,
      event_start_date: eventStartDate,
      event_end_date: eventEndDate,
      event_importance: eventImportance,
    };
    const metadata = {
      ...(note.metadata || {}),
      ...metadataPatch,
    };
    setNotes((current) => current.map((item) => (item.id === note.id ? { ...item, metadata } : item)));
    setSelectedNote((current) => (current?.id === note.id ? { ...current, metadata } : current));
    setSavingNoteId(note.id);
    fetch(`/api/notes/${encodeURIComponent(note.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metadata: metadataPatch }),
    })
      .then(async (response) => {
        const updatedNote = await response.json();
        if (!response.ok) throw new Error(updatedNote.error || response.statusText);
        setNotes((current) => current.map((item) => (item.id === updatedNote.id ? updatedNote : item)));
        setSelectedNote((current) => (current?.id === updatedNote.id ? updatedNote : current));
      })
      .catch((err) => setError(err.message))
      .finally(() => setSavingNoteId((current) => (current === note.id ? '' : current)));
  };

  const addNoteEvent = (note) => patchNoteEvent(note, { event_enabled: true });
  const removeNoteEvent = (note) => patchNoteEvent(note, { event_enabled: false, event_importance: 0 });
  const changeNoteEventImportance = (note, value) => patchNoteEvent(note, {
    event_enabled: true,
    event_importance: Math.max(0, Math.min(3, Number(value) || 0)),
  });

  const addNotesTimelineCategory = () => {
    const label = window.prompt('新增笔记分类', '')?.trim();
    if (!label) return;
    const id = `custom-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    setNotesTimelineCustomCategories((current) => [...current, { id, label, muted: '自定义分类' }]);
    setNotesTimelineRowOrder((current) => [...current.filter((item) => item !== id), id]);
  };

  const renameNotesTimelineCategory = (row, nextLabel) => {
    const label = String(nextLabel || '').trim();
    if (!label || label === row.label) return;
    if (row.custom) {
      setNotesTimelineCustomCategories((current) => current.map((item) => (
        item.id === row.id ? { ...item, label } : item
      )));
      return;
    }
    setNotesTimelineCategoryLabels((current) => ({ ...current, [row.id]: label }));
  };

  const deleteNotesTimelineCategory = (event, row) => {
    event.stopPropagation();
    if (!row.custom || !window.confirm(`删除分类「${row.label}」？其中的笔记将回到来源分类。`)) return;
    setNotesTimelineCustomCategories((current) => current.filter((item) => item.id !== row.id));
    setNotesTimelineRowOrder((current) => current.filter((id) => id !== row.id));
    setNotesTimelineCategoryAssignments((current) => Object.fromEntries(
      Object.entries(current).filter(([, categoryId]) => categoryId !== row.id),
    ));
    setNotesTimelineCollapsedRows((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    setNotesTimelineCategoryColors((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    setNotesTimelineCategoryCurves((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    setNotesTimelineCategoryLineStyles((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    setNotesTimelineCategoryCurveVisibility((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    setSelectedTimelineCategoryId((current) => (current === row.id ? '' : current));
  };

  const toggleNotesTimelineRow = (rowId) => {
    setNotesTimelineCollapsedRows((current) => ({ ...current, [rowId]: !current[rowId] }));
  };

  const assignNoteToTimelineRow = (noteId, row) => {
    if (!noteId) return;
    setNotesTimelineCategoryAssignments((current) => {
      const next = { ...current };
      const note = notes.find((item) => item.id === noteId);
      const source = String(note?.source || 'other').toLowerCase();
      const sourceRowId = source === 'wechat' || source === 'manual' ? source : 'other';
      if (row.id === sourceRowId) delete next[noteId];
      else next[noteId] = row.id;
      return next;
    });
  };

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

  const moveTimelineNoteToDate = (note, targetDate) => {
    const previousDate = noteDateKey(note);
    if (!note?.id || !targetDate || !previousDate || targetDate === previousDate) return;
    const offsetDays = diffDays(previousDate, targetDate);
    const shiftDate = (value, fallback = '') => {
      const date = String(value || fallback || '');
      return /^\d{4}-\d{2}-\d{2}$/.test(date) ? addDays(date, offsetDays) : '';
    };
    const metadataPatch = {};
    const eventImportance = Number(note.metadata?.event_importance) || 0;
    if (eventImportance > 0 || note.metadata?.event_start_date || note.metadata?.event_end_date) {
      const eventStart = note.metadata?.event_start_date || previousDate;
      const eventEnd = note.metadata?.event_end_date || eventStart;
      metadataPatch.event_start_date = shiftDate(eventStart);
      metadataPatch.event_end_date = shiftDate(eventEnd);
    }
    const cycleLevel = Number(note.metadata?.cycle_level) || 0;
    if (cycleLevel > 0 || note.metadata?.cycle_start_date || note.metadata?.cycle_end_date) {
      const cycleStart = note.metadata?.cycle_start_date || previousDate;
      const cycleEnd = note.metadata?.cycle_end_date || cycleStart;
      metadataPatch.cycle_start_date = shiftDate(cycleStart);
      metadataPatch.cycle_end_date = shiftDate(cycleEnd);
    }
    const nextMetadata = { ...(note.metadata || {}), ...metadataPatch };
    const optimisticNote = { ...note, note_date: targetDate, metadata: nextMetadata };
    setNotes((current) => current.map((item) => (item.id === note.id ? optimisticNote : item)));
    setSelectedNote((current) => (current?.id === note.id ? { ...current, note_date: targetDate, metadata: { ...(current.metadata || {}), ...metadataPatch } } : current));
    const riskRange = notesRiskRanges[note.id];
    if (riskRange?.start || riskRange?.end) {
      const start = riskRange.start || previousDate;
      const end = riskRange.end || start;
      setNotesRiskRanges((current) => ({
        ...current,
        [note.id]: { start: shiftDate(start), end: shiftDate(end) },
      }));
      riskDateSyncRef.current.add(note.id);
    }
    const patch = { note_date: targetDate };
    if (Object.keys(metadataPatch).length) patch.metadata = metadataPatch;
    fetch(`/api/notes/${encodeURIComponent(note.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
      .then(async (response) => {
        const updatedNote = await response.json();
        if (!response.ok) throw new Error(updatedNote.error || response.statusText);
        setNotes((current) => current.map((item) => (item.id === updatedNote.id ? updatedNote : item)));
        setSelectedNote((current) => (current?.id === updatedNote.id ? updatedNote : current));
      })
      .catch((err) => {
        setError(err.message);
        loadNotes();
      });
  };

  const globalDayCount = Math.max(1, diffDays(globalBounds.start, globalBounds.end) + 1);
  const selectedStartIndex = Math.max(0, Math.min(globalDayCount - 1, diffDays(globalBounds.start, clampedRangeStart)));
  const selectedEndIndex = Math.max(selectedStartIndex, Math.min(globalDayCount - 1, diffDays(globalBounds.start, normalizedRangeEnd)));
  const selectedSpanDays = selectedEndIndex - selectedStartIndex + 1;
  const notesScrollThumb = {
    left: (selectedStartIndex / globalDayCount) * 100,
    width: (selectedSpanDays / globalDayCount) * 100,
  };

  const changeNotesRangeStart = (value) => {
    const next = normalizeTimelineDate(value, globalBounds.start.slice(0, 4));
    if (!next) return;
    showGlobalRangeRef.current = false;
    setShowGlobalRange(false);
    setManualGlobalBounds({
      start: next,
      end: normalizedRangeEnd < next ? next : normalizedRangeEnd,
    });
    setRangeStart(next);
    if (normalizedRangeEnd < next) setRangeEnd(next);
  };

  const changeNotesRangeEnd = (value) => {
    const next = normalizeTimelineDate(value, globalBounds.end.slice(0, 4));
    if (!next) return;
    showGlobalRangeRef.current = false;
    setShowGlobalRange(false);
    setManualGlobalBounds({
      start: next < clampedRangeStart ? next : clampedRangeStart,
      end: next,
    });
    setRangeEnd(next < clampedRangeStart ? clampedRangeStart : next);
  };

  const shiftNotesRange = (direction) => {
    const span = Math.max(1, diffDays(clampedRangeStart, normalizedRangeEnd) + 1);
    showGlobalRangeRef.current = false;
    setShowGlobalRange(false);
    setRangeStart(addDays(clampedRangeStart, direction * span));
    setRangeEnd(addDays(normalizedRangeEnd, direction * span));
  };

  const showAllNotesTimeline = () => {
    setManualGlobalBounds(null);
    showGlobalRangeRef.current = true;
    setShowGlobalRange(true);
    setRangeStart(dataGlobalBounds.start);
    setRangeEnd(dataGlobalBounds.end);
  };

  const updateNotesScrollThumb = useCallback(() => {
    const board = notesTimelineBoardRef.current;
    if (!board || typeof window === 'undefined') return;
    const rect = board.getBoundingClientRect();
    const height = 18;
    const visible = rect.bottom > 0 && rect.top < window.innerHeight;
    const top = Math.max(rect.top, Math.min(window.innerHeight - height, rect.bottom - height));
    const next = {
      left: rect.left,
      top,
      width: rect.width,
      visible,
    };
    setNotesScrollControlPosition((current) => (
      current.left === next.left
      && current.top === next.top
      && current.width === next.width
      && current.visible === next.visible
        ? current
        : next
    ));
  }, []);

  const setNotesRangeFromPointer = useCallback((clientX, mode, dragState = null) => {
    const track = notesScrollTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    showGlobalRangeRef.current = false;
    setShowGlobalRange(false);
    const pointerIndex = Math.max(0, Math.min(globalDayCount - 1, Math.round(((clientX - rect.left) / Math.max(1, rect.width)) * globalDayCount)));
    if (mode === 'resize-left') {
      const nextStart = Math.min(pointerIndex, selectedEndIndex);
      setRangeStart(addDays(globalBounds.start, nextStart));
      return;
    }
    if (mode === 'resize-right') {
      const nextEnd = Math.max(pointerIndex, selectedStartIndex);
      setRangeEnd(addDays(globalBounds.start, nextEnd));
      return;
    }
    const startIndex = dragState?.startIndex ?? selectedStartIndex;
    const span = dragState?.span ?? selectedSpanDays;
    const grabOffsetDays = dragState?.grabOffsetDays ?? Math.floor(span / 2);
    const nextStart = Math.max(0, Math.min(globalDayCount - span, pointerIndex - grabOffsetDays));
    setRangeStart(addDays(globalBounds.start, nextStart));
    setRangeEnd(addDays(globalBounds.start, nextStart + span - 1));
  }, [globalBounds.start, globalDayCount, selectedEndIndex, selectedSpanDays, selectedStartIndex]);

  const startNotesScrollTrackDrag = (event) => {
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    showGlobalRangeRef.current = false;
    setShowGlobalRange(false);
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
    showGlobalRangeRef.current = false;
    setShowGlobalRange(false);
    event.currentTarget?.setPointerCapture?.(event.pointerId);
    const track = notesScrollTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const pointerIndex = Math.max(0, Math.min(globalDayCount - 1, Math.round(((event.clientX - rect.left) / Math.max(1, rect.width)) * globalDayCount)));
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
    showGlobalRangeRef.current = false;
    setShowGlobalRange(false);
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
    return api('/api/notes?limit=500&view=summary', { cache: 'no-store' })
      .then((data) => {
        const nextNotes = data.notes || [];
        setNotes(nextNotes);
        setSelectedId((currentId) => (
          currentId && nextNotes.some((note) => {
            const timelineRange = noteTimelineRange(note);
            return note.id === currentId
              && timelineRange.end >= clampedRangeStart
              && timelineRange.start <= normalizedRangeEnd;
          })
            ? currentId
            : ''
        ));
      })
      .catch((err) => {
        if (!silent) setError(err.message);
      })
      .finally(() => {
        if (!silent) setLoading(false);
      });
  }, [clampedRangeStart, normalizedRangeEnd]);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  const analyzeNotesOverview = useCallback(() => {
    setNotesOverviewLoading(true);
    setNotesOverviewError('');
    return apiPost('/api/notes/analyze-overview', {})
      .then(setNotesOverview)
      .catch((err) => setNotesOverviewError(err.message || 'DeepSeek 整体分析失败'))
      .finally(() => setNotesOverviewLoading(false));
  }, []);

  const moveOverviewLabel = (label, sourceCategory, targetCategory) => {
    if (!label || !sourceCategory || !targetCategory || sourceCategory === targetCategory) return;
    setNotesOverviewError('');
    setNotesOverview((current) => {
      if (!current?.analysis?.categories) return current;
      return {
        ...current,
        analysis: {
          ...current.analysis,
          categories: current.analysis.categories.map((category) => {
            if (category.name === sourceCategory) {
              return {
                ...category,
                count: Math.max(0, (Number(category.count) || 0) - 1),
                representative_notes: (category.representative_notes || []).filter((item) => item !== label),
              };
            }
            if (category.name === targetCategory) {
              return {
                ...category,
                count: (Number(category.count) || 0) + 1,
                representative_notes: [...new Set([...(category.representative_notes || []), label])],
              };
            }
            return category;
          }),
        },
      };
    });
    api('/api/notes/overview', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label, source_category: sourceCategory, target_category: targetCategory }),
    })
      .then(setNotesOverview)
      .catch((err) => {
        setNotesOverviewError(err.message || '移动分类标签失败');
        api('/api/notes/overview', { cache: 'no-store' }).then(setNotesOverview).catch(() => {});
      });
  };

  useEffect(() => {
    let cancelled = false;
    api('/api/notes/overview', { cache: 'no-store' })
      .then((data) => {
        if (cancelled) return;
        setNotesOverview(data);
        if (!data?.analysis && data?.note_count > 0 && !notesOverviewAutoRequestedRef.current) {
          notesOverviewAutoRequestedRef.current = true;
          analyzeNotesOverview();
        }
      })
      .catch((err) => {
        if (!cancelled) setNotesOverviewError(err.message || '读取笔记分析失败');
      });
    return () => { cancelled = true; };
  }, [analyzeNotesOverview]);

  useEffect(() => {
    window.localStorage.setItem(NOTES_TIMELINE_STATE_STORAGE_KEY, JSON.stringify({
      month,
      rangeStart: clampedRangeStart,
      rangeEnd: normalizedRangeEnd,
      showGlobalRange,
      manualGlobalBounds,
    }));
  }, [clampedRangeStart, manualGlobalBounds, month, normalizedRangeEnd, showGlobalRange]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(updateNotesScrollThumb);
    const updateNotesViewportWidth = () => {
      const board = notesTimelineBoardRef.current;
      if (board) setNotesViewportWidth(board.clientWidth || 980);
    };
    updateNotesViewportWidth();
    window.addEventListener('resize', updateNotesScrollThumb);
    window.addEventListener('resize', updateNotesViewportWidth);
    window.addEventListener('scroll', updateNotesScrollThumb, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', updateNotesScrollThumb);
      window.removeEventListener('resize', updateNotesViewportWidth);
      window.removeEventListener('scroll', updateNotesScrollThumb, true);
    };
  }, [notes, clampedRangeStart, normalizedRangeEnd, updateNotesScrollThumb, notesViewportWidth]);

  useEffect(() => {
    const refreshMs = 30000;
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
  }, [selectedId]);

  useEffect(() => {
    const note = searchTarget?.note;
    if (!note?.id) return;
    const key = noteDateKey(note) || todayLocalDate();
    const nextRange = monthRangeForDate(key);
    setNotes((current) => [note, ...current.filter((item) => item.id !== note.id)]);
    setSelectedNote(note);
    setSelectedId(note.id);
    setSelectedTimelineCategoryId('');
    showGlobalRangeRef.current = false;
    setShowGlobalRange(false);
    setMonth(nextRange.start.slice(0, 7));
    setRangeStart(nextRange.start);
    setRangeEnd(nextRange.end);
  }, [searchTarget]);

  const beginAddCategoryNote = (event, row) => {
    event.stopPropagation();
    setSelectedTimelineCategoryId(row.id);
    setAddingNoteCategoryId(row.id);
    setCategoryNoteDraft('');
    setNotesTimelineCollapsedRows((current) => ({ ...current, [row.id]: false }));
  };

  const analyzeRiskNoteWithDeepSeek = (note, rawText) => {
    const recordedAt = noteRecordedAtDate(note);
    apiPost('/api/notes/analyze-risk', {
      text: rawText,
      current_date: dateKey(recordedAt),
    })
      .then((analysis) => {
        let start = String(analysis?.start || '').slice(0, 10);
        let end = String(analysis?.end || start).slice(0, 10);
        if (/(下周|下星期)\s*[1-7一二三四五六日天]/.test(rawText)) {
          const exactRange = noteDateRangeHintFromText(rawText, recordedAt);
          if (exactRange) {
            start = exactRange.start;
            end = exactRange.end;
          }
        }
        const coefficient = Math.max(-3, Math.min(3, Number(analysis?.coefficient) || 0));
        if (start && end) {
          setNotesRiskRanges((current) => ({ ...current, [note.id]: { start, end } }));
        }
        if (coefficient !== 0) {
          setNotesRiskLevels((current) => ({ ...current, [note.id]: coefficient }));
        }
        if (!start || start === noteDateKey(note)) return;
        return fetch(`/api/notes/${encodeURIComponent(note.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ note_date: start }),
        })
          .then(async (response) => {
            const updatedNote = await response.json();
            if (!response.ok) throw new Error(updatedNote.error || response.statusText);
            setNotes((current) => current.map((item) => (item.id === updatedNote.id ? updatedNote : item)));
            setSelectedNote((current) => (current?.id === updatedNote.id ? updatedNote : current));
          });
      })
      .catch((err) => setError(`风险时间智能解析失败，已使用本地规则：${err.message}`));
  };

  const addCategoryNote = (event, row) => {
    event.preventDefault();
    event.stopPropagation();
    const rawText = categoryNoteDraft.trim();
    if (!rawText) return;
    const isRiskCategory = isRiskNoteCategory(row.label);
    const inferredRiskLevel = isRiskCategory ? riskLevelFromNoteText(rawText) : 0;
    const inferredRiskRange = isRiskCategory ? noteDateRangeHintFromText(rawText) : null;
    const inferredNoteDate = inferredRiskRange?.start || todayLocalDate();
    apiPost('/api/notes', {
      source: 'manual',
      raw_text: rawText,
      note_date: inferredNoteDate,
    })
      .then((note) => {
        setCategoryNoteDraft('');
        setAddingNoteCategoryId('');
        setSelectedTimelineCategoryId('');
        if (row.id !== 'manual') {
          setNotesTimelineCategoryAssignments((current) => ({ ...current, [note.id]: row.id }));
        }
        if (inferredRiskLevel) {
          setNotesRiskLevels((current) => ({ ...current, [note.id]: inferredRiskLevel }));
        }
        if (inferredRiskRange) {
          setNotesRiskRanges((current) => ({ ...current, [note.id]: inferredRiskRange }));
        }
        if (isRiskCategory) analyzeRiskNoteWithDeepSeek(note, rawText);
        const key = noteDateKey(note);
        if (key >= clampedRangeStart && key <= normalizedRangeEnd) {
          setNotes((current) => [note, ...current.filter((item) => item.id !== note.id)]);
          setSelectedId(note.id);
        } else {
          const nextRange = monthRangeForDate(key);
          setMonth(nextRange.start.slice(0, 7));
          setRangeStart(nextRange.start);
          setRangeEnd(nextRange.end);
        }
      })
      .catch((err) => setError(err.message));
  };

  const mergeNote = (nextNote) => {
    if (!nextNote?.id) return;
    setSelectedNote((current) => (current?.id === nextNote.id ? nextNote : current));
    setNotes((current) => current.map((note) => (note.id === nextNote.id ? nextNote : note)));
    const key = noteDateKey(nextNote);
    if (key && (key < clampedRangeStart || key > normalizedRangeEnd)) {
      const nextRange = monthRangeForDate(key);
      showGlobalRangeRef.current = false;
      setShowGlobalRange(false);
      setMonth(nextRange.start.slice(0, 7));
      setRangeStart(nextRange.start);
      setRangeEnd(nextRange.end);
    }
  };

  const selectedNoteTimelineCategory = useMemo(() => (
    selectedNote?.id
      ? noteRows.find((row) => row.notes.some((note) => note.id === selectedNote.id)) || null
      : null
  ), [noteRows, selectedNote?.id]);

  const patchSelectedNote = (patch, targetNoteId = selectedNote?.id) => {
    if (!targetNoteId) return Promise.resolve(null);
    const noteId = targetNoteId;
    const targetNote = selectedNote?.id === noteId
      ? selectedNote
      : notesRef.current.find((note) => note.id === noteId);
    if (!targetNote) return Promise.resolve(null);
    const isRiskNote = riskCategoryNotes.some((note) => note.id === noteId);
    const previousRange = notesRiskRanges[noteId];
    const storedNoteDate = noteDateKey(notesRef.current.find((note) => note.id === noteId)) || noteDateKey(targetNote);
    const rawTextChanged = Object.prototype.hasOwnProperty.call(patch, 'raw_text');
    if (patch.metadata && typeof patch.metadata === 'object') {
      const applyMetadataPatch = (note) => ({
        ...note,
        metadata: { ...(note?.metadata || {}), ...patch.metadata },
      });
      setSelectedNote((current) => (current?.id === noteId ? applyMetadataPatch(current) : current));
      setNotes((current) => current.map((note) => (note.id === noteId ? applyMetadataPatch(note) : note)));
    }
    setSavingNoteId(noteId);
    return fetch(`/api/notes/${encodeURIComponent(noteId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || response.statusText);
        const latestDraft = latestRawTextRef.current;
        const hasNewerRawText = rawTextChanged
          && latestDraft.noteId === noteId
          && latestDraft.text !== String(patch.raw_text || '');
        if (rawTextChanged && !hasNewerRawText && latestDraft.noteId === noteId) {
          latestRawTextRef.current = { ...latestDraft, dirty: false };
        }
        mergeNote(hasNewerRawText
          ? { ...data, raw_text: latestDraft.text, ai_status: 'pending' }
          : data);
        if (isRiskNote && patch.note_date) {
          const oldStart = previousRange?.start || storedNoteDate || patch.note_date;
          const oldEnd = previousRange?.end || oldStart;
          const spanDays = Math.max(0, diffDays(oldStart, oldEnd));
          const nextRange = { start: patch.note_date, end: addDays(patch.note_date, spanDays) };
          setNotesRiskRanges((current) => ({ ...current, [noteId]: nextRange }));
          riskDateSyncRef.current.add(noteId);
        }
        const titleChanged = Object.prototype.hasOwnProperty.call(patch, 'title');
        if (isRiskNote && (rawTextChanged || titleChanged)) {
          const nextText = String(rawTextChanged ? patch.raw_text || '' : patch.title || '');
          const inferredRange = noteDateRangeHintFromText(nextText, noteRecordedAtDate(data));
          const inferredLevel = riskLevelFromNoteText(nextText);
          if (inferredRange) {
            setNotesRiskRanges((current) => ({ ...current, [noteId]: inferredRange }));
            if (inferredRange.start !== noteDateKey(data)) {
              fetch(`/api/notes/${encodeURIComponent(noteId)}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ note_date: inferredRange.start }),
              })
                .then(async (dateResponse) => {
                  const updatedNote = await dateResponse.json();
                  if (!dateResponse.ok) throw new Error(updatedNote.error || dateResponse.statusText);
                  setNotes((current) => current.map((item) => (item.id === updatedNote.id ? updatedNote : item)));
                  setSelectedNote((current) => (current?.id === updatedNote.id ? updatedNote : current));
                })
                .catch((err) => setError(err.message));
            }
          }
          if (inferredLevel) setNotesRiskLevels((current) => ({ ...current, [noteId]: inferredLevel }));
          riskDateSyncRef.current.add(noteId);
          if (rawTextChanged || inferredLevel) analyzeRiskNoteWithDeepSeek(data, nextText);
        }
        return data;
      })
      .catch((err) => {
        setError(err.message);
        throw err;
      })
      .finally(() => setSavingNoteId(''));
  };

  const saveRawText = (noteId, text, immediate = false) => {
    latestRawTextRef.current = { noteId, text, dirty: true };
    if (rawTextSaveTimerRef.current) {
      window.clearTimeout(rawTextSaveTimerRef.current);
      rawTextSaveTimerRef.current = null;
    }
    const commit = () => {
      rawTextSaveTimerRef.current = null;
      const queuedSave = rawTextSaveQueueRef.current
        .catch(() => {})
        .then(() => patchSelectedNote({ raw_text: text, ai_status: 'pending' }, noteId));
      rawTextSaveQueueRef.current = queuedSave;
      return queuedSave;
    };
    if (immediate) return commit();
    rawTextSaveTimerRef.current = window.setTimeout(commit, 400);
    return Promise.resolve(null);
  };

  const updateSelectedRawText = (text) => {
    const noteId = selectedNote?.id;
    if (!noteId) return;
    const applyRawText = (note) => ({ ...note, raw_text: text, ai_status: 'pending' });
    setSelectedNote((current) => (current?.id === noteId ? applyRawText(current) : current));
    setNotes((current) => current.map((note) => (note.id === noteId ? applyRawText(note) : note)));
    saveRawText(noteId, text);
  };

  const addCompanyToNote = ({ label, ticker, importance, stock }) => {
    const note = noteCompanyRequest?.note;
    const name = String(label || '').trim();
    if (!note?.id || !name) {
      setNoteCompanyError('请选择或填写公司名称');
      return;
    }
    const stockMetadata = stockMetadataFromIndex(stock);
    const company = {
      id: String(stockMetadata.ticker || ticker || name),
      name,
      ticker: String(stockMetadata.ticker || ticker || '').trim(),
      importance: importance || 'p3',
      ...stockMetadata,
    };
    const currentCompanies = Array.isArray(note.metadata?.linked_companies) ? note.metadata.linked_companies : [];
    const companyKey = String(company.ticker || company.name).toLowerCase();
    const linkedCompanies = [
      ...currentCompanies.filter((item) => String(item?.ticker || item?.name || '').toLowerCase() !== companyKey),
      company,
    ];
    const metadata = { ...(note.metadata || {}), linked_companies: linkedCompanies };
    setSavingNoteCompany(true);
    setNoteCompanyError('');
    setNotes((current) => current.map((item) => (item.id === note.id ? { ...item, metadata } : item)));
    setSelectedNote((current) => (current?.id === note.id ? { ...current, metadata: { ...(current.metadata || {}), linked_companies: linkedCompanies } } : current));
    fetch(`/api/notes/${encodeURIComponent(note.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metadata: { linked_companies: linkedCompanies } }),
    })
      .then(async (response) => {
        const updatedNote = await response.json();
        if (!response.ok) throw new Error(updatedNote.error || response.statusText);
        setNotes((current) => current.map((item) => (item.id === updatedNote.id ? updatedNote : item)));
        setSelectedNote((current) => (current?.id === updatedNote.id ? updatedNote : current));
        setNoteCompanyRequest(null);
      })
      .catch((err) => setNoteCompanyError(err.message))
      .finally(() => setSavingNoteCompany(false));
  };

  const removeCompanyFromNote = (note, company) => {
    if (!note?.id || !company) return;
    const companyKey = String(company.ticker || company.name || company.id || '').toLowerCase();
    const currentCompanies = Array.isArray(note.metadata?.linked_companies) ? note.metadata.linked_companies : [];
    const linkedCompanies = currentCompanies.filter((item) => (
      String(item?.ticker || item?.name || item?.id || '').toLowerCase() !== companyKey
    ));
    const metadata = { ...(note.metadata || {}), linked_companies: linkedCompanies };
    setNotes((current) => current.map((item) => (item.id === note.id ? { ...item, metadata } : item)));
    setSelectedNote((current) => (current?.id === note.id ? { ...current, metadata: { ...(current.metadata || {}), linked_companies: linkedCompanies } } : current));
    if (!linkedCompanies.length) {
      setExpandedNoteCompanyIds((current) => current.filter((id) => id !== note.id));
    }
    fetch(`/api/notes/${encodeURIComponent(note.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metadata: { linked_companies: linkedCompanies } }),
    })
      .then(async (response) => {
        const updatedNote = await response.json();
        if (!response.ok) throw new Error(updatedNote.error || response.statusText);
        setNotes((current) => current.map((item) => (item.id === updatedNote.id ? updatedNote : item)));
        setSelectedNote((current) => (current?.id === updatedNote.id ? updatedNote : current));
      })
      .catch((err) => {
        setError(err.message);
        loadNotes();
      });
  };

  const patchSelectedNoteCategoryCurve = (settingPatch) => {
    if (!selectedNote?.id || !selectedNoteTimelineCategory?.curveEnabled) return Promise.resolve(null);
    const categoryId = selectedNoteTimelineCategory.id;
    const currentCurves = selectedNote.metadata?.timeline_category_curves || {};
    const currentSetting = noteCategoryCurveSetting(selectedNote, categoryId);
    const nextSetting = { ...currentSetting, ...settingPatch };
    if (nextSetting.end_date < nextSetting.start_date) nextSetting.end_date = nextSetting.start_date;
    return patchSelectedNote({
      metadata: {
        timeline_category_curves: {
          ...currentCurves,
          [categoryId]: nextSetting,
        },
      },
    });
  };

  const applyNoteCustomCurveLocally = (noteId, curve) => {
    const applyCurve = (note) => ({
      ...note,
      metadata: { ...(note?.metadata || {}), custom_curve: curve },
    });
    setNotes((current) => {
      const next = current.map((note) => (note.id === noteId ? applyCurve(note) : note));
      notesRef.current = next;
      return next;
    });
    setSelectedNote((current) => (current?.id === noteId ? applyCurve(current) : current));
  };

  const saveNoteCustomCurve = (noteId, curve) => {
    const previousSave = customCurveSaveQueueRef.current[noteId] || Promise.resolve();
    const queuedSave = previousSave
      .catch(() => {})
      .then(() => fetch(`/api/notes/${encodeURIComponent(noteId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ metadata: { custom_curve: curve } }),
      }))
      .then(async (response) => {
        const updatedNote = await response.json();
        if (!response.ok) throw new Error(updatedNote.error || response.statusText);
        if (customCurveSaveQueueRef.current[noteId] !== queuedSave) return updatedNote;
        setNotes((current) => {
          const next = current.map((note) => (note.id === updatedNote.id ? updatedNote : note));
          notesRef.current = next;
          return next;
        });
        setSelectedNote((current) => (current?.id === updatedNote.id ? updatedNote : current));
        return updatedNote;
      })
      .catch((err) => {
        setError(err.message);
        loadNotes();
        throw err;
      });
    customCurveSaveQueueRef.current[noteId] = queuedSave;
    void queuedSave.finally(() => {
      if (customCurveSaveQueueRef.current[noteId] === queuedSave) delete customCurveSaveQueueRef.current[noteId];
    }).catch(() => {});
    return queuedSave;
  };

  const toggleSelectedNoteCustomCurve = (enabled) => {
    if (!selectedNote?.id) return;
    const fallbackColor = selectedNoteTimelineCategory?.color || '#8fa8e8';
    const current = noteCustomCurve(selectedNote, fallbackColor);
    let points = current.points;
    if (enabled && points.length < 2) {
      const startDate = noteTimelineRange(selectedNote, notesRiskRanges[selectedNote.id]).start || todayLocalDate();
      points = [
        { id: `custom-point-${Date.now()}-start`, date: startDate, value: 1 },
        { id: `custom-point-${Date.now()}-end`, date: addDays(startDate, 7), value: 1 },
      ];
    }
    const curve = { ...current, enabled, color: current.color || fallbackColor, points };
    applyNoteCustomCurveLocally(selectedNote.id, curve);
    saveNoteCustomCurve(selectedNote.id, curve).catch(() => {});
    if (!enabled) setSelectedCustomCurveNode(null);
  };

  const patchSelectedNoteCustomCurve = (curvePatch) => {
    if (!selectedNote?.id) return;
    const current = noteCustomCurve(selectedNote, selectedNoteTimelineCategory?.color);
    const curve = { ...current, ...curvePatch };
    applyNoteCustomCurveLocally(selectedNote.id, curve);
    saveNoteCustomCurve(selectedNote.id, curve).catch(() => {});
  };

  const selectCustomCurveNode = (noteId, nodeId) => {
    setSelectedTimelineCategoryId('');
    setSelectedId(noteId);
    setSelectedCustomCurveNode({ noteId, nodeId });
  };

  const updateCustomCurvePoint = (noteId, nodeId, pointPatch, save = false) => {
    const note = notesRef.current.find((item) => item.id === noteId);
    if (!note) return;
    const row = noteRows.find((item) => item.notes.some((candidate) => candidate.id === noteId));
    const current = noteCustomCurve(note, row?.color);
    const curve = {
      ...current,
      points: current.points
        .map((point) => (point.id === nodeId ? { ...point, ...pointPatch } : point))
        .sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id)),
    };
    applyNoteCustomCurveLocally(noteId, curve);
    if (save) saveNoteCustomCurve(noteId, curve).catch(() => {});
  };

  const addCustomCurvePoint = (noteId, point) => {
    const note = notesRef.current.find((item) => item.id === noteId);
    if (!note) return;
    const row = noteRows.find((item) => item.notes.some((candidate) => candidate.id === noteId));
    const current = noteCustomCurve(note, row?.color);
    const existing = current.points.find((item) => item.date === point.date);
    const nodeId = existing?.id || `custom-point-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const points = existing
      ? current.points.map((item) => (item.id === nodeId ? { ...item, value: point.value } : item))
      : [...current.points, { id: nodeId, date: point.date, value: point.value }];
    const curve = { ...current, points: points.sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id)) };
    applyNoteCustomCurveLocally(noteId, curve);
    saveNoteCustomCurve(noteId, curve).catch(() => {});
    selectCustomCurveNode(noteId, nodeId);
  };

  const deleteSelectedCustomCurveNode = () => {
    if (!selectedNote?.id || selectedCustomCurveNode?.noteId !== selectedNote.id) return;
    const current = noteCustomCurve(selectedNote, selectedNoteTimelineCategory?.color);
    if (current.points.length <= 2) {
      setError('自定义曲线至少保留两个节点');
      return;
    }
    const curve = { ...current, points: current.points.filter((point) => point.id !== selectedCustomCurveNode.nodeId) };
    applyNoteCustomCurveLocally(selectedNote.id, curve);
    saveNoteCustomCurve(selectedNote.id, curve).catch(() => {});
    setSelectedCustomCurveNode(null);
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
  const selectedNoteCategoryLabel = selectedNoteTimelineCategory?.label || '';
  const selectedNoteIsRiskCategory = isRiskNoteCategory(selectedNoteCategoryLabel);
  const selectedNoteIsEventCategory = isEventNoteCategory(selectedNoteCategoryLabel);
  const selectedNoteIsCycleCategory = isCycleNoteCategory(selectedNoteCategoryLabel);
  const selectedNoteEventSetting = selectedNote
    ? noteEventSetting(selectedNote)
    : { enabled: false, startDate: '', endDate: '', importance: 0 };
  const selectedNoteHasBuiltInCategoryCard = selectedNoteIsRiskCategory || selectedNoteIsEventCategory || selectedNoteIsCycleCategory;
  const selectedCategoryCurveSetting = selectedNote
    && selectedNoteTimelineCategory?.curveEnabled
    && !selectedNoteHasBuiltInCategoryCard
    ? noteCategoryCurveSetting(selectedNote, selectedNoteTimelineCategory.id)
    : null;
  const selectedNoteCustomCurve = selectedNote
    ? noteCustomCurve(selectedNote, selectedNoteTimelineCategory?.color)
    : { enabled: false, color: '#8fa8e8', lineStyle: 'solid', points: [] };
  const selectedNoteCustomCurvePoint = selectedCustomCurveNode?.noteId === selectedNote?.id
    ? selectedNoteCustomCurve.points.find((point) => point.id === selectedCustomCurveNode.nodeId) || null
    : null;
  const addSelectedCustomCurvePoint = () => {
    if (!selectedNote?.id) return;
    const usedDates = new Set(selectedNoteCustomCurve.points.map((point) => point.date));
    const anchorPoint = selectedNoteCustomCurvePoint
      || selectedNoteCustomCurve.points[selectedNoteCustomCurve.points.length - 1]
      || {
        date: noteTimelineRange(selectedNote, notesRiskRanges[selectedNote.id]).start || todayLocalDate(),
        value: 1,
      };
    const anchorIndex = days.findIndex((day) => day.key === anchorPoint.date);
    let candidateDate = '';
    if (anchorIndex >= 0) {
      for (let distance = 1; distance < days.length && !candidateDate; distance += 1) {
        const nextDate = days[anchorIndex + distance]?.key;
        const previousDate = days[anchorIndex - distance]?.key;
        if (nextDate && !usedDates.has(nextDate)) candidateDate = nextDate;
        else if (previousDate && !usedDates.has(previousDate)) candidateDate = previousDate;
      }
    }
    if (!candidateDate) {
      candidateDate = addDays(anchorPoint.date, 1);
      while (usedDates.has(candidateDate)) candidateDate = addDays(candidateDate, 1);
    }
    addCustomCurvePoint(selectedNote.id, { date: candidateDate, value: anchorPoint.value });
  };
  const selectedLinkedCompanies = Array.isArray(selectedNote?.metadata?.linked_companies)
    ? selectedNote.metadata.linked_companies
    : [];
  const currentNotesDate = todayLocalDate();
  const currentNotesDayIndex = days.findIndex((day) => day.key === currentNotesDate);

  return (
    <section className={`notesPage ${notesRankCollapsed ? 'notesPageRankCollapsed' : ''}`} style={{ '--notes-rank-width': `${notesRankWidth}px` }}>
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
          <div className={`notesRankList ${notesRankMode === 'priority' ? 'notesRankListAllNotes' : ''}`}>
            {notesRankItems.length ? notesRankItems.map((item, index) => {
              const active = item.note
                ? selectedId === item.note.id
                : activeNoteRankFilter?.mode === notesRankMode && activeNoteRankFilter?.key === item.key;
              return (
                <button
                  type="button"
                  key={`${notesRankMode}:${item.key}`}
                  className={`${active ? 'notesRankItem notesRankItemActive' : 'notesRankItem'} ${item.note ? `notesRankItemNote priority-${notePriorityLevel(item.note)}` : ''}`}
                  onClick={() => {
                    if (item.note) {
                      setSelectedTimelineCategoryId('');
                      setSelectedId(item.note.id);
                      return;
                    }
                    setActiveNoteRankFilter(active ? null : { mode: notesRankMode, key: item.key, label: item.label });
                  }}
                >
                  <em>{String(index + 1).padStart(2, '0')}</em>
                  <span
                    title={item.note ? '双击查找产业链相关板块' : undefined}
                    onDoubleClick={item.note ? (event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      onOpenIndustryLabel?.(item.label);
                    } : undefined}
                  >
                    {item.label}
                  </span>
                  <b>{item.badge || item.count}</b>
                  {item.muted ? <small>{item.muted}</small> : null}
                </button>
              );
            }) : (
              <div className="notesRankEmpty">当前范围暂无{notesRankMode === 'priority' ? '笔记' : '分类'}</div>
            )}
          </div>
        </div>
        {notesRankCollapsed ? null : (
          <button
            type="button"
            className="notesRankResizeHandle"
            aria-label="调整分类排行宽度"
            title="拖拽调整宽度"
            onPointerDown={startNotesRankResize}
          />
        )}
      </aside>
      <div className="notesMain">
        <div className="notesToolbar">
          <button type="button" aria-label="上一段" onClick={() => shiftNotesRange(-1)}>‹</button>
          <b>全局时间</b>
          <div className="notesRangeEditor">
            <label>
              <span>开始</span>
              <input type="date" value={clampedRangeStart} max={normalizedRangeEnd} onInput={(event) => changeNotesRangeStart(event.target.value)} onChange={(event) => changeNotesRangeStart(event.target.value)} />
            </label>
            <label>
              <span>结束</span>
              <input type="date" value={normalizedRangeEnd} min={clampedRangeStart} onInput={(event) => changeNotesRangeEnd(event.target.value)} onChange={(event) => changeNotesRangeEnd(event.target.value)} />
            </label>
          </div>
          <button type="button" aria-label="下一段" onClick={() => shiftNotesRange(1)}>›</button>
          <button type="button" onClick={showAllNotesTimeline}>全部</button>
          <button type="button" onClick={refreshNotesAndMarket}>{loading || marketKlineLoading ? '刷新中' : '刷新'}</button>
          <span className="notesStatusSummary">
            本月 {noteStats.total} · 当前范围 {noteStats.rangeTotal} · 待整理 {noteStats.pending} · 已整理 {noteStats.done}
          </span>
        </div>
        {error ? <div className="notesError">{error}</div> : null}
        <NotesRiskChart
          days={days}
          notes={visibleRiskCategoryNotes}
          eventNotes={visibleEventNotesInRange}
          cycleNotes={visibleCycleNotesInRange}
          categoryCurves={enabledTimelineCategoryCurves}
          customCurves={enabledNoteCustomCurves}
          selectedCustomCurveNode={selectedCustomCurveNode}
          onCustomCurvePointAdd={addCustomCurvePoint}
          onCustomCurvePointPreview={(noteId, nodeId, point) => updateCustomCurvePoint(noteId, nodeId, point, false)}
          onCustomCurvePointCommit={(noteId, nodeId, point) => updateCustomCurvePoint(noteId, nodeId, point, true)}
          onCustomCurvePointSelect={selectCustomCurveNode}
          highlightedNoteId={highlightedTimelineNoteId}
          onCurveNoteHighlight={setCurveLinkedNotes}
          onEventDoubleClick={focusTimelineEventNote}
          marketCandles={marketCandles}
          marketInstrument={marketKlineState.instrument}
          marketVisible={marketKlineState.visible}
          curvesVisible={marketKlineState.curvesVisible}
          curveOpacity={marketKlineState.curveOpacity}
          marketLoading={marketKlineLoading}
          marketError={marketKlineError}
          marketBoardOptions={marketBoardOptions}
          marketSavedBoards={marketKlineState.boards || []}
          marketBoardQuery={marketKlineState.boardQuery}
          onMarketIndexChange={selectMarketIndex}
          onMarketBoardChange={selectMarketBoard}
          onMarketBoardSearchChange={changeMarketBoardSearch}
          onMarketBoardAdd={addMarketBoard}
          onMarketBoardRemove={removeMarketBoard}
          onMarketVisibleChange={(visible) => setMarketKlineState((current) => ({ ...current, visible }))}
          onCurvesVisibleChange={(curvesVisible) => setMarketKlineState((current) => ({ ...current, curvesVisible }))}
          onCurveOpacityChange={(curveOpacity) => setMarketKlineState((current) => ({ ...current, curveOpacity }))}
          riskLevels={notesRiskLevels}
          riskRanges={notesRiskRanges}
          riskCurveStyle={riskTimelineCategoryStyle}
          cycleCurveStyle={cycleTimelineCategoryStyle}
          viewportWidth={notesViewportWidth}
          sidebarWidth={notesTimelineSidebarWidth}
          dayWidth={notesTimelineDayWidth}
        />
        <div
          className="notesTimelineBoard"
          ref={notesTimelineBoardRef}
          onScroll={updateNotesScrollThumb}
          onClick={(event) => {
            if (event.target.closest('.notesTimelineNote, .notesTimelineRowHead, button, input, select')) return;
            setSelectedId('');
            setSelectedTimelineCategoryId('');
          }}
        >
          <div className="notesTimelineHeader" style={{ gridTemplateColumns: notesTimelineLayoutTemplate }}>
            <div className="notesTimelineCorner">
              <span>分类</span>
              <div className="notesTimelineCornerActions">
                <b>{noteRows.length}</b>
                <button type="button" onClick={addNotesTimelineCategory} title="手动添加分类" aria-label="手动添加分类">＋</button>
              </div>
            </div>
            <div className={`notesTimelineDays notesTimelineDays-${notesTimelineDateMode}`} style={{ gridTemplateColumns: notesTimelineGridTemplate, width: `${notesTimelineTrackWidth}px` }}>
              {days.map((day, dayIndex) => {
                const riskPeak = riskPeakDates.risk.includes(day.key);
                const opportunityPeak = riskPeakDates.opportunity.includes(day.key);
                const previousDay = days[dayIndex - 1]?.key;
                const nextDay = days[dayIndex + 1]?.key;
                const riskStart = riskPeak && !riskPeakDates.risk.includes(previousDay);
                const riskEnd = riskPeak && !riskPeakDates.risk.includes(nextDay);
                const opportunityStart = opportunityPeak && !riskPeakDates.opportunity.includes(previousDay);
                const opportunityEnd = opportunityPeak && !riskPeakDates.opportunity.includes(nextDay);
                return (
                  <div
                    className={`notesTimelineDay ${day.isHoliday ? 'notesTimelineDayHoliday' : day.isWeekend ? 'notesTimelineDayWeekend' : day.isAdjustedWorkday ? 'notesTimelineDayAdjustedWorkday' : ''} ${day.key === currentNotesDate ? 'notesTimelineDayToday' : ''} ${riskPeak ? 'notesTimelineDayRiskPeak' : ''} ${opportunityPeak ? 'notesTimelineDayOpportunityPeak' : ''}`}
                    key={day.key}
                    title={`${day.month}.${day.day} 周${day.weekday}${day.holidayName ? ` · ${day.holidayName}` : day.isAdjustedWorkday ? ' · 调休上班' : day.isWeekend ? ' · 周末' : ''}`}
                  >
                    {riskPeak ? <i className={`notesTimelinePeakRange notesTimelineRiskPeakRange ${riskStart ? 'notesTimelinePeakRangeStart' : ''} ${riskEnd ? 'notesTimelinePeakRangeEnd' : ''}`} /> : null}
                    {opportunityPeak ? <i className={`notesTimelinePeakRange notesTimelineOpportunityPeakRange ${opportunityStart ? 'notesTimelinePeakRangeStart' : ''} ${opportunityEnd ? 'notesTimelinePeakRangeEnd' : ''}`} /> : null}
                    <b>{notesTimelineDateMode === 'full' ? `${day.month}.${day.day}` : day.day}</b>
                    {notesTimelineDateMode === 'full' ? <span>周{day.weekday}</span> : null}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="notesTimelineRows">
            {noteRows.map((row) => (
              <section
                className={`notesTimelineRow ${row.collapsed ? 'notesTimelineRowCollapsed' : ''} ${isRiskNoteCategory(row.label) ? 'notesTimelineRowRisk' : /产业链?周期|周期/.test(row.label) ? 'notesTimelineRowCycle' : /重要事件|事件/.test(row.label) ? 'notesTimelineRowEvent' : ''}`}
                key={row.id}
                style={{ gridTemplateColumns: notesTimelineLayoutTemplate, '--notes-category-color': row.color }}
              >
                <div
                  className={`notesTimelineRowHead ${draggingTimelineRowId === row.id ? 'notesTimelineRowHeadDragging' : ''} ${timelineRowDropTargetId === row.id ? 'notesTimelineRowHeadDropTarget' : ''}`}
                  draggable
                  title={row.collapsed ? '点击展开；拖拽调整分类顺序' : '点击折叠；拖拽调整分类顺序'}
                  role="button"
                  tabIndex={0}
                  aria-expanded={!row.collapsed}
                  onClick={(event) => {
                    if (event.target.closest('button')) return;
                    setSelectedTimelineCategoryId(row.id);
                    toggleNotesTimelineRow(row.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.target.closest('button')) return;
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    setSelectedTimelineCategoryId(row.id);
                    toggleNotesTimelineRow(row.id);
                  }}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('application/x-ai-note-row-id', row.id);
                    setDraggingTimelineRowId(row.id);
                  }}
                  onDragOver={(event) => {
                    const draggedNoteId = event.dataTransfer.getData('application/x-ai-note-id') || draggingTimelineNote?.id;
                    if (draggedNoteId) {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                      return;
                    }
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
                    const draggedNoteId = event.dataTransfer.getData('application/x-ai-note-id') || draggingTimelineNote?.id;
                    if (draggedNoteId) {
                      event.preventDefault();
                      event.stopPropagation();
                      assignNoteToTimelineRow(draggedNoteId, row);
                      setDraggingTimelineNote(null);
                      setTimelineNoteDropTarget(null);
                      return;
                    }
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
                  <div className="notesTimelineRowTitle">
                    <button
                      type="button"
                      className={`notesTimelineRowCurveVisibility ${row.curveVisible ? 'notesTimelineRowCurveVisibilityOn' : 'notesTimelineRowCurveVisibilityOff'}`}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedCustomCurveNode(null);
                        setNotesTimelineCategoryCurveVisibility((current) => ({
                          ...current,
                          [row.id]: !row.curveVisible,
                        }));
                      }}
                      title={row.curveVisible ? `隐藏${row.label}曲线` : `显示${row.label}曲线`}
                      aria-label={row.curveVisible ? `隐藏${row.label}曲线` : `显示${row.label}曲线`}
                      aria-pressed={row.curveVisible}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M2.5 12s3.6-6 9.5-6 9.5 6 9.5 6-3.6 6-9.5 6-9.5-6-9.5-6Z" />
                        <circle cx="12" cy="12" r="2.7" />
                        {!row.curveVisible ? <path className="notesTimelineRowCurveVisibilitySlash" d="M4 4 20 20" /> : null}
                      </svg>
                    </button>
                    <InlineEditableText
                      as="b"
                      value={row.label}
                      title="双击原位改名"
                      onCommit={(label) => renameNotesTimelineCategory(row, label)}
                    >
                      {row.label}
                    </InlineEditableText>
                    <button
                      type="button"
                      className="notesTimelineRowAdd"
                      onClick={(event) => beginAddCategoryNote(event, row)}
                      title={`在${row.label}中添加笔记`}
                      aria-label={`在${row.label}中添加笔记`}
                    >
                      ＋
                    </button>
                    {row.custom ? (
                      <button type="button" className="notesTimelineRowDelete" onClick={(event) => deleteNotesTimelineCategory(event, row)} title="删除分类" aria-label={`删除${row.label}`}>×</button>
                    ) : null}
                  </div>
                  {addingNoteCategoryId === row.id ? (
                    <form
                      className="notesTimelineCategoryCapture"
                      onSubmit={(event) => addCategoryNote(event, row)}
                      onClick={(event) => event.stopPropagation()}
                      onPointerDown={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      <input
                        autoFocus
                        draggable={false}
                        value={categoryNoteDraft}
                        onChange={(event) => setCategoryNoteDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Escape') return;
                          event.preventDefault();
                          setAddingNoteCategoryId('');
                          setCategoryNoteDraft('');
                        }}
                        placeholder={isRiskNoteCategory(row.label) ? '例：7月15日 高风险…' : '输入笔记，回车保存'}
                        aria-label={`在${row.label}中输入笔记`}
                      />
                      <button type="submit">保存</button>
                    </form>
                  ) : row.collapsed ? null : <small>{row.custom ? '拖动笔记到这里归类' : row.muted}</small>}
                  <em>{row.notes.length}</em>
                </div>
                <div
                  className="notesTimelineTrack"
                  style={{
                    gridTemplateColumns: notesTimelineGridTemplate,
                    width: `${notesTimelineTrackWidth}px`,
                    minHeight: `${row.rowHeight}px`,
                  }}
                  onDragOver={(event) => {
                    const draggedNoteId = event.dataTransfer.getData('application/x-ai-note-id') || draggingTimelineNote?.id;
                    if (!draggedNoteId) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                  }}
                  onDrop={(event) => {
                    const draggedNoteId = event.dataTransfer.getData('application/x-ai-note-id') || draggingTimelineNote?.id;
                    if (!draggedNoteId) return;
                    event.preventDefault();
                    const rect = event.currentTarget.getBoundingClientRect();
                    const dayIndexAtPointer = Math.max(0, Math.min(days.length - 1, Math.floor((event.clientX - rect.left) / notesTimelineDayWidth)));
                    const targetDate = days[dayIndexAtPointer]?.key;
                    const draggedNote = notes.find((item) => item.id === draggedNoteId);
                    if (draggedNote && targetDate) moveTimelineNoteToDate(draggedNote, targetDate);
                  }}
                >
                  {currentNotesDayIndex >= 0 ? (
                    <div
                      className="notesTimelineTodayGuide"
                      style={{ left: `${(currentNotesDayIndex + 0.5) * notesTimelineDayWidth}px` }}
                      aria-hidden="true"
                    />
                  ) : null}
                  {row.collapsed ? null : days.map((day) => <div className={`notesTimelineCell ${day.isHoliday ? 'notesTimelineCellHoliday' : day.isWeekend ? 'notesTimelineCellWeekend' : ''}`} key={`${row.id}:${day.key}`} />)}
                  {row.collapsed ? null : days.flatMap((day, dayIndex) => {
                    const groupKey = `${row.id}:${day.key}`;
                    const groupNoteIds = (row.notesByDay[day.key] || []).map((note) => note.id);
                    return (row.notesByDay[day.key] || []).map((note, noteIndex) => (
                    (() => {
                      const priority = notePriorityLevel(note);
                      const priorityLabel = importanceLabel(priority);
                      const riskLevel = noteRiskLevel(note.id, notesRiskLevels);
                      const riskLabel = riskLevel > 0 ? `风险 +${riskLevel}` : riskLevel < 0 ? `机会 ${riskLevel}` : '中性 0';
                      const isRiskNote = isRiskNoteCategory(row.label);
                      const eventSetting = noteEventSetting(note);
                      const eventImportance = eventSetting.importance;
                      const linkedCompanies = Array.isArray(note.metadata?.linked_companies) ? note.metadata.linked_companies : [];
                      const companiesExpanded = expandedNoteCompanyIds.includes(note.id);
                      const riskRange = notesRiskRanges[note.id];
                      const timelineRange = noteTimelineRange(note, riskRange);
                      const visibleRiskStart = timelineRange.start < clampedRangeStart ? clampedRangeStart : timelineRange.start;
                      const visibleRiskEnd = timelineRange.end > normalizedRangeEnd ? normalizedRangeEnd : timelineRange.end;
                      const riskSpanDays = visibleRiskStart && visibleRiskEnd && visibleRiskEnd >= visibleRiskStart
                        ? Math.max(1, diffDays(visibleRiskStart, visibleRiskEnd) + 1)
                        : 1;
                      const title = noteTitle(note);
                      const titleWidth = Array.from(title).reduce((width, char) => width + (/[\u4e00-\u9fff]/.test(char) ? 13 : 7), 32);
                      const baseWidth = Math.max(88, notesTimelineDayWidth - Math.min(16, Math.max(2, notesTimelineDayWidth * 0.16)));
                      const durationWidth = riskSpanDays > 1 ? riskSpanDays * notesTimelineDayWidth - 12 : 0;
                      const cardWidth = Math.min(notesTimelineTrackWidth, Math.max(baseWidth, titleWidth + 30, durationWidth));
                      const noteTop = row.noteTops[note.id] ?? row.dayOffsets[day.key] ?? 0;
                      const dragActive = draggingTimelineNote?.id === note.id;
                      const dragTarget = timelineNoteDropTarget?.id === note.id && timelineNoteDropTarget?.groupKey === groupKey;
                      return (
                    <div
                      role="button"
                      tabIndex={0}
                      data-note-id={note.id}
                      draggable
                      className={`notesTimelineNote ${companiesExpanded ? 'notesTimelineNoteCompaniesOpen' : ''} ${selectedId === note.id ? 'notesTimelineNoteSelected' : ''} ${dragActive ? 'notesTimelineNoteDragging' : ''} ${dragTarget ? 'notesTimelineNoteDropTarget' : ''} ${curveLinkedNotes.ids.includes(note.id) ? `notesTimelineNoteCurveLinked notesTimelineNoteCurveLinked-${curveLinkedNotes.tone}` : ''} notesTimelineNote-${note.ai_status || 'pending'} priority-${priority}`}
                      key={note.id}
                      style={{
                        left: `${dayIndex * notesTimelineDayWidth + Math.min(8, Math.max(1, notesTimelineDayWidth * 0.08))}px`,
                        top: `${10 + noteTop}px`,
                        width: `${cardWidth}px`,
                        height: `${notesTimelineCollapsedNoteHeight}px`,
                        zIndex: companiesExpanded ? 2000 : 2 + dayIndex,
                        ...(curveLinkedNotes.color ? { '--curve-link-color': curveLinkedNotes.color } : {}),
                      }}
                      onDragStart={(event) => {
                        if (event.target.closest('select, input, button, .notesTimelineNoteCompanyPopover')) {
                          event.preventDefault();
                          event.stopPropagation();
                          return;
                        }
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
                      onClick={() => {
                        setSelectedTimelineCategoryId('');
                        setSelectedId((current) => (current === note.id ? '' : note.id));
                      }}
                      onMouseEnter={() => {
                        setHighlightedTimelineNoteId(note.id);
                        if (eventImportance > 0) setCurveLinkedNotes({ ids: [note.id], tone: 'event' });
                      }}
                      onMouseLeave={() => {
                        setHighlightedTimelineNoteId((current) => (current === note.id ? '' : current));
                        if (eventImportance > 0) {
                          setCurveLinkedNotes((current) => (current.ids.includes(note.id) ? { ids: [], tone: '' } : current));
                        }
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Backspace' || event.key === 'Delete') {
                          event.preventDefault();
                          event.stopPropagation();
                          deleteNote(note, { confirm: false });
                          return;
                        }
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelectedTimelineCategoryId('');
                          setSelectedId(note.id);
                        }
                      }}
                      title={`${priorityLabel} · ${riskRange?.end > riskRange?.start ? `${riskRange.start} 至 ${riskRange.end} · ` : ''}${noteStatusLabel(note)} · ${formatNoteRecordTime(note)}`}
                      >
                      <div className="notesTimelineNoteHead">
                        <b
                          className="notesTimelineNoteTitle"
                          title="双击查找产业链相关板块"
                          onDoubleClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            onOpenIndustryLabel?.(title);
                          }}
                        >
                          {title}
                        </b>
                        {isRiskNote ? (
                          <select
                            className={`notesTimelineRiskSelect notesTimelineRisk-${riskLevel}`}
                            value={riskLevel}
                            aria-label={`${title}风险机会系数`}
                            title={`${riskLabel} · 双击归零`}
                            draggable={false}
                            onPointerDown={(event) => event.stopPropagation()}
                            onMouseDown={(event) => event.stopPropagation()}
                            onDragStart={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                            }}
                            onClick={(event) => event.stopPropagation()}
                            onDoubleClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              changeNoteRiskLevel(note.id, 0);
                            }}
                            onKeyDown={(event) => event.stopPropagation()}
                            onChange={(event) => changeNoteRiskLevel(note.id, event.target.value)}
                          >
                            <option value="3">+3</option>
                            <option value="2">+2</option>
                            <option value="1">+1</option>
                            <option value="0">0</option>
                            <option value="-1">-1</option>
                            <option value="-2">-2</option>
                            <option value="-3">-3</option>
                          </select>
                        ) : null}
                        {eventSetting.enabled ? (
                          <select
                            className={`notesTimelineEventSelect notesTimelineEvent-${eventImportance}`}
                            value={eventImportance}
                            aria-label={`${title}事件重要性`}
                            title={`事件重要性 ${eventImportance}级`}
                            draggable={false}
                            onPointerDown={(event) => event.stopPropagation()}
                            onMouseDown={(event) => event.stopPropagation()}
                            onDragStart={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                            }}
                            onClick={(event) => event.stopPropagation()}
                            onDoubleClick={(event) => event.stopPropagation()}
                            onKeyDown={(event) => event.stopPropagation()}
                            onChange={(event) => changeNoteEventImportance(note, event.target.value)}
                          >
                            <option value="3">3</option>
                            <option value="2">2</option>
                            <option value="1">1</option>
                            <option value="0">0</option>
                          </select>
                        ) : null}
                      </div>
                      <span className="notesTimelineNoteMeta">
                        <time dateTime={note.received_at || ''}>{formatNoteRecordTime(note, { date: false, seconds: false })}</time>
                        {eventSetting.enabled ? (
                          <button
                            type="button"
                            className="notesTimelineNoteEventAdd notesTimelineNoteEventAddActive"
                            title={`事件 ${eventSetting.startDate}${eventSetting.endDate !== eventSetting.startDate ? ` 至 ${eventSetting.endDate}` : ''} · ${eventImportance}级`}
                            aria-label={`查看${title}的事件设置`}
                            draggable={false}
                            onPointerDown={(event) => event.stopPropagation()}
                            onMouseDown={(event) => event.stopPropagation()}
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              setSelectedTimelineCategoryId('');
                              setSelectedId(note.id);
                            }}
                          >
                            {eventImportance > 0 ? <i className={`notesTimelineNoteEventMarker-${eventImportance}`} aria-hidden="true" /> : null}
                            {compactNoteEventDate(eventSetting)} · {eventImportance}级
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="notesTimelineNoteCompanyAdd"
                          title="添加个股公司"
                          aria-label={`为${title}添加个股公司`}
                          draggable={false}
                          onPointerDown={(event) => event.stopPropagation()}
                          onMouseDown={(event) => event.stopPropagation()}
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            setNoteCompanyError('');
                            setNoteCompanyRequest({ kind: 'company', note, parent: { label: title } });
                          }}
                        >
                          ＋
                        </button>
                        {linkedCompanies.length ? (
                          <button
                            type="button"
                            className={`notesTimelineNoteCompanyToggle ${companiesExpanded ? 'notesTimelineNoteCompanyToggleOpen' : ''}`}
                            title={companiesExpanded ? '收起关联公司' : `展开 ${linkedCompanies.length} 家关联公司`}
                            aria-label={companiesExpanded ? '收起关联公司' : '展开关联公司'}
                            aria-expanded={companiesExpanded}
                            draggable={false}
                            onPointerDown={(event) => event.stopPropagation()}
                            onMouseDown={(event) => event.stopPropagation()}
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              setExpandedNoteCompanyIds((current) => (
                                current.includes(note.id)
                                  ? current.filter((id) => id !== note.id)
                                  : [note.id]
                              ));
                            }}
                          >
                            ▸
                          </button>
                        ) : null}
                      </span>
                      {companiesExpanded ? (
                        <div
                          className="notesTimelineNoteCompanyPopover"
                          onPointerDown={(event) => event.stopPropagation()}
                          onClick={(event) => event.stopPropagation()}
                        >
                          {linkedCompanies.map((company) => (
                            <span key={company.id || company.ticker || company.name}>
                              <b>{company.name}</b>
                              <button
                                type="button"
                                className="notesTimelineNoteCompanyRemove"
                                title={`删除 ${company.name}`}
                                aria-label={`删除关联公司${company.name}`}
                                draggable={false}
                                onPointerDown={(event) => event.stopPropagation()}
                                onMouseDown={(event) => event.stopPropagation()}
                                onClick={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  removeCompanyFromNote(note, company);
                                }}
                              >
                                −
                              </button>
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                      );
                    })()
                  ));
                  })}
                  {row.collapsed ? null : days.map((day, dayIndex) => (row.notesByDay[day.key] || []).length ? (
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
        <div
          className="notesTimelineScrollControl"
          style={{
            left: `${notesScrollControlPosition.left}px`,
            top: `${notesScrollControlPosition.top}px`,
            width: `${notesScrollControlPosition.width}px`,
            visibility: notesScrollControlPosition.visible ? 'visible' : 'hidden',
          }}
        >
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
      </div>
      <aside className="noteDetailRail">
        <div className="detailPanelTitle">{selectedTimelineCategory ? '分类详情' : selectedNote ? '笔记详情' : '笔记分析'}</div>
        {selectedTimelineCategory ? (
          <div className="notesCategoryDetail">
            <span>{selectedTimelineCategory.custom ? '自定义分类' : '来源分类'}</span>
            <InlineEditableText
              as="h2"
              value={selectedTimelineCategory.label}
              title="双击原位修改分类名称"
              onCommit={(label) => renameNotesTimelineCategory(selectedTimelineCategory, label)}
            >
              {selectedTimelineCategory.label}
            </InlineEditableText>
            <small>双击名称可修改</small>
            <section className="notesCategoryCurveSettings" style={{ '--notes-category-color': selectedTimelineCategory.color }}>
              <h3>分类显示</h3>
              <label>
                <span>{isRiskNoteCategory(selectedTimelineCategory.label) ? '风险主色（机会保持绿色）' : '分类与曲线颜色'}</span>
                <input
                  type="color"
                  value={selectedTimelineCategory.color}
                  onChange={(event) => setNotesTimelineCategoryColors((current) => ({
                    ...current,
                    [selectedTimelineCategory.id]: event.target.value,
                  }))}
                  aria-label={`${selectedTimelineCategory.label}颜色`}
                />
              </label>
              <label>
                <span>曲线线型</span>
                <select
                  value={selectedTimelineCategory.lineStyle}
                  onChange={(event) => setNotesTimelineCategoryLineStyles((current) => ({
                    ...current,
                    [selectedTimelineCategory.id]: normalizedCurveLineStyle(event.target.value),
                  }))}
                  aria-label={`${selectedTimelineCategory.label}曲线线型`}
                >
                  {CURVE_LINE_STYLES.map((style) => <option key={style.id} value={style.id}>{style.label}</option>)}
                </select>
              </label>
              <label className="notesCategoryCurveToggle">
                <span>
                  <b>添加时间轴曲线</b>
                  <small>开启后，该分类笔记可设置起止日期和重要性</small>
                </span>
                <input
                  type="checkbox"
                  checked={selectedTimelineCategory.curveEnabled}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setNotesTimelineCategoryCurves((current) => ({
                      ...current,
                      [selectedTimelineCategory.id]: enabled,
                    }));
                  }}
                />
              </label>
            </section>
            <dl>
              <div>
                <dt>分类类型</dt>
                <dd>{selectedTimelineCategory.custom ? '手动创建' : '系统来源'}</dd>
              </div>
              <div>
                <dt>分类说明</dt>
                <dd>{selectedTimelineCategory.muted}</dd>
              </div>
              <div>
                <dt>本月笔记</dt>
                <dd>{selectedTimelineCategory.notes.length}</dd>
              </div>
              <div>
                <dt>当前范围</dt>
                <dd>{selectedTimelineCategory.visibleNotes.length}</dd>
              </div>
              <div>
                <dt>显示状态</dt>
                <dd>{selectedTimelineCategory.collapsed ? '已折叠' : '已展开'}</dd>
              </div>
            </dl>
            <p>可将笔记拖到左侧分类名称上完成归类。</p>
          </div>
        ) : selectedNote ? (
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
              {!selectedNoteEventSetting.enabled ? (
                <button type="button" className="noteDetailAddEvent" onClick={() => addNoteEvent(selectedNote)}>＋ 添加事件</button>
              ) : null}
            </div>
            <section className="noteDetailGroup noteDetailGroupBasic">
              <h3>基础信息</h3>
              <div className="noteEditGrid">
                <label>
                  <span>日期</span>
                  <input type="date" value={selectedNote.note_date || ''} onChange={(event) => setSelectedNote((current) => ({ ...current, note_date: event.target.value }))} onBlur={(event) => patchSelectedNote({ note_date: event.target.value }).catch(() => {})} />
                </label>
                <label>
                  <span>状态</span>
                  <select value={selectedNote.status || 'raw_imported'} onChange={(event) => patchSelectedNote({ status: event.target.value }).catch(() => {})}>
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
                  <select className={`notePrioritySelect priority-${notePriorityLevel(selectedNote)}`} value={notePriorityLevel(selectedNote)} onChange={(event) => patchSelectedNote({ priority: importanceLabel(event.target.value) }).catch(() => {})}>
                    {IMPORTANCE_LEVELS.map((level) => <option key={level.id} value={level.id}>{level.label}</option>)}
                  </select>
                </label>
                <label className="noteEditGridWide">
                  <span>详细记录时间</span>
                  <input value={formatNoteRecordTime(selectedNote)} readOnly />
                </label>
              </div>
            </section>
            {selectedLinkedCompanies.length ? (
              <section className="noteDetailGroup noteDetailGroupCompanies">
                <h3>关联个股公司 <span>{selectedLinkedCompanies.length}</span></h3>
                <div className="noteLinkedCompanyList">
                  {selectedLinkedCompanies.map((company) => {
                    const companyMeta = [company.board || company.exchange, company.industry].filter(Boolean).join(' · ')
                      || importanceLabel(company.importance || 'p3');
                    return (
                      <article key={company.id || company.ticker || company.name} title={`${company.name} · ${companyMeta}`}>
                        <b>{company.name}</b>
                        <small>{companyMeta}</small>
                      </article>
                    );
                  })}
                </div>
              </section>
            ) : null}
            <section
              className={`noteDetailGroup noteDetailGroupCustomCurve ${selectedNoteCustomCurve.enabled ? 'noteDetailGroupCustomCurveEnabled' : ''}`}
              style={{ '--custom-curve-color': selectedNoteCustomCurve.color }}
            >
              <div className="noteCustomCurveHeader">
                <span>
                  <h3>自定义曲线</h3>
                  <small>{selectedNoteCustomCurve.enabled
                    ? selectedNoteCustomCurve.points.length < 2
                      ? '双击节点或图中虚线添加第二个节点'
                      : '双击曲线添加节点，拖拽节点调整走势'
                    : '关闭仅隐藏曲线，已设置的颜色和节点会保留'}</small>
                </span>
                <label>
                  <input
                    type="checkbox"
                    checked={selectedNoteCustomCurve.enabled}
                    onChange={(event) => toggleSelectedNoteCustomCurve(event.target.checked)}
                  />
                  <span>{selectedNoteCustomCurve.enabled ? '自定义' : '原曲线'}</span>
                </label>
              </div>
              {selectedNoteCustomCurve.enabled ? (
                <>
                  <div className="noteCustomCurveToolbar">
                    <div className="noteCustomCurveStyleControls">
                      <label>
                        <span>曲线颜色</span>
                        <input
                          type="color"
                          value={selectedNoteCustomCurve.color}
                          onChange={(event) => patchSelectedNoteCustomCurve({ color: event.target.value })}
                        />
                      </label>
                      <label>
                        <span>线型</span>
                        <select
                          value={selectedNoteCustomCurve.lineStyle}
                          onChange={(event) => patchSelectedNoteCustomCurve({ lineStyle: normalizedCurveLineStyle(event.target.value) })}
                        >
                          {CURVE_LINE_STYLES.map((style) => <option key={style.id} value={style.id}>{style.label}</option>)}
                        </select>
                      </label>
                    </div>
                    <div className="noteCustomCurveToolbarActions">
                      <span>{selectedNoteCustomCurve.points.length} 个节点</span>
                      <button type="button" onClick={addSelectedCustomCurvePoint}>+ 添加节点</button>
                    </div>
                  </div>
                  {selectedNoteCustomCurvePoint ? (
                    <div className="noteCustomCurveNodeDetail">
                      <div className="noteCustomCurveNodeTitle">
                        <b>节点详情</b>
                        <button type="button" onClick={deleteSelectedCustomCurveNode}>删除节点</button>
                      </div>
                      <div className="noteEditGrid">
                        <label>
                          <span>节点日期</span>
                          <input
                            type="date"
                            value={selectedNoteCustomCurvePoint.date}
                            onChange={(event) => updateCustomCurvePoint(
                              selectedNote.id,
                              selectedNoteCustomCurvePoint.id,
                              { date: event.target.value },
                              true,
                            )}
                          />
                        </label>
                        <label>
                          <span>曲线值</span>
                          <input
                            type="number"
                            min="-6"
                            max="6"
                            step="0.1"
                            value={selectedNoteCustomCurvePoint.value}
                            onChange={(event) => updateCustomCurvePoint(
                              selectedNote.id,
                              selectedNoteCustomCurvePoint.id,
                              { value: Math.max(-6, Math.min(6, Number(event.target.value) || 0)) },
                              true,
                            )}
                          />
                        </label>
                      </div>
                    </div>
                  ) : (
                    <p className="noteCustomCurveHint">点击图中的节点后，可在这里精确设置节点日期和曲线值。</p>
                  )}
                </>
              ) : null}
            </section>
            {selectedCategoryCurveSetting ? (
              <section
                className="noteDetailGroup noteDetailGroupCategoryCurve"
                style={{ '--notes-category-color': selectedNoteTimelineCategory.color }}
              >
                <h3>{selectedNoteTimelineCategory.label}曲线</h3>
                <div className="noteEditGrid">
                  <label>
                    <span>起始日期</span>
                    <input
                      type="date"
                      value={selectedCategoryCurveSetting.start_date}
                      onChange={(event) => {
                        const startDate = event.target.value;
                        const endDate = selectedCategoryCurveSetting.end_date >= startDate
                          ? selectedCategoryCurveSetting.end_date
                          : startDate;
                        patchSelectedNoteCategoryCurve({ start_date: startDate, end_date: endDate }).catch(() => {});
                      }}
                    />
                  </label>
                  <label>
                    <span>结束日期</span>
                    <input
                      type="date"
                      min={selectedCategoryCurveSetting.start_date}
                      value={selectedCategoryCurveSetting.end_date}
                      onChange={(event) => patchSelectedNoteCategoryCurve({
                        end_date: event.target.value >= selectedCategoryCurveSetting.start_date
                          ? event.target.value
                          : selectedCategoryCurveSetting.start_date,
                      }).catch(() => {})}
                    />
                  </label>
                  <label className="noteEditGridWide">
                    <span>重要性</span>
                    <select
                      value={selectedCategoryCurveSetting.importance}
                      onChange={(event) => patchSelectedNoteCategoryCurve({
                        importance: Math.max(0, Math.min(3, Number(event.target.value) || 0)),
                      }).catch(() => {})}
                    >
                      <option value="0">未计入曲线</option>
                      <option value="1">1级</option>
                      <option value="2">2级</option>
                      <option value="3">3级</option>
                    </select>
                  </label>
                </div>
              </section>
            ) : null}
            {selectedNoteIsRiskCategory ? (
              <section className={`noteDetailGroup noteDetailGroupRisk ${noteRiskLevel(selectedNote.id, notesRiskLevels) < 0 ? 'noteDetailGroupOpportunity' : ''}`}>
                <h3>风险与机会设置</h3>
                <div className="noteEditGrid">
                  <label className="noteEditGridWide">
                    <span>风险/机会系数</span>
                    <select
                      value={noteRiskLevel(selectedNote.id, notesRiskLevels)}
                      onChange={(event) => changeNoteRiskLevel(selectedNote.id, event.target.value)}
                    >
                      <option value="3">+3 高风险</option>
                      <option value="2">+2 中风险</option>
                      <option value="1">+1 低风险</option>
                      <option value="0">0</option>
                      <option value="-1">-1 低机会</option>
                      <option value="-2">-2 中机会</option>
                      <option value="-3">-3 高机会</option>
                    </select>
                  </label>
                  <label>
                    <span>起始日期</span>
                    <input
                      type="date"
                      value={notesRiskRanges[selectedNote.id]?.start || noteDateKey(selectedNote) || ''}
                      onChange={(event) => {
                        const nextStart = event.target.value;
                        const currentStart = notesRiskRanges[selectedNote.id]?.start || noteDateKey(selectedNote) || nextStart;
                        const currentEnd = notesRiskRanges[selectedNote.id]?.end || currentStart;
                        const spanDays = Math.max(0, diffDays(currentStart, currentEnd));
                        setNotesRiskRanges((current) => ({
                          ...current,
                          [selectedNote.id]: { start: nextStart, end: addDays(nextStart, spanDays) },
                        }));
                        riskDateSyncRef.current.add(selectedNote.id);
                        patchSelectedNote({ note_date: nextStart }).catch(() => {});
                      }}
                    />
                  </label>
                  <label>
                    <span>结束日期</span>
                    <input
                      type="date"
                      min={notesRiskRanges[selectedNote.id]?.start || noteDateKey(selectedNote) || ''}
                      value={notesRiskRanges[selectedNote.id]?.end || notesRiskRanges[selectedNote.id]?.start || noteDateKey(selectedNote) || ''}
                      onChange={(event) => {
                        const start = notesRiskRanges[selectedNote.id]?.start || noteDateKey(selectedNote) || '';
                        const end = event.target.value >= start ? event.target.value : start;
                        setNotesRiskRanges((current) => ({ ...current, [selectedNote.id]: { start, end } }));
                        riskDateSyncRef.current.add(selectedNote.id);
                      }}
                    />
                  </label>
                </div>
              </section>
            ) : null}
            {selectedNoteEventSetting.enabled ? (
            <section className="noteDetailGroup noteDetailGroupEvent">
              <div className="noteDetailGroupHeader">
                <h3>事件设置</h3>
                <button type="button" onClick={() => removeNoteEvent(selectedNote)}>移除事件</button>
              </div>
              <div className="noteEditGrid">
                <label>
                  <span>事件起始日期</span>
                  <input
                    type="date"
                    value={selectedNoteEventSetting.startDate}
                    onChange={(event) => {
                      const eventStartDate = event.target.value;
                      const eventEndDate = selectedNoteEventSetting.endDate >= eventStartDate
                        ? selectedNoteEventSetting.endDate
                        : eventStartDate;
                      patchNoteEvent(selectedNote, { event_start_date: eventStartDate, event_end_date: eventEndDate });
                    }}
                  />
                </label>
                <label>
                  <span>事件结束日期</span>
                  <input
                    type="date"
                    min={selectedNoteEventSetting.startDate}
                    value={selectedNoteEventSetting.endDate}
                    onChange={(event) => {
                      const eventStartDate = selectedNoteEventSetting.startDate;
                      const eventEndDate = event.target.value >= eventStartDate ? event.target.value : eventStartDate;
                      patchNoteEvent(selectedNote, { event_end_date: eventEndDate });
                    }}
                  />
                </label>
                <label>
                  <span>事件重要性</span>
                  <select
                    value={selectedNoteEventSetting.importance}
                    onChange={(event) => changeNoteEventImportance(selectedNote, event.target.value)}
                  >
                    <option value="0">0级</option>
                    <option value="1">1级</option>
                    <option value="2">2级</option>
                    <option value="3">3级</option>
                  </select>
                </label>
              </div>
            </section>
            ) : null}
            {selectedNoteIsCycleCategory ? (
            <section className="noteDetailGroup noteDetailGroupCycle">
              <h3>产业链周期</h3>
              <div className="noteEditGrid">
                <label className="noteEditGridWide">
                  <span>周期名称</span>
                  <input
                    list="industry-cycle-name-options"
                    value={selectedNote.metadata?.cycle_name || ''}
                    placeholder="搜索产业环节、细分内容或公司"
                    onChange={(event) => {
                      const cycleName = event.target.value;
                      setSelectedNote((current) => ({ ...current, metadata: { ...(current?.metadata || {}), cycle_name: cycleName } }));
                    }}
                    onBlur={(event) => patchSelectedNote({ metadata: { cycle_name: event.target.value } }).catch(() => {})}
                  />
                  <datalist id="industry-cycle-name-options">
                    {industryCycleOptions.map((option) => (
                      <option key={`${option.kind}:${option.path}`} value={option.label}>{option.kind} · {option.path}</option>
                    ))}
                  </datalist>
                </label>
                <label>
                  <span>周期起始日期</span>
                  <input
                    type="date"
                    value={selectedNote.metadata?.cycle_start_date || noteDateKey(selectedNote) || ''}
                    onChange={(event) => {
                      const cycleStartDate = event.target.value;
                      const savedEndDate = selectedNote.metadata?.cycle_end_date || selectedNote.metadata?.cycle_start_date || noteDateKey(selectedNote) || '';
                      const cycleEndDate = savedEndDate >= cycleStartDate ? savedEndDate : cycleStartDate;
                      setSelectedNote((current) => ({ ...current, metadata: { ...(current?.metadata || {}), cycle_start_date: cycleStartDate, cycle_end_date: cycleEndDate } }));
                      patchSelectedNote({ metadata: { cycle_start_date: cycleStartDate, cycle_end_date: cycleEndDate } }).catch(() => {});
                    }}
                  />
                </label>
                <label>
                  <span>周期结束日期</span>
                  <input
                    type="date"
                    min={selectedNote.metadata?.cycle_start_date || noteDateKey(selectedNote) || ''}
                    value={selectedNote.metadata?.cycle_end_date || selectedNote.metadata?.cycle_start_date || noteDateKey(selectedNote) || ''}
                    onChange={(event) => {
                      const cycleStartDate = selectedNote.metadata?.cycle_start_date || noteDateKey(selectedNote) || '';
                      const cycleEndDate = event.target.value >= cycleStartDate ? event.target.value : cycleStartDate;
                      setSelectedNote((current) => ({ ...current, metadata: { ...(current?.metadata || {}), cycle_end_date: cycleEndDate } }));
                      patchSelectedNote({ metadata: { cycle_end_date: cycleEndDate } }).catch(() => {});
                    }}
                  />
                </label>
                <label>
                  <span>周期分级</span>
                  <select
                    value={Number(selectedNote.metadata?.cycle_level) || 0}
                    onChange={(event) => {
                      const cycleLevel = Math.max(0, Math.min(3, Number(event.target.value) || 0));
                      const cycleStartDate = selectedNote.metadata?.cycle_start_date || noteDateKey(selectedNote) || '';
                      const cycleEndDate = selectedNote.metadata?.cycle_end_date && selectedNote.metadata.cycle_end_date >= cycleStartDate
                        ? selectedNote.metadata.cycle_end_date
                        : cycleStartDate;
                      setSelectedNote((current) => ({
                        ...current,
                        metadata: {
                          ...(current?.metadata || {}),
                          cycle_start_date: cycleStartDate,
                          cycle_end_date: cycleEndDate,
                          cycle_level: cycleLevel,
                        },
                      }));
                      patchSelectedNote({
                        metadata: { cycle_start_date: cycleStartDate, cycle_end_date: cycleEndDate, cycle_level: cycleLevel },
                      }).catch(() => {});
                    }}
                  >
                    <option value="0">未设置</option>
                    <option value="1">1级</option>
                    <option value="2">2级</option>
                    <option value="3">3级</option>
                  </select>
                </label>
              </div>
            </section>
            ) : null}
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
            <details className="noteDetailSection noteRawDetails" open>
              <summary>原文</summary>
              <AutoGrowingTextarea
                className="noteRawEditor"
                value={selectedNote.raw_text || ''}
                onChange={(event) => updateSelectedRawText(event.target.value)}
                onBlur={(event) => saveRawText(selectedNote.id, event.target.value, true).catch(() => {})}
                rows={1}
              />
            </details>
          </>
        ) : (
          <div className="notesOverviewPanel">
            <header className="notesOverviewHeader">
              <div>
                <span>DeepSeek 全库分析</span>
                <b>{notesOverview?.current_note_count ?? notesOverview?.note_count ?? notes.length} 条笔记</b>
              </div>
              <button type="button" onClick={analyzeNotesOverview} disabled={notesOverviewLoading || !notes.length}>
                {notesOverviewLoading ? '分析中…' : notesOverview?.analysis ? '重新分析' : '开始分析'}
              </button>
            </header>
            {notesOverview?.stale && notesOverview?.analysis ? <p className="notesOverviewStale">笔记有更新，当前展示上次分析结果。</p> : null}
            {notesOverviewError ? <p className="notesOverviewError">{notesOverviewError}</p> : null}
            {notesOverviewLoading && !notesOverview?.analysis ? <div className="detailEmpty">正在整体分类和分析笔记，请稍候…</div> : null}
            {notesOverview?.analysis ? (
              <>
                <details className="notesOverviewSummary" open>
                  <summary className="notesOverviewSectionHead">整体判断</summary>
                  <p>{notesOverview.analysis.summary || '暂无整体判断'}</p>
                </details>
                <details className="notesOverviewSection" open>
                  <summary className="notesOverviewSectionHead">主题分类</summary>
                  <div className="notesOverviewCategories">
                    {(notesOverview.analysis.categories || []).map((category) => (
                      <details className={`notesOverviewCategory ${overviewLabelDropTarget === category.name ? 'notesOverviewCategoryDropTarget' : ''}`} key={category.name} open>
                        <summary
                          onDragOver={(event) => {
                            if (!draggingOverviewLabel || draggingOverviewLabel.sourceCategory === category.name) return;
                            event.preventDefault();
                            event.dataTransfer.dropEffect = 'move';
                            setOverviewLabelDropTarget(category.name);
                          }}
                          onDragLeave={() => setOverviewLabelDropTarget((current) => (current === category.name ? '' : current))}
                          onDrop={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            if (draggingOverviewLabel) {
                              moveOverviewLabel(draggingOverviewLabel.label, draggingOverviewLabel.sourceCategory, category.name);
                            }
                            setDraggingOverviewLabel(null);
                            setOverviewLabelDropTarget('');
                          }}
                        ><b>{category.name}</b><span>{category.count || 0}</span></summary>
                        <p>{category.summary}</p>
                        {category.representative_notes?.length ? (
                          <div className="notesOverviewLabels">
                            {category.representative_notes.map((label) => (
                              <span
                                draggable
                                key={label}
                                className={draggingOverviewLabel?.label === label ? 'notesOverviewLabelDragging' : ''}
                                title="拖到其他分类表头"
                                onDragStart={(event) => {
                                  event.stopPropagation();
                                  event.dataTransfer.effectAllowed = 'move';
                                  event.dataTransfer.setData('text/plain', label);
                                  setDraggingOverviewLabel({ label, sourceCategory: category.name });
                                }}
                                onDragEnd={() => {
                                  setDraggingOverviewLabel(null);
                                  setOverviewLabelDropTarget('');
                                }}
                              >{label}</span>
                            ))}
                          </div>
                        ) : null}
                      </details>
                    ))}
                  </div>
                </details>
                {[
                  ['跨笔记洞察', notesOverview.analysis.key_insights, 'insight'],
                  ['机会', notesOverview.analysis.opportunities, 'opportunity'],
                  ['风险与冲突', notesOverview.analysis.risks, 'risk'],
                  ['下一步验证', notesOverview.analysis.action_items, 'action'],
                ].map(([title, items, tone]) => items?.length ? (
                  <details className={`notesOverviewSection notesOverviewSection-${tone}`} key={title} open>
                    <summary className="notesOverviewSectionHead">{title}</summary>
                    <ul>{items.map((item, index) => <li key={`${title}:${index}`}>{item}</li>)}</ul>
                  </details>
                ) : null)}
                <footer className="notesOverviewMeta">
                  {notesOverview.created_at ? `分析于 ${new Date(notesOverview.created_at).toLocaleString('zh-CN')}` : 'DeepSeek 分析快照'}
                </footer>
              </>
            ) : !notesOverviewLoading ? <div className="detailEmpty">暂无整体分析结果</div> : null}
          </div>
        )}
      </aside>
      <AddDialog
        request={noteCompanyRequest}
        lanes={[]}
        saving={savingNoteCompany}
        error={noteCompanyError}
        onClose={() => {
          if (savingNoteCompany) return;
          setNoteCompanyRequest(null);
          setNoteCompanyError('');
        }}
        onSubmit={addCompanyToNote}
      />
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

function investmentDigestAsNote(digest) {
  const sourceItems = Array.isArray(digest?.source_items) ? digest.source_items : [];
  return {
    id: digest.id,
    source: INVESTMENT_NEWS_SOURCE,
    raw_text: digest.digest_text || '',
    normalized_text: digest.digest_text || '',
    note_date: digest.digest_date || '',
    received_at: digest.generated_at || digest.updated_at || '',
    priority: 'P3',
    title: digest.industry_name || digest.industry_key || 'Investment News',
    summary: '',
    metadata: {
      ...(digest.metadata || {}),
      industry_key: digest.industry_key || '',
      industry_name: digest.industry_name || '',
      generated_at: digest.generated_at || '',
      source_items: sourceItems,
    },
  };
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
  return note?.source === INVESTMENT_NEWS_SOURCE;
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
const FRONTIER_WORKSPACE_TABS = [
  { id: 'frontier', label: '前沿信息' },
  { id: 'workspace-2', label: '标签 2' },
  { id: 'workspace-3', label: '标签 3' },
];

function readFrontierTabLabels() {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(window.localStorage.getItem(FRONTIER_TAB_LABELS_STORAGE_KEY) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function FrontierInfoPage({ graph }) {
  const [activeFrontierTab, setActiveFrontierTab] = useState('frontier');
  const [frontierTabLabels, setFrontierTabLabels] = useState(readFrontierTabLabels);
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
      api('/api/investment-news/digests?limit=80', { cache: 'no-store' }),
      api('/api/investment-news/push-status', { cache: 'no-store' }).catch(() => null),
    ])
      .then(([payload, pushPayload]) => {
        setInvestmentNotes(Array.isArray(payload.digests) ? payload.digests.map(investmentDigestAsNote) : []);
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
  const renameFrontierTab = (tabId, value) => {
    const label = String(value || '').trim();
    if (!label) return;
    setFrontierTabLabels((current) => {
      const next = { ...current, [tabId]: label };
      window.localStorage.setItem(FRONTIER_TAB_LABELS_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  return (
    <section className="simplePage frontierTabbedPage">
      <nav className="frontierTabRail" aria-label="前沿信息标签页" role="tablist" aria-orientation="vertical">
        {FRONTIER_WORKSPACE_TABS.map((tab) => {
          const label = frontierTabLabels[tab.id] || tab.label;
          return (
            <div
              className={`frontierTabItem ${activeFrontierTab === tab.id ? 'frontierTabActive' : ''}`}
              role="tab"
              tabIndex={activeFrontierTab === tab.id ? 0 : -1}
              aria-selected={activeFrontierTab === tab.id}
              key={tab.id}
              onClick={() => setActiveFrontierTab(tab.id)}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                setActiveFrontierTab(tab.id);
              }}
            >
              <InlineEditableText
                className="frontierTabLabel"
                value={label}
                title="双击修改标签名称"
                onCommit={(nextLabel) => renameFrontierTab(tab.id, nextLabel)}
              >
                {label}
              </InlineEditableText>
            </div>
          );
        })}
      </nav>
      <div className="frontierTabViewport">
        {activeFrontierTab === 'frontier' ? (
          <div className="frontierWorkspace">
        <div
          className="simpleBoard frontierPageBoard"
          ref={frontierPageRef}
          style={{ width: `${frontierPanelWidth}px` }}
        >
          <section className="simpleListPanel frontierInvestmentPanel">
            <div className="panelHead frontierInvestmentHead">
              <div>
                <b>Investment News</b>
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
              <div className="emptyState">暂无 Investment News</div>
            )}
          </section>
          <div
            className="frontierResizeHandle"
            role="separator"
            aria-orientation="vertical"
            aria-label="调整资讯列表宽度"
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
        ) : (
          <section className="frontierTabEmpty">
            <b>{frontierTabLabels[activeFrontierTab] || FRONTIER_WORKSPACE_TABS.find((tab) => tab.id === activeFrontierTab)?.label}</b>
            <span>此标签页待配置</span>
          </section>
        )}
      </div>
    </section>
  );
}

const REVIEW_STORAGE_KEY = 'ai-research-review-entries-v1';
const REVIEW_STRATEGY_WIDTH_STORAGE_KEY = 'ai-research-review-strategy-width-v1';
const REVIEW_PROBLEMS_WIDTH_STORAGE_KEY = 'ai-research-review-problems-width-v1';
const REVIEW_FIELDS = [
  { id: 'market', label: '市场与主线', placeholder: '本周的市场主线、情绪与关键变化…' },
  { id: 'decisions', label: '判断与动作', placeholder: '本周做对了什么，哪些判断得到验证…' },
  { id: 'mistakes', label: '偏差与风险', placeholder: '本周的遗漏、误判、执行偏差与新增风险…' },
  { id: 'tomorrow', label: '下周计划', placeholder: '下周要验证的假设、跟踪对象与具体动作…' },
];

function reviewWeekKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date).reduce((result, part) => ({ ...result, [part.type]: part.value }), {});
  const calendarDate = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  const day = calendarDate.getUTCDay() || 7;
  calendarDate.setUTCDate(calendarDate.getUTCDate() + 4 - day);
  const weekYear = calendarDate.getUTCFullYear();
  const yearStart = new Date(Date.UTC(weekYear, 0, 1));
  const week = Math.ceil((((calendarDate - yearStart) / 86400000) + 1) / 7);
  return `${weekYear}-W${String(week).padStart(2, '0')}`;
}

function reviewWeekRange(weekKey) {
  const match = /^(\d{4})-W(\d{2})$/.exec(weekKey || '');
  if (!match) return weekKey;
  const year = Number(match[1]);
  const week = Number(match[2]);
  const januaryFourth = new Date(Date.UTC(year, 0, 4));
  const monday = new Date(januaryFourth);
  monday.setUTCDate(januaryFourth.getUTCDate() - ((januaryFourth.getUTCDay() || 7) - 1) + ((week - 1) * 7));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const format = (value) => `${value.getUTCMonth() + 1}月${value.getUTCDate()}日`;
  return `${format(monday)}–${format(sunday)}`;
}

function shiftReviewWeek(weekKey, offset) {
  const match = /^(\d{4})-W(\d{2})$/.exec(weekKey || '');
  if (!match) return reviewWeekKey();
  const year = Number(match[1]);
  const week = Number(match[2]);
  const januaryFourth = new Date(Date.UTC(year, 0, 4));
  const monday = new Date(januaryFourth);
  monday.setUTCDate(januaryFourth.getUTCDate() - ((januaryFourth.getUTCDay() || 7) - 1) + ((week - 1 + offset) * 7));
  return reviewWeekKey(monday);
}

function escapeReviewHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
    .replace(/\r?\n/g, '<br>');
}

function readReviewEntries() {
  if (typeof window === 'undefined') return {};
  try {
    const value = JSON.parse(window.localStorage.getItem(REVIEW_STORAGE_KEY) || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    if (!value.__meta?.weeklyReviewMigrated) {
      Object.keys(value).filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key)).sort().forEach((dateKey) => {
        const weekStorageKey = `week:${reviewWeekKey(new Date(`${dateKey}T12:00:00+08:00`))}`;
        const dailyEntry = value[dateKey] || {};
        const weeklyEntry = value[weekStorageKey] || {};
        REVIEW_FIELDS.forEach((field) => {
          const dailyText = String(dailyEntry[field.id] || '').trim();
          if (!dailyText) return;
          const datedText = `${dateKey}\n${dailyText}`;
          if (!String(weeklyEntry[field.id] || '').includes(datedText)) {
            weeklyEntry[field.id] = [weeklyEntry[field.id], datedText].filter(Boolean).join('\n\n');
          }
        });
        value[weekStorageKey] = weeklyEntry;
      });
      value.__meta = { ...(value.__meta || {}), weeklyReviewMigrated: true };
    }
    if (!value.__longTerm?.strategy) {
      const previousStrategy = Object.entries(value)
        .filter(([key, entry]) => key !== '__longTerm' && String(entry?.strategy || '').trim())
        .sort(([left], [right]) => right.localeCompare(left))[0]?.[1]?.strategy;
      if (previousStrategy) value.__longTerm = { ...(value.__longTerm || {}), strategy: previousStrategy };
    }
    if (value.__longTerm?.strategy && !value.__longTerm?.strategyHtml) {
      value.__longTerm.strategyHtml = escapeReviewHtml(value.__longTerm.strategy);
    }
    return value;
  } catch {
    return {};
  }
}

function clampReviewStrategyWidth(value) {
  const viewportLimit = typeof window === 'undefined' ? 680 : Math.max(320, Math.min(680, window.innerWidth * 0.55));
  return Math.max(280, Math.min(viewportLimit, Number(value) || 360));
}

function readReviewStrategyWidth() {
  if (typeof window === 'undefined') return 360;
  return clampReviewStrategyWidth(window.localStorage.getItem(REVIEW_STRATEGY_WIDTH_STORAGE_KEY));
}

function clampReviewProblemsWidth(value) {
  const viewportLimit = typeof window === 'undefined' ? 560 : Math.max(280, Math.min(560, window.innerWidth * 0.42));
  return Math.max(240, Math.min(viewportLimit, Number(value) || 320));
}

function readReviewProblemsWidth() {
  if (typeof window === 'undefined') return 320;
  return clampReviewProblemsWidth(window.localStorage.getItem(REVIEW_PROBLEMS_WIDTH_STORAGE_KEY));
}

const REVIEW_TEXT_COLORS = [
  { value: '#d9dee6', label: '默认' },
  { value: '#f1c75b', label: '黄色' },
  { value: '#ef767a', label: '红色' },
  { value: '#69c58f', label: '绿色' },
  { value: '#6fa8dc', label: '蓝色' },
  { value: '#b18bd1', label: '紫色' },
  { value: '#f09a62', label: '橙色' },
];

function ReviewRichTextEditor({ value, onChange, ariaLabel, placeholder, compact = false }) {
  const editorRef = useRef(null);
  const selectedRangeRef = useRef(null);
  const [colorMenu, setColorMenu] = useState(null);

  useLayoutEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== value) editorRef.current.innerHTML = value || '';
  }, [value]);

  useEffect(() => {
    if (!colorMenu) return undefined;
    const closeMenu = () => setColorMenu(null);
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') closeMenu();
    };
    window.addEventListener('pointerdown', closeMenu);
    window.addEventListener('keydown', closeOnEscape);
    window.addEventListener('scroll', closeMenu, true);
    return () => {
      window.removeEventListener('pointerdown', closeMenu);
      window.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('scroll', closeMenu, true);
    };
  }, [colorMenu]);

  const openColorMenu = (event) => {
    event.preventDefault();
    const selection = window.getSelection();
    if (selection?.rangeCount) {
      const range = selection.getRangeAt(0);
      if (editorRef.current?.contains(range.commonAncestorContainer)) {
        selectedRangeRef.current = range.cloneRange();
      }
    }
    setColorMenu({
      x: Math.min(event.clientX, window.innerWidth - 184),
      y: Math.min(event.clientY, window.innerHeight - 58),
    });
  };

  const applyTextColor = (event, color) => {
    event.preventDefault();
    event.stopPropagation();
    if (!editorRef.current) return;
    editorRef.current.focus();
    if (selectedRangeRef.current) {
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(selectedRangeRef.current);
    }
    document.execCommand('styleWithCSS', false, true);
    document.execCommand('foreColor', false, color);
    onChange(editorRef.current.innerHTML);
    setColorMenu(null);
  };

  const insertLineBreak = (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    editorRef.current?.focus();
    document.execCommand('insertLineBreak', false);
    if (editorRef.current) onChange(editorRef.current.innerHTML);
  };

  return (
    <div className="reviewRichEditor">
      <div
        ref={editorRef}
        className="reviewRichEditorContent"
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        data-placeholder={placeholder}
        data-compact={compact ? 'true' : 'false'}
        suppressContentEditableWarning
        onInput={(event) => onChange(event.currentTarget.innerHTML)}
        onKeyDown={insertLineBreak}
        onContextMenu={openColorMenu}
      />
      {colorMenu ? (
        <div
          className="reviewTextColorMenu"
          style={{ left: colorMenu.x, top: colorMenu.y }}
          role="menu"
          aria-label={`${ariaLabel}字体颜色`}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <span>字体颜色</span>
          {REVIEW_TEXT_COLORS.map((color) => (
            <button
              type="button"
              key={color.value}
              title={color.label}
              aria-label={`设为${color.label}`}
              style={{ '--review-text-color': color.value }}
              onMouseDown={(event) => applyTextColor(event, color.value)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ReviewPage({ graph }) {
  const [selectedWeek, setSelectedWeek] = useState(reviewWeekKey);
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [entries, setEntries] = useState(readReviewEntries);
  const [strategyWidth, setStrategyWidth] = useState(readReviewStrategyWidth);
  const [problemsWidth, setProblemsWidth] = useState(readReviewProblemsWidth);
  const reviewWorkspaceRef = useRef(null);
  const reviewProblemsRef = useRef(null);
  const entryKey = `week:${selectedWeek}`;
  const entry = entries[entryKey] || {};
  const longTermStrategy = entries.__longTerm?.strategyHtml || '';
  const longTermProblems = entries.__longTerm?.problemsHtml
    || escapeReviewHtml(entries.__longTerm?.problems || '');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api('/api/notes?limit=500&view=summary', { cache: 'no-store' })
      .then((data) => {
        if (!cancelled) {
          setNotes(data.notes || []);
          setLoadError('');
        }
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    window.localStorage.setItem(REVIEW_STORAGE_KEY, JSON.stringify(entries));
  }, [entries]);

  const weekNotes = useMemo(() => notes
    .filter((note) => reviewWeekKey(parseNoteDateTime(note?.received_at) || new Date(`${noteDateKey(note)}T12:00:00+08:00`)) === selectedWeek)
    .sort((left, right) => noteReceivedTime(right) - noteReceivedTime(left)), [notes, selectedWeek]);
  const priorityNotes = weekNotes.filter((note) => ['p0', 'p1', 'p2'].includes(notePriorityLevel(note)));
  const tagCounts = useMemo(() => {
    const counts = new Map();
    weekNotes.forEach((note) => (note?.ai_output?.tags || []).forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1)));
    return [...counts.entries()].sort((left, right) => right[1] - left[1]).slice(0, 6);
  }, [weekNotes]);
  const watchedCompanies = useMemo(() => (graph?.nodes || [])
    .filter((node) => node.type === 'company' && (isHoldingCompany(node) || isFocusWatchCompany(node)))
    .sort((left, right) => Number(isHoldingCompany(right)) - Number(isHoldingCompany(left))), [graph]);

  const updateEntry = (patch) => {
    setEntries((current) => ({
      ...current,
      [entryKey]: { ...(current[entryKey] || {}), ...patch, updatedAt: new Date().toISOString() },
    }));
  };
  const updateLongTermStrategy = (strategyHtml) => {
    setEntries((current) => ({
      ...current,
      __longTerm: { ...(current.__longTerm || {}), strategyHtml, updatedAt: new Date().toISOString() },
    }));
  };
  const updateLongTermProblems = (problemsHtml) => {
    setEntries((current) => ({
      ...current,
      __longTerm: { ...(current.__longTerm || {}), problemsHtml, updatedAt: new Date().toISOString() },
    }));
  };
  const completedSections = REVIEW_FIELDS.filter((field) => String(
    entry[`${field.id}Html`] || entry[field.id] || '',
  ).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()).length;
  const startReviewStrategyResize = useCallback((event) => {
    if (!reviewWorkspaceRef.current) return;
    event.preventDefault();
    const workspaceRight = reviewWorkspaceRef.current.getBoundingClientRect().right;
    let currentWidth = strategyWidth;
    const move = (moveEvent) => {
      currentWidth = clampReviewStrategyWidth(workspaceRight - moveEvent.clientX);
      setStrategyWidth(currentWidth);
    };
    const stop = () => {
      window.localStorage.setItem(REVIEW_STRATEGY_WIDTH_STORAGE_KEY, String(currentWidth));
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  }, [strategyWidth]);
  const startReviewProblemsResize = useCallback((event) => {
    if (!reviewProblemsRef.current) return;
    event.preventDefault();
    const problemsRight = reviewProblemsRef.current.getBoundingClientRect().right;
    let currentWidth = problemsWidth;
    const move = (moveEvent) => {
      currentWidth = clampReviewProblemsWidth(problemsRight - moveEvent.clientX);
      setProblemsWidth(currentWidth);
    };
    const stop = () => {
      window.localStorage.setItem(REVIEW_PROBLEMS_WIDTH_STORAGE_KEY, String(currentWidth));
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  }, [problemsWidth]);

  return (
    <section
      className="reviewPage"
      ref={reviewWorkspaceRef}
      style={{
        '--review-strategy-width': `${strategyWidth}px`,
        '--review-problems-width': `${problemsWidth}px`,
      }}
    >
      <div className="reviewMainPane">
        <div className="reviewToolbar">
        <div>
          <b>{selectedWeek === reviewWeekKey() ? '本周复盘' : `${selectedWeek} 复盘`}</b>
          <small>{reviewWeekRange(selectedWeek)}</small>
          <span>记录会自动保存在当前浏览器</span>
        </div>
        <div className="reviewDateControls">
          <button
            type="button"
            className="reviewWeekArrow"
            onClick={() => setSelectedWeek((current) => shiftReviewWeek(current, -1))}
            aria-label="上一周"
            title="上一周"
          >
            ‹
          </button>
          <button type="button" onClick={() => setSelectedWeek(reviewWeekKey())}>本周</button>
          <input type="week" value={selectedWeek} onChange={(event) => setSelectedWeek(event.target.value || reviewWeekKey())} aria-label="选择复盘周" />
          <button
            type="button"
            className="reviewWeekArrow"
            onClick={() => setSelectedWeek((current) => shiftReviewWeek(current, 1))}
            aria-label="下一周"
            title="下一周"
          >
            ›
          </button>
        </div>
        </div>

        <div className="reviewStats" aria-label="复盘概览">
        <article><span>本周笔记</span><b>{weekNotes.length}</b><small>{loading ? '载入中' : '条输入'}</small></article>
        <article><span>重点事项</span><b>{priorityNotes.length}</b><small>P0–P2</small></article>
        <article><span>复盘周期</span><b>7</b><small>自然日</small></article>
        <article><span>关注公司</span><b>{watchedCompanies.length}</b><small>持有 / 重点关注</small></article>
        <article><span>完成度</span><b>{completedSections}/{REVIEW_FIELDS.length}</b><small>复盘模块</small></article>
        </div>

        {loadError ? <div className="operationError" role="alert">{loadError}</div> : null}
        <div className="reviewDailyPane">
          <div className="reviewEditorGrid">
          {REVIEW_FIELDS.map((field) => (
            <section className={`reviewEditorCard reviewEditorCard-${field.id}`} key={field.id}>
              <span>{field.label}</span>
              <ReviewRichTextEditor
                value={entry[`${field.id}Html`] || escapeReviewHtml(entry[field.id] || '')}
                ariaLabel={field.label}
                placeholder={field.placeholder}
                compact
                onChange={(html) => updateEntry({ [`${field.id}Html`]: html })}
              />
            </section>
          ))}
          </div>

          <aside className="reviewContextRail">
          <section>
            <header><b>本周重点</b><span>{priorityNotes.length}</span></header>
            <div className="reviewContextList">
              {priorityNotes.length ? priorityNotes.slice(0, 8).map((note) => (
                <article key={note.id}>
                  <i className={`importanceBadge importance-${notePriorityLevel(note)}`}>{notePriorityLevel(note).toUpperCase()}</i>
                  <div><b>{noteTitle(note)}</b><small>{formatNoteRecordTime(note, { date: false, seconds: false })}</small></div>
                </article>
              )) : <p>{loading ? '正在载入…' : '本周暂无 P0–P2 笔记'}</p>}
            </div>
          </section>

          <section>
            <header><b>本周高频标签</b><span>{tagCounts.length}</span></header>
            <div className="reviewTagCloud">
              {tagCounts.length ? tagCounts.map(([tag, count]) => <span key={tag}>{tag}<b>{count}</b></span>) : <p>暂无标签数据</p>}
            </div>
          </section>

          <section>
            <header><b>关注清单</b><span>{watchedCompanies.length}</span></header>
            <div className="reviewWatchList">
              {watchedCompanies.slice(0, 10).map((company) => (
                <div key={company.id}><b>{itemLabel(company)}</b><small>{isHoldingCompany(company) ? '持有' : '重点关注'}</small></div>
              ))}
              {!watchedCompanies.length ? <p>暂无持有或重点关注公司</p> : null}
            </div>
          </section>
          </aside>
        </div>
      </div>

      <button
        type="button"
        className="reviewProblemsResizeHandle"
        aria-label="调整宏观要点卡片宽度"
        title="拖拽调整宏观要点宽度"
        onPointerDown={startReviewProblemsResize}
      />

      <section ref={reviewProblemsRef} className="reviewEditorCard reviewEditorCardProblems reviewProblemsGlobal">
        <span>宏观要点 <small>全局沉淀</small></span>
        <ReviewRichTextEditor
          value={longTermProblems}
          ariaLabel="宏观要点"
          placeholder="持续记录宏观环境、政策、流动性、经济周期与市场风险等长期要点…"
          onChange={updateLongTermProblems}
        />
      </section>

      <button
        type="button"
        className="reviewStrategyResizeHandle"
        aria-label="调整交易策略卡片宽度"
        title="拖拽调整交易策略宽度"
        onPointerDown={startReviewStrategyResize}
      />

      <section className="reviewEditorCard reviewEditorCardStrategy">
        <span>交易策略 <small>长期沉淀</small></span>
        <ReviewRichTextEditor
          value={longTermStrategy}
          ariaLabel="交易策略"
          placeholder="沉淀长期有效的交易方向、入场条件、仓位安排、止盈止损与失效条件…"
          onChange={updateLongTermStrategy}
        />
      </section>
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
  const [timelineSearchTarget, setTimelineSearchTarget] = useState(null);
  const [stockSearchOpen, setStockSearchOpen] = useState(false);
  const [stockSearchQuery, setStockSearchQuery] = useState('');
  const [noteLabelMatchState, setNoteLabelMatchState] = useState(null);
  const [noteSearchOpen, setNoteSearchOpen] = useState(false);
  const [noteSearchQuery, setNoteSearchQuery] = useState('');
  const [noteSearchResults, setNoteSearchResults] = useState([]);
  const [noteSearchLoading, setNoteSearchLoading] = useState(false);
  const [noteSearchTarget, setNoteSearchTarget] = useState(null);
  const [searchFocusedIds, setSearchFocusedIds] = useState([]);
  const [collapsedHotRailIds, setCollapsedHotRailIds] = useState(readHotRailCollapseState);
  const [hotRankSortMode, setHotRankSortMode] = useState('default');
  const [activeNav, setActiveNav] = useState(viewFromLocation);
  const [marketRefreshKey, setMarketRefreshKey] = useState(0);
  const [industryRefreshKey, setIndustryRefreshKey] = useState(0);
  const [timelineRefreshKey, setTimelineRefreshKey] = useState(0);
  const [reviewRefreshKey, setReviewRefreshKey] = useState(0);
  const stockSearchInputRef = useRef(null);
  const noteSearchInputRef = useRef(null);

  const load = () => api('/api/graph', { cache: 'no-store' })
    .then((nextGraph) => {
      setError('');
      setGraph(nextGraph);
      return nextGraph;
    })
    .catch((err) => {
      setError(err.message);
      return null;
    });

  useEffect(() => {
    if (activeNav !== 'home' && !graph) load();
  }, [activeNav]);

  useEffect(() => {
    const currentScript = document.querySelector('script[src*="/assets/index-app.js"]')?.getAttribute('src') || '';
    const currentStylesheet = document.querySelector('link[href*="/assets/index-app.css"]')?.getAttribute('href') || '';
    if (!currentScript && !currentStylesheet) return undefined;
    let checking = false;
    const checkForFrontendUpdate = async () => {
      if (checking || document.visibilityState !== 'visible') return;
      checking = true;
      try {
        const response = await fetch(`/?frontend-version-check=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) return;
        const html = await response.text();
        const nextDocument = new DOMParser().parseFromString(html, 'text/html');
        const nextScript = nextDocument.querySelector('script[src*="/assets/index-app.js"]')?.getAttribute('src') || '';
        const nextStylesheet = nextDocument.querySelector('link[href*="/assets/index-app.css"]')?.getAttribute('href') || '';
        if ((nextScript && nextScript !== currentScript) || (nextStylesheet && nextStylesheet !== currentStylesheet)) {
          window.location.reload();
        }
      } catch {
        // Keep the current page available while the local service is restarting.
      } finally {
        checking = false;
      }
    };
    const intervalId = window.setInterval(checkForFrontendUpdate, 15000);
    window.addEventListener('focus', checkForFrontendUpdate);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', checkForFrontendUpdate);
    };
  }, []);

  useEffect(() => {
    const syncViewFromLocation = () => setActiveNav(viewFromLocation());
    if (!window.location.hash) updateViewLocation('home', true);
    window.addEventListener('hashchange', syncViewFromLocation);
    return () => window.removeEventListener('hashchange', syncViewFromLocation);
  }, []);

  const selectNavigation = (viewId) => {
    setActiveNav(viewId);
    updateViewLocation(viewId);
  };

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
  const laneLabelsByChain = lanePrefs.laneLabelsByChain || {};
  const customLanesByChain = useMemo(() => Object.fromEntries(Object.entries(lanePrefs.customLanesByChain || {}).map(([chainId, chainLanes]) => [
    chainId,
    (Array.isArray(chainLanes) ? chainLanes : []).map((lane, index) => ({
      id: lane.id,
      label: laneLabelsByChain[chainId]?.[lane.id] || lanePrefs.labels[lane.id] || lane.label,
      tone: lane.tone || CUSTOM_LANE_TONES[index % CUSTOM_LANE_TONES.length],
      custom: true,
    })),
  ])), [lanePrefs.customLanesByChain, lanePrefs.labels, laneLabelsByChain]);
  const configuredLanes = useMemo(() => [
    ...lanes,
    ...Object.values(customLanesByChain).flat(),
  ], [lanes, customLanesByChain]);
  const hiddenLaneIdsByChain = lanePrefs.hiddenLaneIdsByChain || {};
  const chainColors = lanePrefs.chainColors || {};
  const themes = useMemo(() => (graph ? buildIndustryMap(graph, configuredLanes) : []), [graph, configuredLanes]);
  const cycleSearchOptions = useMemo(() => industryCycleSearchOptions(themes), [themes]);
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
      api(`/api/notes?q=${encodeURIComponent(query)}&limit=80&view=summary`, { cache: 'no-store' })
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
    if (activeNav === 'market') {
      setMarketRefreshKey((value) => value + 1);
      return;
    }
    if (activeNav === 'timeline') {
      setTimelineRefreshKey((value) => value + 1);
      return;
    }
    if (activeNav === 'review') {
      setReviewRefreshKey((value) => value + 1);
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
  const focusIndustryResult = (result, { exclusive = false } = {}) => {
    if (!result?.item?.id) return;
    setSelectedId(result.item.id);
    setSearchFocusedIds(result.nodeIds || [result.item.id]);
    setExpansionTarget({ keys: result.expansionKeys || [], exclusive, nonce: Date.now() });
  };
  const selectStockSearchResult = (result) => {
    if (activeNav === 'timeline') {
      setTimelineSearchTarget({ result, nonce: Date.now() });
      setStockSearchOpen(false);
      return;
    }
    focusIndustryResult(result);
    setNoteLabelMatchState((current) => {
      if (!current?.results?.length) return current;
      const index = current.results.findIndex((item) => item.item.id === result.item.id);
      return index >= 0 ? { ...current, index } : current;
    });
    setStockSearchOpen(false);
  };
  const selectNoteSearchResult = (note) => {
    if (!note?.id) return;
    setNoteSearchTarget({ note, query: noteSearchQuery.trim(), nonce: Date.now() });
    setNoteSearchOpen(false);
  };
  const openIndustryFromNoteLabel = (label) => {
    const results = industryResultsForNoteLabel(themes, label, configuredLanes);
    const result = results[0];
    if (!result?.item?.id) return false;
    setStockSearchQuery(label);
    setStockSearchOpen(true);
    setNoteLabelMatchState({ label, results, index: 0 });
    focusIndustryResult(result, { exclusive: true });
    setActiveNav('industry');
    updateViewLocation('industry');
    return true;
  };
  const showNextNoteLabelMatch = () => {
    if (!noteLabelMatchState?.results?.length) return;
    const nextIndex = (noteLabelMatchState.index + 1) % noteLabelMatchState.results.length;
    const result = noteLabelMatchState.results[nextIndex];
    setNoteLabelMatchState((current) => ({ ...current, index: nextIndex }));
    focusIndustryResult(result, { exclusive: true });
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
    persistSharedUiPreference(LANE_PREFS_KEY, JSON.stringify(lanePrefs));
  }, [lanePrefs]);

  useEffect(() => {
    window.localStorage.setItem(HOT_RAIL_COLLAPSE_STORAGE_KEY, JSON.stringify(collapsedHotRailIds));
  }, [collapsedHotRailIds]);

  const renameLane = (chain, lane, nextLabel = null) => {
    const currentLabel = lane.label;
    const label = nextLabel === null ? window.prompt('重命名列名', currentLabel)?.trim() : String(nextLabel).trim();
    if (!label || label === currentLabel) return;
    setLanePrefs((current) => ({
      ...current,
      laneLabelsByChain: {
        ...(current.laneLabelsByChain || {}),
        [chain.id]: {
          ...(current.laneLabelsByChain?.[chain.id] || {}),
          [lane.id]: label,
        },
      },
      customLanesByChain: lane.custom ? {
        ...(current.customLanesByChain || {}),
        [chain.id]: (current.customLanesByChain?.[chain.id] || []).map((item) => (
          item.id === lane.id ? { ...item, label } : item
        )),
      } : current.customLanesByChain,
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
    if (isDirectCompanyGroup(item)) {
      const parentId = realNodeId(item);
      const laneId = item.metadata?.lane || 'midstream';
      const parentNode = (graph?.nodes || []).find((node) => node.id === parentId);
      if (!parentNode) return;
      const directGroupLabels = {
        ...(parentNode.metadata?.direct_group_labels || {}),
        [laneId]: label,
      };
      setGraph((current) => ({
        ...current,
        nodes: (current?.nodes || []).map((node) => (
          node.id === parentId
            ? { ...node, metadata: { ...(node.metadata || {}), direct_group_labels: directGroupLabels } }
            : node
        )),
      }));
      try {
        const response = await fetch(`/api/nodes/${encodeURIComponent(parentId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ metadata: { direct_group_labels: directGroupLabels } }),
        });
        if (!response.ok) throw new Error(await response.text());
      } catch (err) {
        setGraph(previousGraph);
        setError(err.message);
      }
      return;
    }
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

  if (activeNav === 'home') return <LandingPage />;

  if (!graph) {
    if (error) {
      return (
        <main className="appShell">
          <div className="errorBox" role="alert">
            <p>{error}</p>
            <button type="button" onClick={load}>重试</button>
          </div>
        </main>
      );
    }
    return <main className="appShell"><div className="loading">加载产业链...</div></main>;
  }

  return (
    <main className="appShell appShellWithNav">
      <AppNavRail activeId={activeNav} onSelect={selectNavigation} />
      <section className="appView">
        <header className="topbar">
          <div>
            <p>{activeViewMeta.kicker}</p>
            <h1>{activeViewMeta.title}</h1>
          </div>
          <div className="topbarActions">
            {activeNav === 'industry' ? <button className="topbarIconButton" aria-label="添加大板块" title="添加大板块" onClick={() => openAddDialog({ kind: 'theme' })}>＋</button> : null}
            {activeNav === 'industry' || activeNav === 'timeline' ? (
              <div className="topbarSearchGroup">
                <InlineStockSearch
                  open={stockSearchOpen}
                  query={stockSearchQuery}
                  results={activeNav === 'industry' && noteLabelMatchState?.results?.length ? noteLabelMatchState.results : stockResults}
                  onQueryChange={(query) => {
                    setStockSearchQuery(query);
                    setNoteLabelMatchState(null);
                  }}
                  onSelect={selectStockSearchResult}
                  onOpen={() => setStockSearchOpen(true)}
                  onClose={() => setStockSearchOpen(false)}
                  onClearFocus={() => setSearchFocusedIds([])}
                  inputRef={stockSearchInputRef}
                />
                {activeNav === 'industry' && noteLabelMatchState?.results?.length > 1 ? (
                  <button
                    type="button"
                    className="stockSearchNextButton"
                    onClick={showNextNoteLabelMatch}
                    title="按匹配优先级跳转到下一项"
                  >
                    下一项 {noteLabelMatchState.index + 1}/{noteLabelMatchState.results.length}
                  </button>
                ) : null}
              </div>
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
        {error ? (
          <div className="operationError" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} aria-label="关闭错误提示">×</button>
          </div>
        ) : null}
        {activeNav === 'market' ? (
          <KlinePage refreshKey={marketRefreshKey} />
        ) : activeNav === 'timeline' ? (
          <TimelinePage
            key={timelineRefreshKey}
            themes={themes}
            lanes={configuredLanes}
            expansionTarget={timelineExpansionTarget}
            searchTarget={timelineSearchTarget}
            onExpansionStateChange={setTimelineAllExpanded}
          />
        ) : activeNav === 'notes' ? (
          <NotesPage
            graph={graph}
            searchTarget={noteSearchTarget}
            onOpenIndustryLabel={openIndustryFromNoteLabel}
            industryCycleOptions={cycleSearchOptions}
          />
        ) : activeNav === 'review' ? (
          <ReviewPage key={reviewRefreshKey} graph={graph} />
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
                laneLabelsByChain={laneLabelsByChain}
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

void synchronizeSharedUiPreferences()
  .catch(() => {})
  .finally(() => createRoot(document.getElementById('root')).render(<App />));
