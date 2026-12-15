import type { ReactNode } from 'react';
import { MessageSquareText } from 'lucide-react';
import type { SupportTicket } from '../../../api/supportTicketApi';
import {
  formatSupportDate,
  TicketStatus,
} from './TicketConversation';

type AdminTicketInboxProps = {
  tickets: SupportTicket[];
  selectedTicketId?: string;
  adminTicketView: 'Instructor' | 'Student';
  waitingOnly: boolean;
  listError: string;
  loading: boolean;
  saving: boolean;
  sending: boolean;
  page: number;
  hasMore: boolean;
  pagination: ReactNode;
  conversation: ReactNode;
  onWaitingOnlyChange: (waiting: boolean) => void;
  onRetry: () => void;
  onSelectTicket: (
    ticket: SupportTicket,
    trigger: HTMLButtonElement,
  ) => void;
};

export default function AdminTicketInbox({
  tickets,
  selectedTicketId,
  adminTicketView,
  waitingOnly,
  listError,
  loading,
  saving,
  sending,
  page,
  hasMore,
  pagination,
  conversation,
  onWaitingOnlyChange,
  onRetry,
  onSelectTicket,
}: AdminTicketInboxProps) {
  return (
    <div className="@container">
      <div className="grid min-w-0 items-stretch gap-5 @[42rem]:grid-cols-2">
        <section
          aria-label="فهرست تیکت‌ها"
          className={`h-[clamp(18rem,40dvh,34rem)] min-h-72 min-w-0 overflow-hidden rounded-2xl border border-violet-200/50 bg-white/85 shadow-sm dark:border-violet-400/20 dark:bg-slate-900/85 ${selectedTicketId ? 'hidden @[42rem]:flex @[42rem]:h-[clamp(29rem,66dvh,48rem)] @[42rem]:flex-col' : 'flex flex-col'}`}
        >
          <div className="shrink-0 border-b border-violet-100 p-2.5 dark:border-violet-400/15">
            <div
              role="group"
              aria-label="وضعیت تیکت‌ها"
              className="inline-flex gap-1 rounded-xl border border-violet-200/60 bg-white/85 p-1 dark:border-violet-400/20 dark:bg-slate-900/80"
            >
              {[
                { label: 'همه', waiting: false },
                { label: 'در انتظار پاسخ', waiting: true },
              ].map(({ label, waiting }) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={waitingOnly === waiting}
                  onClick={() => {
                    if (waitingOnly !== waiting) onWaitingOnlyChange(waiting);
                  }}
                  className="min-h-10 rounded-lg px-4 text-sm font-semibold text-slate-600 transition-colors hover:bg-violet-50 focus-visible:outline-2 focus-visible:outline-violet-500 aria-pressed:bg-violet-100 aria-pressed:text-brand-ink dark:text-slate-300 dark:hover:bg-violet-500/10 dark:aria-pressed:bg-violet-500/20"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="panel-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-2.5">
            {listError && (
              <p role="alert" className="p-2 text-sm text-rose-700 dark:text-rose-300">
                {listError}{' '}
                <button
                  type="button"
                  onClick={onRetry}
                  className="font-semibold underline"
                >
                  تلاش مجدد
                </button>
              </p>
            )}
            {loading && !selectedTicketId ? (
              <div role="status" className="p-5 text-center text-sm text-slate-500">
                در حال دریافت تیکت‌ها…
              </div>
            ) : !listError ? (
              tickets.length ? (
                <ul className="space-y-2">
                  {tickets.map((ticket) => (
                    <li key={ticket.id}>
                      <button
                        type="button"
                        aria-current={
                          ticket.id === selectedTicketId ? 'true' : undefined
                        }
                        disabled={saving || sending}
                        onClick={(event) =>
                          onSelectTicket(ticket, event.currentTarget)
                        }
                        className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-transparent px-3 py-2.5 text-start transition-colors hover:bg-violet-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 aria-current:border-violet-300 aria-current:bg-violet-100 disabled:cursor-wait dark:hover:bg-violet-500/10 dark:aria-current:border-violet-400/40 dark:aria-current:bg-violet-500/20"
                      >
                        <span className="min-w-0">
                          <span className="block [overflow-wrap:anywhere] text-sm font-semibold text-slate-900 dark:text-white">
                            {ticket.subject}
                          </span>
                          <span className="mt-1 block text-xs text-slate-600 dark:text-slate-300">
                            {ticket.user?.name ||
                              ticket.user?.username ||
                              (adminTicketView === 'Student'
                                ? 'دانشجوی بدون نام'
                                : 'مدرس بدون نام')}{' '}
                            · {formatSupportDate(ticket.updatedAt)}
                          </span>
                        </span>
                        <TicketStatus status={ticket.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-xl border border-violet-200/50 bg-white/75 p-5 text-sm text-slate-600 dark:border-violet-400/20 dark:bg-slate-900/80 dark:text-slate-300">
                  {waitingOnly
                    ? 'تیکتی در انتظار پاسخ نیست.'
                    : adminTicketView === 'Student'
                      ? 'هنوز هیچ دانشجویی تیکت ثبت نکرده است.'
                      : 'هنوز هیچ مدرسی تیکت ثبت نکرده است.'}
                </p>
              )
            ) : null}
          </div>

          {(page > 0 || hasMore) && (
            <div className="shrink-0 border-t border-violet-100 p-2.5 dark:border-violet-400/15">
              {pagination}
            </div>
          )}
        </section>

        {conversation || (
          <div className="hidden min-h-72 place-content-center rounded-2xl border border-violet-200/50 bg-white/65 p-6 text-center shadow-sm dark:border-violet-400/20 dark:bg-slate-900/75 @[42rem]:grid">
            <MessageSquareText
              size={24}
              className="mx-auto mb-3 text-brand-ink"
              aria-hidden="true"
            />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              یک تیکت را برای مشاهدهٔ گفت‌وگو انتخاب کنید.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
