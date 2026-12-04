import React from 'react';

export function FileStrip({ fileChanges, canUndo, onReview, onUndoAll }) {
  const lastPath = fileChanges[fileChanges.length - 1]?.path;
  return (
    <div className="file-changes">
      <details className="file-changes-details" open>
        <summary>
          {fileChanges.length} File{fileChanges.length === 1 ? '' : 's'}
        </summary>
        <div className="fc-list">
          {fileChanges.map((f) => {
            const base = f.path.split(/[/\\]/).pop() || f.path;
            return (
              <button
                key={f.path}
                type="button"
                className="fc-row"
                title={f.path}
                onClick={() => onReview(f.path)}
              >
                <span className="fc-row-name truncate">{base}</span>
                <span className="fc-row-stats">
                  {f.added ? <span className="fc-add">+{f.added}</span> : null}
                  {f.removed ? <span className="fc-del">-{f.removed}</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      </details>
      <div className="fc-actions">
        <button type="button" className="link-btn" disabled={!canUndo} onClick={onUndoAll}>
          Undo All
        </button>
        <button type="button" className="btn-review" disabled={!lastPath} onClick={() => lastPath && onReview(lastPath)}>
          Review
        </button>
      </div>
    </div>
  );
}
