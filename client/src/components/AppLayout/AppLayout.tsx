import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import useTheme from '../../hooks/useTheme';
import useSidebarCollapse from '../../hooks/useSidebarCollapse';
import useWorkspaceBackground from '../../hooks/useWorkspaceBackground';
import { useAuth } from '../../context/AuthContext';
import { useExamGuard } from '../../context/ExamGuardContext';
import { EMPTY_WORKSPACE_PATH } from '../../constants/workspace';
import Header from './Header';

const Sidebar = lazy(() => import('./SideBar'));
const AppLayoutStyles = lazy(() => import('./AppLayoutStyles'));

type AppLayoutProps = {
  children: ReactNode;
  title: string;
};

type PanelTab = { path: string; title: string };
export const TABS_KEY_PREFIX = 'exam-panel-tabs-account:';

function readTabs(key: string): PanelTab[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    if (!Array.isArray(saved)) return [];
    const valid = saved.filter((tab): tab is PanelTab =>
      typeof tab === 'object' && tab !== null &&
      typeof tab.path === 'string' && tab.path.startsWith('/') &&
      typeof tab.title === 'string'
    );
    const restored = Array.from(new Map(valid.map(tab => [tab.path.split('?')[0], { ...tab, path: tab.path.split('?')[0] }])).values());
    return restored.filter(tab => tab.path !== EMPTY_WORKSPACE_PATH).slice(-20);
  } catch {
    return [];
  }
}

const AppLayoutTitleContext = createContext<((title: string) => void) | null>(null);

type NestedAppLayoutProps = AppLayoutProps & {
  onTitleChange: (title: string) => void;
};

function NestedAppLayout({ children, title, onTitleChange }: NestedAppLayoutProps) {
  useEffect(() => {
    onTitleChange(title);
  }, [onTitleChange, title]);

  return <>{children}</>;
}

function RootAppLayout({ children, title }: AppLayoutProps) {
  const [activeTitle, setActiveTitle] = useState(title);
  const onTitleChange = useCallback((nextTitle: string) => {
    setActiveTitle(current => current === nextTitle ? current : nextTitle);
  }, []);
  const { isDark, toggleTheme } = useTheme();
  const { isCollapsed, isDesktop, toggleCollapse } = useSidebarCollapse();
  const { user } = useAuth();
  const { selected: workspaceBackground } = useWorkspaceBackground(user?.id);
  const { guardNavigation } = useExamGuard();
  const location = useLocation();
  const navigate = useNavigate();
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);
  const showTabs = user?.role === 'Instructor' || user?.role === 'SuperAdmin';
  const accountKey = showTabs && user?.id ? `${TABS_KEY_PREFIX}${user.id}` : '';
  const [tabState, setTabState] = useState<{ accountKey: string; tabs: PanelTab[] }>(() => ({ accountKey: '', tabs: [] }));
  const tabs = !accountKey ? [] : tabState.accountKey === accountKey ? tabState.tabs : readTabs(accountKey);
  const currentPath = location.pathname;

  useEffect(() => {
    if (!accountKey || currentPath === EMPTY_WORKSPACE_PATH) return;
    setTabState(previous => {
      const existing = previous.accountKey === accountKey ? previous.tabs : readTabs(accountKey);
      const next = existing.some(tab => tab.path === currentPath)
        ? existing.map(tab => tab.path === currentPath ? { ...tab, title: activeTitle } : tab)
        : [...existing, { path: currentPath, title: activeTitle }];
      const updated = next.slice(-20);
      try {
        sessionStorage.setItem(accountKey, JSON.stringify(updated));
      } catch {
        // Browsers may block session storage; keep the dashboard usable.
      }
      return { accountKey, tabs: updated };
    });
  }, [accountKey, currentPath, activeTitle]);

  function selectPlainTableRow(event: React.MouseEvent<HTMLElement>) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || target.closest('button,a,input,select,textarea,[role="button"]')) return;
    const row = target.closest('tbody tr');
    if (!(row instanceof HTMLTableRowElement) || row.hasAttribute('aria-selected')) return;
    const table = row.closest('table');
    if (!table) return;
    table.querySelectorAll('tbody tr[data-selected-row="true"]').forEach(previous => {
      previous.removeAttribute('data-selected-row');
    });
    row.setAttribute('data-selected-row', 'true');
  }

  function closeTab(path: string) {
    if (!accountKey) return;
    const index = tabs.findIndex(tab => tab.path === path);
    if (index < 0) return;
    const remaining = tabs.filter(tab => tab.path !== path);
    function removeTab() {
      try {
        sessionStorage.setItem(accountKey, JSON.stringify(remaining));
      } catch {
        // Closing a tab should still work when storage is unavailable.
      }
      setTabState({ accountKey, tabs: remaining });
    }

    if (path === currentPath) {
      const next = remaining[Math.min(index, remaining.length - 1)];
      guardNavigation(() => {
        removeTab();
        navigate(next?.path ?? EMPTY_WORKSPACE_PATH, { replace: !next });
      });
    } else {
      removeTab();
    }
  }

  return (
    <AppLayoutTitleContext.Provider value={onTitleChange}>
    <Suspense fallback={<div className="min-h-dvh bg-surface-light dark:bg-surface-dark" />}>
    {typeof document !== 'undefined' && <AppLayoutStyles />}
    <div data-testid="app-layout-shell" className={`glass-app-shell workspace-theme-${workspaceBackground} h-dvh overflow-hidden bg-surface-light text-gray-900 transition-colors dark:bg-surface-dark dark:text-white`}>
      <div dir="rtl" className="flex h-full min-h-0 flex-col md:flex-row">
        <Suspense
          fallback={
            <div
              aria-hidden="true"
              className={isCollapsed ? 'hidden md:block md:w-[4.5rem] md:shrink-0' : 'hidden md:block md:w-64 md:shrink-0'}
            />
          }
        >
          <Sidebar
            isOpen={isSidebarOpen}
            onClose={() => setIsSidebarOpen(false)}
            isCollapsed={isCollapsed}
            onCollapse={() => {
              if (!isCollapsed) toggleCollapse();
            }}
            onExpand={() => {
              if (isCollapsed) toggleCollapse();
            }}
          />
        </Suspense>
        <main onClickCapture={selectPlainTableRow} className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden transition-all duration-300 motion-reduce:transition-none ${isCollapsed ? 'md:w-[calc(100%-4.5rem)]' : 'md:w-[calc(100%-16rem)]'}`}>
          <Header
            title={activeTitle}
            isDark={isDark}
            isMobileSidebarOpen={isSidebarOpen}
            onToggleTheme={toggleTheme}
            onToggleSidebar={() => setIsSidebarOpen(open => !open)}
            onGoHome={() => guardNavigation(() => navigate('/'))}
          />
          {showTabs && tabs.length > 0 && (
            <nav dir="rtl" aria-label="تب‌های باز پنل" className="panel-internal-tabs">
              {tabs.map(tab => (
                <div key={tab.path} onMouseDown={(event) => { if (event.button === 1) { event.preventDefault(); closeTab(tab.path); } }} className={`panel-internal-tab ${tab.path === currentPath ? 'is-active' : ''}`}>
                  <button type="button" className="panel-internal-tab-label" onClick={() => guardNavigation(() => navigate(tab.path))} aria-current={tab.path === currentPath ? 'page' : undefined} title={tab.title}>
                    {tab.title}
                  </button>
                  <button type="button" className="panel-internal-tab-close" onClick={() => closeTab(tab.path)} aria-label={`بستن تب ${tab.title}`} title="بستن تب">
                    <X size={14} />
                  </button>
                </div>
              ))}
            </nav>
          )}
          <div dir="ltr" data-testid="panel-scroll-region" className="panel-scrollbar min-h-0 w-full flex-1 overflow-y-auto overscroll-contain">
            <div dir="rtl" className="mx-auto max-w-[90rem] px-3 py-5 sm:px-4 md:px-5 md:py-7 xl:px-6 xl:py-8">
              {children}
            </div>
          </div>
        </main>
      </div>
    </div>
    </Suspense>
    </AppLayoutTitleContext.Provider>
  );
}

function AppLayout(props: AppLayoutProps) {
  const onParentTitleChange = useContext(AppLayoutTitleContext);

  if (onParentTitleChange) {
    return <NestedAppLayout {...props} onTitleChange={onParentTitleChange} />;
  }

  return <RootAppLayout {...props} />;
}

export default AppLayout;
