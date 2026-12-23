import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTicket, faUserGroup } from '@fortawesome/free-solid-svg-icons';
import { PendingInvite } from './pendingInvite';

/** On signup and login: what's waiting on the other side. */
export function InviteNotice({ invite }: { invite: PendingInvite }) {
  return (
    <p className="auth-notice">
      <FontAwesomeIcon icon={invite.show ? faTicket : faUserGroup} />
      <span>
        {invite.show ? (
          <><strong>{invite.from}</strong> has your <strong>{invite.show}</strong> stub waiting for you.</>
        ) : (
          <><strong>{invite.from}</strong> is waiting to be your friend.</>
        )}
      </span>
    </p>
  );
}
