import axios from 'axios';

/**
 * Client for the CrowdNote PHP API in /api.
 * Relative URLs: in production the API is served from the same site (crowdnote.colinmatti.com/api/),
 * and in development `npm start` forwards /api requests to the local PHP server (see "proxy" in package.json).
 * Same-site requests send the login session cookie automatically.
 */
export const api = axios.create({ baseURL: '/api/' });

export interface CurrentUser {
  username: string;
  fname: string;
  lname: string;
  /** Profile photo file name, or empty. */
  photo: string;
  /** They haven't been told yet that friends see shows they haven't rated (see UnratedNotice). */
  ask_unrated?: boolean;
  /** Features they have before everyone does. */
  beta?: 'setlistfm_import'[];
  /** Where the server thinks they are, so reminders come during the day. */
  time_zone?: string;
  /** They put the first steps on the home page away (see FirstSteps). */
  start_done?: boolean;
  /** The account was made in the last day. */
  is_new?: boolean;
}

/**
 * If the session expires while someone is using the app, a request comes back "not logged in":
 * send them to the login page. (The first check when the app loads is handled by AuthProvider.)
 */
api.interceptors.response.use(undefined, (error) => {
  const isSessionCheck = error.config?.url === 'me/';
  if (error.response?.status === 401 && !isSessionCheck && window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
  return Promise.reject(error);
});
