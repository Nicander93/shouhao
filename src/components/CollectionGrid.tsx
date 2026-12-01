import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CollectionItem, ItemFlags } from '../../shared/types';
import { ItemCard } from './ItemCard';

const pageSize = 48;

interface Props {
  items: CollectionItem[];
  filterKey: string;
  onOpen: (item: CollectionItem) => void;
  onToggle: (item: CollectionItem, field: keyof ItemFlags) => void;
}

export function CollectionGrid({ items, filterKey, onOpen, onToggle }: Props) {
  const [page, setPage] = useState({ key: filterKey, limit: pageSize });
  const gridRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<number | undefined>(undefined);
  const limit = page.key === filterKey ? page.limit : pageSize;
  const hasMore = limit < items.length;

  function loadMore() {
    focusNext.current = limit;
    setPage({ key: filterKey, limit: limit + pageSize });
  }

  useLayoutEffect(() => {
    if (focusNext.current === undefined) return;
    gridRef.current
      ?.querySelectorAll<HTMLButtonElement>('.item-card__main')
      [focusNext.current]?.focus();
    focusNext.current = undefined;
  }, [limit]);

  useEffect(() => {
    const more = moreRef.current;
    if (!hasMore || !more || !('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || document.activeElement === more) return;
        observer.disconnect();
        setPage({ key: filterKey, limit: limit + pageSize });
      },
      { rootMargin: '480px' },
    );
    observer.observe(more);
    return () => observer.disconnect();
  }, [filterKey, hasMore, limit]);

  return (
    <>
      <div ref={gridRef} className="card-grid">
        {items.slice(0, limit).map((item) => (
          <ItemCard key={item.id} item={item} onOpen={onOpen} onToggle={onToggle} />
        ))}
      </div>
      {hasMore && (
        <button
          ref={moreRef}
          type="button"
          className="button button--secondary collection__more"
          onClick={loadMore}
        >
          显示更多收藏
        </button>
      )}
    </>
  );
}
