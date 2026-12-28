"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { FormEvent } from "react";
import { Suspense, useState } from "react";
import { PasswordInput } from "../_components/auth/password-input";
import { AuthShell } from "../_components/auth/auth-shell";
import { authClient } from "../../lib/auth-client";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const linkError = searchParams.get("error");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(linkError ? "重置链接无效或已过期。" : "");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!token) {
      setError("缺少重置 token，请重新申请密码重置。");
      return;
    }

    setSubmitting(true);
    setNotice("");
    setError("");

    const result = await authClient
      .resetPassword({
        newPassword: password,
        token
      })
      .catch(() => null);
    setSubmitting(false);
    if (!result) {
      setError("连接失败，请稍后重试。");
      return;
    }

    if (result.error) {
      setError(result.error.message || "密码重置失败。");
      return;
    }

    setPassword("");
    setNotice("密码已更新，可以使用新密码登录。");
  }

  if (!token || linkError) {
    return (
      <AuthShell title="重置链接无效" subtitle="请重新申请重置邮件。">
        <div className="auth-card">
          <Link className="button primary-button" href="/forgot-password">
            重新申请
          </Link>
          <Link href="/login">返回登录</Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="设置新密码" subtitle="重置后，其他设备需要重新登录。">
      <form className="auth-card" onSubmit={handleSubmit}>
        <PasswordInput label="新密码" value={password} onChange={setPassword} creating />
        <button className="button primary-button auth-submit" disabled={submitting || !token} type="submit">
          {submitting ? "更新中" : "更新密码"}
        </button>
        <div className="auth-inline-actions">
          <Link href="/login">返回登录</Link>
          <Link href="/forgot-password">重新申请</Link>
        </div>
        {error ? (
          <p role="alert" className="auth-message error">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="auth-message success">
            {notice}
          </p>
        ) : null}
      </form>
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordForm />
    </Suspense>
  );
}
