"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Search, Video } from "lucide-react";
import { DashboardCard } from "../../../_components/ui";
import {
  CoursePicker,
  fetchJson,
  formatFullDateTime,
  Job,
  ZjuDownloads,
  toolStatusLabel,
  toolStatusTone,
  ZjuErrorMessage,
  JobLog,
  ZjuMetricCard,
  ZjuStatusPill,
  ZjuToolShell
} from "../courses.zju/_components";

type ClassroomCourse = {
  id: string;
  teacher: string;
  title: string;
};

type ClassroomVideo = {
  courseId: string;
  playbackUrl: string | null;
  startAt: number;
  subId: string;
  title: string;
};

function timeAgo(seconds: number) {
  if (!seconds) return "未知时间";
  const diff = (Date.now() - seconds * 1000) / 1000;
  if (diff < 60) return "刚刚";
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)} 天前`;
  if (diff < 86400 * 365) return `${Math.floor(diff / (86400 * 30))} 个月前`;
  return `${Math.floor(diff / (86400 * 365))} 年前`;
}

export default function ZjuClassroomPage() {
  const [courses, setCourses] = useState<ClassroomCourse[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [videos, setVideos] = useState<ClassroomVideo[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState("");
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");
  const [provider, setProvider] = useState<"zhiyun" | "volcengine">("zhiyun");

  const loadCourses = useCallback(async () => {
    setLoading("courses");
    setError("");
    try {
      const payload = await fetchJson<{ courses?: ClassroomCourse[] }>("/api/zju/classroom/courses");
      const nextCourses = payload.courses ?? [];
      setCourses(nextCourses);
      setSelectedCourseId((current) => current || String(nextCourses[0]?.id ?? ""));
      return nextCourses;
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "课程读取失败。");
    } finally {
      setLoading("");
    }
  }, []);

  const loadJobs = useCallback(async () => {
    try {
      const payload = await fetchJson<{ jobs?: Job[] }>("/api/zju/jobs");
      setJobs((payload.jobs ?? []).filter((job) => job.tool === "classroom.zju/transcript"));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "任务读取失败。");
    }
  }, []);

  const loadVideos = useCallback(async () => {
    if (!selectedCourseId) return;
    setLoading("videos");
    setError("");
    try {
      const payload = await fetchJson<{ videos?: ClassroomVideo[] }>(
        `/api/zju/classroom/courses/${selectedCourseId}/videos`
      );
      setVideos(payload.videos ?? []);
      setHasLoaded(true);
      setQuery("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "视频读取失败。");
    } finally {
      setLoading("");
    }
  }, [selectedCourseId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCourses();
      void loadJobs();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadCourses, loadJobs]);

  useEffect(() => {
    if (!jobs.some((job) => ["queued", "running"].includes(job.status))) return;
    const timer = window.setInterval(() => void loadJobs().catch(() => undefined), 1800);
    return () => window.clearInterval(timer);
  }, [jobs, loadJobs]);

  const filteredVideos = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return videos;
    return videos.filter((video) => video.title.toLowerCase().includes(keyword));
  }, [videos, query]);

  function selectCourse(courseId: string) {
    setSelectedCourseId(courseId);
    setVideos([]);
    setHasLoaded(false);
    setQuery("");
  }

  async function copyUrl(url: string, key: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? "" : current)), 1600);
    } catch {
      setError("复制失败，请手动复制链接。");
    }
  }

  async function exportTranscript(video: ClassroomVideo) {
    setLoading(`transcript-${video.subId}`);
    setError("");
    try {
      await fetchJson<{ job?: Job }>("/api/zju/jobs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tool: "classroom.zju/transcript",
          provider,
          courseId: video.courseId || selectedCourseId,
          subId: video.subId,
          title: video.title
        })
      });
      await loadJobs();
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "转录任务创建失败。");
    } finally {
      setLoading("");
    }
  }

  async function cancelJob(jobId: string) {
    setError("");
    try {
      await fetchJson<{ ok: boolean }>(`/api/zju/jobs/${jobId}`, { method: "DELETE" });
      await loadJobs();
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "任务取消失败。");
    }
  }

  return (
    <ZjuToolShell parent="zju" title="回放与转录">
      <ZjuErrorMessage message={error} />

      <div className="zju-detail-layout">
        <div className="zju-side-stack">
          <CoursePicker
            courses={courses.map((c) => ({ id: c.id, name: c.title, teacher: c.teacher }))}
            disabled={!!loading}
            onRefresh={loadCourses}
            onSelect={selectCourse}
            selectedCourseId={selectedCourseId}
          >
            <button
              type="button"
              className="button primary-button"
              disabled={!selectedCourseId || !!loading}
              onClick={loadVideos}
            >
              {loading === "videos" ? "读取中…" : "读取录播"}
            </button>
          </CoursePicker>

          <DashboardCard className="tool-detail-card zju-control-card">
            <label className="tool-form">
              <span>转录字幕来源</span>
              <select
                className="tool-select"
                aria-label="转录字幕来源"
                value={provider}
                onChange={(event) => setProvider(event.target.value as "zhiyun" | "volcengine")}
              >
                <option value="zhiyun">智云课堂原有字幕</option>
                <option value="volcengine">火山引擎转写字幕</option>
              </select>
            </label>
            <p className="tool-account-meta">
              {provider === "zhiyun"
                ? "导出 PPT 图片和 Markdown，保留两天。"
                : "首次转写消耗识别额度。额外导出 SRT / TXT，字幕长期保存，下载包保留两天。"}
            </p>
            <label className="zju-search-field">
              <Search size={16} />
              <input
                onChange={(event) => setQuery(event.target.value)}
                aria-label="搜索录播标题"
                placeholder="搜索录播标题"
                type="search"
                value={query}
              />
            </label>
          </DashboardCard>
        </div>

        <div className="zju-detail-main">
          <div className="zju-metric-grid">
            <ZjuMetricCard detail="当前课程录播" label="录播数" value={videos.length} />
            <ZjuMetricCard
              detail="可复制回放链接"
              label="可播放"
              value={videos.filter((video) => video.playbackUrl).length}
            />
            <ZjuMetricCard detail="最近的转录任务" label="转录任务" value={jobs.length} />
          </div>

          <DashboardCard className="tool-detail-card">
            <div className="zju-card-heading">
              <div className="card-title">
                <Video size={18} />
                录播列表
              </div>
              <ZjuStatusPill tone="muted">
                {filteredVideos.length} / {videos.length}
              </ZjuStatusPill>
            </div>
            <div className="zju-material-list">
              {filteredVideos.length === 0 ? (
                <p className="tool-empty">
                  {loading === "videos"
                    ? "正在读取录播..."
                    : !hasLoaded
                      ? "选择课程后读取录播"
                      : query
                        ? "没有匹配的录播"
                        : "此课程暂无录播"}
                </p>
              ) : null}
              {filteredVideos.map((video, index) => (
                <div
                  className="zju-activity-row zju-replay-row"
                  key={video.subId}
                  style={{ animationDelay: `${Math.min(index * 28, 320)}ms` }}
                >
                  <div className="zju-activity-body">
                    <strong>{video.title}</strong>
                    <div className="zju-tag-row">
                      <span>{timeAgo(video.startAt)}</span>
                      {video.playbackUrl ? null : <span>无回放链接</span>}
                    </div>
                  </div>
                  <div className="zju-replay-actions">
                    {video.playbackUrl ? (
                      <>
                        <button
                          className="button secondary-button compact-button"
                          onClick={() => copyUrl(video.playbackUrl as string, video.subId)}
                          type="button"
                        >
                          {copied === video.subId ? "已复制" : "复制链接"}
                        </button>
                        <a
                          className="button secondary-button compact-button"
                          href={video.playbackUrl}
                          rel="noreferrer"
                          target="_blank"
                          title="在新标签打开"
                        >
                          播放
                        </a>
                      </>
                    ) : null}
                    <button
                      className="button secondary-button compact-button"
                      disabled={!!loading}
                      onClick={() => exportTranscript(video)}
                      type="button"
                    >
                      {loading === `transcript-${video.subId}` ? "创建中" : "导出转录"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </DashboardCard>

          <DashboardCard className="tool-detail-card">
            <div className="zju-card-heading">
              <div className="card-title">
                <FileText size={18} />
                转录任务
              </div>
              <button className="button secondary-button compact-button" onClick={() => void loadJobs()} type="button">
                刷新任务
              </button>
            </div>
            <div className="zju-job-list">
              {jobs.length === 0 ? <p className="tool-empty">暂无转录任务。</p> : null}
              {jobs.map((job) => {
                const active = ["queued", "running"].includes(job.status);
                return (
                  <div className="zju-job" key={job.id}>
                    <div className="zju-job-header">
                      <div>
                        <ZjuStatusPill tone={toolStatusTone(job.status)}>{toolStatusLabel(job.status)}</ZjuStatusPill>
                        <span>{formatFullDateTime(job.createdAt)}</span>
                      </div>
                      {active ? (
                        <button
                          className="button secondary-button compact-button"
                          onClick={() => void cancelJob(job.id)}
                          title="中止我的转录请求"
                          aria-label="中止我的转录请求"
                          type="button"
                        >
                          中止转录
                        </button>
                      ) : null}
                    </div>
                    <JobLog job={job} />
                    <ZjuDownloads job={job} />
                  </div>
                );
              })}
            </div>
          </DashboardCard>
        </div>
      </div>
    </ZjuToolShell>
  );
}
