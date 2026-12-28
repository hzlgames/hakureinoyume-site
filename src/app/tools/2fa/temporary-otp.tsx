"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, Eye, EyeOff } from "lucide-react";
import { TOTP } from "otpauth";
import { DashboardCard, ProgressBar } from "../../_components/ui";
import { parseImport } from "../../../lib/two-factor/core";
import styles from "./two-factor.module.css";

export function TemporaryOtp() {
  const [input, setInput] = useState("");
  const [visible, setVisible] = useState(false);
  const [now, setNow] = useState(0);
  const [notice, setNotice] = useState("");
  const parsed = useMemo(() => {
    if (!input.trim()) return { otp: null, error: "" };
    try {
      if (input.trim().startsWith("otpauth-migration:"))
        return { otp: null, error: "临时查看支持单个密钥或 otpauth://totp 链接。" };
      const { entries } = parseImport(input, "临时验证码");
      return { otp: new TOTP(entries[0]), error: "" };
    } catch (error) {
      return { otp: null, error: error instanceof Error ? error.message : "密钥格式无效。" };
    }
  }, [input]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    // Clear before a browser back/forward-cache snapshot can retain the secret.
    const clear = () => {
      setInput("");
      setNotice("");
      setVisible(false);
    };
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", clear);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", clear);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 2200);
    return () => clearTimeout(timer);
  }, [notice]);

  async function copy() {
    if (!parsed.otp) return;
    try {
      await navigator.clipboard.writeText(parsed.otp.generate({ timestamp: Date.now() }));
      setNotice("验证码已复制。");
    } catch {
      setNotice("复制失败，请手动选择验证码复制。");
    }
  }
  function clear() {
    setInput("");
    setNotice("");
    setVisible(false);
  }
  const code = parsed.otp && now ? parsed.otp.generate({ timestamp: now }) : "";
  const remaining = parsed.otp ? parsed.otp.period - (Math.floor(now / 1000) % parsed.otp.period) : 0;

  return (
    <section aria-label="临时验证码">
      <DashboardCard className={styles.temporaryPanel}>
        <div className={styles.cardHeading}>
          <h2>临时验证码</h2>
          <span className="tool-status-pill muted">本机生成 · 不保存</span>
        </div>
        <div className={styles.importGrid}>
          <div className="tool-form">
            <div className="password-field">
              <label htmlFor="temporary-otp-secret">临时密钥</label>
              <div className="tool-password-input">
                <input
                  id="temporary-otp-secret"
                  type={visible ? "text" : "password"}
                  value={input}
                  onChange={(event) => {
                    setInput(event.target.value);
                    setNotice("");
                  }}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={4096}
                  placeholder="Base32 密钥或 TOTP 链接"
                  aria-invalid={!!parsed.error}
                  aria-describedby={parsed.error ? "temporary-otp-error" : undefined}
                />
                <button
                  type="button"
                  className="tool-password-toggle"
                  aria-label={visible ? "隐藏临时密钥" : "显示临时密钥"}
                  onClick={() => setVisible((v) => !v)}
                >
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
            <div>
              <button
                type="button"
                className="button secondary-button"
                onClick={clear}
                aria-label="清空临时密钥"
                disabled={!input}
              >
                清空
              </button>
            </div>
            {parsed.error ? (
              <p id="temporary-otp-error" className="auth-message error" role="alert">
                {parsed.error}
              </p>
            ) : null}
          </div>
          <div className={styles.temporaryResult}>
            {code && parsed.otp ? (
              <>
                <button
                  type="button"
                  className={styles.code}
                  aria-label="复制临时验证码"
                  title="复制验证码"
                  onClick={() => void copy()}
                >
                  <span>
                    {code.slice(0, code.length / 2)} {code.slice(code.length / 2)}
                  </span>
                  <Copy size={19} />
                </button>
                <div className={styles.countdown}>
                  <span>{remaining} 秒后更新</span>
                  <span>
                    {parsed.otp.digits} 位 · {parsed.otp.algorithm}
                  </span>
                </div>
                <ProgressBar value={(remaining / parsed.otp.period) * 100} />
              </>
            ) : (
              <p className={styles.help}>等待输入密钥</p>
            )}
            <p className={styles.help}>使用设备时间，离开页面即清除。</p>
            {notice ? (
              <p role="status" className="auth-message">
                {notice}
              </p>
            ) : null}
          </div>
        </div>
      </DashboardCard>
    </section>
  );
}
