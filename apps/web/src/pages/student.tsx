/** 學員端頁面骨架：分頁外框與內容在第 3 段與階段 7 補上。 */
import { Link } from 'react-router';
import { SwitchIdentityButton } from './switch-identity-button.tsx';

export const StudentHomePage = () => (
  <main>
    <h1>紀錄</h1>
    <Link to="/student/me">我的</Link>
  </main>
);

export const StudentMePage = () => (
  <main>
    <h1>我的</h1>
    <SwitchIdentityButton />
    <Link to="/privacy">隱私說明</Link>
  </main>
);
