import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ToolHeading } from "./_components";
import { otp, zju, shortcuts } from "./catalog";

export default function ToolsPage() {
  return (
    <main className="page-shell tools-page tools-index">
      <ToolHeading title="工具箱" />
      <div className="tool-hub-grid">
        {[zju, otp].map(({ href, icon: Icon, label, hint }) => (
          <Link className="glass-panel tool-hub-card p-24" href={href} key={href}>
            <span className="tool-hub-icon">
              <Icon size={25} />
            </span>
            <div>
              <h2>{label}</h2>
              <p>{hint}</p>
            </div>
            <ChevronRight className="tool-hub-arrow" size={18} />
          </Link>
        ))}
      </div>
      <section className="glass-panel tools-quick">
        <h2>常用入口</h2>
        <div className="quick-links">
          {shortcuts.slice(0, -1).map(({ href, icon: Icon, label }) => (
            <Link href={href} key={href}>
              <Icon size={20} />
              {label}
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
