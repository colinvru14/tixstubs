import { ReactNode } from 'react';
import { Person, fullName } from '../People';
import { useOpenProfile } from './openProfile';
import './css/PersonLink.css';

interface Props {
  person: Person;
  children: ReactNode;
  className?: string;
  /** For a photo next to a name that's a link already: clickable, but skipped by the keyboard and screen readers. */
  quiet?: boolean;
}

/** A name or photo that opens the person's profile, if you can see it. Otherwise it's just what's inside. */
export function PersonLink({ person, children, className = '', quiet }: Props) {
  const open = useOpenProfile(person);
  if (!open) return className ? <span className={className}>{children}</span> : <>{children}</>;
  return (
    <button
      type="button"
      className={`person-link ${className}`}
      title={`${fullName(person)}’s profile`}
      tabIndex={quiet ? -1 : undefined}
      aria-hidden={quiet || undefined}
      onClick={(e) => {
        e.stopPropagation();
        open();
      }}
    >
      {children}
    </button>
  );
}
