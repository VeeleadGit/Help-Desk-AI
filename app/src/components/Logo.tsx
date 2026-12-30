import * as React from 'react';

/**
 * The sign of the product: a ticket whose two notches make it an "H". The files in `app/teams` and
 * `app/sharepoint/images` show the same drawing (`app/sharepoint/images/logo.svg`).
 */
export const Logo: React.FC<{ size?: number }> = ({ size = 34 }) => {
  const id = `hd-logo-${React.useId().replace(/:/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4f46e5" /><stop offset="1" stopColor="#7c3aed" /></linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill={`url(#${id})`} />
      <path fill="#ffffff" d="M20 15h4a3 3 0 0 1 3 3v3.5a5 5 0 0 0 10 0V18a3 3 0 0 1 3-3h4a5 5 0 0 1 5 5v24a5 5 0 0 1-5 5h-4a3 3 0 0 1-3-3v-3.5a5 5 0 0 0-10 0V46a3 3 0 0 1-3 3h-4a5 5 0 0 1-5-5V20a5 5 0 0 1 5-5z" />
    </svg>
  );
};
