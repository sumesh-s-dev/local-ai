import React, { useEffect, useMemo, useRef, useState } from 'react';
import { timeAgo } from '../lib/time';

export function ChatList({ chats, activeChatId, onSelect, onDelete, onRename }) {
  const [filter, setFilter] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState('');
  const editRef = useRef(null);

  useEffect(() => {
    if (!editingId) return;
    editRef.current?.focus();
    editRef.current?.select();
  }, [editingId]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter((c) => (c.title || '').toLowerCase().includes(q));
  }, [chats, filter]);

  const beginEdit = (c, e) => {
    e?.stopPropagation();
    setEditingId(c.id);
    setDraft(c.title || '');
  };

  const commitEdit = (id) => {
    if (editingId !== id) return;
    const title = draft.trim() || 'New chat';
    onRename(id, title);
    setEditingId(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft('');
  };

  return (
  <div className="chat-drawer-list flex min-h-0 flex-1 flex-col gap-2">
      <input
        type="search"
        className="field chat-drawer-search"
        placeholder="Search chats…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        aria-label="Search chats"
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!filtered.length ? (
          <p className="chat-drawer-empty">No conversations</p>
        ) : (
          filtered.map((c) => {
            const active = c.id === activeChatId;
            const editing = editingId === c.id;
            return (
              <div
                key={c.id}
                role="button"
                tabIndex={editing ? -1 : 0}
                className={`chat-row${active ? ' chat-row-active' : ''}`}
                onClick={() => {
                  if (editing) return;
                  onSelect(c.id);
                }}
                onKeyDown={(e) => {
                  if (editing) return;
                  if (e.key === 'Enter') onSelect(c.id);
                }}
              >
                <div className="chat-row-main min-w-0 flex-1">
                  {editing ? (
                    <input
                      ref={editRef}
                      type="text"
                      className="chat-title-input"
                      value={draft}
                      maxLength={80}
                      onChange={(e) => setDraft(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitEdit(c.id);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelEdit();
                        }
                      }}
                      onBlur={() => commitEdit(c.id)}
                    />
                  ) : (
                    <>
                      <div
                        className="chat-row-title"
                        title="Double-click to rename"
                        onDoubleClick={(e) => beginEdit(c, e)}
                      >
                        {c.title || 'New chat'}
                      </div>
                      <div className="chat-row-sub">{timeAgo(c.updatedAt)}</div>
                    </>
                  )}
                </div>
                <div className="chat-row-actions">
                  {!editing ? (
                    <button
                      type="button"
                      className="chat-row-btn"
                      title="Rename"
                      aria-label="Rename chat"
                      onClick={(e) => beginEdit(c, e)}
                    >
                      ✎
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="chat-row-btn chat-row-del"
                    title="Delete"
                    aria-label="Delete chat"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(c.id);
                    }}
                  >
                    ×
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

