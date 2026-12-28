"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronDown, Menu, Moon, Search, Sun, X } from "lucide-react";
import { signOut, useSession } from "../../lib/auth-client";
import { useLoginHref } from "./auth/use-login-href";
import { siteName } from "../site-theme";
import { courses, otp, toolGroups, zju } from "../tools/catalog";

function subscribeTheme(callback: () => void) {
  window.addEventListener("site-theme-change", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("site-theme-change", callback);
    window.removeEventListener("storage", callback);
  };
}
function readTheme() {
  try {
    return localStorage.getItem("hakurei-color-mode") === "dark" ? "dark" : "light";
  } catch {
    return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  }
}
const links = [
  { href: "/", label: "首页" },
  { href: "/tools", label: "工具箱" },
  { href: "/#music", label: "音乐" },
  { href: "/#study", label: "学习" },
  { href: "/#life", label: "生活" }
];
const destinations = [
  ...links,
  zju,
  otp,
  courses,
  ...toolGroups.flatMap((group) => group.tools.map((tool) => ({ ...tool, hint: group.label + " " + tool.hint }))),
  { href: "/#calendar", label: "日历" },
  { href: "/#touhou", label: "东方收藏" },
  { href: "/#about", label: "关于本站" }
];

export function SiteHeader() {
  const pathname = usePathname();
  const { data: session, isPending } = useSession();
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light");
  const [panel, setPanel] = useState<"menu" | "search" | "account" | null>(null);
  const [query, setQuery] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  const root = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [hash, setHash] = useState("");
  useEffect(() => {
    // Read again after hydration so a stored dark theme never flashes light.
    document.documentElement.dataset.theme = readTheme();
  }, [theme]);
  useEffect(() => {
    const sync = () => {
      setHash(window.location.hash);
      setPanel(null);
    };
    const frame = requestAnimationFrame(sync);
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, [pathname]);
  useEffect(() => {
    if (!panel) return;
    const dismiss = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setPanel(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPanel(null);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [panel]);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("hakurei-color-mode", next);
    } catch {}
    window.dispatchEvent(new Event("site-theme-change"));
  }
  function toggle(next: NonNullable<typeof panel>, button: HTMLButtonElement) {
    trigger.current = button;
    setPanel(panel === next ? null : next);
    setQuery("");
    setError("");
  }
  function follow(href: string) {
    setPanel(null);
    setHash(href.startsWith("/#") ? href.slice(1) : "");
  }
  async function logout() {
    setSigningOut(true);
    setError("");
    try {
      const result = await signOut();
      if (result.error) throw new Error();
      window.location.reload();
    } catch {
      setError("退出失败，请重试。");
      setSigningOut(false);
    }
  }

  const user = session?.user;
  const loginHref = useLoginHref(pathname);
  const accountLinks = user
    ? user.role === "admin"
      ? [{ href: "/admin", label: "管理后台" }]
      : []
    : [
        { href: loginHref, label: "登录" },
        { href: "/register", label: "注册账号" }
      ];
  const keyword = query.trim().toLowerCase();
  const results = [...destinations, ...accountLinks]
    .filter((item) =>
      [item.label, item.href, "hint" in item ? item.hint : ""].join(" ").toLowerCase().includes(keyword)
    )
    .sort((a, b) => Number(b.label.toLowerCase().includes(keyword)) - Number(a.label.toLowerCase().includes(keyword)));
  const active = pathname.startsWith("/tools")
    ? "/tools"
    : pathname === "/"
      ? (links.find((link) => link.href === "/" + hash)?.href ?? "/")
      : pathname;
  const navigation = links.map(({ href, label }) => (
    <Link
      href={href}
      key={href}
      onClick={() => follow(href)}
      className={active === href ? "nav-item active" : "nav-item"}
      aria-current={active === href ? (href.includes("#") ? "location" : "page") : undefined}
    >
      {label}
    </Link>
  ));
  const themeLabel = theme === "light" ? "切换深色模式" : "切换浅色模式";
  return (
    <header className="header site-header" ref={root}>
      <Link className="header-left" href="/" aria-label="博麗の夢首页" onClick={() => follow("/")}>
        <svg className="header-logo" aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="10.5" stroke="currentColor" strokeWidth="1.5" />
          <path
            fill="currentColor"
            fillRule="evenodd"
            d="M12 1.5a10.5 10.5 0 0 0 0 21 5.25 5.25 0 0 0 0-10.5 5.25 5.25 0 0 1 0-10.5M12 15.5a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 0 1 0-3.5"
          />
          <circle cx="12" cy="6.75" r="1.75" fill="currentColor" />
        </svg>
        {siteName}
      </Link>
      <nav className="site-navigation" aria-label="主导航">
        {navigation}
      </nav>
      <div className="header-right">
        <button
          type="button"
          className="site-icon"
          aria-label="搜索导航"
          title="搜索页面和工具"
          aria-expanded={panel === "search"}
          onClick={(e) => toggle("search", e.currentTarget)}
        >
          <Search size={19} />
        </button>
        <button className="site-icon" type="button" aria-label={themeLabel} title={themeLabel} onClick={toggleTheme}>
          {theme === "light" ? <Moon size={19} /> : <Sun size={19} />}
        </button>
        <div className="header-account" aria-busy={isPending}>
          {user ? (
            <button
              type="button"
              className="header-auth-link"
              aria-label="账号菜单"
              aria-expanded={panel === "account"}
              onClick={(e) => toggle("account", e.currentTarget)}
            >
              <span className="header-user-name">{user.name || "我的账号"}</span>
              <ChevronDown size={15} />
            </button>
          ) : (
            !isPending && (
              <Link
                className="header-auth-link"
                href={pathname === "/login" ? "/register" : loginHref}
                onClick={() => setPanel(null)}
              >
                {pathname === "/login" ? "注册" : "登录"}
              </Link>
            )
          )}
        </div>
        <button
          type="button"
          className="site-icon site-menu-toggle"
          aria-label={panel === "menu" ? "收起导航" : "展开导航"}
          aria-expanded={panel === "menu"}
          onClick={(e) => toggle("menu", e.currentTarget)}
        >
          {panel === "menu" ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
      {panel && (
        <div className="site-header-panel" id="site-header-panel">
          {panel === "menu" && <nav aria-label="移动端导航">{navigation}</nav>}
          {panel === "account" && user && (
            <nav aria-label="账号操作">
              <p className="mobile-account-summary">{user.name}</p>
              {accountLinks.map((link) => (
                <Link key={link.href} href={link.href} onClick={() => follow(link.href)}>
                  {link.label}
                </Link>
              ))}
              <button type="button" disabled={signingOut} onClick={logout}>
                {signingOut ? "退出中…" : "退出登录"}
              </button>
              {error && <p role="alert">{error}</p>}
            </nav>
          )}
          {panel === "search" && (
            <>
              <label htmlFor="site-search">快速前往</label>
              <input
                autoFocus
                type="search"
                id="site-search"
                placeholder="搜索页面和工具"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  const first = root.current?.querySelector<HTMLAnchorElement>("#site-header-panel nav a");
                  if (e.key === "Enter") first?.click();
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    first?.focus();
                  }
                }}
              />
              <nav
                aria-label="搜索结果"
                onKeyDown={(e) => {
                  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                  e.preventDefault();
                  const current = e.target as HTMLElement;
                  const dest = e.key === "ArrowDown" ? current.nextElementSibling : current.previousElementSibling;
                  if (dest instanceof HTMLElement) dest.focus();
                  else if (e.key === "ArrowUp") document.getElementById("site-search")?.focus();
                }}
              >
                {results.map((link) => (
                  <Link key={link.href} href={link.href} prefetch={false} onClick={() => follow(link.href)}>
                    {link.label}
                  </Link>
                ))}
              </nav>
              {!results.length && <p role="status">没有匹配的页面</p>}
            </>
          )}
        </div>
      )}
    </header>
  );
}
