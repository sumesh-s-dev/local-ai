import React from 'react';

export function FileStrip({ fileChanges, canUndo, onReview, onReviewAll, onUndoAll }) {
  const lastPath = fileChanges[fileChanges.length - 1]?.path;
  const multi = fileChanges.length > 1;
  return (
    <div className="file-changes">
      <details className="file-changes-details" open>
        <summary>
          {fileChanges.length} file{fileChanges.length === 1 ? '' : 's'} changed — review
        </summary>
        <p className="file-changes-hint">
          Opens side-by-side diff (before ↔ after) in the editor.
        </p>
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
                <span className="fc-row-review">Review</span>
              </button>
            );
          })}
        </div>
      </details>
      <div className="fc-actions">
        <button type="button" className="link-btn" disabled={!canUndo} onClick={onUndoAll}>
          Undo all
        </button>
        {multi ? (
          <button type="button" className="btn-review" onClick={onReviewAll}>
            Review…
          </button>
        ) : null}
        <button
          type="button"
          className="btn-review btn-review-primary"
          disabled={!lastPath}
          onClick={() => lastPath && onReview(lastPath)}
        >
          {multi ? 'Review latest' : 'Review'}
        </button>
      </div>
    </div>
  );
}