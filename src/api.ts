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
}

/** Sends the user to the login page if a request comes back "not logged in". */
api.interceptors.response.use(undefined, (error) => {
  if (error.response?.status === 401 && window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
  return Promise.reject(error);
});
