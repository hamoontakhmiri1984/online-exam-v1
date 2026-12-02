import {
  FileText,
  Link2,
  Pencil,
  Play,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import type { LessonSession } from '../../../api/lessonApi';

type SessionListItemProps = {
  session: LessonSession;
  index: number;
  isActive: boolean;
  canManage: boolean;
  onSelect: (session: LessonSession) => void;
  onEdit: (session: LessonSession) => void;
  onDelete: (session: LessonSession) => void;
};

function SessionListItem({
  session,
  index,
  isActive,
  canManage,
  onSelect,
  onEdit,
  onDelete,
}: SessionListItemProps) {
  const hasAttachments = session.attachments.length > 0;

  return (
    <article
      className={`group flex min-w-0 items-center gap-2 rounded-2xl border bg-white p-2.5 shadow-sm transition-all duration-200 dark:bg-slate-900 sm:gap-3 sm:p-3 ${
        isActive
          ? 'border-violet-300 bg-violet-50/60 shadow-violet-100/70 dark:border-violet-400/50 dark:bg-violet-500/10 dark:shadow-none'
          : 'border-slate-200/80 hover:border-violet-200 hover:shadow-md hover:shadow-violet-100/50 dark:border-slate-700 dark:hover:border-violet-400/30 dark:hover:shadow-none'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect(session)}
        aria-current={isActive ? 'true' : undefined}
        aria-label={`پخش جلسه ${index + 1}: ${session.title}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500"
      >
        <span
          className={`relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl border sm:size-16 ${
            isActive
              ? 'border-violet-200 bg-gradient-to-br from-violet-100 to-indigo-100 text-violet-700 dark:border-violet-300/20 dark:from-violet-500/20 dark:to-indigo-500/10 dark:text-violet-200'
              : 'border-slate-100 bg-gradient-to-br from-slate-50 to-violet-50 text-slate-500 dark:border-slate-700 dark:from-slate-800 dark:to-slate-800 dark:text-slate-300'
          }`}
        >
          <Video size={23} strokeWidth={1.8} aria-hidden="true" />
          <span className="absolute bottom-1 left-1 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-slate-600 shadow-sm dark:bg-slate-950/80 dark:text-slate-200">
            {(index + 1).toLocaleString('fa-IR')}
          </span>
        </span>

        <span className="min-w-0 flex-1">
          <span className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
              جلسه {(index + 1).toLocaleString('fa-IR')}
            </span>
            {isActive && (
              <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:bg-violet-400/15 dark:text-violet-200">
                در حال پخش
              </span>
            )}
          </span>
          <span className="block truncate text-sm font-bold text-slate-800 transition-colors group-hover:text-violet-800 dark:text-slate-100 dark:group-hover:text-violet-200">
            {session.title}
          </span>
          <span className="mt-1 block truncate text-xs leading-5 text-slate-500 dark:text-slate-400">
            {session.description || 'بدون توضیحات'}
          </span>
          <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 dark:text-slate-500">
            <span className="inline-flex items-center gap-1">
              {session.video.type === 'link' ? (
                <Link2 size={12} aria-hidden="true" />
              ) : (
                <Upload size={12} aria-hidden="true" />
              )}
              {session.video.type === 'link' ? 'لینک ویدیو' : 'فایل ویدیویی'}
            </span>
            {hasAttachments && (
              <span className="inline-flex items-center gap-1">
                <FileText size={12} aria-hidden="true" />
                {session.attachments.length.toLocaleString('fa-IR')} پیوست
              </span>
            )}
          </span>
        </span>

        <span
          className={`grid size-8 shrink-0 place-items-center rounded-full transition-colors ${
            isActive
              ? 'bg-violet-600 text-white shadow-sm shadow-violet-600/20'
              : 'bg-slate-100 text-slate-500 group-hover:bg-violet-100 group-hover:text-violet-700 dark:bg-slate-800 dark:text-slate-300 dark:group-hover:bg-violet-400/15 dark:group-hover:text-violet-200'
          }`}
          aria-hidden="true"
        >
          <Play size={14} fill="currentColor" />
        </span>
      </button>

      {canManage && (
        <div className="flex shrink-0 flex-col items-center gap-1 border-r border-slate-100 pr-2 dark:border-slate-700 sm:flex-row sm:gap-1.5 sm:border-r-0 sm:pr-0">
          <button
            type="button"
            aria-label={`ویرایش ${session.title}`}
            onClick={() => onEdit(session)}
            className="grid size-8 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-violet-50 hover:text-violet-700 focus-visible:outline-2 focus-visible:outline-violet-500 dark:text-slate-400 dark:hover:bg-violet-400/10 dark:hover:text-violet-200"
            title="ویرایش جلسه"
          >
            <Pencil size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`حذف ${session.title}`}
            onClick={() => onDelete(session)}
            className="grid size-8 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-2 focus-visible:outline-rose-500 dark:text-slate-400 dark:hover:bg-rose-400/10 dark:hover:text-rose-300"
            title="حذف جلسه"
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </article>
  );
}

export default SessionListItem;
