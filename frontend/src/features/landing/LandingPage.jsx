import React from 'react';
import './landing.css';

const capabilities = ['产业链图谱', 'K 线行情', '研究时间轴', 'AI 笔记', '复盘', '前沿信息'];

function ProductPreview() {
  return (
    <div className="landingPreview" aria-label="AI 投研工作台界面示意">
      <div className="landingPreviewBar">
        <span><i /> CLAYMORE RESEARCH</span>
        <small>LOCAL-FIRST</small>
      </div>
      <div className="landingPreviewBody">
        <aside aria-hidden="true"><b>链</b><span>K</span><span>时</span><span>记</span><span>盘</span></aside>
        <section>
          <header>
            <div><small>INDUSTRY CHAIN MAP</small><strong>AI 算力产业链</strong></div>
            <span>206 条线索</span>
          </header>
          <div className="landingPreviewGrid">
            <article><small>上游材料</small><b>半导体材料</b><p>硅片 · 光刻胶 · 电子特气</p></article>
            <article className="is-focus"><small>中游制造</small><b>先进封装</b><p>P0 · 重点关注</p></article>
            <article><small>下游应用</small><b>AI 服务器</b><p>算力 · 液冷 · 高速互联</p></article>
          </div>
          <div className="landingPreviewSignal"><span>今日研究信号</span><b>封装材料景气度与新增产能需要交叉验证</b><i>关联 7 条笔记</i></div>
        </section>
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <main className="landingPage">
      <header className="landingHeader">
        <a className="landingBrand" href="#/" aria-label="ClayMore AI Research 首页">
          <span>CM</span><div><b>ClayMore</b><small>AI RESEARCH</small></div>
        </a>
        <div className="landingHeaderMeta"><span><i /> 本地运行</span><a href="#/industry">进入工作台 ↗</a></div>
      </header>

      <section className="landingHero">
        <div className="landingHeroCopy">
          <p className="landingEyebrow"><span /> YOUR RESEARCH, COMPOUNDED</p>
          <h1>把碎片信息，<br />变成<span>可验证</span>的<br />投资判断。</h1>
          <p className="landingLead">从微信随手记到产业链图谱，AI 自动整理、关联并持续追踪每一条投资线索，让研究真正形成复利。</p>
          <div className="landingHeroActions">
            <a href="#/industry" className="landingPrimaryButton">进入研究工作台 <span>↗</span></a>
            <p>微信即入口 · 数据本地沉淀 · AI 深度整理</p>
          </div>
        </div>
        <ProductPreview />
      </section>

      <footer className="landingFooter">
        <p><span>一处沉淀</span>，六种研究视角</p>
        <div>{capabilities.map((item, index) => <span key={item}><i>0{index + 1}</i>{item}</span>)}</div>
      </footer>
    </main>
  );
}
