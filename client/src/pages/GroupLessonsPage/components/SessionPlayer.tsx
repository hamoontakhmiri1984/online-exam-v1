import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileText,
  Loader2,
  MonitorPlay,
  Video,
} from 'lucide-react';
import type { LessonSession } from '../../../api/lessonApi';
import {
  getAttachmentSignedUrl,
  getSessionVideoSignedUrl,
} from '../../../api/lessonApi';
import { ApiError } from '../../../lib/apiClient';
import { toEmbedUrl } from '../../../utils/video';

type SessionPlayerProps = {
  session: LessonSession | null;
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} بایت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} کیلوبایت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;
}

function SessionPlayer({ session }: SessionPlayerProps) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  const sessionId = session?.id;
  const uploadedVideoKey =
    session?.video.type === 'upload' ? session.video.objectKey : null;

  useEffect(() => {
    setVideoUrl(null);
    setVideoError(null);
    setVideoLoading(false);
    setAttachmentError(null);

    if (!sessionId || !uploadedVideoKey) return;

    let cancelled = false;
    setVideoLoading(true);
    getSessionVideoSignedUrl(sessionId)
      .then(({ url }) => {
        if (!cancelled) setVideoUrl(url);
      })
      .catch((err) => {
        if (!cancelled) {
          setVideoError(
            err instanceof ApiError
              ? err.message
              : 'دریافت لینک ویدیو با خطا مواجه شد',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setVideoLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sessionId, uploadedVideoKey]);

  async function handleDownload(
    attachmentId: string | undefined,
    fileName: string,
  ) {
    if (!attachmentId || downloadingId) return;

    setAttachmentError(null);
    setDownloadingId(attachmentId);
    try {
      const { url } = await getAttachmentSignedUrl(attachmentId);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.rel = 'noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setAttachmentError(
        err instanceof ApiError
          ? err.message
          : 'دریافت لینک فایل با خطا مواجه شد',
      );
    } finally {
      setDownloadingId(null);
    }
  }

  if (!session) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center rounded-3xl border border-dashed border-violet-200 bg-violet-50/40 px-6 text-center dark:border-violet-400/20 dark:bg-violet-500/5">
        <MonitorPlay size={30} className="mb-3 text-violet-500" aria-hidden="true" />
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
          یک جلسه را برای مشاهده انتخاب کنید.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 dark:border-slate-800 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-200">
            <Video size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-800 dark:text-white">
              پخش جلسه
            </p>
            <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
              محتوای آموزشی انتخاب‌شده
            </p>
          </div>
        </div>
        <span className="rounded-full bg-violet-50 px-3 py-1.5 text-[11px] font-bold text-violet-700 dark:bg-violet-400/10 dark:text-violet-200">
          در حال مشاهده
        </span>
      </div>

      <div className="p-3 sm:p-5">
        <div className="mb-4 flex aspect-video items-center justify-center overflow-hidden rounded-2xl bg-slate-950">
          {session.video.type === 'link' ? (
            toEmbedUrl(session.video.url) ? (
              <iframe
                key={session.id}
                src={toEmbedUrl(session.video.url)}
                className="h-full w-full"
                allowFullScreen
                title={session.title}
              />
            ) : (
              <div className="flex flex-col items-center gap-2 px-4 text-center text-sm text-gray-300">
                <AlertTriangle size={22} className="text-rose-400" />
                لینک ویدیو معتبر نیست.
              </div>
            )
          ) : videoLoading ? (
            <Loader2 className="animate-spin text-gray-400" size={30} />
          ) : videoError ? (
            <div className="flex flex-col items-center gap-2 px-4 text-center text-sm text-gray-300">
              <AlertTriangle size={22} className="text-rose-400" />
              {videoError}
            </div>
          ) : videoUrl ? (
            <video
              key={session.id}
              src={videoUrl}
              controls
              className="h-full w-full"
            />
          ) : (
            <Loader2 className="animate-spin text-gray-500" size={26} />
          )}
        </div>

        <div className="flex flex-wrap items-start justify-between gap-3 px-1">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white sm:text-lg">
              {session.title}
            </h2>
            <p className="mt-1 text-sm leading-7 text-slate-500 dark:text-slate-400">
              {session.description || 'برای این جلسه توضیحی ثبت نشده است.'}
            </p>
          </div>
        </div>

        {attachmentError && (
          <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-400/10 dark:text-rose-300">
            {attachmentError}
          </p>
        )}

        {session.attachments.length > 0 && (
          <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">
                فایل‌های پیوست جلسه
              </h3>
              <span className="text-xs text-slate-400 dark:text-slate-500">
                {session.attachments.length.toLocaleString('fa-IR')} فایل
              </span>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {session.attachments.map((file) => (
                <li key={file.id ?? file.objectKey}>
                  <button
                    type="button"
                    onClick={() => handleDownload(file.id, file.fileName)}
                    disabled={!!downloadingId}
                    className="flex min-w-0 w-full items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 text-sm text-slate-700 transition-colors hover:border-violet-200 hover:bg-violet-50/60 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:border-violet-400/30 dark:hover:bg-violet-500/5"
                  >
                    <FileText size={17} className="shrink-0 text-violet-600 dark:text-violet-300" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-right font-medium">
                      {file.fileName}
                    </span>
                    <span className="shrink-0 text-[11px] text-slate-400 dark:text-slate-500">
                      {formatFileSize(file.fileSize)}
                    </span>
                    {downloadingId === file.id ? (
                      <Loader2 size={15} className="shrink-0 animate-spin text-violet-500" />
                    ) : (
                      <Download size={15} className="shrink-0 text-slate-400" aria-hidden="true" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

export default SessionPlayer;
