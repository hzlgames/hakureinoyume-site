"use client";

import { useState, type ReactNode } from "react";
import { DashboardCard } from "../../../_components/ui";
import { ToolHeading } from "../../_components";

export type Course = {
  code: string;
  id: number;
  instructors: string[];
  name: string;
  status: string;
};

export type Job = {
  id: string;
  expiresAt?: string | null;
  persistentFiles?: boolean;
  filesExpired?: boolean;
  createdAt: string;
  error: string | null;
  logs: string;
  output: unknown;
  status: string;
  tool: string;
};

export function formatDateTime(value: string | null) {
  if (!value) return "无截止时间";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

export function formatFullDateTime(value: string | null) {
  if (!value) return "无时间";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

export function formatDueDistance(value: string | null, baseTime: number) {
  if (!value) return "无截止";
  const delta = new Date(value).getTime() - baseTime;
  const abs = Math.abs(delta);
  const day = 24 * 60 * 60 * 1000;
  const hour = 60 * 60 * 1000;
  const minute = 60 * 1000;
  const prefix = delta >= 0 ? "剩余" : "已过";
  if (abs < minute) return delta >= 0 ? "即将截止" : "刚刚截止";

  if (abs >= day) return `${prefix} ${Math.floor(abs / day)} 天`;
  if (abs >= hour) return `${prefix} ${Math.floor(abs / hour)} 小时`;
  return `${prefix} ${Math.max(1, Math.floor(abs / minute))} 分钟`;
}

export function formatSize(size: number) {
  if (!Number.isFinite(size) || size <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(size) / Math.log(1024)), units.length - 1);
  return `${Math.round(size / Math.pow(1024, index))} ${units[index]}`;
}

export function outputFiles(output: unknown): Array<{ name: string; size: number }> {
  if (typeof output !== "object" || output === null || !("files" in output)) return [];
  const files = (output as { files?: unknown }).files;
  if (!Array.isArray(files)) return [];

  return files.filter((item): item is { name: string; size: number } => {
    return (
      typeof item === "object" &&
      item !== null &&
      typeof (item as { name?: unknown }).name === "string" &&
      typeof (item as { size?: unknown }).size === "number"
    );
  });
}

export function toolStatusLabel(status: string) {
  const labels: Record<string, string> = {
    cancelled: "已取消",
    failed: "失败",
    queued: "排队中",
    running: "运行中",
    succeeded: "已完成"
  };
  return labels[status] ?? status;
}

export function toolStatusTone(status: string) {
  if (status === "failed") return "danger";
  if (status === "cancelled") return "muted";
  if (status === "queued" || status === "running") return "active";
  return "ok";
}

export function ZjuToolShell({
  actions,
  children,
  parent = "courses",
  title
}: {
  actions?: ReactNode;
  children: ReactNode;
  parent?: "courses" | "zju";
  title: string;
}) {
  return (
    <main className="page-shell tools-page zju-tool-page">
      <ToolHeading title={title} parent={parent} actions={actions} />
      {children}
    </main>
  );
}

export function ZjuMetricCard({ label, value, detail }: { detail?: ReactNode; label: string; value: ReactNode }) {
  return (
    <DashboardCard className="zju-metric-card">
      <span>{label}</span>
      <strong>{value}</strong>
      {detail ? <p>{detail}</p> : null}
    </DashboardCard>
  );
}

export function ZjuStatusPill({
  children,
  tone = "ok"
}: {
  children: ReactNode;
  tone?: "active" | "danger" | "muted" | "ok";
}) {
  return <span className={`tool-status-pill ${tone}`}>{children}</span>;
}

export function ZjuErrorMessage({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="auth-message error zju-page-message">
      {message}
    </p>
  );
}

type CourseOption = { id: number | string; name: string; teacher?: string; code?: string };

export function CoursePicker({
  courses,
  disabled,
  onRefresh,
  onSelect,
  selectedCourseId,
  children,
  allowManual = true
}: {
  courses: CourseOption[];
  disabled?: boolean;
  onRefresh: () => Promise<Pick<CourseOption, "id">[] | undefined>;
  onSelect: (courseId: string) => void;
  selectedCourseId: string;
  children: ReactNode;
  allowManual?: boolean;
}) {
  const [filter, setFilter] = useState("");
  const [manual, setManual] = useState(false);
  const keyword = filter.trim().toLowerCase();
  const selected = courses.find((c) => String(c.id) === selectedCourseId);
  const matches = courses.filter((c) => [c.name, c.teacher, c.code, c.id].join(" ").toLowerCase().includes(keyword));
  const display = matches.some((c) => String(c.id) === selectedCourseId);
  async function refresh() {
    const updated = await onRefresh();
    if (!updated) return;
    setFilter("");
    if (!manual && selectedCourseId && !updated.some((c) => String(c.id) === selectedCourseId)) {
      onSelect(String(updated[0]?.id ?? ""));
    }
  }
  return (
    <DashboardCard className="tool-detail-card zju-course-selector">
      <div className="zju-card-heading">
        <h2>选择课程</h2>
        <button className="button secondary-button compact-button" disabled={disabled} onClick={refresh} type="button">
          刷新课程
        </button>
      </div>
      <div className="tool-form">
        {manual ? (
          <label>
            课程 ID
            <input
              aria-label="手动输入课程 ID"
              inputMode="numeric"
              value={selectedCourseId}
              onChange={(event) => {
                const value = event.target.value.trim();
                if (/^\d{0,30}$/.test(value)) onSelect(value);
              }}
              disabled={disabled}
            />
          </label>
        ) : (
          <>
            {(courses.length > 6 || filter) && (
              <input
                type="search"
                aria-label="搜索课程"
                disabled={disabled}
                placeholder="搜索课程或编号"
                value={filter}
                onChange={(event) => {
                  const value = event.target.value;
                  setFilter(value);
                  if (value.trim() && selectedCourseId) onSelect("");
                }}
              />
            )}
            <select
              className="tool-select"
              aria-label="选择课程"
              disabled={disabled || !matches.length}
              onChange={(e) => onSelect(e.target.value)}
              value={display ? selectedCourseId : ""}
            >
              {!display && (
                <option value="" disabled>
                  {courses.length ? (matches.length ? "请选择课程" : "无匹配课程") : disabled ? "读取中…" : "暂无课程"}
                </option>
              )}
              {matches.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.name}
                  {course.teacher ? " · " + course.teacher : ""} · {course.id}
                </option>
              ))}
            </select>
          </>
        )}
        {selected && (selected.teacher || selected.code) && (
          <p className="course-summary">{[selected.teacher, selected.code].filter(Boolean).join(" · ")}</p>
        )}
        {allowManual && (
          <button
            type="button"
            className="subtle-action"
            disabled={disabled}
            onClick={() => {
              setManual(!manual);
              setFilter("");
              if (manual && !selected) onSelect(String(courses[0]?.id ?? ""));
            }}
          >
            {manual ? "从列表选择" : "手动输入课程 ID"}
          </button>
        )}
        {children}
      </div>
    </DashboardCard>
  );
}

export function JobLog({ job }: { job: Job }) {
  const active = job.status === "queued" || job.status === "running";
  const latest = job.logs?.trim().split("\n").pop();
  return (
    <>
      {job.error && <p className="zju-job-error">{job.error}</p>}
      {active && !job.error && <p className="job-progress">{latest || "等待开始…"}</p>}
      {job.logs && (
        <details className="tool-options">
          <summary>任务日志</summary>
          <pre>{job.logs}</pre>
        </details>
      )}
    </>
  );
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init).catch((error) => {
    if (init?.signal?.aborted) throw error;
    throw new Error("连接失败，请检查网络后重试。");
  });
  const payload = (await response.json().catch(() => {
    throw new Error("服务暂不可用，请稍后重试。");
  })) as T & { message?: string };
  if (!response.ok) {
    throw new Error(payload.message ?? "请求失败。");
  }
  return payload;
}

export function ZjuDownloads({ job }: { job: Job }) {
  const files = outputFiles(job.output);
  if (job.filesExpired) return <p className="tool-account-meta">文件已到期清理，需要时请重新创建下载任务。</p>;
  if (!files.length) return null;
  return (
    <div>
      <p className="tool-account-meta">
        {job.persistentFiles ? "共享字幕长期保存，压缩包保留两天。" : "文件保留两天。"}
        {job.expiresAt ? `到期 ${formatFullDateTime(job.expiresAt)}` : ""}
      </p>
      <div className="zju-file-links">
        {files.map((file) => (
          <a href={`/api/zju/jobs/${job.id}/files/${encodeURIComponent(file.name)}`} key={file.name}>
            {file.name} · {formatSize(file.size)}
          </a>
        ))}
      </div>
    </div>
  );
}
