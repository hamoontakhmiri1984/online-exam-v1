import { PanelRight, Sun, Moon } from 'lucide-react';
import NotificationsPanel from './NotificationsPanel';
import SiteHomeButton from './SiteHomeButton';

type HeaderProps = {
  title: string;
  isDark: boolean;
  isDesktop: boolean;
  isSidebarCollapsed: boolean;
  isMobileSidebarOpen: boolean;
  onToggleTheme: () => void;
  onToggleSidebar: () => void;
  onGoHome: () => void;
};

function Header({
  title,
  isDark,
  isDesktop,
  isSidebarCollapsed,
  isMobileSidebarOpen,
  onToggleTheme,
  onToggleSidebar,
  onGoHome,
}: HeaderProps) {
  const sidebarExpanded = isDesktop ? !isSidebarCollapsed : isMobileSidebarOpen;

  return (
    <header
      dir="rtl"
      className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-gray-200/60 bg-white/80 px-4 py-3.5 backdrop-blur-md dark:border-white/5 dark:bg-gray-900/80 md:px-7"
    >
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          aria-label="باز یا بسته کردن منو"
          aria-expanded={sidebarExpanded}
          onClick={onToggleSidebar}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gray-200/80 bg-white/70 text-gray-600 shadow-sm transition-all duration-200 hover:border-violet-200 hover:bg-violet-50 hover:text-violet-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-500 dark:border-white/10 dark:bg-white/5 dark:text-gray-300 dark:hover:border-violet-400/30 dark:hover:bg-violet-400/10 dark:hover:text-violet-200"
          title="باز یا بسته کردن منوی کناری"
        >
          <PanelRight size={19} strokeWidth={1.9} aria-hidden="true" />
        </button>

        <span dir="rtl" className="truncate text-sm font-medium text-gray-600 dark:text-gray-300">
          {title}
        </span>
      </div>

      <div dir="rtl" className="flex shrink-0 items-center gap-1.5">
        <SiteHomeButton onClick={onGoHome} />
        <button
          type="button"
          aria-label={isDark ? 'فعال کردن حالت روشن' : 'فعال کردن حالت تاریک'}
          aria-pressed={isDark}
          onClick={onToggleTheme}
          className="flex h-10 w-10 items-center justify-center rounded-xl text-gray-500 transition-colors hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/10"
        >
          {isDark ? (
            <Sun size={16} aria-hidden="true" />
          ) : (
            <Moon size={16} aria-hidden="true" />
          )}
        </button>

        <NotificationsPanel />
      </div>
    </header>
  );
}

export default Header;
