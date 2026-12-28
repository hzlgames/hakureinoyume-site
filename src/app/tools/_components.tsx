import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { DashboardCard } from "../_components/ui";
import { courses, zju } from "./catalog";

type Tool = { href: string; label: string; hint: string; icon: LucideIcon };

export function ToolHeading({
  title,
  parent,
  actions
}: {
  title: string;
  parent?: "tools" | "zju" | "courses";
  actions?: ReactNode;
}) {
  return (
    <div className="zju-tool-heading">
      <div>
        {parent && (
          <nav aria-label="上级页面" className="tool-trail">
            <Link href="/tools">工具箱</Link>
            {parent !== "tools" && (
              <>
                <ChevronRight size={14} />
                <Link href={zju.href}>ZJU 工具合集</Link>
              </>
            )}
            {parent === "courses" && (
              <>
                <ChevronRight size={14} />
                <Link href={courses.href}>{courses.label}</Link>
              </>
            )}
          </nav>
        )}
        <h1>{title}</h1>
      </div>
      {actions && <div className="zju-heading-actions">{actions}</div>}
    </div>
  );
}

export function ToolGroup({ title, href, tools }: { title: string; href?: string; tools: Tool[] }) {
  return (
    <DashboardCard className="directory-group">
      <h2>
        {href ? (
          <Link href={href}>
            {title}
            <ChevronRight size={16} />
          </Link>
        ) : (
          title
        )}
      </h2>
      {tools.map(({ href, label, icon: Icon, hint }) => (
        <Link href={href} key={href} className="directory-link">
          <Icon size={20} />
          <div>
            <strong>{label}</strong>
            <p>{hint}</p>
          </div>
          <ChevronRight size={16} />
        </Link>
      ))}
    </DashboardCard>
  );
}
