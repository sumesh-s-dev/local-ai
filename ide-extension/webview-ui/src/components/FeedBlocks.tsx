import React from 'react';
import { toolDisplayText } from '../lib/feed';
import { fileBaseName } from '../lib/models';

export function ToolTraceLine({ it }) {
  const text = toolDisplayText(it);
  return (
    <div
      className={`tool-trace-line${it.status === 'error' ? ' is-error' : ''}${it.status === 'cancelled' ? ' is-muted' : ''}`}
      title={text}
    >
      {text}
    </div>
  );
}

export function FileEditCard({ it, onReview }) {
  const base = fileBaseName(it.path);
  const addN = (it.added || []).length;
  const remN = (it.removed || []).length;
  return (
    <div className="file-edit-card">
      <button type="button" className="file-edit-head" onClick={() => onReview(it.path)} title={it.path}>
        <span className="file-edit-name">{base}</span>
        <span className="file-edit-stats">
          {addN ? <span className="fc-add">+{addN}</span> : null}
          {remN ? <span className="fc-del">-{remN}</span> : null}
        </span>
        <span className="file-edit-open">Review</span>
      </button>
      <div className="file-edit-diff">
        {(it.removed || []).map((line, i) => (
          <div key={`r-${i}`} className="file-edit-line file-edit-line-del">
            <span className="file-edit-gutter">-</span>
            <span>{line || ' '}</span>
          </div>
        ))}
        {(it.added || []).map((line, i) => (
          <div key={`a-${i}`} className="file-edit-line file-edit-line-add">
            <span className="file-edit-gutter">+</span>
            <span>{line || ' '}</span>
          </div>
        ))}
        {it.truncated ? <div className="file-edit-more">… diff truncated</div> : null}
      </div>
    </div>
  );
}

export function FileEditGroup({ edits, onReview }) {
  const path = edits[0]?.path;
  const base = fileBaseName(path);
  let addN = 0;
  let remN = 0;
  for (const e of edits) {
    addN += (e.added || []).length;
    remN += (e.removed || []).length;
  }
  return (
    <div className="file-edit-card file-edit-card-group">
      <button type="button" className="file-edit-head" onClick={() => onReview(path)} title={path}>
        <span className="file-edit-name">{base}</span>
        <span className="file-edit-stats">
          {addN ? <span className="fc-add">+{addN}</span> : null}
          {remN ? <span className="fc-del">-{remN}</span> : null}
        </span>
        <span className="file-edit-open">Review</span>
      </button>
      {edits.map((it, gi) => (
        <div key={it._i ?? gi} className={gi > 0 ? 'file-edit-hunk' : undefined}>
          <div className="file-edit-diff">
            {(it.removed || []).map((line, i) => (
              <div key={`r-${gi}-${i}`} className="file-edit-line file-edit-line-del">
                <span className="file-edit-gutter">-</span>
                <span>{line || ' '}</span>
              </div>
            ))}
            {(it.added || []).map((line, i) => (
              <div key={`a-${gi}-${i}`} className="file-edit-line file-edit-line-add">
                <span className="file-edit-gutter">+</span>
                <span>{line || ' '}</span>
              </div>
            ))}
            {it.truncated ? <div className="file-edit-more">… diff truncated</div> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ToolActivityGroup({ tools, defaultOpen }) {
  const last = tools[tools.length - 1];
  const preview = last ? toolDisplayText(last) : '';
  return (
    <details className="tool-activity" open={defaultOpen}>
      <summary className="tool-activity-summary">
        <span className="tool-activity-count">{tools.length} steps</span>
        {preview ? <span className="tool-activity-preview">{preview}</span> : null}
      </summary>
      <div className="tool-activity-list">
        {tools.map((t) => (
          <ToolTraceLine key={t._i} it={t} />
        ))}
      </div>
    </details>
  );
}
