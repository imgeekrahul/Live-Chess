import { lazy, Suspense } from 'react';

// The admin area is its own chunk (KB 16): viewers never download it.
const AdminApp = lazy(() => import('../pages/admin/AdminApp.tsx'));

export function AdminRoute() {
  return (
    <Suspense fallback={null}>
      <AdminApp />
    </Suspense>
  );
}
