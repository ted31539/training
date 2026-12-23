import { auth } from '../app-services.ts';
import { useAction } from './use-action.ts';

export function SwitchIdentityButton() {
  const { run, pending, error } = useAction(auth.switchIdentity);
  return (
    <>
      <button type="button" disabled={pending} onClick={() => run()}>
        切換身分
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
