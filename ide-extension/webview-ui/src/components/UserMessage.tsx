import React, { useEffect, useRef } from 'react';

export function UserMessage({
  text,
  images,
  running,
  canUndo,
  editing,
  editDraft,
  onStartEdit,
  onEditDraft,
  onCancelEdit,
  onCommitEdit,
  onUndo,
}) {
  const editRef = useRef(null);
  useEffect(() => {
    if (editing) editRef.current?.focus();
  }, [editing]);

  return (
    <div className={`user-bubble-wrap${editing ? ' is-editing' : ''}${canUndo ? ' show-undo' : ''}`}>
      <div className="user-bubble">
        {editing ? (
          <>
            <textarea
              ref={editRef}
              className="user-bubble-edit"
              rows={3}
              value={editDraft}
              onChange={(e) => onEditDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onCancelEdit();
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  onCommitEdit();
                }
              }}
            />
            <div className="user-edit-actions">
              <button type="button" className="msg-link" onClick={onCancelEdit}>
                Cancel
              </button>
              <button type="button" className="msg-link msg-link-strong" onClick={onCommitEdit}>
                Save
              </button>
            </div>
          </>
        ) : (
          <>
            {text}
            {(images || []).map((src, j) => (
              <img key={j} src={src} alt="" className="mt-1.5 block max-h-24 max-w-[140px] rounded" />
            ))}
          </>
        )}
      </div>
      {!editing ? (
        <div className="user-bubble-foot">
          <button type="button" className="msg-link" disabled={running} onClick={onStartEdit}>
            Edit
          </button>
          {canUndo && !running ? (
            <button type="button" className="msg-link" onClick={onUndo}>
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
