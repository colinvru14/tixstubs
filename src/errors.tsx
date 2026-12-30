import { Component, ErrorInfo, ReactNode } from 'react';
import axios from 'axios';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBolt, faRotateRight } from '@fortawesome/free-solid-svg-icons';
import { EmptyState } from './CrowdNote/Message';

/** For one visit: something that breaks over and over is only worth telling a few times. */
const MOST = 5;
const told = new Set<string>();

/** Not ours, or nothing that's broken: browser extensions, a lost connection, and answers the server knows about. */
const IGNORED = /ResizeObserver loop|^Script error\.?$|(chrome|moz|safari(-web)?)-extension:|Load failed$|Failed to fetch$|NetworkError when|AbortError/i;

/** Tells the site something broke in this browser (api/error-report/). Nothing about who it happened to goes along. */
export function reportError(error: unknown, where = '') {
  if (process.env.NODE_ENV !== 'production' || axios.isAxiosError(error)) return;
  const known = error instanceof Error ? error : null;
  const message = known ? `${known.name}: ${known.message}` : String(error);
  const stack = `${known?.stack ?? ''}${where && `\n${where}`}`;
  if (IGNORED.test(message) || IGNORED.test(stack) || told.has(message) || told.size >= MOST) return;
  told.add(message);
  fetch('/api/error-report/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: message.slice(0, 500), stack: stack.replace(message, '').trim().slice(0, 4000), page: window.location.pathname }),
    keepalive: true, // they may be leaving
  }).catch(() => undefined);
}

export function watchForErrors() {
  window.addEventListener('error', (event) => reportError(event.error ?? event.message));
  window.addEventListener('unhandledrejection', (event) => reportError(event.reason));
}

/** In place of an empty page when drawing one fails. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(error, (info.componentStack ?? '').trim().split('\n').slice(0, 6).join('\n'));
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="broken-page">
        <EmptyState icon={faBolt} title="Something broke on this page" role="alert">
          It isn’t you, and your shows are safe. We’ve been told, and loading it again usually helps.
          <button type="button" className="glass glass-primary empty-action" onClick={() => { window.location.href = '/'; }}>
            <FontAwesomeIcon icon={faRotateRight} /> Load CrowdNote again
          </button>
        </EmptyState>
      </main>
    );
  }
}
