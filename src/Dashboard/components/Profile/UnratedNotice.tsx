import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faEye } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../api';
import { useAuth, useUser } from '../../../auth';
import './css/Profile.css';

/** For accounts from before profiles: friends now see past shows without a rating, and here's how to stop that. */
export function UnratedNotice() {
  const user = useUser();
  const { refresh } = useAuth();
  const [busy, setBusy] = useState(false);
  if (!user.ask_unrated) return null;

  const answer = (hide: boolean) => {
    setBusy(true);
    api
      .post('account/privacy/', { hide_unrated: hide })
      .then(refresh)
      .catch((error) => console.error(error))
      .finally(() => setBusy(false));
  };

  return (
    <div className="unrated-notice" role="status">
      <FontAwesomeIcon icon={faEye} />
      <p>
        <strong>Your friends can now open your profile</strong>
        It shows the shows you’ve been to, including ones you haven’t rated, which used to be private. Upcoming shows stay
        private. You can change this any time on your Account page.
      </p>
      <div>
        <button type="button" className="glass" onClick={() => answer(true)} disabled={busy}>Hide unrated shows</button>
        <button type="button" className="glass glass-primary" onClick={() => answer(false)} disabled={busy}>OK</button>
      </div>
    </div>
  );
}
