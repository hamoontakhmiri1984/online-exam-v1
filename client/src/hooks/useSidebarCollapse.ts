import { useEffect, useState } from 'react';

const DESKTOP_QUERY = '(min-width: 768px)';
const SIDEBAR_COLLAPSE_STORAGE_KEY = 'sidebarCollapsed:v3';

function readCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function useSidebarCollapse() {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(readCollapsed);
  const [isDesktop, setIsDesktop] = useState<boolean>(
    () => typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia(DESKTOP_QUERY).matches
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSE_STORAGE_KEY, String(isCollapsed));
    } catch {
      // Persist when supported; do not crash the dashboard otherwise.
    }
  }, [isCollapsed]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(DESKTOP_QUERY);
    const handleChange = () => setIsDesktop(mql.matches);
    mql.addEventListener('change', handleChange);
    return () => mql.removeEventListener('change', handleChange);
  }, []);

  return {
    isCollapsed: isCollapsed && isDesktop,
    isDesktop,
    toggleCollapse: () => setIsCollapsed((prev) => !prev),
  };
}

export default useSidebarCollapse;
