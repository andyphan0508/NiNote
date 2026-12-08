import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import { api } from '../lib/ipc';
import { navigate, useAppState, type Route } from '../lib/store';
import type { DocGraph, DocId } from '../lib/types';
import { Empty, Icon, PageHeader } from '../ui';
import { errText, t, tk } from '../lib/i18n';

const COLORS = ['#1d7afc', '#22a06b', '#e2b203', '#8270db', '#e56910', '#2898bd', '#cd519d', '#c9372c'];
const NO_FOLDER = tk('Ngoài dự án');
const top = (path: string) => (path.includes('/') ? path.split('/')[0] : NO_FOLDER);

/**
 * Fruchterman–Reingold force layout, run to completion (no animation loop). Deterministic: golden-angle
 * spiral start. ponytail: O(n²) per iteration with fewer iterations for big vaults; Barnes–Hut if notes ≫ 1000.
 */
export function layout(ids: DocId[], edges: [DocId, DocId][]): Map<DocId, { x: number; y: number }> {
  const n = ids.length;
  const idx = new Map(ids.map((id, i) => [id, i]));
  const x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const r = 12 * Math.sqrt(i + 0.5), a = i * 2.39996;
    x[i] = r * Math.cos(a);
    y[i] = r * Math.sin(a);
  }
  const E = edges.flatMap(([a, b]) => (idx.has(a) && idx.has(b) ? [[idx.get(a)!, idx.get(b)!]] : []));
  const k = 60, reach = (6 * k) ** 2, iters = n > 800 ? 60 : n > 300 ? 150 : 300;
  const dx = new Float64Array(n), dy = new Float64Array(n);
  for (let it = 0; it < iters; it++) {
    dx.fill(0);
    dy.fill(0);
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const ux = x[i] - x[j], uy = y[i] - y[j], d2 = ux * ux + uy * uy + 0.01;
        if (d2 > reach) continue; // bounded repulsion: unlinked notes settle at the cluster's edge instead of drifting off
        const f = (k * k) / d2;
        dx[i] += ux * f; dy[i] += uy * f; dx[j] -= ux * f; dy[j] -= uy * f;
      }
    for (const [a, b] of E) {
      const ux = x[a] - x[b], uy = y[a] - y[b], f = Math.sqrt(ux * ux + uy * uy) / k;
      dx[a] -= ux * f; dy[a] -= uy * f; dx[b] += ux * f; dy[b] += uy * f;
    }
    const t = 12 * (1 - it / iters) + 0.5;
    for (let i = 0; i < n; i++) {
      dx[i] -= x[i] * 0.06; // gravity keeps unlinked notes near the centre
      dy[i] -= y[i] * 0.06;
      const d = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]) || 1;
      x[i] += (dx[i] / d) * Math.min(d, t);
      y[i] += (dy[i] / d) * Math.min(d, t);
    }
  }
  return new Map(ids.map((id, i) => [id, { x: x[i], y: y[i] }]));
}

export default function GraphView(_props: { route: Extract<Route, { name: 'graph' }> }) {
  const docsVersion = useAppState((s) => s.docsVersion);
  const [graph, setGraph] = useState<DocGraph | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [orphans, setOrphans] = useState(true);
  const [hover, setHover] = useState<DocId | null>(null);
  const [view, setView] = useState({ tx: 0, ty: 0, s: 1 });
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 500 });
  useEffect(() => {
    const el = svg.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 800, h: el.clientHeight || 500 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [graph]);
  const drag = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    api.docGraph().then(setGraph, (e) => setError(errText(e)));
  }, [docsVersion]);

  const data = useMemo(() => {
    if (!graph) return null;
    const degree = new Map<DocId, number>();
    for (const [a, b] of graph.edges) for (const id of [a, b]) degree.set(id, (degree.get(id) ?? 0) + 1);
    const nodes = graph.nodes.filter((n) => orphans || degree.has(n.id));
    const pos = layout(nodes.map((n) => n.id), graph.edges);
    const folders = [...new Set(nodes.map((n) => top(n.path)))].sort((a, b) => (a === NO_FOLDER ? 1 : b === NO_FOLDER ? -1 : a.localeCompare(b)));
    const color = new Map(folders.map((f, i) => [f, f === NO_FOLDER ? '#8590a2' : COLORS[i % COLORS.length]]));
    const xs = [...pos.values()].map((p) => p.x), ys = [...pos.values()].map((p) => p.y);
    const pad = 60;
    const box = xs.length
      ? [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) - Math.min(...xs) + 2 * pad, Math.max(...ys) - Math.min(...ys) + 2 * pad]
      : [0, 0, 100, 100];
    const edges = graph.edges.filter(([a, b]) => pos.has(a) && pos.has(b));
    return { nodes, pos, degree, color, folders, box, edges };
  }, [graph, orphans]);

  const near = useMemo(() => {
    if (hover == null || !graph) return null;
    const s = new Set([hover]);
    for (const [a, b] of graph.edges) if (a === hover) s.add(b); else if (b === hover) s.add(a);
    return s;
  }, [hover, graph]);

  // screen px → viewBox units
  const unit = () => (data ? Math.max(data.box[2] / size.w, data.box[3] / size.h) : 1);
  const onWheel = (e: WheelEvent) => {
    const f = Math.exp(-e.deltaY * 0.0015);
    setView((v) => ({ ...v, s: Math.min(6, Math.max(0.3, v.s * f)) }));
  };
  const onDown = (e: PointerEvent) => {
    if ((e.target as Element).closest('.graph-node')) return;
    drag.current = { x: e.clientX, y: e.clientY };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!drag.current) return;
    const u = unit(), ddx = (e.clientX - drag.current.x) * u, ddy = (e.clientY - drag.current.y) * u;
    drag.current = { x: e.clientX, y: e.clientY };
    setView((v) => ({ ...v, tx: v.tx + ddx, ty: v.ty + ddy }));
  };
  const onUp = () => void (drag.current = null);

  const header = (
    <PageHeader
      title={t('Đồ thị ghi chú')}
      crumbs={t('Liên kết giữa các ghi chú')}
      actions={
        <>
          <label className="graph-toggle"><input type="checkbox" checked={orphans} onChange={(e) => setOrphans(e.target.checked)} />{t('Hiện ghi chú chưa liên kết')}</label>
          <button className="btn-subtle" onClick={() => setView({ tx: 0, ty: 0, s: 1 })}>{t('Vừa khung')}</button>
        </>
      }
    />
  );
  if (error) return <section className="page">{header}<p role="alert" className="error">{error}</p></section>;
  if (!data) return <section className="page">{header}</section>;

  const { nodes, pos, degree, color, folders, box, edges } = data;
  const [cx, cy] = [box[0] + box[2] / 2, box[1] + box[3] / 2];
  const px = unit() / view.s; // one screen pixel in graph units: nodes + labels keep their on-screen size
  const showLabel = (id: DocId) => nodes.length <= 80 || view.s > 1.6 || (degree.get(id) ?? 0) >= 3 || (near?.has(id) ?? false);

  return (
    <section className="page graph-page" aria-label={t('Đồ thị ghi chú')}>
      {header}
      {graph!.edges.length === 0 && graph!.nodes.length > 0 && (
        <p className="msg"><Icon name="info" />
          {t('Chưa có liên kết giữa các ghi chú. Đồ thị nối hai ghi chú khi một ghi chú chứa liên kết tới file của ghi chú kia, ví dụ bôi đen chữ, bấm liên kết và nhập')} <code>{t('Kế hoạch.md')}</code> {t('(đường dẫn tương đối).')} <code>{t('[[Tên ghi chú]]')}</code> {t('cũng được tính nhưng chỉ gõ được ở chế độ Markdown.')}
        </p>
      )}
      {nodes.length === 0 ? (
        <div className="card"><Empty icon="graph">{graph!.nodes.length ? t('Chưa có ghi chú nào được liên kết.') : t('Chưa có ghi chú.')}</Empty></div>
      ) : (
        <div className="graph-card">
          <svg
            ref={svg} className="graph-svg" viewBox={box.join(' ')} role="group" aria-label={t('{a} ghi chú, {b} liên kết', { a: nodes.length, b: edges.length })}
            onWheel={onWheel} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}
          >
            <g transform={`translate(${view.tx} ${view.ty}) translate(${cx} ${cy}) scale(${view.s}) translate(${-cx} ${-cy})`}>
              <g className="graph-edges">
                {edges.map(([a, b]) => {
                  const p = pos.get(a)!, q = pos.get(b)!;
                  const on = near ? near.has(a) && near.has(b) && (a === hover || b === hover) : null;
                  return <line key={`${a}-${b}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={on ? 'is-on' : on === false ? 'is-dim' : ''} />;
                })}
              </g>
              {nodes.map((n) => {
                const p = pos.get(n.id)!;
                const r = (4 + Math.sqrt(degree.get(n.id) ?? 0) * 2.5) * px;
                const dim = near && !near.has(n.id);
                return (
                  <g
                    key={n.id} className={`graph-node${dim ? ' is-dim' : ''}${hover === n.id ? ' is-hover' : ''}`} transform={`translate(${p.x} ${p.y})`}
                    role="link" tabIndex={0} aria-label={n.title}
                    onClick={() => navigate({ name: 'doc', id: n.id })}
                    onKeyDown={(e) => e.key === 'Enter' && navigate({ name: 'doc', id: n.id })}
                    onPointerEnter={() => setHover(n.id)} onPointerLeave={() => setHover(null)}
                    onFocus={() => setHover(n.id)} onBlur={() => setHover(null)}
                  >
                    <circle r={r} fill={color.get(top(n.path))} />
                    {showLabel(n.id) && <text y={r + 14 * px} textAnchor="middle" style={{ fontSize: 12 * px }}>{n.icon ? `${n.icon} ${n.title}` : n.title}</text>}
                  </g>
                );
              })}
            </g>
          </svg>
          <ul className="graph-legend" aria-label={t('Chú thích màu')}>
            {folders.map((f) => <li key={f}><span className="graph-dot" style={{ background: color.get(f) }} />{f === NO_FOLDER ? t(f) : f}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
