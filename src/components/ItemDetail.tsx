import { Check, ExternalLink, MapPin, Pencil, Star, Trash2 } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import type { CollectionItem, ItemFlags } from '../../shared/types';
import { Dialog } from './Dialog';
import { ContentIcon } from './Icon';
import { formatDate, statusLabels, typeLabels } from '../lib/content';
interface Props {
  item: CollectionItem;
  onClose: () => void;
  onEdit: () => void;
  onToggle: (
    item: CollectionItem,
    field: keyof ItemFlags,
    onError: (message: string) => void,
  ) => void;
  onRemove: (id: string) => Promise<void>;
}
export function ItemDetail({ item, onClose, onEdit, onToggle, onRemove }: Props) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const isPlace = item.type === 'place';
  const isDone = item.status === 'done';
  const status = statusLabels(item);

  useEffect(() => {
    if (confirm) cancelRef.current?.focus();
  }, [confirm]);

  function cancelDelete() {
    setConfirm(false);
    setError('');
    deleteRef.current?.focus({ preventScroll: true });
  }

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await onRemove(item.id);
      setCompleted(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="收藏详情"
      onClose={onClose}
      completed={completed}
      onBeforeClose={() => {
        if (busy) return false;
        if (!confirm) return true;
        cancelDelete();
        return false;
      }}
      className="detail-dialog"
    >
      <div className="detail">
        {item.cover && (
          <img
            className="detail__cover"
            src={item.cover}
            alt={item.type === 'image' ? item.title : '封面'}
            referrerPolicy="no-referrer"
          />
        )}
        <div className="detail__meta">
          <span>
            <ContentIcon type={item.type} />
            {typeLabels[item.type]}
          </span>
          <span>{item.source || '我的收藏'}</span>
          {item.author && <span>{item.author}</span>}
          <span>{formatDate(item.createdAt)}</span>
        </div>
        <h3>{item.title}</h3>
        {isPlace && item.address && (
          <p className="detail__address">
            <MapPin size={16} aria-hidden="true" />
            {item.address}
          </p>
        )}
        {item.description && <p className="detail__description">{item.description}</p>}
        {item.content && <NoteContent content={item.content} />}
        <div className="item-card__tags">
          {item.tags.map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </div>
        {item.url && (
          <a
            className="button button--primary detail__open"
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={17} />
            {isPlace ? '打开地点链接' : '打开原内容'}
          </a>
        )}
        <div className="detail__actions">
          <button
            className="button button--secondary"
            disabled={busy}
            aria-pressed={isDone}
            onClick={() => {
              setError('');
              onToggle(item, 'status', setError);
            }}
          >
            <Check size={16} />
            {status.action}
          </button>
          <button
            className={`button button--secondary ${item.starred ? 'is-starred' : ''}`}
            disabled={busy}
            aria-pressed={item.starred}
            onClick={() => {
              setError('');
              onToggle(item, 'starred', setError);
            }}
          >
            <Star size={16} fill={item.starred ? 'currentColor' : 'none'} />
            {item.starred ? '取消星标' : '星标'}
          </button>
          <button className="button button--secondary" disabled={busy} onClick={onEdit}>
            <Pencil size={16} />
            编辑
          </button>
          <button
            className="icon-button detail__delete"
            ref={deleteRef}
            aria-label="删除收藏"
            aria-expanded={confirm}
            aria-controls="confirm-delete"
            disabled={busy}
            onClick={() => (confirm ? cancelDelete() : setConfirm(true))}
          >
            <Trash2 size={18} />
          </button>
        </div>
        {confirm && (
          <div className="delete-confirm" id="confirm-delete">
            <span>删除「{item.title}」？删除后无法恢复。</span>
            <button
              ref={cancelRef}
              className="button button--secondary"
              disabled={busy}
              onClick={cancelDelete}
            >
              取消
            </button>
            <button className="button button--danger" disabled={busy} onClick={() => void remove()}>
              {busy ? '正在删除…' : '确定删除'}
            </button>
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

const NoteContent = memo(function NoteContent({ content }: { content: string }) {
  const blockSize = 1800;
  if (content.length <= blockSize) return <div className="detail__content">{content}</div>;
  const blocks: string[] = [];
  let start = 0;
  while (start < content.length) {
    let end = Math.min(start + blockSize, content.length);
    if (end < content.length) {
      const lineBreak = content.lastIndexOf('\n', end - 1);
      if (lineBreak > start + blockSize / 2) end = lineBreak + 1;
      else if ((content.codePointAt(end - 1) ?? 0) > 0xffff) end--;
    }
    blocks.push(content.slice(start, end));
    start = end;
  }
  return (
    <div className="detail__content">
      {blocks.map((block, index) => (
        <div className="detail__content-block" key={index}>
          {block}
        </div>
      ))}
    </div>
  );
});
