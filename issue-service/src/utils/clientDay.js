import { AsyncLocalStorage } from 'node:async_hooks';
import { shiftDay } from '../domain/reportRules.js';
import { todayString } from '../domain/sprintRules.js';

/*
 * "Today" is the caller's own calendar day, so "overdue" means the same on the server and on the screen.
 * The web app sends it as X-Client-Day: YYYY-MM-DD. No time zone is more than a day away from UTC; anything
 * else (or no header) falls back to the UTC day.
 */
const store = new AsyncLocalStorage();

export function clientDay(header, utcToday = todayString()) {
  return [shiftDay(utcToday, -1), utcToday, shiftDay(utcToday, 1)].includes(header) ? header : utcToday;
}

/** Express middleware: clientToday() answers with the caller's day during the whole request. */
export const withClientDay = (req, res, next) => store.run(clientDay(req.headers['x-client-day']), next);

export const clientToday = () => store.getStore() ?? todayString();
