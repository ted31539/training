/** 登入相關畫面（見 09-ui-flows.md〈共用（登入）〉）。 */
import type { IdentityOption } from '@coach/shared';
import { Link } from 'react-router';
import { auth } from '../app-services.ts';
import { CopyableLineId } from './copyable-line-id.tsx';
import { useAction } from './use-action.ts';

export const LoadingPage = () => (
  <main>
    <p role="status">載入中…</p>
  </main>
);

export const ErrorPage = ({ message }: { message: string }) => (
  <main>
    <h1>教練紀錄</h1>
    <p role="alert">{message}</p>
  </main>
);

export function SelectIdentityPage({ identities }: { identities: IdentityOption[] }) {
  const { run, pending, error } = useAction(auth.select);
  return (
    <main>
      <h1>選擇身分</h1>
      <ul>
        {identities.map((option) => (
          <li key={option.type === 'coach' ? option.coachId : option.studentId}>
            <button type="button" disabled={pending} onClick={() => run(option)}>
              {option.type === 'coach' ? '教練' : `${option.coachName} 的學員`}
            </button>
          </li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
    </main>
  );
}

export const UnapprovedPage = ({ lineUserId }: { lineUserId: string }) => (
  <main>
    <h1>尚未開通</h1>
    <p>這個 LINE 帳號還不能使用。要申請成為教練，請提供下方的 LINE 識別碼；學員請向教練索取邀請連結。</p>
    <CopyableLineId lineUserId={lineUserId} />
    <Link to="/privacy">隱私說明</Link>
  </main>
);

export const DisabledPage = () => (
  <main>
    <h1>帳號已停用</h1>
    <p>帳號已停用，請聯絡教練</p>
  </main>
);
