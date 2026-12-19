import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client.js';

// Shown until the real values arrive, and kept if they cannot be read.
const DEFAULTS = { systemName: 'Mini Jira', allowRegistration: true, maxSprintDays: 28 };

const SystemSettingsContext = createContext(null);

/** System settings (public, so the login page has them too). The admin page calls setSettings after saving. */
export function SystemSettingsProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULTS);

  useEffect(() => {
    let alive = true;
    api('GET', '/settings', { auth: false })
      .then((s) => alive && setSettings(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    document.title = settings.systemName;
  }, [settings.systemName]);

  const value = useMemo(() => ({ ...settings, setSettings }), [settings]);
  return <SystemSettingsContext.Provider value={value}>{children}</SystemSettingsContext.Provider>;
}

export const useSystemSettings = () => useContext(SystemSettingsContext);
