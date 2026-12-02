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
  'min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-violet-400 focus:ring-4 focus:ring-violet-100/70 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-violet-400 dark:focus:ring-violet-500/10';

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
  const videoInvalid =
    showErrors && (videoType === 'link' ? !videoUrl.trim() : !uploadedFile);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      wide
      label={isEditing ? 'ویرایش جلسه آموزشی' : 'افزودن جلسه آموزشی'}
    >
      <div className="mb-5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="mb-1 text-xs font-bold text-violet-600 dark:text-violet-300">
            مدیریت محتوای آموزشی
          </p>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white sm:text-2xl">
            {isEditing ? 'ویرایش جلسه' : 'افزودن جلسه جدید'}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
            عنوان، ویدیوی آموزشی و فایل‌های موردنیاز این جلسه را ثبت کنید.
          </p>
        </div>
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-200">
          <Video size={22} aria-hidden="true" />
        </span>
      </div>

      <form
        onSubmit={(event) => {
          setAttempted(true);
          onSubmit(event);
        }}
        noValidate
        className="space-y-5"
      >
        {validationError && (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-300"
          >
            {validationError}
          </p>
        )}

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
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

          <div className="space-y-2 sm:col-span-2">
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
              className={`${fieldClassName} min-h-24 resize-y leading-7`}
              placeholder="موضوعات و نکات مهم این جلسه را کوتاه توضیح دهید."
            />
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-4 dark:border-slate-700 dark:bg-slate-800/35 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">
                ویدیوی جلسه
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                منبع ویدیو را انتخاب و اطلاعات آن را وارد کنید.
              </p>
            </div>
            <span className="text-xs font-medium text-slate-400">الزامی</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onVideoTypeChange('link')}
              aria-pressed={videoType === 'link'}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 ${
                videoType === 'link'
                  ? 'border-violet-300 bg-violet-100/80 text-violet-800 dark:border-violet-400/40 dark:bg-violet-500/15 dark:text-violet-100'
                  : 'border-slate-200 bg-white text-slate-500 hover:border-violet-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
              }`}
            >
              <Link2 size={16} aria-hidden="true" />
              لینک ویدیو
              {videoType === 'link' && <CheckCircle2 size={15} aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => onVideoTypeChange('upload')}
              aria-pressed={videoType === 'upload'}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 ${
                videoType === 'upload'
                  ? 'border-violet-300 bg-violet-100/80 text-violet-800 dark:border-violet-400/40 dark:bg-violet-500/15 dark:text-violet-100'
                  : 'border-slate-200 bg-white text-slate-500 hover:border-violet-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
              }`}
            >
              <UploadCloud size={16} aria-hidden="true" />
              آپلود فایل
              {videoType === 'upload' && <CheckCircle2 size={15} aria-hidden="true" />}
            </button>
          </div>

          <div className="mt-4">
            {videoType === 'link' ? (
              <div className="space-y-2">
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
                  onChange={(event) => onVideoUrlChange(event.target.value)}
                  className={fieldClassName}
                  placeholder="https://www.aparat.com/v/..."
                />
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  لینک معتبر آپارات یا یوتیوب را وارد کنید.
                </p>
              </div>
            ) : (
              <label
                className={`flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-5 text-center transition-colors ${
                  isUploading
                    ? 'cursor-wait border-violet-200 bg-violet-50/40 text-violet-500 dark:border-violet-400/20 dark:bg-violet-500/5'
                    : videoInvalid
                      ? 'border-rose-300 bg-rose-50/40 text-slate-500 dark:border-rose-400/30 dark:bg-rose-500/5'
                      : 'border-slate-300 bg-white text-slate-500 hover:border-violet-300 hover:bg-violet-50/50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-violet-400/40 dark:hover:bg-violet-500/5'
                }`}
              >
                <span className="grid size-10 place-items-center rounded-xl bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-200">
                  {isUploading ? (
                    <Loader2 size={20} className="animate-spin" />
                  ) : uploadedFile ? (
                    <CheckCircle2 size={20} />
                  ) : (
                    <UploadCloud size={20} />
                  )}
                </span>
                <span className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  {isUploading
                    ? 'در حال آپلود ویدیو...'
                    : uploadedFile
                      ? uploadedFile.fileName
                      : 'برای انتخاب ویدیو کلیک کنید'}
                </span>
                <span className="text-xs text-slate-400 dark:text-slate-500">
                  فایل ویدیویی را از دستگاه خود انتخاب کنید.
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
              <p role="alert" className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-300">
                {videoType === 'link'
                  ? 'لینک ویدیو را وارد کنید.'
                  : 'ابتدا فایل ویدیو را آپلود کنید.'}
              </p>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/90 p-4 dark:border-slate-700 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-white">
                جزوه و فایل‌های پیوست
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                فایل‌های PDF مرتبط با این جلسه را اضافه کنید.
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              اختیاری · {attachments.length.toLocaleString('fa-IR')} فایل
            </span>
          </div>

          {attachments.length > 0 && (
            <ul className="mb-3 space-y-2">
              {attachments.map((file, index) => (
                <li
                  key={file.id ?? file.objectKey}
                  className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 dark:border-slate-700 dark:bg-slate-800/60"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-400/10 dark:text-rose-300">
                    <FileText size={17} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {file.fileName}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-400 dark:text-slate-500">
                      {formatFileSize(file.fileSize)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(index)}
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-400/10 dark:hover:text-rose-300"
                    aria-label={`حذف ${file.fileName}`}
                    title="حذف فایل"
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <label
            className={`flex min-h-16 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-3 text-sm font-semibold transition-colors ${
              isUploadingAttachment
                ? 'cursor-wait border-violet-200 bg-violet-50/40 text-violet-500 dark:border-violet-400/20 dark:bg-violet-500/5'
                : 'border-slate-300 bg-slate-50/50 text-slate-500 hover:border-violet-300 hover:bg-violet-50/50 dark:border-slate-600 dark:bg-slate-800/30 dark:text-slate-400 dark:hover:border-violet-400/40'
            }`}
          >
            {isUploadingAttachment ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <UploadCloud size={17} />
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

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 dark:border-slate-800 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting || isUploading || isUploadingAttachment}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            انصراف
          </button>
          <button
            type="submit"
            disabled={isUploading || isUploadingAttachment || isSubmitting}
            className="ui-primary-gradient inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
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
        </div>
      </form>
    </Modal>
  );
}

export default SessionFormModal;
