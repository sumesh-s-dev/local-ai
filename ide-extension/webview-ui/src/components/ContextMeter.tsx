import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatTok } from '../lib/time';

export function ContextMeter({ used, max, breakdown, onCompact }) {
  const anchorRef = useRef(null);
  const popRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [popStyle, setPopStyle] = useState(null);
  const pct = max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0;
  const color = pct >= 85 ? '#ef4444' : pct >= 60 ? '#f59e0b' : '#10b981';
  const circ = 2 * Math.PI * 7;
  const offset = circ * (1 - pct / 100);
  const leftTok = Math.max(0, max - used);
  const segs = [
    { key: 'system', label: 'System prompt', color: '#6b7280', v: breakdown?.system || 0 },
    { key: 'tools', label: 'Tool definitions', color: '#a855f7', v: breakdown?.tools || 0 },
    { key: 'conversation', label: 'Conversation', color: '#f97316', v: breakdown?.conversation || 0 },
  ];
  const barTotal = segs.reduce((a, s) => a + s.v, 0) || 1;

  const positionPop = useCallback(() => {
    const anchor = anchorRef.current;
    const pop = popRef.current;
    if (!anchor || !pop) return;
    const gap = 8;
    const pad = 8;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(272, vw - pad * 2);
    let left = rect.right - width;
    left = Math.max(pad, Math.min(left, vw - width - pad));
    const popH = pop.offsetHeight || 240;
    let top = rect.top - popH - gap;
    if (top < pad) {
      top = rect.bottom + gap;
      if (top + popH > vh - pad) {
        top = Math.max(pad, vh - popH - pad);
      }
    }
    setPopStyle({ top, left, width });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPopStyle(null);
      return undefined;
    }
    const id = requestAnimationFrame(() => positionPop());
    const onReflow = () => positionPop();
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [open, used, max, pct, positionPop]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      const t = e.target;
      if (anchorRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const popPanel = (
    <div
      ref={popRef}
      className={`ctx-pop ctx-pop-portal${popStyle ? '' : ' ctx-pop-measure'}`}
      style={
        popStyle
          ? { top: popStyle.top, left: popStyle.left, width: popStyle.width }
          : { top: -10000, left: 0, width: 272 }
      }
      role="dialog"
      aria-label="Context usage"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="ctx-pop-row">
        <span className="ctx-pop-title">Context usage</span>
        <span>{pct}% full</span>
      </div>
      <div className="ctx-pop-row ctx-pop-sub">
        <span>{formatTok(used)} used</span>
        <span>
          {formatTok(max)} max · {formatTok(leftTok)} left
        </span>
      </div>
      <div className="ctx-stack-bar" aria-hidden>
        {segs.map((s) => (
          <span
            key={s.key}
            className="ctx-stack-seg"
            style={{ flexGrow: Math.max(s.v, barTotal > 0 ? 0 : 1), background: s.color, opacity: s.v ? 1 : 0.25 }}
          />
        ))}
      </div>
      {segs.map((s) => (
        <div key={`${s.key}-leg`} className="ctx-legend-row">
          <span className="ctx-swatch" style={{ background: s.color }} />
          <span className="ctx-legend-label">{s.label}</span>
          <span className="ctx-legend-n">{s.v.toLocaleString()}</span>
        </div>
      ))}
      <button
        type="button"
        className="ctx-compact-link"
        onClick={() => {
          onCompact();
          setOpen(false);
        }}
      >
        Compact chat (/compact)
      </button>
    </div>
  );

  return (
    <>
      {open
        ? createPortal(
            <>
              <div className="ctx-pop-backdrop" aria-hidden onMouseDown={() => setOpen(false)} />
              {popPanel}
            </>,
            document.body
          )
        : null}
      <span
        ref={anchorRef}
        className={`ctx-meter${open ? ' ctx-open' : ''}`}
        role="button"
        tabIndex={0}
        aria-label={`Context usage ${pct} percent. Click for details.`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((v) => !v);
          }
        }}
      >
        <span className="ctx-pct">{pct}%</span>
        <svg className="ctx-ring" viewBox="0 0 18 18" aria-hidden>
          <circle className="ctx-ring-bg" cx="9" cy="9" r="7" />
          <circle
            className="ctx-ring-fg"
            cx="9"
            cy="9"
            r="7"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            style={{ stroke: color }}
          />
        </svg>
      </span>
    </>
  );
}
