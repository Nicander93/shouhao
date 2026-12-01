import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCheck,
  ChevronDown,
  Inbox,
  LoaderCircle,
  Menu,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import type { CollectionItem, ContentType, ItemFlags } from '../shared/types';
import { api } from './lib/api';
import { filterItems, statusLabels, typeLabels } from './lib/content';
import { useCollection } from './hooks/useCollection';
import { useAppSession } from './hooks/useAppSession';
import { ContentIcon } from './components/Icon';
import { CollectionGrid } from './components/CollectionGrid';
import { ItemEditor } from './components/ItemEditor';
import { ItemDetail } from './components/ItemDetail';
import { Login } from './components/Login';
import { Dialog } from './components/Dialog';
import { Sidebar, useSidebarDialog } from './components/Sidebar';

interface FeedbackNotice {
  message: string;
  action?: { label: string; run: () => void };
}

export function App() {
  const [editor, setEditor] = useState<{ item?: CollectionItem; type?: ContentType }>();
  const [selection, setSelection] = useState<CollectionItem>();
  const { config, configError, loadConfig } = useAppSession(() => {
    setSelection(undefined);
  });

  // 筛选
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [view, setView] = useState('all');
  const [type, setType] = useState('');
  const [tag, setTag] = useState('');
  const [sort, setSort] = useState('newest');

  const {
    open: sidebarOpen,
    setOpen: setSidebarOpen,
    mobile,
    sidebarRef,
    menuRef,
  } = useSidebarDialog();

  // 操作反馈
  const [feedback, setFeedback] = useState<FeedbackNotice>();

  const collection = useCollection(Boolean(config?.authenticated));
  const selected =
    selection && (collection.items.find((item) => item.id === selection.id) ?? selection);

  const notify = useCallback(
    (message: string, action?: FeedbackNotice['action']) => setFeedback({ message, action }),
    [],
  );
  const toggle = useCallback(
    (item: CollectionItem, field: keyof ItemFlags) => {
      collection.toggle(item, field, notify);
      if (field === 'starred' && view === 'starred') {
        notify('已取消星标', {
          label: '撤销',
          run: () => collection.toggle({ ...item, starred: false }, field, notify),
        });
      }
      if (field === 'status' && (view === 'unread' || view === 'done')) {
        const updated: CollectionItem = {
          ...item,
          status: item.status === 'done' ? 'unread' : 'done',
        };
        notify(`已${statusLabels(item).action}`, {
          label: '撤销',
          run: () => collection.toggle(updated, field, notify),
        });
      }
    },
    [collection.toggle, notify, view],
  );
  const hasPlaces = collection.items.some((item) => item.type === 'place');
  const onlyPlaces = hasPlaces && collection.items.every((item) => item.type === 'place');

  // 当前列表
  const tags = useMemo(() => {
    const counts = new Map<string, number>();
    collection.items.forEach((item) =>
      item.tags.forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1)),
    );
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));
  }, [collection.items]);

  const filtered = useMemo(() => {
    const result = filterItems(collection.items, {
      query: deferredQuery,
      type,
      tag,
      status: view === 'unread' || view === 'done' ? view : '',
      starred: view === 'starred',
    });
    return sort === 'oldest' ? result.reverse() : result;
  }, [collection.items, deferredQuery, type, tag, view, sort]);

  const navItems = [
    { id: 'all', label: '全部收藏', icon: Inbox, count: collection.items.length },
    {
      id: 'unread',
      label: onlyPlaces ? '想去' : hasPlaces ? '待看 / 想去' : '留着看',
      icon: Bookmark,
      count: collection.items.filter((item) => item.status === 'unread').length,
    },
    {
      id: 'done',
      label: onlyPlaces ? '去过了' : hasPlaces ? '看过 / 去过' : '看过了',
      icon: CheckCheck,
      count: collection.items.filter((item) => item.status === 'done').length,
    },
    {
      id: 'starred',
      label: '星标收藏',
      icon: Star,
      count: collection.items.filter((item) => item.starred).length,
    },
  ];

  function startAdd() {
    setEditor({ type: type === 'place' || type === 'note' || type === 'image' ? type : undefined });
  }

  function resetFilters() {
    setQuery('');
    setType('');
    setTag('');
    setView('all');
  }

  if (configError && !editor)
    return (
      <main className="service-error">
        <h1>暂时无法打开收好</h1>
        <p>{configError}</p>
        <button className="button button--primary" onClick={() => void loadConfig()}>
          重新连接
        </button>
      </main>
    );

  if (!config)
    return (
      <main className="service-error">
        <LoaderCircle size={26} className="spin" aria-label="正在加载" />
      </main>
    );

  const needsLogin = !config.authenticated;
  if (needsLogin && !editor) return <Login onSuccess={() => void loadConfig()} />;

  const heading = tag ? `#${tag}` : navItems.find((item) => item.id === view)?.label;

  return (
    <div className="workspace">
      <a className="skip-link" href="#main-content">
        跳到收藏列表
      </a>
      <Sidebar
        open={sidebarOpen}
        mobile={mobile}
        sidebarRef={sidebarRef}
        view={view}
        tag={tag}
        navItems={navItems}
        tags={tags}
        requiresPassword={config.requiresPassword}
        onClose={() => setSidebarOpen(false)}
        onAdd={() => {
          startAdd();
          setSidebarOpen(false);
        }}
        onSelectView={(id) => {
          setView(id);
          setTag('');
          setSidebarOpen(false);
        }}
        onSelectTag={(value) => {
          setTag(tag === value ? '' : value);
          setView('all');
          setSidebarOpen(false);
        }}
        onLogout={() =>
          void api
            .logout()
            .then(loadConfig)
            .catch((error) => notify(error.message))
        }
      />

      <main className="main" id="main-content" tabIndex={-1} inert={sidebarOpen}>
        <header className="topbar">
          <div className="topbar__breadcrumb">
            <button
              className="icon-button mobile-menu"
              ref={menuRef}
              aria-label="打开菜单"
              aria-expanded={sidebarOpen}
              aria-controls="collection-sidebar"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={22} />
            </button>
            <span>我的收藏</span>
            <span className="topbar__slash">/</span>
            <span>{heading}</span>
          </div>
          <div className="topbar__right">
            <span className="topbar__count">{collection.items.length} 件收藏</span>
            <button className="button button--primary mobile-add" onClick={startAdd}>
              <Plus size={17} />
              收藏
            </button>
            <span className="avatar" aria-hidden="true">
              藏
            </span>
          </div>
        </header>

        <section className="collection">
          <div className="collection__heading">
            <div>
              <h1>{heading}</h1>
            </div>
            <button className="collection__quick-note" onClick={() => setEditor({ type: 'note' })}>
              <ContentIcon type="note" size={18} />
              <span>记个想法</span>
            </button>
          </div>

          {collection.items.length > 0 && (
            <div className="collection__toolbar">
              <div className="search">
                <Search size={19} />
                <input
                  aria-label="搜索收藏"
                  type="search"
                  name="q"
                  autoComplete="off"
                  placeholder="搜索标题、内容或标签…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                {query && (
                  <button
                    className="icon-button"
                    onClick={() => setQuery('')}
                    aria-label="清空搜索"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
              {collection.items.length > 1 && (
                <div className="sort-select">
                  <SlidersHorizontal size={16} />
                  <select
                    aria-label="排序"
                    value={sort}
                    onChange={(event) => setSort(event.target.value)}
                  >
                    <option value="newest">最近收藏</option>
                    <option value="oldest">最早收藏</option>
                  </select>
                  <ChevronDown size={14} />
                </div>
              )}
            </div>
          )}

          {collection.items.length > 0 && (
            <div className="collection__filters">
              <div className="type-filters" role="group" aria-label="内容类型">
                <button
                  className={!type ? 'is-active' : ''}
                  aria-pressed={!type}
                  onClick={() => setType('')}
                >
                  全部
                </button>
                {(['article', 'video', 'audio', 'webpage', 'note', 'image', 'place'] as const).map(
                  (value) => (
                    <button
                      key={value}
                      className={type === value ? 'is-active' : ''}
                      aria-pressed={type === value}
                      onClick={() => setType(type === value ? '' : value)}
                    >
                      <ContentIcon type={value} />
                      {typeLabels[value]}
                    </button>
                  ),
                )}
              </div>
              <span className="result-count" aria-live="polite">
                {filtered.length} 件
              </span>
            </div>
          )}

          {tag && (
            <button
              className="selected-tag"
              aria-label={`清除标签 ${tag}`}
              onClick={() => setTag('')}
            >
              #{tag}
              <X size={13} />
            </button>
          )}

          {collection.loading ? (
            <div className="empty-state state-enter" role="status">
              <LoaderCircle className="spin" size={25} />
              <p>正在打开收藏…</p>
            </div>
          ) : collection.error ? (
            <div className="empty-state state-enter">
              <p className="error">{collection.error}</p>
              <button className="button button--secondary" onClick={() => void collection.reload()}>
                重试
              </button>
            </div>
          ) : filtered.length ? (
            <CollectionGrid
              items={filtered}
              filterKey={JSON.stringify([deferredQuery, type, tag, view, sort])}
              onOpen={setSelection}
              onToggle={toggle}
            />
          ) : (
            <div className="empty-state state-enter">
              <img className="empty-state__mascot" src="/mascot.png" alt="等待第一件收藏的小本子" />
              <h2>{collection.items.length ? '还没有符合条件的收藏' : '第一件收藏，从喜欢开始'}</h2>
              <p>
                {collection.items.length
                  ? '换个关键词，或试试其他筛选条件。'
                  : '粘贴分享链接，或者记下一个想法、一个想去的地方。'}
              </p>
              {collection.items.length ? (
                <button className="button button--secondary" onClick={resetFilters}>
                  清除筛选
                </button>
              ) : (
                <button className="button button--primary" onClick={startAdd}>
                  <Plus size={17} />
                  添加第一件收藏
                </button>
              )}
            </div>
          )}
        </section>
      </main>

      {editor && (
        <ItemEditor
          item={editor.item}
          initialType={editor.type}
          aiEnabled={config.aiEnabled}
          onClose={() => setEditor(undefined)}
          onSave={async (input, id) => {
            const item = await collection.save(input, id);
            notify(id ? '修改已保存' : '已收藏', { label: '查看', run: () => setSelection(item) });
            return item;
          }}
        />
      )}

      {selected && !editor && (
        <ItemDetail
          item={selected}
          onClose={() => setSelection(undefined)}
          onEdit={() => {
            setEditor({ item: selected });
            setSelection(undefined);
          }}
          onToggle={collection.toggle}
          onRemove={async (id) => {
            await collection.remove(id);
            notify('收藏已删除');
          }}
        />
      )}

      {needsLogin && editor && (
        <Dialog title="重新登录" dismissible={false} onClose={() => {}}>
          <Login reauthenticate onSuccess={() => void loadConfig()} />
          {configError && (
            <div className="login--reauth">
              <p className="error" role="alert">
                {configError}
              </p>
              <button
                type="button"
                className="button button--secondary"
                onClick={() => void loadConfig()}
              >
                重新连接
              </button>
            </div>
          )}
        </Dialog>
      )}

      <Feedback notice={feedback} />

      <KeyboardShortcut enabled={!editor && !selection && !sidebarOpen} onAdd={startAdd} />
    </div>
  );
}

function Feedback({ notice }: { notice?: FeedbackNotice }) {
  const [dismissed, setDismissed] = useState<typeof notice>();
  const [paused, setPaused] = useState(false);
  const visible = Boolean(notice && notice !== dismissed);
  useEffect(() => {
    if (!visible || paused) return;
    const timer = setTimeout(() => setDismissed(notice), notice?.action ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [notice, visible, paused]);
  return (
    <div
      className="toast"
      data-visible={visible}
      inert={!visible}
      aria-hidden={!visible}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
    >
      <span role={visible ? 'status' : undefined}>{notice?.message}</span>
      {notice?.action && (
        <button
          type="button"
          className="toast__action"
          onClick={() => {
            notice.action?.run();
            setDismissed(notice);
            setPaused(false);
          }}
        >
          {notice.action.label}
        </button>
      )}
    </div>
  );
}

function KeyboardShortcut({ enabled, onAdd }: { enabled: boolean; onAdd: () => void }) {
  useEffect(() => {
    if (!enabled) return;
    function handler(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (
        event.key.toLowerCase() === 'n' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        !event.isComposing &&
        !event.repeat &&
        !target.closest('input, textarea, select, [contenteditable], dialog')
      ) {
        event.preventDefault();
        onAdd();
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enabled, onAdd]);

  return null;
}
