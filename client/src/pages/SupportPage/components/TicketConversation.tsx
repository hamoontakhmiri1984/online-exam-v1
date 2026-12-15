import { Fragment, type FormEvent, type RefObject } from 'react';
import { Send, X } from 'lucide-react';
import PanelBack from '../../../components/PanelBack/PanelBack';
import Spinner from '../../../components/Spinner/Spinner';
import {
  ticketCategoryLabels,
  ticketPriorityLabels,
  ticketStatusLabels,
  type SupportTicket,
  type TicketMessage,
  type TicketPriority,
} from '../../../api/supportTicketApi';

export const priorityColor: Record<TicketPriority, string> = {
  Low: 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-200',
  Normal: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  High: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  Urgent: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
};

export function formatSupportDate(value: string) {
  return new Date(value).toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });
}

export function TicketStatus({ status }: { status: SupportTicket['status'] }) {
  const color = status === 'Closed'
    ? 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-200'
    : status === 'Answered'
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
      : 'bg-violet-50 text-brand-ink dark:bg-violet-500/15';
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>{ticketStatusLabels[status]}</span>;
}

type TicketConversationProps = {
  selectedTicket: SupportTicket;
  messages: TicketMessage[];
  isAdmin: boolean;
  isTeacher: boolean;
  detailLoading: boolean;
  saving: boolean;
  sending: boolean;
  error: string;
  draft: string;
  draftError: string;
  chatRef: RefObject<HTMLDivElement | null>;
  draftTextareaRef: RefObject<HTMLTextAreaElement | null>;
  conversationHeadingRef: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
  onToggleStatus: () => void;
  onSendMessage: (event: FormEvent<HTMLFormElement>) => void;
  onDraftChange: (value: string) => void;
};

export default function TicketConversation({
  selectedTicket,
  messages,
  isAdmin,
  isTeacher,
  detailLoading,
  saving,
  sending,
  error,
  draft,
  draftError,
  chatRef,
  draftTextareaRef,
  conversationHeadingRef,
  onClose,
  onToggleStatus,
  onSendMessage,
  onDraftChange,
}: TicketConversationProps) {
  const teacherIsRespondingToStudent = isTeacher && selectedTicket.user?.role === 'Student';

  return (
    <section aria-label={isAdmin ? 'گفت‌وگوی تیکت' : undefined} className={`overflow-hidden rounded-2xl border border-violet-200/50 bg-white/90 shadow-sm dark:border-violet-400/20 dark:bg-slate-900/85 ${isAdmin ? 'flex h-[clamp(29rem,66dvh,48rem)] min-w-0 flex-col' : ''}`}>
      {isAdmin && (
        <div className="border-b border-violet-100 px-3 py-2 dark:border-violet-400/15 @[42rem]:hidden">
          <PanelBack label="بازگشت به تیکت‌ها" onClick={onClose} disabled={saving || sending} />
        </div>
      )}
      <div className={`flex shrink-0 flex-wrap items-start justify-between gap-2 border-b border-violet-100 dark:border-violet-400/15 ${isAdmin ? 'px-3 py-3 sm:px-5' : 'px-5 py-5 sm:px-7'}`}>
        <div className="min-w-0">
          {isAdmin && <h2 ref={conversationHeadingRef} tabIndex={-1} className="mb-1 [overflow-wrap:anywhere] text-base font-bold text-slate-900 focus-visible:outline-brand-500 dark:text-white">{selectedTicket.subject}</h2>}
          <p className="w-fit max-w-full [overflow-wrap:anywhere] text-xs font-semibold text-brand-ink" dir="ltr">{selectedTicket.trackingCode}</p>
          {(isAdmin || isTeacher) && selectedTicket.user && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{isAdmin ? (selectedTicket.user.role === 'Student' ? 'دانشجو' : 'مدرس') : 'دانشجو'}: {selectedTicket.user.name || selectedTicket.user.username || 'بدون نام'}</p>}
          {!isAdmin && <h2 className="mt-1 break-words text-lg font-bold text-slate-900 dark:text-white">{selectedTicket.subject}</h2>}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{ticketCategoryLabels[selectedTicket.category]}</span>
            <span>·</span>
            <span className={`rounded-full px-2.5 py-1 ${priorityColor[selectedTicket.priority]}`}>اولویت {ticketPriorityLabels[selectedTicket.priority]}</span>
            <span>·</span><span>{formatSupportDate(selectedTicket.createdAt)}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TicketStatus status={selectedTicket.status} />
          <button type="button" disabled={saving || sending || detailLoading} onClick={() => void onToggleStatus()} className="rounded-xl border border-violet-200 px-3 py-2 text-xs font-semibold text-brand-ink hover:bg-violet-50 disabled:opacity-50 dark:border-violet-400/25 dark:hover:bg-violet-500/15">{selectedTicket.status === 'Closed' ? 'بازکردن تیکت' : 'بستن تیکت'}</button>
          {isAdmin && <button type="button" aria-label="بستن پنل گفت‌وگو" onClick={onClose} disabled={saving || sending} className="hidden size-9 place-items-center rounded-lg text-slate-600 hover:bg-violet-50 focus-visible:outline-brand-500 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-violet-500/15 @[42rem]:grid"><X size={17} aria-hidden="true" /></button>}
        </div>
      </div>
      <div ref={chatRef} role="log" aria-label="پیام‌های تیکت" className={`overflow-y-auto bg-violet-50/20 dark:bg-slate-950/20 ${isAdmin ? 'panel-scrollbar min-h-0 flex-1 space-y-2 overscroll-contain px-3 py-3 sm:px-5' : 'max-h-[55dvh] min-h-72 space-y-4 px-5 py-5 sm:px-7'}`}>
        {detailLoading ? <Spinner label="در حال دریافت پیام‌ها…" compact /> : messages.map((message, index) => {
          const mine = (isAdmin || teacherIsRespondingToStudent) ? message.fromStaff : !message.fromStaff;
          const sentAt = new Date(message.createdAt);
          const day = isAdmin ? sentAt.toLocaleDateString('fa-IR', { dateStyle: 'medium' }) : '';
          const startsDay = isAdmin && (index === 0 || day !== new Date(messages[index - 1].createdAt).toLocaleDateString('fa-IR', { dateStyle: 'medium' }));
          return (
            <Fragment key={message.id}>
              {startsDay && <p className="my-2 flex items-center gap-3 text-center text-xs text-slate-600 before:h-px before:flex-1 before:bg-violet-100 after:h-px after:flex-1 after:bg-violet-100 dark:text-slate-300 dark:before:bg-violet-400/15 dark:after:bg-violet-400/15">{day}</p>}
              <div className={`flex ${mine ? 'justify-start' : 'justify-end'}`}>
                <div className={`max-w-[85%] rounded-[1.35rem] border sm:max-w-[75%] ${isAdmin ? 'px-3 py-2' : 'px-4 py-3'} ${mine
                  ? 'border-violet-200/70 bg-gradient-to-br from-violet-100 via-[#f5f0ff] to-[#fbfaff] text-slate-800 shadow-[0_6px_18px_rgba(91,59,173,0.09)] dark:border-violet-400/20 dark:from-violet-500/20 dark:via-violet-500/10 dark:to-slate-900 dark:text-white dark:shadow-[0_6px_18px_rgba(0,0,0,0.12)]'
                  : 'border-slate-200/80 bg-gradient-to-br from-white to-slate-50 text-slate-800 shadow-[0_4px_14px_rgba(15,23,42,0.06)] dark:border-slate-700 dark:from-slate-800 dark:to-slate-800 dark:text-white dark:shadow-none'}`}>
                  <p className={`text-[11px] font-bold ${isAdmin ? 'opacity-75' : 'mb-2 opacity-70'}`}>{message.fromStaff ? (isAdmin ? 'پشتیبانی' : isTeacher ? (teacherIsRespondingToStudent ? 'مدرس' : 'پشتیبانی') : selectedTicket.assignedInstructorId ? 'مدرس / پشتیبانی' : 'پشتیبانی') : isAdmin ? (selectedTicket.user?.role === 'Student' ? 'دانشجو' : 'مدرس') : teacherIsRespondingToStudent ? 'دانشجو' : 'شما'}</p>
                  <p dir="auto" className={`whitespace-pre-wrap [overflow-wrap:anywhere] text-sm ${isAdmin ? 'leading-6' : 'leading-7'}`}>{message.body}</p>
                  <time className={`block text-left ${isAdmin ? 'mt-1 text-[11px] text-slate-600 dark:text-slate-300' : 'mt-2 text-[10px] opacity-60'}`} dateTime={message.createdAt}>{isAdmin ? sentAt.toLocaleTimeString('fa-IR', { timeStyle: 'short' }) : formatSupportDate(message.createdAt)}</time>
                </div>
              </div>
            </Fragment>
          );
        })}
      </div>
      <form noValidate onSubmit={e => void onSendMessage(e)} className={`shrink-0 border-t border-violet-100 dark:border-violet-400/15 ${isAdmin ? 'px-3 py-3 sm:px-5' : 'px-5 py-4 sm:px-7'}`}>
        {isAdmin && error && <p role="alert" className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
        {selectedTicket.status === 'Closed' ? (
          <p className="text-sm text-slate-500">این تیکت بسته شده است. برای ادامه گفتگو ابتدا آن را باز کنید.</p>
        ) : (
          <div dir="rtl" className="flex items-end gap-3">
            <div className="min-w-0 flex-1">
              <div className={`rounded-2xl border bg-white p-1 shadow-sm transition duration-200 hover:border-violet-300 hover:shadow-md focus-within:border-violet-400 focus-within:shadow-[0_4px_16px_rgba(124,58,237,0.10)] dark:bg-slate-800 dark:hover:border-violet-300/40 ${draftError ? 'border-rose-500 dark:border-rose-400' : 'border-violet-200/70 dark:border-violet-400/25'}`}>
                <textarea
                  ref={draftTextareaRef}
                  aria-label="پاسخ به تیکت"
                  aria-invalid={Boolean(draftError)}
                  aria-describedby={draftError ? 'support-reply-error' : undefined}
                  readOnly={isAdmin && sending}
                  value={draft}
                  onChange={e => {
                    onDraftChange(e.target.value);
                  }}
                  maxLength={2000}
                  rows={1}
                  placeholder="پاسخ خود را بنویسید…"
                  className="block max-h-32 min-h-11 w-full resize-none overflow-y-hidden border-0 bg-transparent px-3 py-2.5 text-right text-sm leading-6 text-slate-800 outline-none placeholder:text-slate-400 focus:border-0 focus:outline-none focus:ring-0 dark:text-white dark:placeholder:text-slate-400"
                />
              </div>
              {draftError && (
                <p id="support-reply-error" role="alert" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-300">
                  {draftError}
                </p>
              )}
            </div>
            <button type="submit" disabled={sending || saving || detailLoading} className="ui-primary-gradient inline-flex h-12 min-h-12 shrink-0 items-center justify-center gap-2 self-end rounded-xl px-4 text-sm font-bold text-white shadow-sm transition hover:brightness-105 disabled:opacity-40">
              <Send size={16} aria-hidden="true"/>
              <span>{sending ? 'ارسال…' : 'ارسال'}</span>
            </button>
          </div>
        )}
      </form>
    </section>
  );
}
