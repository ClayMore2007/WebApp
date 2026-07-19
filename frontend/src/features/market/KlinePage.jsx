import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client.js';

const DEFAULT_INSTRUMENTS = [
  { secid: '1.000001', name: '上证指数', code: '000001', kind: 'index' },
  { secid: '0.399001', name: '深证成指', code: '399001', kind: 'index' },
  { secid: '0.399006', name: '创业板指', code: '399006', kind: 'index' },
  { secid: '1.000300', name: '沪深300', code: '000300', kind: 'index' },
  { secid: '1.000688', name: '科创50', code: '000688', kind: 'index' },
];

const RANGE_OPTIONS = [
  { id: '1m', label: '1月', days: 45 },
  { id: '3m', label: '3月', days: 120 },
  { id: '6m', label: '6月', days: 220 },
  { id: '1y', label: '1年', days: 400 },
  { id: '3y', label: '3年', days: 1120 },
];

const WATCH_KEY = 'ai-research-market-watchlist-v1';
const ACTIVE_KEY = 'ai-research-market-active-v1';
const NOTES_MARKET_KEY = 'ai-research-notes-market-kline-v1';
const COLLAPSED_GROUPS_KEY = 'ai-research-market-collapsed-groups-v1';

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function dateRange(days) {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - days);
  return { start: isoDate(start), end: isoDate(end) };
}

function readStored(key, fallback) {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) || 'null');
    return value || fallback;
  } catch {
    return fallback;
  }
}

function readNotesMarketBoards() {
  const saved = readStored(NOTES_MARKET_KEY, {});
  const boards = Array.isArray(saved?.boards) ? saved.boards : [];
  return boards
    .filter((item) => item?.secid && item?.name)
    .map((item) => ({
      ...item,
      secid: String(item.secid),
      name: String(item.name),
      code: String(item.code || item.secid).split('.').at(-1),
      kind: item.kind === 'index' || item.kind === 'stock' ? item.kind : 'sector',
      fromNotes: true,
    }));
}

function readInitialWatchlist() {
  const saved = readStored(WATCH_KEY, DEFAULT_INSTRUMENTS);
  const current = Array.isArray(saved) ? saved : DEFAULT_INSTRUMENTS;
  return Array.from(new Map([...current, ...readNotesMarketBoards()].map((item) => [item.secid, item])).values());
}

function movingAverage(candles, period) {
  return candles.map((candle, index) => {
    if (index < period - 1) return null;
    const window = candles.slice(index - period + 1, index + 1);
    return window.reduce((sum, item) => sum + item.close, 0) / period;
  });
}

function compactNumber(value) {
  if (!Number.isFinite(value)) return '—';
  if (value >= 1e8) return `${(value / 1e8).toFixed(2)}亿`;
  if (value >= 1e4) return `${(value / 1e4).toFixed(1)}万`;
  return Math.round(value).toLocaleString('zh-CN');
}

function instrumentTypeLabel(kind) {
  if (kind === 'stock') return '个股';
  if (kind === 'index') return '大盘';
  return '板块';
}

function isTrue(value) {
  return value === true || value === 1 || String(value || '').toLowerCase() === 'true';
}

function holdingInstrument(node) {
  if (node?.type !== 'company') return null;
  const metadata = { ...(node.metadata || {}), ...(node.entity?.metadata || {}) };
  if (!isTrue(metadata.holding)) return null;
  const name = String(node.entity?.label || node.label || '').trim();
  const ticker = String(metadata.ticker || metadata.stock_code || '').toUpperCase();
  const code = ticker.match(/\d{6}/)?.[0] || '';
  if (!name) return null;
  if (!code) return { name, kind: 'stock', fromHolding: true };
  const shanghai = /^(SH|6|5|9)/.test(ticker || code) || String(metadata.exchange || '').toUpperCase().includes('SH');
  return {
    id: `holding-${code}`,
    secid: `${shanghai ? '1' : '0'}.${code}`,
    code,
    name,
    kind: 'stock',
    fromHolding: true,
  };
}

function KlineChart({ candles, instrument, displayStart }) {
  const visibleStartIndex = Math.max(0, candles.findIndex((item) => item.date >= displayStart));
  const visibleCandles = candles.slice(visibleStartIndex);
  const width = 1180;
  const height = 570;
  const priceTop = 24;
  const priceBottom = 420;
  const volumeTop = 452;
  const volumeBottom = 548;
  const left = 18;
  const right = 76;
  const chartWidth = width - left - right;
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const values = visibleCandles.flatMap((item) => [item.high, item.low]);
  const low = values.length ? Math.min(...values) : 0;
  const high = values.length ? Math.max(...values) : 1;
  const span = Math.max(high - low, high * 0.02, 0.01);
  const paddedLow = low - span * 0.06;
  const paddedHigh = high + span * 0.06;
  const priceY = (value) => priceBottom - ((value - paddedLow) / (paddedHigh - paddedLow)) * (priceBottom - priceTop);
  const maxVolume = Math.max(...visibleCandles.map((item) => item.volume), 1);
  const xStep = chartWidth / Math.max(visibleCandles.length, 1);
  const candleWidth = Math.max(1.2, Math.min(11, xStep * 0.66));
  const xAt = (index) => left + xStep * (index + 0.5);
  const maSeries = [
    { period: 5, label: 'MA5', color: '#d8a335', values: movingAverage(candles, 5).slice(visibleStartIndex) },
    { period: 10, label: 'MA10', color: '#6f9ee8', values: movingAverage(candles, 10).slice(visibleStartIndex) },
    { period: 20, label: 'MA20', color: '#b07adf', values: movingAverage(candles, 20).slice(visibleStartIndex) },
    { period: 30, label: 'MA30', color: '#4fb9b0', values: movingAverage(candles, 30).slice(visibleStartIndex) },
    { period: 250, label: '年线', color: '#d16fbd', values: movingAverage(candles, 250).slice(visibleStartIndex) },
  ];
  const hovered = hoveredIndex === null ? visibleCandles.at(-1) : visibleCandles[hoveredIndex];
  const previous = hoveredIndex === null ? visibleCandles.at(-2) : visibleCandles[hoveredIndex - 1];
  const change = hovered && previous ? hovered.close - previous.close : 0;
  const changePct = previous?.close ? (change / previous.close) * 100 : 0;
  const gridValues = Array.from({ length: 6 }, (_, index) => paddedLow + ((paddedHigh - paddedLow) * index) / 5).reverse();
  const dateLabels = Array.from(new Set([0, .25, .5, .75, 1].map((ratio) => Math.min(visibleCandles.length - 1, Math.round((visibleCandles.length - 1) * ratio)))));

  return (
    <div className="marketChartWrap">
      <div className="marketChartLegend">
        <b>{hovered?.date || '暂无数据'}</b>
        {hovered ? <>
          <span>开 <em>{hovered.open.toFixed(2)}</em></span>
          <span>高 <em>{hovered.high.toFixed(2)}</em></span>
          <span>低 <em>{hovered.low.toFixed(2)}</em></span>
          <span>收 <em className={change >= 0 ? 'marketUpText' : 'marketDownText'}>{hovered.close.toFixed(2)}</em></span>
          <span>涨跌 <em className={change >= 0 ? 'marketUpText' : 'marketDownText'}>{change >= 0 ? '+' : ''}{changePct.toFixed(2)}%</em></span>
          <span>量 <em>{compactNumber(hovered.volume)}</em></span>
        </> : null}
        {maSeries.map((series) => <span key={series.period} style={{ color: series.color }}>{series.label}</span>)}
      </div>
      {!visibleCandles.length ? <div className="marketChartEmpty">暂无 K 线数据</div> : (
        <svg
          className="marketKlineSvg"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${instrument?.name || ''}日K线图`}
          onMouseLeave={() => setHoveredIndex(null)}
          onMouseMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const logicalX = ((event.clientX - rect.left) / rect.width) * width;
            setHoveredIndex(Math.max(0, Math.min(visibleCandles.length - 1, Math.floor((logicalX - left) / xStep))));
          }}
        >
          {gridValues.map((value) => (
            <g key={value}>
              <line className="marketGridLine" x1={left} x2={width - right} y1={priceY(value)} y2={priceY(value)} />
              <text className="marketAxisText" x={width - right + 10} y={priceY(value) + 4}>{value.toFixed(2)}</text>
            </g>
          ))}
          <line className="marketGridLine" x1={left} x2={width - right} y1={volumeTop} y2={volumeTop} />
          {visibleCandles.map((candle, index) => {
            const x = xAt(index);
            const rising = candle.close >= candle.open;
            const bodyTop = priceY(Math.max(candle.open, candle.close));
            const bodyHeight = Math.max(1.2, Math.abs(priceY(candle.open) - priceY(candle.close)));
            const volumeHeight = (candle.volume / maxVolume) * (volumeBottom - volumeTop);
            return (
              <g key={candle.date} className={rising ? 'marketCandleUp' : 'marketCandleDown'}>
                <line x1={x} x2={x} y1={priceY(candle.high)} y2={priceY(candle.low)} />
                <rect x={x - candleWidth / 2} y={bodyTop} width={candleWidth} height={bodyHeight} />
                <rect className="marketVolumeBar" x={x - candleWidth / 2} y={volumeBottom - volumeHeight} width={candleWidth} height={volumeHeight} />
              </g>
            );
          })}
          {maSeries.map((series) => {
            const points = series.values.map((value, index) => value === null ? null : `${xAt(index)},${priceY(value)}`).filter(Boolean).join(' ');
            return <polyline key={series.period} className="marketMaLine" points={points} style={{ stroke: series.color }} />;
          })}
          {dateLabels.map((index) => <text key={index} className="marketDateText" x={xAt(index)} y={height - 6} textAnchor="middle">{candles[index]?.date.slice(2)}</text>)}
          {hoveredIndex !== null ? <>
            <line className="marketCrosshair" x1={xAt(hoveredIndex)} x2={xAt(hoveredIndex)} y1={priceTop} y2={volumeBottom} />
            <line className="marketCrosshair" x1={left} x2={width - right} y1={priceY(visibleCandles[hoveredIndex].close)} y2={priceY(visibleCandles[hoveredIndex].close)} />
          </> : null}
        </svg>
      )}
    </div>
  );
}

export default function KlinePage({ refreshKey = 0 }) {
  const [active, setActive] = useState(() => readStored(ACTIVE_KEY, DEFAULT_INSTRUMENTS[0]));
  const [watchlist, setWatchlist] = useState(readInitialWatchlist);
  const [rangeId, setRangeId] = useState('6m');
  const [collapsedGroups, setCollapsedGroups] = useState(() => readStored(COLLAPSED_GROUPS_KEY, {}));
  const [candles, setCandles] = useState([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const searchRequestRef = useRef(0);
  const range = RANGE_OPTIONS.find((item) => item.id === rangeId) || RANGE_OPTIONS[2];
  const displayRange = useMemo(() => dateRange(range.days), [range.days]);

  useEffect(() => {
    window.localStorage.setItem(ACTIVE_KEY, JSON.stringify(active));
  }, [active]);
  useEffect(() => {
    window.localStorage.setItem(WATCH_KEY, JSON.stringify(watchlist));
  }, [watchlist]);
  useEffect(() => {
    window.localStorage.setItem(COLLAPSED_GROUPS_KEY, JSON.stringify(collapsedGroups));
  }, [collapsedGroups]);
  useEffect(() => {
    let cancelled = false;
    api('/api/graph', { cache: 'no-store' })
      .then(async (graph) => {
        const candidates = Array.from(new Map((graph?.nodes || [])
          .map(holdingInstrument)
          .filter(Boolean)
          .map((item) => [item.secid || item.name, item])).values());
        const holdings = await Promise.all(candidates.map(async (item) => {
          if (item.secid) return item;
          try {
            const data = await api(`/api/market/instruments?q=${encodeURIComponent(item.name)}&limit=10`, { cache: 'no-store' });
            const match = (data?.instruments || []).find((instrument) => instrument.kind === 'stock');
            return match ? { ...match, name: item.name, fromHolding: true } : null;
          } catch {
            return null;
          }
        }));
        if (cancelled) return;
        setWatchlist((current) => Array.from(new Map([
          ...current,
          ...holdings.filter(Boolean),
        ].map((item) => [item.secid, item])).values()));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setResults([]);
      setSearching(false);
      return undefined;
    }
    const requestId = ++searchRequestRef.current;
    const timer = window.setTimeout(() => {
      setSearching(true);
      api(`/api/market/instruments?q=${encodeURIComponent(text)}&limit=30`, { cache: 'no-store' })
        .then((data) => {
          if (requestId === searchRequestRef.current) setResults(data?.instruments || []);
        })
        .catch(() => {
          if (requestId === searchRequestRef.current) setResults([]);
        })
        .finally(() => {
          if (requestId === searchRequestRef.current) setSearching(false);
        });
    }, 260);
    return () => window.clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    if (!active?.secid) return;
    const nextRange = dateRange(range.days + 420);
    setLoading(true);
    setError('');
    api(`/api/market/kline?secid=${encodeURIComponent(active.secid)}&start=${nextRange.start}&end=${nextRange.end}${refreshKey ? '&refresh=1' : ''}`, { cache: 'no-store' })
      .then((data) => setCandles(data?.candles || []))
      .catch((err) => {
        setCandles([]);
        setError(err.message || '行情暂不可用');
      })
      .finally(() => setLoading(false));
  }, [active?.secid, range.days, refreshKey]);

  const visibleCandles = useMemo(() => candles.filter((item) => item.date >= displayRange.start), [candles, displayRange.start]);
  const latest = visibleCandles.at(-1);
  const previous = visibleCandles.at(-2);
  const delta = latest && previous ? latest.close - previous.close : 0;
  const deltaPct = previous?.close ? delta / previous.close * 100 : 0;
  const periodHigh = visibleCandles.length ? Math.max(...visibleCandles.map((item) => item.high)) : 0;
  const periodLow = visibleCandles.length ? Math.min(...visibleCandles.map((item) => item.low)) : 0;
  const isWatched = watchlist.some((item) => item.secid === active?.secid);
  const categorizedWatchlist = useMemo(() => [
    { kind: 'index', label: '大盘', items: watchlist.filter((item) => item.kind === 'index') },
    { kind: 'sector', label: '板块', items: watchlist.filter((item) => !['index', 'stock'].includes(item.kind)) },
    { kind: 'holding', label: '我的持仓', items: watchlist.filter((item) => item.kind === 'stock' && item.fromHolding) },
    { kind: 'stock', label: '个股', items: watchlist.filter((item) => item.kind === 'stock' && !item.fromHolding) },
  ], [watchlist]);

  const selectInstrument = (item) => {
    setActive(item);
    setQuery('');
    setResults([]);
  };

  return (
    <div className="marketPage">
      <aside className="marketSidebar">
        <div className="marketSearchBox">
          <span>⌕</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索代码、个股、指数或板块" aria-label="搜索行情" />
          {searching ? <i>···</i> : query ? <button type="button" onClick={() => setQuery('')}>×</button> : null}
        </div>
        {query ? (
          <div className="marketSearchResults">
            {results.map((item) => (
              <button type="button" key={item.secid} onClick={() => selectInstrument(item)}>
                <span><b>{item.name}</b><small>{item.code || item.secid}</small></span>
                <em>{instrumentTypeLabel(item.kind)}</em>
              </button>
            ))}
            {!searching && !results.length ? <p>未找到匹配行情</p> : null}
          </div>
        ) : (
          <div className="marketWatchGroups">
            {categorizedWatchlist.map((group) => group.items.length ? (
              <section key={group.kind}>
                <button
                  type="button"
                  className="marketWatchGroupHeader"
                  aria-expanded={!collapsedGroups[group.kind]}
                  onClick={() => setCollapsedGroups((current) => ({ ...current, [group.kind]: !current[group.kind] }))}
                >
                  <i>{collapsedGroups[group.kind] ? '›' : '⌄'}</i>
                  <b>{group.label}</b>
                  <span>{group.items.length}</span>
                </button>
                {!collapsedGroups[group.kind] ? group.items.map((item) => (
                  <button type="button" key={item.secid} className={active?.secid === item.secid ? 'active' : ''} onClick={() => selectInstrument(item)}>
                    <span><b>{item.name}</b><small>{item.code || item.secid.split('.').at(-1)}</small></span>
                    {active?.secid === item.secid && latest ? <em className={delta >= 0 ? 'marketUpText' : 'marketDownText'}>{delta >= 0 ? '+' : ''}{deltaPct.toFixed(2)}%</em> : null}
                  </button>
                )) : null}
              </section>
            ) : null)}
          </div>
        )}
      </aside>
      <section className="marketWorkspace">
        <header className="marketInstrumentHeader">
          <div>
            <div className="marketInstrumentTitle"><h2>{active?.name || '选择行情'}</h2><span>{active?.code || active?.secid?.split('.').at(-1)}</span><i>{instrumentTypeLabel(active?.kind)}</i></div>
            <div className={`marketLatest ${delta >= 0 ? 'marketUpText' : 'marketDownText'}`}>
              <strong>{latest?.close?.toFixed(2) || '—'}</strong>
              <span>{latest ? `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}  ${delta >= 0 ? '+' : ''}${deltaPct.toFixed(2)}%` : '等待行情'}</span>
            </div>
          </div>
          <button
            type="button"
            className={isWatched ? 'marketWatchButton active' : 'marketWatchButton'}
            onClick={() => setWatchlist((current) => isWatched ? current.filter((item) => item.secid !== active.secid) : [...current, active])}
          >{isWatched ? '★ 已自选' : '☆ 加自选'}</button>
        </header>
        <div className="marketToolbar">
          <div><button type="button" className="active">日K</button></div>
          <div className="marketRangeTabs">{RANGE_OPTIONS.map((item) => <button type="button" key={item.id} className={rangeId === item.id ? 'active' : ''} onClick={() => setRangeId(item.id)}>{item.label}</button>)}</div>
          <span>{loading ? '行情加载中…' : error || `共 ${visibleCandles.length} 个交易日`}</span>
        </div>
        <KlineChart candles={candles} instrument={active} displayStart={displayRange.start} />
        <div className="marketStats">
          <div><small>区间最高</small><b>{periodHigh ? periodHigh.toFixed(2) : '—'}</b></div>
          <div><small>区间最低</small><b>{periodLow ? periodLow.toFixed(2) : '—'}</b></div>
          <div><small>最新成交量</small><b>{compactNumber(latest?.volume)}</b></div>
          <div><small>振幅</small><b>{latest?.close ? `${((latest.high - latest.low) / latest.close * 100).toFixed(2)}%` : '—'}</b></div>
          <div><small>数据日期</small><b>{latest?.date || '—'}</b></div>
        </div>
      </section>
    </div>
  );
}
