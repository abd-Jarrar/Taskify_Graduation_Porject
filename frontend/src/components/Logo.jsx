import { useSystemSettings } from './SystemSettings.jsx';

/** The Mini Jira mark: three board columns on an indigo tile. */
export function LogoMark({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="mj-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="1" stopColor="#4338ca" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#mj-g)" />
      <rect x="6.5" y="7" width="5" height="18" rx="1.6" fill="#fff" opacity=".95" />
      <rect x="13.5" y="7" width="5" height="12" rx="1.6" fill="#fff" opacity=".8" />
      <rect x="20.5" y="7" width="5" height="7" rx="1.6" fill="#fff" opacity=".65" />
    </svg>
  );
}

export default function Logo({ size = 30 }) {
  const { systemName } = useSystemSettings();
  return (
    <span className="logo">
      <LogoMark size={size} />
      <span className="logo-text" dir="auto">{systemName}</span>
    </span>
  );
}
