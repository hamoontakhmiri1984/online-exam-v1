import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Link2,
  Loader2,
  Save,
  Trash2,
  UploadCloud,
  Video,
  X,
} from 'lucide-react';
import Modal from '../../../components/Modal/Modal';
import type { Attachment } from '../../../api/lessonApi';

type UploadedFile = { fileName: string; objectKey: string };

type SessionFormModalProps = {
  isOpen: boolean;
  isEditing: boolean;
  isSubmitting?: boolean;
  title: string;
  onTitleChange: (value: string) => void;
  description: string;
  onDescriptionChange: (value: string) => void;
  videoType: 'link' | 'upload';
  onVideoTypeChange: (type: 'link' | 'upload') => void;
  videoUrl: string;
  onVideoUrlChange: (value: string) => void;
  uploadedFile: UploadedFile | null;
  isUploading: boolean;
  onFileChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  attachments: Attachment[];
  isUploadingAttachment: boolean;
  onAttachmentChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveAttachment: (index: number) => void;
  onSubmit: (event: React.FormEvent) => void;
  validationError?: string | null;
  onClose: () => void;
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} بایت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} کیلوبایت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;
}

const fieldClassName =
  'min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-violet-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-violet-400';

function SessionFormModal({
  isOpen,
  isEditing,
  isSubmitting = false,
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  videoType,
  onVideoTypeChange,
  videoUrl,
  onVideoUrlChange,
  uploadedFile,
  isUploading,
  onFileChange,
  attachments,
  isUploadingAttachment,
  onAttachmentChange,
  onRemoveAttachment,
  onSubmit,
  validationError,
  onClose,
}: SessionFormModalProps) {
  const [attempted, setAttempted] = useState(false);

  useEffect(() => {
    if (!isOpen) setAttempted(false);
  }, [isOpen]);

  const showErrors = attempted || Boolean(validationError);
  const titleInvalid = showErrors && title.trim().length < 2;
  const videoFormatInvalid =
    showErrors &&
    videoType === 'link' &&
    validationError === 'لینک ویدیو نامعتبر است';
  const videoInvalid =
    showErrors &&
    !isUploading &&
    (videoType === 'link'
      ? !videoUrl.trim() || videoFormatInvalid
      : !uploadedFile);
  const hasInlineFieldErrors = titleInvalid || videoInvalid;
  const uploadBusy = isUploading || isUploadingAttachment || isSubmitting;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      wide
      scrollBody
      hideCloseButton
      label={isEditing ? 'ویرایش جلسه آموزشی' : 'افزودن جلسه آموزشی'}
    >
      <div className="flex h-full min-h-0 flex-col" dir="rtl">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-violet-100 px-5 py-4 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-200">
              <Video size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-violet-600 dark:text-violet-300">
                مدیریت محتوای آموزشی
              </p>
              <h2 className="mt-0.5 truncate text-lg font-extrabold text-slate-900 dark:text-white">
                {isEditing ? 'ویرایش جلسه' : 'افزودن جلسه جدید'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنل"
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:border-violet-200 hover:bg-violet-50 hover:text-violet-700 focus-visible:outline-2 focus-visible:outline-violet-500 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-violet-400/10"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <form
          onSubmit={(event) => {
            setAttempted(true);
            onSubmit(event);
          }}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-5">
            <p className="text-xs leading-6 text-slate-500 dark:text-slate-400">
              عنوان، ویدیوی آموزشی و فایل‌های موردنیاز این جلسه را ثبت کنید. فیلدهای ستاره‌دار الزامی هستند.
            </p>

            {validationError && !hasInlineFieldErrors && (
              <p
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-300"
              >
                {validationError}
              </p>
            )}

            <section className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
              <div className="space-y-1.5">
                <label
                  htmlFor="session-title"
                  className="block text-sm font-bold text-slate-700 dark:text-slate-200"
                >
                  عنوان جلسه <span className="text-rose-500">*</span>
                </label>
                <input
                  id="session-title"
                  value={title}
                  aria-invalid={titleInvalid}
                  aria-describedby={titleInvalid ? 'session-title-error' : undefined}
                  onChange={(event) => onTitleChange(event.target.value)}
                  className={fieldClassName}
                  placeholder="مثلاً: جلسه اول ـ مباحث پایه"
                />
                {titleInvalid && (
                  <p
                    id="session-title-error"
                    role="alert"
                    className="text-xs font-medium text-rose-600 dark:text-rose-300"
                  >
                    عنوان جلسه باید حداقل دو حرف باشد.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="session-description"
                  className="block text-sm font-bold text-slate-700 dark:text-slate-200"
                >
                  توضیحات جلسه <span className="font-normal text-slate-400">(اختیاری)</span>
                </label>
                <textarea
                  id="session-description"
                  value={description}
                  onChange={(event) => onDescriptionChange(event.target.value)}
                  rows={3}
                  className={`${fieldClassName} resize-y leading-6`}
                  placeholder="موضوعات و نکات مهم این جلسه را کوتاه توضیح دهید."
                />
              </div>
            </section>

            <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">
                    ویدیوی جلسه <span className="text-rose-500">*</span>
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    منبع ویدیو را انتخاب کنید.
                  </p>
                </div>
                <Video size={19} className="shrink-0 text-violet-500" aria-hidden="true" />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onVideoTypeChange('link')}
                  aria-pressed={videoType === 'link'}
                  className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 ${
                    videoType === 'link'
                      ? 'border-violet-300 bg-violet-100 text-violet-800 dark:border-violet-400/40 dark:bg-violet-500/15 dark:text-violet-100'
                      : 'border-slate-200 bg-white text-slate-500 hover:border-violet-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                  }`}
                >
                  <Link2 size={14} aria-hidden="true" />
                  لینک ویدیو
                  {videoType === 'link' && <CheckCircle2 size={13} aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  onClick={() => onVideoTypeChange('upload')}
                  aria-pressed={videoType === 'upload'}
                  className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 ${
                    videoType === 'upload'
                      ? 'border-violet-300 bg-violet-100 text-violet-800 dark:border-violet-400/40 dark:bg-violet-500/15 dark:text-violet-100'
                      : 'border-slate-200 bg-white text-slate-500 hover:border-violet-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                  }`}
                >
                  <UploadCloud size={14} aria-hidden="true" />
                  آپلود فایل
                  {videoType === 'upload' && <CheckCircle2 size={13} aria-hidden="true" />}
                </button>
              </div>

              {videoType === 'link' ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="session-video-url"
                    className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                  >
                    آدرس ویدیو
                  </label>
                  <input
                    id="session-video-url"
                    type="url"
                    dir="ltr"
                    value={videoUrl}
                    aria-label="لینک ویدیو"
                    aria-invalid={videoInvalid}
                    aria-describedby={videoInvalid ? 'session-video-error' : undefined}
                    onChange={(event) => onVideoUrlChange(event.target.value)}
                    className={fieldClassName}
                    placeholder="https://www.aparat.com/v/..."
                  />
                </div>
              ) : (
                <label
                  className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-4 text-center text-xs font-semibold transition-colors ${
                    isUploading
                      ? 'cursor-wait border-violet-200 bg-violet-50 text-violet-500'
                      : videoInvalid
                        ? 'border-rose-300 bg-rose-50 text-slate-500'
                        : 'border-slate-300 bg-white text-slate-500 hover:border-violet-300 hover:bg-violet-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-400'
                  }`}
                >
                  {isUploading ? (
                    <Loader2 size={19} className="animate-spin" />
                  ) : uploadedFile ? (
                    <CheckCircle2 size={19} className="text-emerald-500" />
                  ) : (
                    <UploadCloud size={19} />
                  )}
                  <span className="max-w-full truncate">
                    {isUploading
                      ? 'در حال آپلود ویدیو...'
                      : uploadedFile
                        ? uploadedFile.fileName
                        : 'برای انتخاب فایل ویدیو کلیک کنید'}
                  </span>
                  <input
                    type="file"
                    accept="video/*"
                    onChange={onFileChange}
                    disabled={isUploading}
                    className="sr-only"
                  />
                </label>
              )}

              {videoInvalid && (
                <p
                  id="session-video-error"
                  role="alert"
                  className="text-xs font-medium text-rose-600 dark:text-rose-300"
                >
                  {videoType === 'link'
                    ? videoFormatInvalid
                      ? 'لینک ویدیو معتبر نیست؛ لینک آپارات یا یوتیوب را وارد کنید.'
                      : 'لینک ویدیو را وارد کنید.'
                    : 'ابتدا فایل ویدیو را آپلود کنید.'}
                </p>
              )}
              {videoType === 'link' && (
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  لینک معتبر آپارات یا یوتیوب را وارد کنید.
                </p>
              )}
            </section>

            <section className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">
                    جزوه و فایل‌های پیوست
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    فایل‌های PDF مرتبط با جلسه (اختیاری)
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  {attachments.length.toLocaleString('fa-IR')} فایل
                </span>
              </div>

              {attachments.length > 0 && (
                <ul className="space-y-2">
                  {attachments.map((file, index) => (
                    <li
                      key={file.id ?? file.objectKey}
                      className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-400/10 dark:text-rose-300">
                        <FileText size={15} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {file.fileName}
                        </span>
                        <span className="block text-[10px] text-slate-400 dark:text-slate-500">
                          {formatFileSize(file.fileSize)}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveAttachment(index)}
                        className="grid size-7 shrink-0 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-400/10 dark:hover:text-rose-300"
                        aria-label={`حذف ${file.fileName}`}
                        title="حذف فایل"
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <label
                className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed px-3 py-2 text-sm font-semibold transition-colors ${
                  isUploadingAttachment
                    ? 'cursor-wait border-violet-200 bg-violet-50 text-violet-500'
                    : 'border-slate-300 bg-slate-50 text-slate-500 hover:border-violet-300 hover:bg-violet-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {isUploadingAttachment ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <UploadCloud size={16} />
                )}
                {isUploadingAttachment ? 'در حال آپلود فایل...' : 'افزودن فایل PDF'}
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={onAttachmentChange}
                  disabled={isUploadingAttachment}
                  className="sr-only"
                />
              </label>
            </section>
          </div>

          <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-100 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={uploadBusy}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={uploadBusy}
              className="ui-primary-gradient inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {uploadBusy ? (
                <Loader2 size={17} className="animate-spin" />
              ) : (
                <Save size={17} aria-hidden="true" />
              )}
              {isSubmitting
                ? 'در حال ذخیره…'
                : isEditing
                  ? 'ذخیره تغییرات'
                  : 'افزودن جلسه'}
            </button>
          </footer>
        </form>
      </div>
    </Modal>
  );
}

export default SessionFormModal;
