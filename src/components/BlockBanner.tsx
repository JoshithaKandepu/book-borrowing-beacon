import { AlertOctagon, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { ReactNode } from "react";

const styles = {
  block: "border-destructive bg-danger-soft text-destructive",
  warn: "border-warning bg-warning-soft text-foreground",
  ok: "border-success bg-success-soft text-foreground",
};

export function BlockBanner({
  kind = "block",
  title,
  children,
}: {
  kind?: keyof typeof styles;
  title: string;
  children?: ReactNode;
}) {
  const Icon = kind === "block" ? AlertOctagon : kind === "warn" ? AlertTriangle : CheckCircle2;
  return (
    <div role="alert" className={`flex gap-3 rounded-md border-l-4 border px-4 py-3 ${styles[kind]}`}>
      <Icon className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 text-sm">
        <div className="font-semibold">{title}</div>
        {children && <div className="mt-1 text-foreground">{children}</div>}
      </div>
    </div>
  );
}
