/** Classic 16×16 filled UI glyphs (VS 2018 / Office flat). */

function I({ className, children }) {
  return (
    <svg
      className={className}
      width="12"
      height="12"
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export function IconSend() {
  return null;
}

export function IconPlus() {
  return null;
}

export function IconHistory() {
  return null;
}

export function IconSettings() {
  return null;
}

export function IconMore() {
  return null;
}

export function IconAttach() {
  return null;
}

export function IconMic() {
  return null;
}

export function IconStop() {
  return (
    <I>
      <rect x="4" y="4" width="8" height="8" rx="0.5" />
    </I>
  );
}