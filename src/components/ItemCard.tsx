import { Check, ExternalLink, Star } from 'lucide-react';
import { memo, useState } from 'react';
import type { CollectionItem, ItemFlags } from '../../shared/types';
import { ContentIcon } from './Icon';
import { formatDate, statusLabels, typeLabels } from '../lib/content';
interface Props {
  item: CollectionItem;
  onOpen: (item: CollectionItem) => void;
  onToggle: (item: CollectionItem, field: keyof ItemFlags) => void;
}
export const ItemCard = memo(function ItemCard({ item, onOpen, onToggle }: Props) {
  const [failedCover, setFailedCover] = useState('');
  const isPlace = item.type === 'place';
  const isDone = item.status === 'done';
  const status = statusLabels(item);
  return (
    <article
      className={`item-card item-card--${item.type} ${item.status === 'done' ? 'item-card--done' : ''}`}
    >
      <button
        className="item-card__main"
        onClick={() => onOpen(item)}
        aria-label={`查看 ${item.title}`}
      >
        {item.cover && item.cover !== failedCover ? (
          <div
            className={`item-card__cover ${item.type === 'image' ? 'item-card__cover--image' : ''}`}
          >
            <img
              src={item.cover}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setFailedCover(item.cover)}
            />
            {['video', 'audio'].includes(item.type) && (
              <span className="item-card__play">
                <ContentIcon type={item.type} size={22} />
              </span>
            )}
          </div>
        ) : (
          <div className="item-card__text-preview">
            {item.type === 'note' ? (
              <p>{item.content.slice(0, 360)}</p>
            ) : (
              <>
                <ContentIcon type={item.type} size={30} />
                <span>{item.source || typeLabels[item.type]}</span>
              </>
            )}
          </div>
        )}
        <div className="item-card__body">
          <div className="item-card__meta">
            <span>
              <ContentIcon type={item.type} />
              {typeLabels[item.type]}
            </span>
            <span>{formatDate(item.createdAt)}</span>
          </div>
          <h3>{item.title}</h3>
          {item.type === 'place' && item.address && (
            <p className="item-card__description">{item.address}</p>
          )}
          {item.description && <p className="item-card__description">{item.description}</p>}
          <div className="item-card__tags">
            {item.tags.slice(0, 3).map((tag) => (
              <span key={tag}>#{tag}</span>
            ))}
          </div>
        </div>
      </button>
      <div className="item-card__footer">
        <button
          className={`status-button ${item.status === 'done' ? 'is-done' : ''}`}
          onClick={() => onToggle(item, 'status')}
          aria-pressed={isDone}
          aria-label={`${status.action} ${item.title}`}
        >
          <span className="status-button__circle">
            <Check size={11} aria-hidden="true" />
          </span>
          {status.current}
        </button>
        <div>
          <button
            className={`icon-button ${item.starred ? 'is-starred' : ''}`}
            onClick={() => onToggle(item, 'starred')}
            aria-pressed={item.starred}
            aria-label={`${item.starred ? '取消星标' : '添加星标'} ${item.title}`}
          >
            <Star size={17} fill={item.starred ? 'currentColor' : 'none'} />
          </button>
          {item.url && (
            <a
              className="icon-button"
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`打开${item.type === 'place' ? '地点链接' : '原文'} ${item.title}`}
            >
              <ExternalLink size={17} />
            </a>
          )}
        </div>
      </div>
    </article>
  );
});
