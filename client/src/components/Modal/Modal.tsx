import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

type ModalProps = {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  label?: string;
  wide?: boolean;
  medium?: boolean;
  tall?: boolean;
  scrollBody?: boolean;
  drawer?: boolean;
};

// Backdrop clicks must not discard an unfinished form.
function Modal({
  isOpen,
  onClose,
  children,
  label = 'پنجرهٔ گفتگو',
  wide = false,
  medium = false,
  tall = false,
  scrollBody = false,
  drawer = false,
}: ModalProps) {
  const container = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!isOpen) return;

    const previous = document.activeElement as HTMLElement | null;
    const previousBodyOverflow = document.body.style.overflow;
    const previousDocumentOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const focusable = () =>
      Array.from(
        container.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
        ) ?? [],
      ).filter((element) => element.getClientRects().length > 0);

    (focusable()[0] ?? container.current)?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') close.current();
      if (event.key !== 'Tab') return;

      const items = focusable();
      const first = items[0];
      const last = items.at(-1);

      if (!first) {
        event.preventDefault();
        container.current?.focus();
      } else if (
        event.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === container.current)
      ) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousDocumentOverflow;
      if (previous?.isConnected) previous.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  if (drawer) {
    return (
      <div
        ref={container}
        tabIndex={-1}
        aria-label={label}
        role="dialog"
        aria-modal="true"
        dir="rtl"
        className="fixed inset-0 z-50 overflow-hidden overscroll-contain"
      >
        <div aria-hidden="true" className="absolute inset-0 bg-black/40" />
        <div className="absolute inset-y-0 right-0 flex h-dvh w-full max-w-xl flex-col overflow-hidden rounded-l-3xl border-l border-violet-100 bg-white shadow-2xl dark:border-violet-400/15 dark:bg-slate-900">
          {children}
        </div>
      </div>
    );
  }

  const widthClass = wide ? 'max-w-3xl' : medium ? 'max-w-lg' : 'max-w-md';
  const heightClass = tall
    ? 'min-h-[min(38rem,calc(100dvh-2rem))]'
    : '';

  return (
    <div
      ref={container}
      tabIndex={-1}
      aria-label={label}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden overscroll-contain bg-black/40 p-3 sm:p-4"
    >
      {scrollBody ? (
        <div
          className={`flex max-h-[calc(100dvh-2rem)] w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-violet-200/30 bg-white shadow-2xl dark:border-violet-400/15 dark:bg-gray-900 ${widthClass} ${heightClass}`}
        >
          <div className="flex shrink-0 justify-end px-4 pt-3 sm:px-5">
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-violet-200/60 text-slate-400 outline-none transition hover:bg-violet-50 hover:text-brand-ink focus-visible:ring-2 focus-visible:ring-violet-400 dark:border-violet-400/20 dark:hover:bg-violet-500/10"
            >
              <X size={18} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 sm:px-5 sm:pb-5">
            {children}
          </div>
        </div>
      ) : (
        <div
          className={`w-full min-w-0 max-h-[calc(100dvh-2rem)] overflow-x-hidden overflow-y-auto rounded-2xl border border-violet-200/30 bg-white p-5 shadow-2xl dark:border-violet-400/15 dark:bg-gray-900 sm:p-6 ${widthClass} ${heightClass}`}
        >
          <div className="mb-2 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-violet-200/60 text-slate-400 outline-none transition hover:bg-violet-50 hover:text-brand-ink focus-visible:ring-2 focus-visible:ring-violet-400 dark:border-violet-400/20 dark:hover:bg-violet-500/10"
            >
              <X size={18} />
            </button>
          </div>
          {children}
        </div>
      )}
    </div>
  );
}

export default Modal;
