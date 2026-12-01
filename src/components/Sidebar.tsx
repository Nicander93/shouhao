import { useEffect, useRef, useState, type RefObject } from 'react';
import { ArrowDownToLine, Bookmark, LogOut, Plus, X, type LucideIcon } from 'lucide-react';

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  count: number;
}

interface SidebarProps {
  open: boolean;
  mobile: boolean;
  sidebarRef: RefObject<HTMLElement | null>;
  view: string;
  tag: string;
  navItems: SidebarNavItem[];
  tags: [string, number][];
  requiresPassword: boolean;
  onClose: () => void;
  onAdd: () => void;
  onSelectView: (id: string) => void;
  onSelectTag: (value: string) => void;
  onLogout: () => void;
}

export function useSidebarDialog() {
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const sidebarRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const viewport = window.matchMedia('(max-width: 760px)');
    const update = () => {
      setMobile(viewport.matches);
      if (!viewport.matches) setOpen(false);
    };
    viewport.addEventListener('change', update);
    update();
    return () => viewport.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!open) return;

    // 手机上侧栏是对话框：锁住背景滚动，Tab 只在侧栏内循环；回到桌面宽度时关掉。
    const sidebar = sidebarRef.current;
    const menu = menuRef.current;
    if (!sidebar) return;

    const controls = () =>
      [...sidebar.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)')].filter(
        (element) => element.getClientRects().length > 0,
      );

    const focusFrame = requestAnimationFrame(() => controls()[0]?.focus({ preventScroll: true }));

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
      if (event.key !== 'Tab') return;

      const elements = controls();
      const first = elements[0];
      const last = elements.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener('keydown', handleKey);

    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', handleKey);
      if (!document.querySelector('dialog[open]')) menu?.focus({ preventScroll: true });
    };
  }, [open]);

  return { open, setOpen, mobile, sidebarRef, menuRef };
}

export function Sidebar({
  open,
  mobile,
  sidebarRef,
  view,
  tag,
  navItems,
  tags,
  requiresPassword,
  onClose,
  onAdd,
  onSelectView,
  onSelectTag,
  onLogout,
}: SidebarProps) {
  return (
    <>
      <button
        className="sidebar-scrim"
        data-visible={open}
        inert={!open}
        aria-label="关闭菜单"
        tabIndex={-1}
        onClick={onClose}
      />
      <aside
        id="collection-sidebar"
        ref={sidebarRef}
        className={`sidebar ${open ? 'sidebar--open' : ''}`}
        role={open ? 'dialog' : undefined}
        aria-modal={open ? true : undefined}
        aria-label="收藏菜单"
        inert={mobile && !open}
      >
        <button className="icon-button sidebar__close" aria-label="收起菜单" onClick={onClose}>
          <X size={20} />
        </button>
        <a className="brand" href="/" aria-label="收好首页">
          <span className="brand__mark">
            <Bookmark size={23} strokeWidth={1.5} />
          </span>
          <span>
            收好<small>SHOUHAO</small>
          </span>
        </a>
        <button className="button button--primary sidebar__add" onClick={onAdd}>
          <Plus size={18} />
          添加收藏<kbd>N</kbd>
        </button>
        <nav className="sidebar__nav" aria-label="收藏导航">
          {navItems.map(({ id, label, icon: Icon, count }) => (
            <button
              key={id}
              className={`nav-item ${view === id && !tag ? 'nav-item--active' : ''}`}
              aria-current={view === id && !tag ? 'page' : undefined}
              onClick={() => onSelectView(id)}
            >
              <Icon size={19} strokeWidth={1.6} />
              <span>{label}</span>
              <small>{count}</small>
            </button>
          ))}
        </nav>
        {tags.length > 0 && (
          <>
            <div className="sidebar__divider" />
            <div className="sidebar__section-heading">
              <span>我的标签</span>
              <span>{tags.length}</span>
            </div>
            <div className="sidebar__tags">
              {tags.map(([value, count]) => (
                <button
                  className={`tag-nav ${tag === value ? 'tag-nav--active' : ''}`}
                  key={value}
                  aria-pressed={tag === value}
                  onClick={() => onSelectTag(value)}
                >
                  <span className="tag-nav__hash">#</span>
                  <span>{value}</span>
                  <small>{count}</small>
                </button>
              ))}
            </div>
          </>
        )}
        <div className="sidebar__mascot">
          <img src="/mascot.png" alt="" width={64} height={64} />
        </div>
        <div className="sidebar__bottom">
          <a href="/api/export" className="text-button" download>
            <ArrowDownToLine size={16} />
            导出收藏
          </a>
          {requiresPassword && (
            <button className="icon-button" aria-label="退出" onClick={onLogout}>
              <LogOut size={16} />
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
