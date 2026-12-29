import { api } from '../../../api';

/** Notifications in this browser, while CrowdNote isn't open (public/sw.js shows them). */
export type BrowserPush = 'on' | 'off' | 'blocked' | 'unsupported';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function subscription(): Promise<PushSubscription | null> {
  if (!supported()) return null;
  const registration = await navigator.serviceWorker.getRegistration('/');
  return (await registration?.pushManager.getSubscription()) ?? null;
}

const save = (sub: PushSubscription) => api.post('push/browser/', sub.toJSON());

export async function browserPushState(): Promise<BrowserPush> {
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && (await subscription()) ? 'on' : 'off';
}

/** Asks the person if they haven't been asked, and signs this browser up. key: the site's (browser_key). */
export async function turnOnBrowserPush(key: string): Promise<BrowserPush> {
  if (!supported()) return 'unsupported';
  const answer = await Notification.requestPermission(); // first: Safari only allows it straight after a tap
  if (answer !== 'granted') return answer === 'denied' ? 'blocked' : 'off';
  await navigator.serviceWorker.register('/sw.js');
  const registration = await navigator.serviceWorker.ready;
  const old = await registration.pushManager.getSubscription();
  await old?.unsubscribe(); // it may have been made with another key
  const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  await save(await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes }));
  return 'on';
}

/** Also before logging out, so the next person here doesn't get yours. */
export async function turnOffBrowserPush(): Promise<void> {
  const sub = await subscription();
  if (!sub) return;
  await Promise.allSettled([api.delete('push/browser/', { data: { endpoint: sub.endpoint } }), sub.unsubscribe()]);
}

/** Each visit: the browser may have been given a new address, and a new login needs to be told of it. */
export async function keepBrowserPush(): Promise<void> {
  try {
    if (!supported() || Notification.permission !== 'granted') return;
    const sub = await subscription();
    if (sub) await save(sub);
  } catch (error) {
    console.error(error);
  }
}
