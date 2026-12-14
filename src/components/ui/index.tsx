import { forwardRef } from "react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cx } from "@/lib/format";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary: "bg-lime text-carbon hover:bg-lime-dim font-semibold shadow-[0_0_0_1px_rgb(213_250_114/0.4),0_8px_24px_-12px_rgb(213_250_114/0.5)]",
  secondary: "bg-surface-2 text-fg border border-line-strong hover:bg-surface-3",
  ghost: "text-muted hover:text-fg hover:bg-surface-2",
  danger: "bg-danger/10 text-danger border border-danger/30 hover:bg-danger/20",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-12 px-6 text-[15px] gap-2.5",
};

export function buttonClass(variant: Variant = "secondary", size: Size = "md", extra?: string) {
  return cx(
    "inline-flex items-center justify-center rounded-[10px] transition-colors duration-150 disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap select-none",
    variants[variant],
    sizes[size],
    extra,
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }>(
  function Button({ variant = "secondary", size = "md", className, type = "button", ...rest }, ref) {
    return <button ref={ref} type={type} className={buttonClass(variant, size, className)} {...rest} />;
  },
);

const field =
  "w-full rounded-[10px] bg-surface-2 border border-line text-fg placeholder:text-subtle px-3 text-sm transition-colors focus:outline-none focus:border-lime/60 focus:bg-surface-3 disabled:opacity-50";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(field, "h-10", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx(field, "py-2.5 min-h-[88px] resize-y", className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={cx(field, "h-10 pr-8 appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 fill=%22none%22 stroke=%22%23777c78%22 stroke-width=%222%22><path d=%22m3 4.5 3 3 3-3%22/></svg>')] bg-no-repeat bg-[right_12px_center]", className)} {...rest}>
      {children}
    </select>
  );
});

export function Label({ children, htmlFor, hint }: { children: ReactNode; htmlFor?: string; hint?: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="flex items-baseline justify-between gap-2 mb-1.5">
      <span className="text-[12px] font-medium uppercase tracking-[0.06em] text-muted">{children}</span>
      {hint && <span className="text-[11px] text-subtle">{hint}</span>}
    </label>
  );
}

export function Field({ label, htmlFor, hint, children, className }: { label: string; htmlFor?: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label htmlFor={htmlFor} hint={hint}>
        {label}
      </Label>
      {children}
    </div>
  );
}

export function Card({ children, className, as: Tag = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" | "article" }) {
  return <Tag className={cx("rounded-[var(--radius-card)] border border-line bg-surface", className)}>{children}</Tag>;
}

export function CardHeader({ title, description, action, icon }: { title: ReactNode; description?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.08em] text-muted">
          {icon}
          {title}
        </h2>
        {description && <p className="mt-1 text-[13px] text-subtle">{description}</p>}
      </div>
      {action}
    </div>
  );
}

type Tone = "neutral" | "lime" | "warn" | "danger" | "info";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-3 text-muted border-line",
  lime: "bg-lime/10 text-lime border-lime/25",
  warn: "bg-warn/10 text-warn border-warn/25",
  danger: "bg-danger/10 text-danger border-danger/25",
  info: "bg-info/10 text-info border-info/25",
};

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: Tone; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full border px-2 h-[22px] text-[11px] font-medium whitespace-nowrap", tones[tone], className)}>
      {children}
    </span>
  );
}

export function ConfidenceBadge({ level }: { level: "high" | "medium" | "low" | null | undefined }) {
  if (!level) return null;
  const map = { high: ["lime", "Confiança alta"], medium: ["warn", "Confiança média"], low: ["neutral", "Confiança baixa"] } as const;
  const [tone, label] = map[level];
  return (
    <Badge tone={tone}>
      <span className={cx("size-1.5 rounded-full", level === "high" ? "bg-lime" : level === "medium" ? "bg-warn" : "bg-graphite")} />
      {label}
    </Badge>
  );
}

export function PriorityBadge({ priority }: { priority: "low" | "medium" | "high" }) {
  const map = { high: ["danger", "Alta"], medium: ["warn", "Média"], low: ["neutral", "Baixa"] } as const;
  const [tone, label] = map[priority];
  return <Badge tone={tone}>{label}</Badge>;
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center px-6 py-14">
      {icon && <div className="mb-4 grid size-11 place-items-center rounded-xl border border-line bg-surface-2 text-graphite">{icon}</div>}
      <p className="text-[15px] font-medium text-fg">{title}</p>
      {description && <p className="mt-1.5 max-w-sm text-sm text-subtle">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: string }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between mb-6 animate-fade-in">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-lime">{eyebrow}</p>}
        <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.02em] text-fg">{title}</h1>
        {description && <p className="mt-1.5 text-sm text-muted max-w-2xl">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Alert({ tone = "info", title, children }: { tone?: "info" | "warn" | "danger" | "lime"; title?: string; children: ReactNode }) {
  const t = {
    info: "border-info/25 bg-info/[0.06] text-info",
    warn: "border-warn/25 bg-warn/[0.06] text-warn",
    danger: "border-danger/30 bg-danger/[0.07] text-danger",
    lime: "border-lime/25 bg-lime/[0.06] text-lime",
  }[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cx("rounded-xl border px-4 py-3 text-sm", t)}>
      {title && <p className="font-semibold mb-0.5">{title}</p>}
      <div className="text-fg/80">{children}</div>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden className={cx("inline-block size-4 rounded-full border-2 border-current border-r-transparent animate-spin", className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-lg bg-surface-2", className)} />;
}
