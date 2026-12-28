"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useSession } from "../../../lib/auth-client";
import { DashboardCard } from "../../_components/ui";
import { useLoginHref } from "../../_components/auth/use-login-href";
import { PasswordInput } from "../../_components/auth/password-input";
import { ToolHeading } from "../_components";
import { courses, zju, zjuTools } from "../catalog";
import { fetchJson, formatFullDateTime } from "./courses.zju/_components";

type Account = {
  hasPintiaCookie: boolean;
  isValid: boolean;
  lastValidatedAt: string | null;
  username: string;
};
type AccessProps = { children: ReactNode; path: string };
const pending = (
  <main className="page-shell">
    <DashboardCard>
      <p role="status">正在读取账号…</p>
    </DashboardCard>
  </main>
);

// Mount tools (and their effects) only after both account checks have completed.
export default function ZjuAccess({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { data, isPending } = useSession();
  if (isPending) return pending;
  if (!data?.user) return <AccessPage path={path}>{children}</AccessPage>;
  return (
    <AccountGate key={data.user.id} path={path}>
      {children}
    </AccountGate>
  );
}

function AccountGate({ path, children }: AccessProps) {
  const [account, setAccount] = useState<Account | null>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetchJson<{ account: Account | null }>("/api/zju/account", { signal: controller.signal, cache: "no-store" })
      .then((data) => {
        if (!controller.signal.aborted) setAccount(data.account ?? null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("暂时无法读取 ZJU 账号");
      });
    return () => controller.abort();
  }, [attempt]);

  if (error)
    return (
      <main className="page-shell tools-index">
        <ToolHeading title={zju.label} parent="tools" />
        <DashboardCard className="account-prompt">
          <p role="alert">{error}</p>
          <button
            className="button secondary-button"
            onClick={() => {
              setError("");
              setAttempt(attempt + 1);
            }}
          >
            重试
          </button>
        </DashboardCard>
      </main>
    );
  if (account === undefined) return pending;
  if (path !== zju.href && account?.isValid) return children;
  return (
    <AccessPage path={path} account={account} onChange={setAccount}>
      {children}
    </AccessPage>
  );
}

function AccessPage({
  path,
  children,
  account,
  onChange
}: AccessProps & {
  account?: Account | null;
  onChange?: (account: Account | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  const directory = path === zju.href;
  const title = [courses, ...zjuTools].find((item) => item.href === path)?.label ?? zju.label;
  const loginHref = useLoginHref(path);
  const link = (
    <Link className="button primary-button" href={loginHref}>
      登录本站
    </Link>
  );
  return (
    <main className={`page-shell tools-page ${directory ? "zju-home-page" : "tools-index"}`}>
      <ToolHeading
        title={title}
        parent={directory ? "tools" : "zju"}
        actions={
          account?.isValid && !editing ? (
            <button
              type="button"
              className="button secondary-button"
              onClick={() => {
                setEditing(true);
                setNotice("");
              }}
            >
              账号设置
            </button>
          ) : directory && !onChange ? (
            link
          ) : null
        }
      />
      {notice && (
        <p role="status" className="auth-message success zju-page-message">
          {notice}
        </p>
      )}
      {!onChange && !directory && (
        <DashboardCard className="account-prompt">
          <p>登录本站后，验证 ZJU 账号即可使用{title}。</p>
          {link}
        </DashboardCard>
      )}
      {onChange && (!account?.isValid || editing) && (
        <AccountForm
          account={account ?? null}
          onCancel={() => setEditing(false)}
          onChange={(next) => {
            onChange(next);
            setEditing(false);
            setNotice(next ? "ZJU 账号已验证" : "已移除本站保存的 ZJU 账号");
          }}
        />
      )}
      {directory && children}
    </main>
  );
}

function AccountForm({
  account,
  onCancel,
  onChange
}: {
  account: Account | null;
  onCancel: () => void;
  onChange: (account: Account | null) => void;
}) {
  const [username, setUsername] = useState(account?.username ?? "");
  const [password, setPassword] = useState("");
  const [pintiaCookie, setCookie] = useState("");
  const [clearPintiaCookie, setClear] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const needsPassword = !account || username.trim() !== account.username;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy("save");
    setError("");
    try {
      const response = await fetchJson<{ account: Account }>("/api/zju/account", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password, pintiaCookie: pintiaCookie.trim() || undefined, clearPintiaCookie })
      });
      if (!response.account?.isValid) throw new Error("账号验证失败，请重试。");
      onChange(response.account);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败，请重试。");
    } finally {
      setBusy("");
    }
  }
  async function remove() {
    if (busy || !window.confirm("移除本站保存的 ZJU 账号和 Pintia 配置？再次使用时需要重新验证。")) return;
    setBusy("delete");
    setError("");
    try {
      await fetchJson("/api/zju/account", { method: "DELETE" });
      setUsername("");
      setPassword("");
      setCookie("");
      setClear(false);
      onChange(null);
    } catch {
      setError("移除失败，请重试。");
    } finally {
      setBusy("");
    }
  }

  return (
    <DashboardCard className="zju-account-card">
      <h2>{account?.isValid ? "账号设置" : "验证 ZJU 账号"}</h2>
      <p className="tool-account-meta">
        {account?.lastValidatedAt
          ? "上次验证 " + formatFullDateTime(account.lastValidatedAt)
          : "使用浙大统一身份认证，凭据加密保存。"}
      </p>
      <form className="tool-form" onSubmit={save}>
        <label>
          学号
          <input autoComplete="username" value={username} required onChange={(e) => setUsername(e.target.value)} />
        </label>
        <PasswordInput
          label="密码"
          value={password}
          onChange={setPassword}
          required={needsPassword}
          placeholder={needsPassword ? "" : "留空沿用原密码"}
        />
        <details className="tool-options">
          <summary>
            Pintia 待办 ·{" "}
            {clearPintiaCookie
              ? "待清除"
              : pintiaCookie.trim()
                ? "待更新"
                : account?.hasPintiaCookie
                  ? "已配置"
                  : "可选"}
          </summary>
          <label>
            Cookie
            <textarea
              value={pintiaCookie}
              rows={3}
              autoComplete="off"
              spellCheck={false}
              placeholder={account?.hasPintiaCookie ? "留空沿用原配置" : "粘贴 Pintia Cookie"}
              onChange={(e) => {
                setCookie(e.target.value);
                setClear(false);
              }}
            />
          </label>
          {account?.hasPintiaCookie && (
            <label className="tool-checkbox-label">
              <input
                type="checkbox"
                checked={clearPintiaCookie}
                onChange={(e) => {
                  setClear(e.target.checked);
                  setCookie("");
                }}
              />
              清除已保存的 Cookie
            </label>
          )}
        </details>
        {error && (
          <p role="alert" className="auth-message error">
            {error}
          </p>
        )}
        <div className="tool-action-row">
          <button type="submit" className="button primary-button" disabled={!!busy}>
            {busy === "save" ? "验证中…" : "验证并保存"}
          </button>
          {account?.isValid && (
            <button type="button" className="button secondary-button" disabled={!!busy} onClick={onCancel}>
              取消
            </button>
          )}
          {account && (
            <button type="button" className="button danger-link" disabled={!!busy} onClick={remove}>
              {busy === "delete" ? "移除中…" : "移除账号"}
            </button>
          )}
        </div>
      </form>
    </DashboardCard>
  );
}
