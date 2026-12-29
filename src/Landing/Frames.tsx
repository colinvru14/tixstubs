import type { Screenshot } from './screenshots';

interface Props {
  shot: Screenshot;
  className?: string;
  /** Near the top of the page: load it straight away. */
  eager?: boolean;
}

/** A screenshot as it is. */
export function Shot({ shot, className = '', eager }: Props) {
  return <img className={`lp-shot ${className}`} src={shot.src} alt={shot.alt} width={shot.width} height={shot.height} loading={eager ? 'eager' : 'lazy'} decoding="async" />;
}

/** The app in a window. */
export function Browser({ className = '', ...props }: Props) {
  return (
    <div className={`lp-browser ${className}`}>
      <div className="lp-browser-bar" aria-hidden="true"><i /><i /><i /></div>
      <Shot {...props} />
    </div>
  );
}

/** The app on a phone. */
export function Phone({ className = '', ...props }: Props) {
  return <div className={`lp-phone ${className}`}><Shot {...props} /></div>;
}
