import PanelBack from '../../components/PanelBack/PanelBack';
import Spinner from '../../components/Spinner/Spinner';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Headphones, MessageSquareText, Plus, Ticket } from 'lucide-react';
import TicketConversation, {
  formatSupportDate as fmt,
  priorityColor,
  TicketStatus as Status,
} from './components/TicketConversation';
import TicketCreateModal, {
  type CreateTicketMode,
} from './components/TicketCreateModal';
import AdminTicketInbox from './components/AdminTicketInbox';
import AppLayout from '../../components/AppLayout/AppLayout';
import ContentPageHeader from '../../components/ContentPageHeader/ContentPageHeader';
import DataTable from '../../components/AdminUI/DataTable';
import { useAuth } from '../../context/AuthContext';
import {
  createSupportTicket, getAdminSupportTickets, getMyTickets,
  getAssignedStudentTickets, getStudentInstructors, getTeacherStudents,
  getTicket, getTicketMessages,
  postTicketMessage, updateTicketStatus,
  ticketCategoryLabels, ticketPriorityLabels,
  type SupportTicket, type AvailableInstructor, type AvailableStudent, type TicketMessage,
  type TicketCategory, type TicketPriority,
} from '../../api/supportTicketApi';

export default function SupportPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'SuperAdmin';
  const isTeacher = user?.role === 'Instructor';
  const isStudent = user?.role === 'Student';
  const [waitingOnly, setWaitingOnly] = useState(false);
  const [adminTicketView, setAdminTicketView] = useState<'Instructor' | 'Student'>('Instructor');
  const [hasMore, setHasMore] = useState(false);
  const [ticketView, setTicketView] = useState<'mine' | 'students'>('mine');
  const [availableInstructors, setAvailableInstructors] = useState<AvailableInstructor[]>([]);
  const [assigneeId, setAssigneeId] = useState('');
  const [teacherStudents, setTeacherStudents] = useState<AvailableStudent[]>([]);
  const [teacherStudentsLoading, setTeacherStudentsLoading] = useState(false);
  const [teacherStudentsError, setTeacherStudentsError] = useState('');
  const [targetStudentId, setTargetStudentId] = useState('');
  const [createMode, setCreateMode] = useState<CreateTicketMode>('own-ticket');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [subjectError, setSubjectError] = useState('');
  const [category, setCategory] = useState<TicketCategory>('Technical');
  const [priority, setPriority] = useState<TicketPriority>('Normal');
  const [body, setBody] = useState('');
  const [bodyError, setBodyError] = useState('');
  const [draft, setDraft] = useState('');
  const [draftError, setDraftError] = useState('');
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const chatRef = useRef<HTMLDivElement>(null);
  const draftTextareaRef = useRef<HTMLTextAreaElement>(null);
  const pendingId = useRef<string | null>(null);
  const inboxHeadingRef = useRef<HTMLHeadingElement>(null);
  const conversationHeadingRef = useRef<HTMLHeadingElement>(null);
  const ticketTriggerRef = useRef<HTMLButtonElement | null>(null);
  const restoreInboxFocus = useRef(false);
  const selectedTicketId = selectedTicket?.id;

  const detailRequest = useRef(0);

  useEffect(() => {
    if (!isStudent) return;
    let active = true;
    getStudentInstructors()
      .then(items => {
        if (!active) return;
        setAvailableInstructors(items);
        setAssigneeId(previous => items.some(item => item.id === previous) ? previous : items.length === 1 ? items[0].id : '');
      })
      .catch(() => { if (active) setError('دریافت فهرست مدرس‌ها ممکن نشد.'); });
    return () => { active = false; };
  }, [isStudent]);

  useEffect(() => {
    if (!isTeacher) return;
    let active = true;
    setTeacherStudentsLoading(true);
    setTeacherStudentsError('');
    getTeacherStudents()
      .then(items => { if (active) setTeacherStudents(items); })
      .catch(err => {
        if (active) setTeacherStudentsError(err instanceof Error ? err.message : 'دریافت فهرست دانشجویان ممکن نشد.');
      })
      .finally(() => { if (active) setTeacherStudentsLoading(false); });
    return () => { active = false; };
  }, [isTeacher]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setListError('');
    const run = async () => {
      try {
        if (isAdmin) {
          const result = await getAdminSupportTickets(page, waitingOnly, adminTicketView);
          if (!active) return;
          if (page > 0 && result.items.length === 0) {
            setPage(page - 1);
            return;
          }
          setTickets(result.items);
          setHasMore(result.hasMore);
        } else {
          const items = isTeacher && ticketView === 'students'
            ? await getAssignedStudentTickets(page)
            : await getMyTickets(page);
          if (active) setTickets(items);
        }
      } catch (err) {
        if (active) setListError(err instanceof Error ? err.message : 'دریافت تیکت‌ها انجام نشد.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void run();
    return () => { active = false; };
  }, [isAdmin, page, waitingOnly, refreshKey, isTeacher, ticketView, adminTicketView]);

  const openTicket = useCallback(async (ticket: SupportTicket) => {
    const request = ++detailRequest.current;
    setSelectedTicket(ticket);
    setDetailLoading(true);
    setMessages([]);
    setDraft('');
    setDraftError('');
    setError('');
    try {
      const [latest, history] = await Promise.all([getTicket(ticket.id), getTicketMessages(ticket.id)]);
      if (request !== detailRequest.current) return;
      setSelectedTicket(latest);
      setMessages(history);
    } catch (err) {
      if (request === detailRequest.current) setError(err instanceof Error ? err.message : 'دریافت گفت‌وگو انجام نشد.');
    } finally {
      if (request === detailRequest.current) setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    if (selectedTicketId) {
      conversationHeadingRef.current?.focus();
    } else if (restoreInboxFocus.current) {
      restoreInboxFocus.current = false;
      const trigger = ticketTriggerRef.current;
      (trigger?.isConnected ? trigger : inboxHeadingRef.current)?.focus();
    }
  }, [isAdmin, selectedTicketId]);

  useEffect(() => {
    if (!selectedTicket) return;
    chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight });
  }, [messages, selectedTicket]);

  useEffect(() => {
    const textarea = draftTextareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    const contentHeight = textarea.scrollHeight;
    textarea.style.height = `${Math.max(44, Math.min(contentHeight, 128))}px`;
    textarea.style.overflowY = contentHeight > 128 ? 'auto' : 'hidden';
  }, [draft, selectedTicketId]);

  useEffect(() => {
    if (!selectedTicket) return;
    let active = true;
    const id = window.setInterval(() => {
      void getTicketMessages(selectedTicket.id).then(rows => {
        if (active) setMessages(old => {
          const lastOld = old.at(-1)?.id;
          const lastNew = rows.at(-1)?.id;
          return lastOld === lastNew && old.length === rows.length ? old : rows;
        });
      }).catch(() => {});
    }, 15000);
    return () => { active = false; window.clearInterval(id); };
  }, [selectedTicket?.id]);

  function openCreate(mode: 'own-ticket' | 'student-message' | 'student-ticket') {
    setCreateMode(mode);
    setSubject('');
    setSubjectError('');
    setBody('');
    setBodyError('');
    setCategory('Technical');
    setPriority('Normal');
    setTargetStudentId('');
    setError('');
    setCreateOpen(true);
  }

  async function submitTicket(event: FormEvent) {
    event.preventDefault();
    const isTeacherToStudent = isTeacher && createMode !== 'own-ticket';
    const isDirectMessage = createMode === 'student-message';
    const nextSubjectError =
      !isDirectMessage && subject.trim().length < 3
        ? 'موضوع تیکت باید حداقل ۳ کاراکتر داشته باشد.'
        : '';
    const nextBodyError =
      body.trim().length < 5
        ? 'شرح درخواست باید حداقل ۵ کاراکتر داشته باشد.'
        : '';
    setSubjectError(nextSubjectError);
    setBodyError(nextBodyError);
    if (
      saving ||
      nextSubjectError ||
      nextBodyError ||
      (isStudent && !assigneeId) ||
      (isTeacherToStudent && !targetStudentId)
    ) return;
    setSaving(true);
    setError('');
    try {
      const created = await createSupportTicket({
        subject: isDirectMessage ? 'پیام مستقیم مدرس' : subject.trim(),
        category: isDirectMessage ? 'Other' : category,
        priority: isDirectMessage ? 'Normal' : priority,
        body: body.trim(),
        ...(isStudent ? { assignedInstructorId: assigneeId } : {}),
        ...(isTeacherToStudent ? { studentId: targetStudentId } : {}),
      });
      setCreateOpen(false);
      setSubject('');
      setSubjectError('');
      setBody('');
      setBodyError('');
      setPriority('Normal');
      setCategory('Technical');
      setTargetStudentId('');
      setPage(0);
      if (isTeacherToStudent) setTicketView('students');
      setRefreshKey(key => key + 1);
      await openTicket(created);
    } catch (err) { setError(err instanceof Error ? err.message : 'ثبت تیکت ناموفق بود.'); }
    finally { setSaving(false); }
  }

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    if (!selectedTicket || detailLoading || saving || sending) return;
    if (!draft.trim()) {
      setDraftError('متن پیام را وارد کنید.');
      draftTextareaRef.current?.focus();
      return;
    }
    setDraftError('');
    const id = pendingId.current ?? crypto.randomUUID();
    pendingId.current = id;
    setSending(true);
    setError('');
    try {
      await postTicketMessage(selectedTicket.id, draft.trim(), id);
      pendingId.current = null;
      setDraft('');
      await openTicket(selectedTicket);
      setRefreshKey(key => key + 1);
    } catch (err) { setError(err instanceof Error ? err.message : 'ارسال پیام ناموفق بود.'); }
    finally { setSending(false); }
  }

  async function toggleTicketStatus() {
    if (!selectedTicket || detailLoading || saving || sending) return;
    setSaving(true);
    setError('');
    try {
      const updated = await updateTicketStatus(selectedTicket.id, selectedTicket.status === 'Closed' ? 'Open' : 'Closed');
      setSelectedTicket(updated);
      setTickets(old => old.map(item => item.id === updated.id ? updated : item));
      if (isAdmin) setRefreshKey(key => key + 1);
    } catch (err) { setError(err instanceof Error ? err.message : 'تغییر وضعیت انجام نشد.'); }
    finally { setSaving(false); }
  }

  function selectInboxTicket(ticket: SupportTicket, trigger: HTMLButtonElement) {
    if (saving || sending || ticket.id === selectedTicketId) return;
    ticketTriggerRef.current = trigger;
    pendingId.current = null;
    setDraft('');
    void openTicket(ticket);
  }

  function closeTicket() {
    if (sending || saving) return;
    restoreInboxFocus.current = isAdmin;
    detailRequest.current += 1;
    pendingId.current = null;
    setSelectedTicket(null);
    setDraft('');
    setDraftError('');
    setError('');
  }

  const sectionTitle = isAdmin ? (adminTicketView === 'Student' ? 'صندوق تیکت‌های دانشجویان' : 'صندوق تیکت‌های مدرس‌ها') : selectedTicket ? 'جزئیات تیکت'
    : isTeacher && ticketView === 'students' ? 'تیکت‌های دانشجویان من' : 'تیکت‌های من';
  const pagination = (
    <div className="flex items-center justify-center gap-3">
      <button type="button" disabled={page === 0 || loading} onClick={() => setPage(p => Math.max(0, p - 1))} className="inline-flex h-10 w-20 items-center justify-center rounded-xl border border-violet-200 px-3 text-sm text-brand-ink disabled:opacity-40 dark:border-violet-400/25">قبلی</button>
      <span className="text-xs text-slate-500">صفحه {(page + 1).toLocaleString('fa-IR')}</span>
      <button type="button" disabled={loading || (isAdmin ? !hasMore : tickets.length < 50)} onClick={() => setPage(p => p + 1)} className="inline-flex h-10 w-20 items-center justify-center rounded-xl border border-violet-200 px-3 text-sm text-brand-ink disabled:opacity-40 dark:border-violet-400/25">بعدی</button>
    </div>
  );
  const conversation = selectedTicket ? (
    <TicketConversation
      selectedTicket={selectedTicket}
      messages={messages}
      isAdmin={isAdmin}
      isTeacher={isTeacher}
      detailLoading={detailLoading}
      saving={saving}
      sending={sending}
      error={error}
      draft={draft}
      draftError={draftError}
      chatRef={chatRef}
      draftTextareaRef={draftTextareaRef}
      conversationHeadingRef={conversationHeadingRef}
      onClose={closeTicket}
      onToggleStatus={() => void toggleTicketStatus()}
      onSendMessage={event => void sendMessage(event)}
      onDraftChange={value => {
        setDraft(value);
        pendingId.current = null;
        if (draftError && value.trim()) setDraftError('');
      }}
    />
  ) : null;

  return (
    <AppLayout title="پشتیبانی">
      <div dir="rtl" className="mx-auto w-full max-w-6xl space-y-5">
        <ContentPageHeader
          icon={Headphones}
          eyebrow="مرکز پشتیبانی"
          title={sectionTitle}
          description={
            selectedTicket
              ? `گفت‌وگو و پیگیری تیکت ${selectedTicket.trackingCode}`
              : isAdmin
                ? 'درخواست‌های پشتیبانی مدرس‌ها و دانشجویان را بررسی و پیگیری کنید.'
                : isTeacher
                  ? 'به پرسش‌های دانشجویان پاسخ دهید و درخواست‌های پشتیبانی را پیگیری کنید.'
                  : 'درخواست‌های خود را ثبت کنید و پاسخ مدرس یا پشتیبانی را دنبال کنید.'
          }
          headingRef={inboxHeadingRef}
          headingTabIndex={isAdmin ? -1 : undefined}
          actions={
            <>
              {!isAdmin && selectedTicket && <PanelBack label="بازگشت" onClick={closeTicket} />}
              {!isAdmin && !selectedTicket && (
                <>
                  {isTeacher && (
                    <>
                      <button type="button" onClick={() => openCreate('student-message')} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-violet-200 bg-white px-4 text-sm font-semibold text-brand-ink hover:bg-violet-50 dark:border-violet-400/25 dark:bg-slate-900 dark:hover:bg-violet-500/10">
                        <MessageSquareText size={16} aria-hidden="true" /> پیام به دانشجو
                      </button>
                      <button type="button" onClick={() => openCreate('student-ticket')} className="ui-primary-gradient inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold">
                        <Ticket size={16} aria-hidden="true" /> ثبت تیکت برای دانشجو
                      </button>
                    </>
                  )}
                  <button type="button" onClick={() => openCreate('own-ticket')} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-violet-200 bg-white px-4 text-sm font-semibold text-brand-ink hover:bg-violet-50 dark:border-violet-400/25 dark:bg-slate-900 dark:hover:bg-violet-500/10">
                    <Plus size={17} aria-hidden="true" /> ثبت تیکت جدید
                  </button>
                </>
              )}
            </>
          }
        />

        {isAdmin && !selectedTicket && (
          <div role="group" aria-label="نوع تیکت‌ها" className="inline-flex rounded-xl border border-violet-200/60 bg-white/80 p-1 dark:border-violet-400/20 dark:bg-slate-900/80">
            <button
              type="button"
              aria-pressed={adminTicketView === 'Instructor'}
              onClick={() => { if (adminTicketView !== 'Instructor') { setAdminTicketView('Instructor'); setPage(0); setSelectedTicket(null); setError(''); } }}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${adminTicketView === 'Instructor' ? 'bg-violet-600 text-white' : 'text-slate-600 hover:bg-violet-50 dark:text-slate-300 dark:hover:bg-violet-500/10'}`}
            >
              تیکت‌های مدرس‌ها
            </button>
            <button
              type="button"
              aria-pressed={adminTicketView === 'Student'}
              onClick={() => { if (adminTicketView !== 'Student') { setAdminTicketView('Student'); setPage(0); setSelectedTicket(null); setError(''); } }}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${adminTicketView === 'Student' ? 'bg-violet-600 text-white' : 'text-slate-600 hover:bg-violet-50 dark:text-slate-300 dark:hover:bg-violet-500/10'}`}
            >
              تیکت‌های دانشجویان
            </button>
          </div>
        )}
        {isTeacher && !selectedTicket && (
          <div role="group" aria-label="نمایش تیکت‌ها" className="inline-flex rounded-xl border border-violet-200/60 bg-white/80 p-1 dark:border-violet-400/20 dark:bg-slate-900/80">
            <button type="button" aria-pressed={ticketView === 'mine'} onClick={() => { setTicketView('mine'); setPage(0); }} className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${ticketView === 'mine' ? 'bg-violet-600 text-white' : 'text-slate-600 hover:bg-violet-50 dark:text-slate-300 dark:hover:bg-violet-500/10'}`}>تیکت‌های من</button>
            <button type="button" aria-pressed={ticketView === 'students'} onClick={() => { setTicketView('students'); setPage(0); }} className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${ticketView === 'students' ? 'bg-violet-600 text-white' : 'text-slate-600 hover:bg-violet-50 dark:text-slate-300 dark:hover:bg-violet-500/10'}`}>تیکت‌های دانشجویان</button>
          </div>
        )}
        {!isAdmin && listError && !selectedTicket && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{listError} <button type="button" onClick={() => setRefreshKey(key => key + 1)} className="font-semibold underline">تلاش مجدد</button></p>}
        {error && (!isAdmin || !selectedTicket) && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}

        {isAdmin ? (
          <AdminTicketInbox
            tickets={tickets}
            selectedTicketId={selectedTicketId}
            adminTicketView={adminTicketView}
            waitingOnly={waitingOnly}
            listError={listError}
            loading={loading}
            saving={saving}
            sending={sending}
            page={page}
            hasMore={hasMore}
            pagination={pagination}
            conversation={conversation}
            onWaitingOnlyChange={(waiting) => {
              setWaitingOnly(waiting);
              setPage(0);
            }}
            onRetry={() => setRefreshKey((key) => key + 1)}
            onSelectTicket={selectInboxTicket}
          />
        ) : selectedTicket ? conversation : (
          <>
            <DataTable items={tickets} loading={loading} empty="تیکتی ثبت نشده است." onSelect={item => void openTicket(item)}
              columns={[
                { key: 'code', label: 'کد رهگیری', render: item => <span dir="ltr" className="font-mono text-xs font-semibold text-brand-ink">{item.trackingCode}</span> },
                ...(isTeacher && ticketView === 'students' ? [{ key: 'student', label: 'دانشجو', render: (item: SupportTicket) => item.user?.name || item.user?.username || 'دانشجو' }] : []),
                { key: 'subject', label: 'موضوع', render: item => <span className="font-semibold">{item.subject}</span> },
                { key: 'category', label: 'دسته‌بندی', render: item => ticketCategoryLabels[item.category] },
                { key: 'priority', label: 'اهمیت', render: item => <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${priorityColor[item.priority]}`}>{ticketPriorityLabels[item.priority]}</span> },
                { key: 'status', label: 'وضعیت', render: item => <Status status={item.status}/> },
                { key: 'date', label: 'آخرین تغییر', render: item => <span className="whitespace-nowrap text-xs">{fmt(item.updatedAt)}</span> },
                { key: 'action', label: 'عملیات', render: item => <button type="button" onClick={() => void openTicket(item)} className="rounded-lg px-3 py-2 text-xs font-semibold text-brand-ink hover:bg-violet-50">جزئیات</button> },
              ]}
            />
            {pagination}
          </>
        )}
      </div>

      <TicketCreateModal
        isOpen={createOpen}
        saving={saving}
        isTeacher={isTeacher}
        isStudent={isStudent}
        mode={createMode}
        teacherStudents={teacherStudents}
        teacherStudentsLoading={teacherStudentsLoading}
        teacherStudentsError={teacherStudentsError}
        targetStudentId={targetStudentId}
        availableInstructors={availableInstructors}
        assigneeId={assigneeId}
        subject={subject}
        subjectError={subjectError}
        category={category}
        priority={priority}
        body={body}
        bodyError={bodyError}
        onClose={() => {
          if (!saving) setCreateOpen(false);
        }}
        onSubmit={(event) => void submitTicket(event)}
        onTargetStudentChange={setTargetStudentId}
        onAssigneeChange={setAssigneeId}
        onSubjectChange={(value) => {
          setSubject(value);
          if (subjectError && value.trim().length >= 3) setSubjectError('');
        }}
        onCategoryChange={setCategory}
        onPriorityChange={setPriority}
        onBodyChange={(value) => {
          setBody(value);
          if (bodyError && value.trim().length >= 5) setBodyError('');
        }}
      />
    </AppLayout>
  );
}
