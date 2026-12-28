"use client";

import { Eye, EyeOff } from "lucide-react";
import { useId, useState } from "react";

export function PasswordInput({
  label,
  value,
  onChange,
  creating = false,
  required = true,
  placeholder
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  creating?: boolean;
  required?: boolean;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <div className="tool-password-input">
        <input
          id={id}
          type={visible ? "text" : "password"}
          required={required}
          autoComplete={creating ? "new-password" : "current-password"}
          value={value}
          minLength={creating ? 8 : undefined}
          maxLength={creating ? 128 : undefined}
          placeholder={creating ? "至少 8 个字符" : placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className="tool-password-toggle"
          aria-label={visible ? "隐藏密码" : "显示密码"}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  );
}
