import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '../context/AuthContext';
import {
  getNotificationsForUser,
  deleteNotification,
  dismissAllNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  type Notification,
} from '../api/notificationApi';

type NotificationsContextValue = {
  notifications: Notification[];
  unreadCount: number;
  loading: boolean;
  markOneRead: (id: string) => void;
  markAllRead: () => void;
  refresh: () => void;
  refreshIfStale: () => void;
  removeNotification: (id: string) => Promise<void>;
  removeAllNotifications: () => Promise<boolean>;
  deletingAll: boolean;
  deleteError: string | null;
  deletingIds: string[];
};

const NotificationsContext = createContext<NotificationsContextValue | null>(null);
const NOTIFICATION_STALE_MS = 30_000;

function useNotificationsState(): NotificationsContextValue {
  const { user } = useAuth();
  const userId = user?.id;
  const userRole = user?.role;

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [deletingIds, setDeletingIds] = useState<string[]>([]);

  const removedIds = useRef(new Set<string>());
  const pendingDeletes = useRef(new Set<string>());
  const owner = useRef(userId);
  owner.current = userId;

  const requestIdRef = useRef(0);
  const activeRequestRef = useRef<{ userKey: string; requestId: number } | null>(null);
  const lastFetchedAtRef = useRef<{ userKey: string; timestamp: number } | null>(null);

  // The provider outlives route changes. Deduplicate in-flight calls and avoid
  // refreshing the same user's list repeatedly while the data is still fresh.
  const load = useCallback((force = false) => {
    if (!userId || !userRole) {
      requestIdRef.current += 1;
      activeRequestRef.current = null;
      setNotifications([]);
      setLoading(false);
      return;
    }

    const userKey = `${userId}:${userRole}`;
    if (activeRequestRef.current?.userKey === userKey) return;

    const lastFetched = lastFetchedAtRef.current;
    if (
      !force &&
      lastFetched?.userKey === userKey &&
      Date.now() - lastFetched.timestamp < NOTIFICATION_STALE_MS
    ) {
      return;
    }

    const requestId = ++requestIdRef.current;
    activeRequestRef.current = { userKey, requestId };
    setLoading(true);

    getNotificationsForUser(userId, userRole)
      .then(data => {
        if (requestId !== requestIdRef.current || owner.current !== userId) return;
        setNotifications(data.filter(item => !removedIds.current.has(item.id)));
        lastFetchedAtRef.current = { userKey, timestamp: Date.now() };
      })
      .catch(() => {
        // Keep the previous notification list when refresh fails.
      })
      .finally(() => {
        if (activeRequestRef.current?.requestId === requestId) {
          activeRequestRef.current = null;
        }
        if (requestId === requestIdRef.current) setLoading(false);
      });
  }, [userId, userRole]);

  useEffect(() => {
    removedIds.current.clear();
    pendingDeletes.current.clear();
    setNotifications([]);
    setDeletingIds([]);
    setDeleteError(null);
    setDeletingAll(false);
    lastFetchedAtRef.current = null;
    load(true);
  }, [load]);

  async function removeNotification(id: string) {
    if (pendingDeletes.current.has(id)) return;
    const ownerId = userId;
    pendingDeletes.current.add(id);
    setDeletingIds([...pendingDeletes.current]);
    setDeleteError(null);
    try {
      await deleteNotification(id);
      if (owner.current !== ownerId) return;
      removedIds.current.add(id);
      setNotifications(items => items.filter(item => item.id !== id));
    } catch {
      if (owner.current === ownerId) setDeleteError('حذف اعلان انجام نشد؛ دوباره تلاش کنید.');
    } finally {
      pendingDeletes.current.delete(id);
      if (owner.current === ownerId) setDeletingIds([...pendingDeletes.current]);
    }
  }

  async function removeAllNotifications(): Promise<boolean> {
    if (deletingAll || notifications.length === 0) return false;
    setDeletingAll(true);
    setDeleteError(null);
    const ownerId = userId;
    try {
      await dismissAllNotifications();
      if (owner.current !== ownerId) return false;
      notifications.forEach(item => removedIds.current.add(item.id));
      setNotifications([]);
      return true;
    } catch {
      if (owner.current === ownerId) setDeleteError('پاک‌کردن همه اعلان‌ها انجام نشد؛ دوباره تلاش کنید.');
      return false;
    } finally {
      if (owner.current === ownerId) setDeletingAll(false);
    }
  }

  const unreadCount = notifications.filter(notification => !notification.read).length;

  function markOneRead(id: string) {
    if (notifications.find(notification => notification.id === id)?.read !== false) return;
    markNotificationRead(id);
    setNotifications(previous =>
      previous.map(notification =>
        notification.id === id ? { ...notification, read: true } : notification
      )
    );
  }

  function markAllRead() {
    const unreadIds = notifications.filter(notification => !notification.read).map(notification => notification.id);
    if (unreadIds.length === 0) return;
    markAllNotificationsRead(unreadIds);
    setNotifications(previous => previous.map(notification => ({ ...notification, read: true })));
  }

  const refresh = useCallback(() => load(true), [load]);
  const refreshIfStale = useCallback(() => load(false), [load]);

  return {
    notifications,
    unreadCount,
    loading,
    markOneRead,
    markAllRead,
    refresh,
    refreshIfStale,
    removeNotification,
    removeAllNotifications,
    deletingAll,
    deleteError,
    deletingIds,
  };
}

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const value = useNotificationsState();
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

function useNotifications(): NotificationsContextValue {
  const context = useContext(NotificationsContext);
  if (!context) throw new Error('useNotifications must be used inside NotificationsProvider');
  return context;
}

export default useNotifications;
