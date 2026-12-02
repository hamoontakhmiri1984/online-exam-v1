import { Suspense } from 'react';
import { Outlet, Route, Routes } from 'react-router-dom';
import ProtectedRoute from '../components/ProtectedRoute/ProtectedRoute';
import AppLayout from '../components/AppLayout/AppLayout';
import Spinner from '../components/Spinner/Spinner';
import type { RouteConfig } from './routeConfig';

function RouteFallback({ compact = false }: { compact?: boolean }) {
  return (
    <div
      role="status"
      aria-label="در حال بارگذاری بخش"
      className={`flex w-full items-center justify-center ${compact ? 'min-h-[45vh]' : 'min-h-dvh'}`}
    >
      <Spinner showLabel />
    </div>
  );
}

// Keep the authenticated workspace shell mounted while only the active route
// content changes. Its nested AppLayout instances contribute their page title.
function RouteTable({ routeTable }: { routeTable: RouteConfig[] }) {
  const workspaceRoutes = routeTable.filter(
    route => route.protected && route.path !== '/onboarding'
  );
  const standaloneRoutes = routeTable.filter(route => !workspaceRoutes.includes(route));

  return (
    <Routes>
      <Route
        element={
          <ProtectedRoute>
            <AppLayout title="پنل">
              <Outlet />
            </AppLayout>
          </ProtectedRoute>
        }
      >
        {workspaceRoutes.map(({ path, Component, allowedRoles, skipOnboardingGate }) => (
          <Route
            key={path}
            path={path}
            element={
              <ProtectedRoute allowedRoles={allowedRoles} skipOnboardingGate={skipOnboardingGate}>
                <Suspense fallback={<RouteFallback compact />}>
                  <Component />
                </Suspense>
              </ProtectedRoute>
            }
          />
        ))}
      </Route>

      {standaloneRoutes.map(({ path, Component, protected: isProtected, allowedRoles, skipOnboardingGate }) => (
        <Route
          key={path}
          path={path}
          element={
            isProtected ? (
              <ProtectedRoute allowedRoles={allowedRoles} skipOnboardingGate={skipOnboardingGate}>
                <Suspense fallback={<RouteFallback />}>
                  <Component />
                </Suspense>
              </ProtectedRoute>
            ) : (
              <Suspense fallback={<RouteFallback />}>
                <Component />
              </Suspense>
            )
          }
        />
      ))}
    </Routes>
  );
}

export default RouteTable;
