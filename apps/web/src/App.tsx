/** 路由與登入狀態對應的畫面。第 2 段只做最小樣式，視覺在第 3 段。 */
import type { Identity } from '@coach/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { Component, type ReactNode, useEffect, useSyncExternalStore } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { auth, queryClient } from './app-services.ts';
import { errorMessage } from './lib/api-client.ts';
import { CoachHomePage, CoachMorePage } from './pages/coach.tsx';
import { DisabledPage, ErrorPage, LoadingPage, SelectIdentityPage, UnapprovedPage } from './pages/login.tsx';
import { PrivacyPage } from './pages/privacy.tsx';
import { StudentHomePage, StudentMePage } from './pages/student.tsx';
import { useMe } from './pages/use-me.ts';

export function App() {
  const { status } = useAuthState();
  // LIFF 初始化期間會改網址（深連結轉址、清除邀請碼），完成後才建立路由
  if (status === 'init') return <LoadingPage />;
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="*" element={<RequireLogin />} />
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

const useAuthState = () => useSyncExternalStore(auth.subscribe, auth.getState);

function RequireLogin() {
  const state = useAuthState();
  useEffect(() => void auth.begin(), []);

  switch (state.status) {
    case 'ready':
      return <SignedIn identity={state.identity} />;
    case 'select':
      return <SelectIdentityPage identities={state.identities} />;
    case 'unapproved':
      return <UnapprovedPage lineUserId={state.lineUserId} />;
    case 'disabled':
      return <DisabledPage />;
    case 'error':
      return <ErrorPage message={state.message} />;
    default:
      return <LoadingPage />;
  }
}

function SignedIn({ identity }: { identity: Identity }) {
  // 兩種角色都要取：除了識別碼，也用來檢查最低前端版本
  const { data: me, error } = useMe(identity);
  return (
    <>
      {error && <p role="alert">{errorMessage(error)}</p>}
      {identity.type === 'coach' ? <CoachRoutes lineUserId={me?.lineUserId} /> : <StudentRoutes />}
    </>
  );
}

/** 只註冊自己角色的頁面；其他網址（含另一個角色的）一律回首頁。資料權限由後端把關。 */
const CoachRoutes = ({ lineUserId }: { lineUserId?: string }) => (
  <Routes>
    <Route path="/coach" element={<CoachHomePage />} />
    <Route path="/coach/more" element={<CoachMorePage lineUserId={lineUserId} />} />
    <Route path="*" element={<Navigate to="/coach" replace />} />
  </Routes>
);

const StudentRoutes = () => (
  <Routes>
    <Route path="/student" element={<StudentHomePage />} />
    <Route path="/student/me" element={<StudentMePage />} />
    <Route path="*" element={<Navigate to="/student" replace />} />
  </Routes>
);

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? <ErrorPage message="發生錯誤，請重新開啟" /> : this.props.children;
  }
}
