import { ReactNode } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { IconDefinition, faCircleCheck, faCircleExclamation, faCircleInfo, faSpinner, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import './css/Message.css';

const TONES = { error: faCircleExclamation, ok: faCircleCheck, check: faTriangleExclamation, info: faCircleInfo, busy: faSpinner };

/** A short message beside what it's about: what went wrong, what was saved, or what's being waited for. */
export function Notice({ tone = 'error', className = '', children }: { tone?: keyof typeof TONES; className?: string; children: ReactNode }) {
  return (
    <div className={`notice ${tone} ${className}`} role={tone === 'error' ? 'alert' : 'status'}>
      <FontAwesomeIcon icon={TONES[tone]} spin={tone === 'busy'} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

interface EmptyStateProps {
  icon: IconDefinition;
  title: string;
  /** Inside a menu or a panel that has its own edges. */
  small?: boolean;
  className?: string;
  role?: 'status' | 'alert';
  /** What to do about it, with any buttons (className "empty-action"). */
  children?: ReactNode;
}

/** In place of a list that has nothing in it, or couldn't be loaded. */
export function EmptyState({ icon, title, small, className = '', role, children }: EmptyStateProps) {
  return (
    <div className={`empty-state${small ? ' small' : ''} ${className}`} role={role}>
      <span className="empty-icon" aria-hidden="true"><FontAwesomeIcon icon={icon} /></span>
      <strong>{title}</strong>
      {children}
    </div>
  );
}

/** A quiet card for one section with nothing in it yet. */
export function SheetEmpty({ icon, role, children }: { icon: ReactNode; role?: 'status'; children: ReactNode }) {
  return (
    <div className="sheet-empty" role={role}>
      <span className="sheet-empty-icon" aria-hidden="true">{icon}</span>
      <span>{children}</span>
    </div>
  );
}
