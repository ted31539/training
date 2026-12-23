/** 教練端頁面骨架：分頁外框與內容在第 3 段與之後的階段補上。 */
import { Link } from 'react-router';
import { CopyableLineId } from './copyable-line-id.tsx';
import { SwitchIdentityButton } from './switch-identity-button.tsx';

export const CoachHomePage = () => (
  <main>
    <h1>今日</h1>
    <Link to="/coach/more">更多</Link>
  </main>
);

export const CoachMorePage = ({ lineUserId }: { lineUserId?: string }) => (
  <main>
    <h1>更多</h1>
    {lineUserId && <CopyableLineId lineUserId={lineUserId} />}
    <SwitchIdentityButton />
    <Link to="/privacy">隱私說明</Link>
  </main>
);
