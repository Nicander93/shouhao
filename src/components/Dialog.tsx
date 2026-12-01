import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
export function Dialog({
  title,
  onClose,
  onBeforeClose,
  completed = false,
  dismissible = true,
  children,
  className = '',
}: {
  title: string;
  onClose: () => void;
  onBeforeClose?: () => boolean;
  completed?: boolean;
  dismissible?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pointerOnBackdrop = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;
  const [dismissed, setDismissed] = useState(false);
  const closing = dismissed || completed;

  useLayoutEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    const viewport = window.visualViewport;
    let frame = 0;
    function followViewport() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!dialog || !viewport) return;
        const keyboardOpen = viewport.scale === 1 && window.innerHeight - viewport.height > 70;
        dialog.style.setProperty(
          '--viewport-top',
          keyboardOpen ? `${viewport.offsetTop}px` : '0px',
        );
        dialog.style.setProperty(
          '--viewport-bottom',
          keyboardOpen
            ? `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`
            : '0px',
        );
        if (keyboardOpen) dialog.style.setProperty('--viewport-height', `${viewport.height}px`);
        else dialog.style.removeProperty('--viewport-height');
      });
    }
    viewport?.addEventListener('resize', followViewport);
    viewport?.addEventListener('scroll', followViewport);
    return () => {
      viewport?.removeEventListener('resize', followViewport);
      viewport?.removeEventListener('scroll', followViewport);
      cancelAnimationFrame(frame);
      dialog?.close();
      if (
        opener instanceof HTMLElement &&
        opener.isConnected &&
        opener.getClientRects().length &&
        !opener.closest('[inert]')
      ) {
        opener.focus({ preventScroll: true });
      } else if (!document.querySelector('dialog[open]')) {
        const add = document.querySelector<HTMLButtonElement>(
          window.matchMedia('(max-width: 760px)').matches ? '.mobile-add' : '.sidebar__add',
        );
        add?.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    if (!closing) return;
    const dialog = ref.current;
    if (!dialog) return;
    const animation = dialog
      .getAnimations()
      .find(
        (candidate) =>
          'transitionProperty' in candidate && candidate.transitionProperty === 'opacity',
      );
    if (!animation) {
      close.current();
      return;
    }
    let active = true;
    void animation.finished
      .catch(() => {})
      .then(() => {
        if (active) close.current();
      });
    return () => {
      active = false;
    };
  }, [closing]);

  function requestClose() {
    if (dismissible && !closing && onBeforeClose?.() !== false) setDismissed(true);
  }

  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      data-closing={closing || undefined}
      inert={closing}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onPointerDown={(event) => {
        pointerOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pointerOnBackdrop.current && event.target === event.currentTarget) {
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            requestClose();
        }
      }}
    >
      <div className="dialog__header">
        <h2>{title}</h2>
        {dismissible && (
          <button type="button" className="icon-button" onClick={requestClose} aria-label="关闭">
            <X size={20} aria-hidden="true" />
          </button>
        )}
      </div>
      {children}
    </dialog>
  );
}
