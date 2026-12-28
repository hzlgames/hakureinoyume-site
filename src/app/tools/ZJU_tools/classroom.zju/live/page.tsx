"use client";
import { useEffect, useRef, useState } from "react";
import { Copy, ExternalLink, PlayCircle, RefreshCcw } from "lucide-react";
import { DashboardCard } from "../../../../_components/ui";
import {
  fetchJson,
  formatFullDateTime,
  type Job,
  JobLog,
  toolStatusLabel,
  ZjuErrorMessage,
  ZjuStatusPill,
  ZjuToolShell
} from "../../courses.zju/_components";
import type { LiveCourse, LiveLesson, LiveScan, LiveStream } from "../../../../../lib/zju/live-core";
import Player from "./Player";

const endpoint = "/api/zju/classroom/live";
const numericId = (value: string) => /^\d{1,30}$/.test(value);
const statusLabel: Record<string, string> = { "1": "直播中", "2": "准备中", "6": "回放" };
function rememberLesson(lesson?: LiveLesson) {
  const url = new URL(window.location.href);
  if (lesson) {
    url.searchParams.set("courseId", lesson.courseId);
    url.searchParams.set("subId", lesson.subId);
  } else {
    url.searchParams.delete("courseId");
    url.searchParams.delete("subId");
  }
  window.history.replaceState(null, "", url.pathname + url.search);
}

export default function LivePage() {
  const [courses, setCourses] = useState<LiveCourse[]>([]);
  const [lessons, setLessons] = useState<LiveLesson[]>([]);
  const [courseId, setCourseId] = useState("");
  const [subId, setSubId] = useState("");
  const [source, setSource] = useState<{ action: "today" | "lessons"; courseId?: string } | null>(null);
  const [heading, setHeading] = useState("课节列表");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<LiveLesson | null>(null);
  const [streams, setStreams] = useState<LiveStream[]>([]);
  const [streamIndex, setStreamIndex] = useState(0);
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const playerHeading = useRef<HTMLHeadingElement>(null);
  const restore = useRef<AbortController | null>(null);
  const activeJob = job && ["queued", "running"].includes(job.status);
  const disabled = Boolean(busy) || Boolean(activeJob);
  const stream = streams[streamIndex];

  useEffect(() => {
    const controller = new AbortController();
    void fetchJson<{ courses: LiveCourse[] }>(`${endpoint}?action=courses`, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setCourses(data.courses);
      })
      .catch(() => {
        /* Refresh and manual course selection remain available. */
      });
    void fetchJson<{ jobs: Job[] }>("/api/zju/jobs", { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted)
          setJob(
            (current) =>
              current ??
              data.jobs.find((j) => j.tool === "classroom.zju/live-scan" && ["queued", "running"].includes(j.status)) ??
              null
          );
      })
      .catch(() => {
        /* A history read must not block the live entry points. */
      });
    return () => controller.abort();
  }, []);

  async function perform(label: string, action: () => Promise<void>) {
    if (lock.current) return;
    restore.current?.abort();
    lock.current = true;
    setBusy(label);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "请求失败。");
    } finally {
      lock.current = false;
      setBusy("");
    }
  }
  async function readLessons(action: "today" | "lessons", id = "", refresh = false) {
    await perform("读取课节", async () => {
      setLessons([]);
      setSelected(null);
      setStreams([]);
      setSource(null);
      rememberLesson();
      setJob(null);
      const params = new URLSearchParams({ action, courseId: id, refresh: refresh ? "1" : "0" });
      const data = await fetchJson<{ lessons: LiveLesson[] }>(`${endpoint}?${params}`);
      setLessons(data.lessons);
      setSource({ action, courseId: id });
      setHeading(
        action === "today" ? "今日全校直播" : `${courses.find((c) => c.id === id)?.title || `课程 ${id}`} · 课节`
      );
      setQuery("");
    });
  }
  async function openLesson(item: LiveLesson) {
    await perform("读取播放链接", async () => {
      setSelected(item);
      setStreams([]);
      setStreamIndex(0);
      rememberLesson(item);
      if (item.status && item.status !== "1") {
        if (item.playbackUrl) setStreams([{ name: "回放", url: item.playbackUrl }]);
        else setNotice(item.status === "2" ? "直播尚未开始。" : "回放尚未就绪，可查看已保存字幕。");
        return;
      }
      const params = new URLSearchParams({
        action: "streams",
        subId: item.subId,
        courseId: item.courseId,
        type: item.type
      });
      const data = await fetchJson<{ streams: LiveStream[] }>(`${endpoint}?${params}`);
      setStreams(data.streams);
      if (!data.streams.length) setNotice("暂无直播画面。仅输入课节 ID 时，可补充课程 ID 后重试。");
    });
  }
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const savedCourse = params.get("courseId") || "",
      savedSub = params.get("subId") || "";
    if (!numericId(savedCourse) || !numericId(savedSub)) return;
    const controller = new AbortController();
    restore.current = controller;
    void fetchJson<{ lessons: LiveLesson[] }>(`${endpoint}?action=lessons&courseId=${savedCourse}`, {
      signal: controller.signal
    })
      .then((data) => {
        const item = data.lessons.find((l) => l.subId === savedSub);
        if (controller.signal.aborted) return;
        setCourseId(savedCourse);
        setSubId(savedSub);
        setLessons(data.lessons);
        setSource({ action: "lessons", courseId: savedCourse });
        setHeading(`课程 ${savedCourse} · 课节`);
        if (item) void openLesson(item);
        else setNotice("找不到该课节，请重新选择。");
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("课节恢复失败，请重新选择课程。");
      });
    return () => controller.abort();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // The player sits above a potentially long lesson list.
    if (selected) playerHeading.current?.focus();
  }, [selected]);

  // Poll only this job; serial requests and cleanup prevent stale updates after navigation.
  useEffect(() => {
    if (!job || !["queued", "running"].includes(job.status)) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const data = await fetchJson<{ job: Job }>(`/api/zju/jobs/${job.id}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setJob(data.job);
        if (data.job.status === "succeeded") {
          const result = data.job.output as LiveScan;
          setLessons(result.live);
          setSource(null);
          setHeading("我的课程直播检测结果");
          setQuery("");
          setNotice(
            result.failed.length
              ? `${result.failed.length} 门课程检测失败，结果不完整：${result.failed.map((c) => c.title).join("、")}`
              : `已检测 ${result.checked} 门课程，发现 ${result.live.length} 节直播。`
          );
        } else if (data.job.status === "failed") setError(data.job.error || "检测失败。");
        if (["queued", "running"].includes(data.job.status)) timer = setTimeout(poll, 1500);
      } catch (e) {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : "读取任务失败。");
          timer = setTimeout(poll, 3000);
        }
      }
    };
    timer = setTimeout(poll, 500);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [job?.id, job?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <ZjuToolShell title="直播与回放" parent="zju">
      <ZjuErrorMessage message={error} />
      {notice ? (
        <p className="tool-account-meta" role="status">
          {notice}
        </p>
      ) : null}
      {busy ? (
        <p role="status" className="tool-account-meta">
          {busy}中…
        </p>
      ) : null}
      <div className="zju-detail-layout">
        <div className="zju-side-stack">
          <DashboardCard className="tool-detail-card">
            <h2>直播入口</h2>
            <div className="tool-action-row">
              <button className="button primary-button" disabled={disabled} onClick={() => void readLessons("today")}>
                <PlayCircle size={18} />
                今日全校直播
              </button>
              <button
                className="button secondary-button"
                disabled={disabled}
                onClick={() =>
                  void perform("创建检测任务", async () => {
                    const data = await fetchJson<{ job: Job }>("/api/zju/jobs", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ tool: "classroom.zju/live-scan" })
                    });
                    rememberLesson();
                    setJob(data.job);
                    setLessons([]);
                    setSource(null);
                    setSelected(null);
                    setStreams([]);
                  })
                }
              >
                检测我的课程直播
              </button>
            </div>
          </DashboardCard>
          <DashboardCard className="tool-detail-card zju-course-selector">
            <div className="zju-card-heading">
              <h2>我的课程</h2>
              <button
                className="button secondary-button compact-button"
                disabled={disabled}
                onClick={() =>
                  void perform("刷新课程", async () => {
                    const data = await fetchJson<{ courses: LiveCourse[] }>(`${endpoint}?action=courses&refresh=1`);
                    setCourses(data.courses);
                    if (!data.courses.length) setNotice("暂无课程，可手动输入课程 ID 查询。");
                  })
                }
              >
                刷新课程
              </button>
            </div>
            <select
              aria-label="选择我的课程"
              className="tool-select"
              disabled={disabled}
              value={courses.some((c) => c.id === courseId) ? courseId : ""}
              onChange={(e) => setCourseId(e.target.value)}
            >
              <option value="">请选择课程</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} · {c.teacher}
                </option>
              ))}
            </select>
            <form
              className="tool-form"
              onSubmit={(e) => {
                e.preventDefault();
                void readLessons("lessons", courseId);
              }}
            >
              <details className="tool-options">
                <summary>手动输入课程 ID</summary>
                <label>
                  <span>课程 ID</span>
                  <input
                    inputMode="numeric"
                    pattern="[0-9]{1,30}"
                    value={courseId}
                    onChange={(e) => setCourseId(e.target.value.trim())}
                    disabled={disabled}
                  />
                </label>
              </details>
              <button className="button primary-button" disabled={disabled || !numericId(courseId)}>
                读取课程课节
              </button>
            </form>
            <details className="tool-options">
              <summary>通过课节 ID 打开直播</summary>
              <form
                className="tool-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void openLesson({
                    subId,
                    courseId,
                    type: "",
                    title: `课节 ${subId}`,
                    status: "",
                    startAt: 0,
                    room: "",
                    playbackUrl: null
                  });
                }}
              >
                <label>
                  <span>课节 ID</span>
                  <input
                    inputMode="numeric"
                    pattern="[0-9]{1,30}"
                    value={subId}
                    onChange={(e) => setSubId(e.target.value.trim())}
                    disabled={disabled}
                  />
                </label>
                <button
                  className="button secondary-button"
                  disabled={disabled || !numericId(subId) || (courseId !== "" && !numericId(courseId))}
                >
                  获取课节直播
                </button>
              </form>
            </details>
          </DashboardCard>
        </div>
        <div className="zju-detail-main">
          {job ? (
            <DashboardCard className="tool-detail-card zju-job">
              <div className="zju-card-heading">
                <h2>直播检测任务</h2>
                <ZjuStatusPill tone={job.status === "failed" ? "danger" : activeJob ? "active" : "muted"}>
                  {toolStatusLabel(job.status)}
                </ZjuStatusPill>
              </div>
              <JobLog job={job} />
              {activeJob ? (
                <button
                  className="button secondary-button"
                  disabled={Boolean(busy)}
                  onClick={() =>
                    void perform("取消任务", async () => {
                      await fetchJson(`/api/zju/jobs/${job.id}`, { method: "DELETE" });
                      setJob((current) => (current ? { ...current, status: "cancelled" } : current));
                    })
                  }
                >
                  取消检测
                </button>
              ) : null}
            </DashboardCard>
          ) : null}
          {selected ? (
            <DashboardCard className="tool-detail-card">
              <div className="zju-card-heading">
                <h2 tabIndex={-1} ref={playerHeading}>
                  {selected.title}
                </h2>
                {selected.status !== "6" ? (
                  <button
                    className="button secondary-button compact-button"
                    disabled={disabled}
                    onClick={() => void openLesson(selected)}
                  >
                    <RefreshCcw size={16} />
                    刷新播放链接
                  </button>
                ) : null}
              </div>
              {streams.length ? (
                <>
                  {streams.length > 1 && (
                    <label className="tool-form">
                      <span>选择画面</span>
                      <select
                        className="tool-select"
                        value={streamIndex}
                        onChange={(e) => {
                          setStreamIndex(Number(e.target.value));
                          setNotice("");
                        }}
                      >
                        {streams.map((s, i) => (
                          <option key={`${s.name}-${i}`} value={i}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {stream ? (
                    <>
                      <Player
                        key={stream.url}
                        url={stream.url}
                        lesson={selected ?? undefined}
                        classroom={stream.audioSource === "classroom" || /^(教师|教室)(画面)?$/.test(stream.name)}
                      />
                      <div className="tool-action-row">
                        <button
                          className="button secondary-button"
                          onClick={() =>
                            void perform("复制链接", async () => {
                              await navigator.clipboard.writeText(stream.url);
                              setNotice("播放链接已复制。");
                            })
                          }
                        >
                          <Copy size={16} />
                          {notice === "播放链接已复制。" ? "已复制" : "复制链接"}
                        </button>
                        <a
                          className="button secondary-button"
                          href={stream.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink size={16} />
                          打开链接
                        </a>
                      </div>
                    </>
                  ) : null}
                </>
              ) : busy === "读取播放链接" ? (
                <p className="tool-empty">正在读取播放链接…</p>
              ) : (
                <>
                  <p className="tool-empty">{notice || error || "暂无可播放画面。"}</p>
                  <Player url="" lesson={selected} />
                </>
              )}
            </DashboardCard>
          ) : null}
          <DashboardCard className="tool-detail-card">
            <div className="zju-card-heading">
              <h2>{heading}</h2>
              {source ? (
                <button
                  className="button secondary-button compact-button"
                  disabled={disabled}
                  onClick={() => void readLessons(source.action, source.courseId, true)}
                >
                  <RefreshCcw size={16} />
                  刷新
                </button>
              ) : null}
            </div>
            {!!lessons.length && (
              <label className="tool-form">
                <span>搜索课节</span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="标题或教室"
                />
              </label>
            )}
            <div className="zju-list">
              {lessons
                .filter((l) => `${l.title} ${l.room}`.includes(query))
                .map((l, i) => (
                  <div className="zju-list-row" key={`${l.courseId}-${l.subId}-${i}`}>
                    <div>
                      <strong>{l.title}</strong>
                      <span>
                        {l.startAt ? formatFullDateTime(new Date(l.startAt * 1000).toISOString()) : "时间未提供"}
                        {l.room ? ` · ${l.room}` : ""}
                      </span>
                    </div>
                    <div className="zju-row-side">
                      <ZjuStatusPill tone={l.status === "1" ? "active" : "muted"}>
                        {statusLabel[l.status] || `状态 ${l.status || "未知"}`}
                      </ZjuStatusPill>
                      <button
                        className="button secondary-button compact-button"
                        disabled={disabled}
                        onClick={() => void openLesson(l)}
                      >
                        打开{l.status === "6" ? "回放" : "直播"}
                      </button>
                    </div>
                  </div>
                ))}
            </div>
            {!lessons.length ? (
              <p className="tool-empty">
                {busy === "读取课节"
                  ? "正在读取课节…"
                  : activeJob
                    ? "正在检测直播…"
                    : source || job?.status === "succeeded"
                      ? "暂无课节"
                      : "选择直播或课程后显示课节"}
              </p>
            ) : !lessons.some((l) => `${l.title} ${l.room}`.includes(query)) ? (
              <p className="tool-empty">没有匹配的课节。</p>
            ) : null}
          </DashboardCard>
        </div>
      </div>
    </ZjuToolShell>
  );
}
