"use client";

/**
 * ZINGUL bug button. Opens the Report a problem form from zingul.com (/report-bug) in a popup over the
 * page, so the report goes to the portal's Admin, Bug reports with the person's zingul.com sign-in, the
 * app's key and the page they were on. People can paste screenshots into it (Ctrl+V or Cmd+V).
 * The same file is used in every ZINGUL app; only the props differ.
 */

const POPUP_ID = "zingul-bug-report";

/** Opens the bug report popup. `portal` is the portal's address (https://zingul.com unless testing). */
export function openBugReport(app: string, portal = "https://zingul.com") {
  if (document.getElementById(POPUP_ID)) return;
  const base = portal.replace(/\/+$/, "");
  const origin = new URL(base).origin;

  const wrap = document.createElement("div");
  wrap.id = POPUP_ID;
  wrap.setAttribute("role", "dialog");
  wrap.setAttribute("aria-modal", "true");
  wrap.setAttribute("aria-label", "Report a problem");
  Object.assign(wrap.style, {
    position: "fixed",
    inset: "0",
    zIndex: "2147483000",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "12px",
    background: "rgba(38, 38, 38, 0.5)",
  });

  const frame = document.createElement("iframe");
  frame.title = "Report a problem";
  frame.src = `${base}/report-bug?app=${encodeURIComponent(app)}&url=${encodeURIComponent(location.href)}`;
  Object.assign(frame.style, {
    width: "100%",
    maxWidth: "640px",
    height: "min(780px, 100%)",
    border: "0",
    borderRadius: "16px",
    background: "#ffffff",
    boxShadow: "0 20px 50px rgba(0, 0, 0, 0.3)",
  });
  wrap.appendChild(frame);

  const prevOverflow = document.body.style.overflow;
  const close = () => {
    wrap.remove();
    document.body.style.overflow = prevOverflow;
    window.removeEventListener("message", onMessage);
    document.removeEventListener("keydown", onKey);
  };
  const onMessage = (e: MessageEvent) => {
    if (e.origin === origin && e.data?.type === "zingul-bug-report" && e.data.action === "close") close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  wrap.addEventListener("mousedown", (e) => {
    if (e.target === wrap) close();
  });
  window.addEventListener("message", onMessage);
  document.addEventListener("keydown", onKey);
  document.body.style.overflow = "hidden";
  document.body.appendChild(wrap);
  frame.focus();
}

/** A small bug, drawn like the other header icons (24 px grid, 2 px stroke). */
export function BugIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 6.5 6.5 5M16 6.5 17.5 5" />
      <path d="M9 7.5a3 3 0 0 1 6 0" />
      <rect x="7" y="7.5" width="10" height="12" rx="5" />
      <path d="M12 11v8.5M7 12H3.5M17 12h3.5M7.5 16.5 4.5 18.5M16.5 16.5l3 2M7.5 9.5 4.5 8M16.5 9.5l3-1.5" />
    </svg>
  );
}

/** The header button. Style it like the app's Help link with className; children replace the plain icon. */
export function BugReportButton({
  app,
  portal,
  className,
  children,
}: {
  app: string;
  portal?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <button type="button" className={className} onClick={() => openBugReport(app, portal)} title="Report a problem" aria-label="Report a problem">
      {children ?? <BugIcon />}
    </button>
  );
}
