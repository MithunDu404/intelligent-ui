import type { ReactNode } from "react";
import { Icon, IconButton } from "./icons.tsx";

type Tone = "error" | "warn" | "info";

/** Something that went wrong, or needs doing, with what to do about it inside: the one way the page shows a problem. */
export function Notice({ tone = "error", title, children, actions, onClose, compact = false, className = "", stay }: {
  tone?: Tone; title?: ReactNode; children?: ReactNode; actions?: ReactNode; onClose?: () => void; compact?: boolean; className?: string; stay?: string;
}) {
  return (
    <div className={`notice notice-${tone}${compact ? " notice-compact" : ""} ${className}`.trim()} role={tone === "error" ? "alert" : "status"} data-stay={stay}>
      <span className="notice-mark" aria-hidden="true"><Icon name={tone === "info" ? "info" : "alert"} size={compact ? 13 : 15} /></span>
      <div className="notice-text">
        {title && <p className="notice-title">{title}</p>}
        {children && <div className="notice-why">{children}</div>}
      </div>
      {actions && <div className="notice-acts">{actions}</div>}
      {onClose && <IconButton icon="close" size={15} label="Dismiss" className="notice-close" onClick={onClose} />}
    </div>
  );
}

/** "That didn't work: the key ran out." as a heading's reason: "The key ran out." */
export const reasonOf = (error: string) => {
  const why = error.replace(/^(That|This) didn't work: /, "").trim();
  return why.charAt(0).toUpperCase() + why.slice(1);
};
