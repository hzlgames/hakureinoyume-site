"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { FormEvent } from "react";
import { Suspense, useState } from "react";
import { PasswordInput } from "../_components/auth/password-input";
import { AuthShell } from "../_components/auth/auth-shell";
import { authClient, signIn } from "../../lib/auth-client";

function safeCallbackPath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return "/";
  }

  try {
    const target = new URL(value, "https://site.invalid");
    return target.origin === "https://site.invalid" && !target.pathname.startsWith("//")
      ? target.pathname + target.search + target.hash
      : "/";
  } catch {
    return "/";
  }
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [unverified, setUnverified] = useState(false);
  const callback = safeCallbackPath(searchParams.get("callback"));

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");

    setUnverified(false);
    const result = await signIn
      .email({
        email: email.trim().toLowerCase(),
        password,
        rememberMe: true
      })
      .catch(() => null);
    setSubmitting(false);
    if (!result) {
      setError("连接失败，请稍后重试。");
      return;
    }

    if (result.error) {
      if (result.error.code === "EMAIL_NOT_VERIFIED") {
        setUnverified(true);
        setError("邮箱尚未验证，请查收验证邮件。");
        return;
      }

      setError(result.error.status === 401 ? "邮箱或密码不正确" : result.error.message || "登录失败，请稍后重试。");
      return;
    }

    router.replace(callback);
    router.refresh();
  }

  async function resendVerification() {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      setError("请先输入邮箱。");
      return;
    }

    setError("");
    setNotice("");

    setResending(true);
    const result = await authClient
      .sendVerificationEmail({
        email: normalizedEmail,
        callbackURL: callback
      })
      .catch(() => null);
    setResending(false);
    if (!result) {
      setError("连接失败，请稍后重试。");
      return;
    }

    if (result.error) {
      setError(result.error.message || "验证邮件发送失败。");
      return;
    }

    setNotice("验证邮件已发送，请查收邮箱。");
  }

  return (
    <AuthShell title="登录账号">
      <form className="auth-card" onSubmit={handleLogin}>
        <label>
          <span>邮箱</span>
          <input
            autoComplete="email"
            onChange={(event) => {
              setEmail(event.target.value);
              setUnverified(false);
              setError("");
              setNotice("");
            }}
            required
            type="email"
            value={email}
          />
        </label>
        <PasswordInput label="密码" value={password} onChange={setPassword} />
        <button className="button primary-button auth-submit" disabled={submitting} type="submit">
          {submitting ? "登录中" : "登录"}
        </button>
        <div className="auth-inline-actions">
          <Link href="/register">创建账号</Link>
          <Link href="/forgot-password">忘记密码</Link>
        </div>
        {error ? (
          <p role="alert" className="auth-message error">
            {error}
          </p>
        ) : null}
        {unverified && (
          <button
            className="button secondary-button"
            type="button"
            disabled={resending || submitting}
            onClick={resendVerification}
          >
            {resending ? "发送中…" : "重新发送验证邮件"}
          </button>
        )}
        {notice ? (
          <p role="status" className="auth-message success">
            {notice}
          </p>
        ) : null}
      </form>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
