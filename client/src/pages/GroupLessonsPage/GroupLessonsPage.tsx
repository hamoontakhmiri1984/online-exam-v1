import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, Plus, Video, XCircle } from 'lucide-react';
import AppLayout from '../../components/AppLayout/AppLayout';
import EmptyState from '../../components/EmptyState/EmptyState';
import LearningPageLayout from '../../components/LearningPageLayout/LearningPageLayout';
import PanelBack from '../../components/PanelBack/PanelBack';
import Spinner from '../../components/Spinner/Spinner';
import Toast from '../../components/Toast/Toast';
import { getCurrentUser } from '../../api/authApi';
import { getGroupById, type Group } from '../../api/groupApi';
import type { LessonSession } from '../../api/lessonApi';
import { MANAGEMENT_ROLES } from '../../constants/roles';
import useLessonSessions from '../../hooks/useLessonSessions';
import useSessionFormModal from '../../hooks/useSessionFormModal';
import DeleteSessionModal from './components/DeleteSessionModal';
import SessionFormModal from './components/SessionFormModal';
import SessionListItem from './components/SessionListItem';
import SessionPlayer from './components/SessionPlayer';

function GroupLessonsPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const currentUser = getCurrentUser();
  const canManage =
    !!currentUser && MANAGEMENT_ROLES.includes(currentUser.role);

  const [group, setGroup] = useState<Group | null>(null);
  const [groupLoading, setGroupLoading] = useState(true);

  useEffect(() => {
    if (!groupId) {
      setGroupLoading(false);
      return;
    }

    let cancelled = false;
    setGroupLoading(true);

    getGroupById(groupId)
      .then((data) => {
        if (!cancelled) setGroup(data ?? null);
      })
      .catch(() => {
        if (!cancelled) setGroup(null);
      })
      .finally(() => {
        if (!cancelled) setGroupLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [groupId]);

  const hasGroupAccess =
    !!group &&
    !!currentUser &&
    (currentUser.role === 'SuperAdmin' ||
      (currentUser.role === 'Instructor' &&
        group.instructorId === currentUser.id) ||
      (currentUser.role === 'Student' &&
        group.studentIds.includes(currentUser.id)));

  const [deleteTarget, setDeleteTarget] = useState<LessonSession | null>(null);

  const {
    sessions,
    loading,
    error,
    clearError,
    activeSession,
    setActiveSession,
    addItem,
    updateItem,
    deleteItem,
  } = useLessonSessions({
    groupId,
    enabled: !groupLoading && hasGroupAccess,
  });

  const form = useSessionFormModal({
    groupId,
    category: group?.category,
    addItem,
    updateItem,
  });

  async function confirmDelete() {
    if (!deleteTarget) return;
    await deleteItem(deleteTarget.id);
    setDeleteTarget(null);
  }

  return (
    <AppLayout title={group ? `درس ${group.name}` : 'درس'}>
      {error && (
        <Toast
          message={error}
          tone="danger"
          icon={XCircle}
          onDismiss={clearError}
        />
      )}
      {form.validationError && (
        <Toast
          message={form.validationError}
          tone="warning"
          icon={AlertTriangle}
          onDismiss={form.dismissValidationError}
        />
      )}

      <div className="mx-auto max-w-6xl space-y-5" dir="rtl">
        <PanelBack
          onClick={() => navigate('/lessons')}
          label="بازگشت به درس‌ها"
        />

        {groupLoading ? (
          <Spinner />
        ) : !hasGroupAccess || !group ? (
          <div className="rounded-2xl border border-rose-100 bg-white p-8 text-center text-sm text-gray-500 shadow-sm dark:border-rose-400/15 dark:bg-gray-900 dark:text-gray-400">
            دسترسی به این گروه برای شما مجاز نیست.
          </div>
        ) : loading ? (
          <Spinner />
        ) : (
          <LearningPageLayout
            eyebrow="مدیریت محتوای آموزشی"
            title={group.name}
            description="ویدیوها، جزوه‌ها و فایل‌های هر جلسه را یکجا مشاهده و مدیریت کنید."
            icon={Video}
            actions={
              canManage ? (
                <button
                  type="button"
                  onClick={form.openAdd}
                  className="ui-primary-gradient inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold"
                >
                  <Plus size={18} aria-hidden="true" />
                  جلسه جدید
                </button>
              ) : undefined
            }
          >
            {sessions.length === 0 ? (
              <EmptyState
                icon={Video}
                title="هنوز جلسه‌ای برای این درس ثبت نشده"
                description={
                  canManage
                    ? 'برای شروع، از دکمه «جلسه جدید» استفاده کنید و اولین محتوای آموزشی را اضافه کنید.'
                    : 'پس از افزودن جلسه توسط مدرس، ویدیوها و فایل‌های آموزشی اینجا نمایش داده می‌شوند.'
                }
              />
            ) : (
              <div className="space-y-6">
                <SessionPlayer session={activeSession ?? sessions[0]} />

                <section className="space-y-3" aria-label="فهرست جلسات درس">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-800 dark:text-white">
                        جلسات این درس
                      </h2>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        برای پخش هر جلسه، آن را از فهرست انتخاب کنید.
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-bold text-violet-700 dark:border-violet-400/20 dark:bg-violet-400/10 dark:text-violet-200">
                      <Video size={14} aria-hidden="true" />
                      {sessions.length.toLocaleString('fa-IR')} جلسه
                    </span>
                  </div>

                  <div className="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2">
                    {sessions.map((session, index) => (
                      <SessionListItem
                        key={session.id}
                        session={session}
                        index={index}
                        isActive={activeSession?.id === session.id}
                        canManage={canManage}
                        onSelect={setActiveSession}
                        onEdit={form.openEdit}
                        onDelete={setDeleteTarget}
                      />
                    ))}
                  </div>
                </section>
              </div>
            )}
          </LearningPageLayout>
        )}
      </div>

      <SessionFormModal
        isOpen={form.isOpen}
        isEditing={!!form.editingId}
        title={form.title}
        onTitleChange={form.setTitle}
        description={form.description}
        isSubmitting={form.isSubmitting}
        onDescriptionChange={form.setDescription}
        videoType={form.videoType}
        onVideoTypeChange={form.setVideoType}
        videoUrl={form.videoUrl}
        onVideoUrlChange={form.setVideoUrl}
        uploadedFile={form.uploadedFile}
        isUploading={form.isUploading}
        onFileChange={form.handleFileChange}
        attachments={form.attachments}
        isUploadingAttachment={form.isUploadingAttachment}
        onAttachmentChange={form.handleAttachmentChange}
        onRemoveAttachment={form.removeAttachment}
        onSubmit={form.handleSubmit}
        validationError={form.validationError}
        onClose={form.close}
      />

      <DeleteSessionModal
        isOpen={!!deleteTarget}
        sessionTitle={deleteTarget?.title}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </AppLayout>
  );
}

export default GroupLessonsPage;
