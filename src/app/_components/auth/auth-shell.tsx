import type { ReactNode } from "react";

export function AuthShell({ children, title, subtitle }: { children: ReactNode; title: string; subtitle?: string }) {
  return (
    <main className="auth-scene">
      <section className="auth-shell glass-panel" aria-labelledby="auth-title">
        <div className="auth-heading">
          <h1 id="auth-title">{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {children}
      </section>
    </main>
  );
}
