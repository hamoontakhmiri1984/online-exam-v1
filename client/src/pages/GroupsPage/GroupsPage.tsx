import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Users, Plus, XCircle, AlertTriangle } from 'lucide-react';
import {
  getGroupsPage,
  addGroup,
  updateGroup,
  deleteGroup,
  regenerateJoinCode,
  type Group,
} from '../../api/groupApi';
import { getCurrentUser } from '../../api/authApi';
import { ApiError } from '../../lib/apiClient';
import { getStudents, type Student } from '../../api/studentApi';
import { getRemainingGroupQuota } from '../../api/subscriptionApi';
import { getAdminInstructors, type InstructorSummary } from '../../api/adminInstructorApi';
import { collectListPages } from '../../lib/listPagination';
import { queryKeys } from '../../lib/queryKeys';
import usePagedCrud from '../../hooks/usePagedCrud';
import ListPagination from '../../components/ListPagination/ListPagination';
import useGroupFormModal from '../../hooks/useGroupFormModal';
import useInstructorPlanLimit from '../../hooks/useInstructorPlanLimit';
import AppLayout from '../../components/AppLayout/AppLayout';
import LearningPageLayout from '../../components/LearningPageLayout/LearningPageLayout';
import Spinner from '../../components/Spinner/Spinner';
import Toast from '../../components/Toast/Toast';
import EmptyState from '../../components/EmptyState/EmptyState';
import GroupCard from './components/GroupCard';
import GroupFormModal from './components/GroupFormModal';
import DeleteGroupModal from './components/DeleteGroupModal';
import PlanLimitModal from './components/PlanLimitModal';

function GroupsPage() {
  const currentUser = getCurrentUser();
  const isAdmin = currentUser?.role === 'SuperAdmin';

  const {
    items: groups,
    loading,
    error,
    clearError,
    addItem,
    updateItem,
    deleteItem,
    patchItem,
    page, pageSize, total, q, setPage, setSearch,
  } = usePagedCrud<Group, Omit<Group, 'id' | 'joinCode'>>({
    getPage: getGroupsPage,
    add: addGroup,
    update: updateGroup,
    remove: deleteGroup,
  });

  const visibleGroups =
    currentUser?.role === 'SuperAdmin'
      ? groups
      : groups.filter((g) => g.instructorId === currentUser?.id);

  const [instructorsNotice, setInstructorsNotice] = useState('');
  const [instructorsQueryErrorDismissed, setInstructorsQueryErrorDismissed] = useState(false);

  const instructorsQuery = useQuery({
    queryKey: queryKeys.groups.approvedInstructors,
    queryFn: () =>
      collectListPages((query) => getAdminInstructors(query, 'Approved', 'name')),
    enabled: isAdmin,
    staleTime: 60_000,
  });
  const studentsQuery = useQuery({
    queryKey: queryKeys.groups.students(currentUser?.id ?? 'anonymous'),
    queryFn: getStudents,
    enabled: !isAdmin && Boolean(currentUser?.id),
    staleTime: 60_000,
  });

  const instructors = instructorsQuery.data ?? [];
  const instructorsLoading = isAdmin && instructorsQuery.isPending;
  const queryInstructorsError =
    isAdmin && instructorsQuery.isError && !instructorsQueryErrorDismissed
      ? instructorsQuery.error instanceof Error
        ? instructorsQuery.error.message
        : 'دریافت فهرست مدرس‌ها ناموفق بود.'
      : '';
  const instructorsError = instructorsNotice || queryInstructorsError;
  const students: Student[] = studentsQuery.data ?? [];

  useEffect(() => {
    setInstructorsQueryErrorDismissed(false);
  }, [instructorsQuery.errorUpdatedAt]);

  const [deleteTarget, setDeleteTarget] = useState<Group | null>(null);
  const [copiedGroupId, setCopiedGroupId] = useState<string | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);

  const planLimit = useInstructorPlanLimit({
    isGated: currentUser?.role === 'Instructor',
    fetchQuota: () => getRemainingGroupQuota(currentUser?.id ?? ''),
  });

  const form = useGroupFormModal({
    instructorId: currentUser?.id ?? '',
    isAdmin,
    addItem,
    updateItem,
  });

  async function handleCopyCode(group: Group) {
    try {
      await navigator.clipboard.writeText(group.joinCode);
      setCopiedGroupId(group.id);
      setTimeout(() => setCopiedGroupId(null), 1500);
    } catch {}
  }

  async function handleRegenerateCode(group: Group) {
    setRegeneratingId(group.id);
    setCodeError(null);
    try {
      const updated = await regenerateJoinCode(group.id);
      patchItem(updated);
    } catch (err) {
      setCodeError(
        err instanceof ApiError
          ? err.message
          : 'ساخت کد عضویت جدید با خطا مواجه شد'
      );
    } finally {
      setRegeneratingId(null);
    }
  }

  async function openAddModal() {
    if (isAdmin && (instructorsLoading || instructors.length === 0)) {
      setInstructorsNotice(instructorsLoading
        ? 'فهرست مدرس‌ها هنوز دریافت نشده است.'
        : 'برای ساخت گروه، دست‌کم یک مدرس تأییدشده لازم است.');
      return;
    }
    if (await planLimit.ensureAllowed()) form.openAdd();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    await deleteItem(deleteTarget.id);
    setDeleteTarget(null);
  }

  return (
    <AppLayout title="گروه‌ها">
      {error && (
        <Toast
          message={error}
          tone="danger"
          icon={XCircle}
          onDismiss={clearError}
        />
      )}
      {instructorsError && (
        <Toast
          message={instructorsError}
          tone="warning"
          icon={AlertTriangle}
          onDismiss={() => {
            setInstructorsNotice('');
            setInstructorsQueryErrorDismissed(true);
          }}
        />
      )}
      {codeError && (
        <Toast
          message={codeError}
          tone="danger"
          icon={XCircle}
          onDismiss={() => setCodeError(null)}
        />
      )}
      <LearningPageLayout
        eyebrow="مدیریت کلاس‌ها"
        title="گروه‌ها"
        description="گروه‌های آموزشی را بسازید، اعضا را مدیریت کنید و کد عضویت را در اختیار دانشجویان قرار دهید."
        icon={Users}
        actions={
          <button
            type="button"
            onClick={openAddModal}
            disabled={planLimit.checkingLimit || (isAdmin && (instructorsLoading || instructors.length === 0))}
            className="ui-primary-gradient inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold disabled:cursor-wait disabled:opacity-50"
          >
            <Plus size={18} aria-hidden="true" />
            گروه جدید
          </button>
        }
      >
        <ListPagination {...{ page, pageSize, total, loading, q, setPage, setSearch }} />
        {loading ? (
          <Spinner />
        ) : visibleGroups.length === 0 ? (
          <EmptyState
            icon={Users}
            title="هنوز گروهی نساخته‌اید"
            description="برای شروع یک گروه آموزشی بسازید؛ سپس دانشجویان را اضافه کنید و آزمون‌ها و درس‌ها را به آن اختصاص دهید."
            action={{ label: '+ گروه جدید', onClick: openAddModal }}
          />
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-4">
            {visibleGroups.map((group) => (
              <GroupCard
                key={group.id}
                group={group}
                isCopied={copiedGroupId === group.id}
                isRegenerating={regeneratingId === group.id}
                onCopyCode={handleCopyCode}
                onRegenerateCode={handleRegenerateCode}
                onEdit={form.openEdit}
                onDelete={setDeleteTarget}
              />
            ))}
          </div>
        )}
      </LearningPageLayout>

      <GroupFormModal
        isOpen={form.isOpen}
        isEditing={!!form.editingId}
        isAdmin={isAdmin}
        instructors={instructors.map((instructor) => ({
          id: instructor.id,
          name: instructor.name,
          username: instructor.username,
        }))}
        instructorsLoading={instructorsLoading}
        instructorId={form.selectedInstructorId}
        onInstructorChange={form.setSelectedInstructorId}
        name={form.name}
        onNameChange={form.setName}
        category={form.category}
        onCategoryChange={form.setCategory}
        cardColor={form.cardColor}
        onCardColorChange={form.setCardColor}
        students={students}
        studentIds={form.studentIds}
        onToggleStudent={form.toggleStudent}
        onSubmit={form.handleSubmit}
        validationError={form.validationError}
        onClose={form.close}
      />

      <DeleteGroupModal
        isOpen={!!deleteTarget}
        groupName={deleteTarget?.name}
        onConfirm={confirmDelete}
        onClose={() => setDeleteTarget(null)}
      />

      <PlanLimitModal
        quota={planLimit.limitQuota}
        onClose={planLimit.dismissLimit}
      />
    </AppLayout>
  );
}

export default GroupsPage;
