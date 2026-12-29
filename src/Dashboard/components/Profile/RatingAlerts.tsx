import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBell } from '@fortawesome/free-solid-svg-icons';
import { api } from '../../../api';
import { browserPushState } from '../Notifications/browserPush';

interface Props {
  username: string;
  name: string;
  on: boolean;
  onChange: (on: boolean) => void;
}

/** On a friend's profile: a push whenever they rate a show. They aren't told. */
export function RatingAlerts({ username, name, on, onChange }: Props) {
  const [busy, setBusy] = useState(false);
  const [says, setSays] = useState('');

  const flip = () => {
    setBusy(true);
    api
      .post('push/friend/', { username, on: !on })
      .then(async () => {
        onChange(!on);
        if (on) setSays(`You won’t hear when ${name} rates a show.`);
        else setSays(`You’ll hear when ${name} rates a show.${(await browserPushState()) === 'on' ? '' : ' That’s a push, so turn those on in the iPhone app or on your Account page.'}`);
      })
      .catch(() => setSays('That couldn’t be saved. Please try again.'))
      .finally(() => setBusy(false));
  };

  const label = on ? `Stop telling me when ${name} rates a show` : `Tell me when ${name} rates a show`;
  return (
    <>
      <button type="button" className={`glass profile-safety profile-alerts${on ? ' on' : ''}`} onClick={flip} disabled={busy} aria-pressed={on} aria-label={label} title={label}>
        <FontAwesomeIcon icon={faBell} />
      </button>
      {says && <p className="profile-alerts-says" role="status">{says}</p>}
    </>
  );
}
