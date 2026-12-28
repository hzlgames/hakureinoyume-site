"use client";
import { useEffect, useState } from "react";
import { DashboardCard } from "../../../_components/ui";
import { fetchJson, Job, ZjuToolShell, ZjuErrorMessage, JobLog, toolStatusLabel } from "../courses.zju/_components";

type Course = { id: string; courseName: string; teacherList: { userSid: string; userName: string; filled: boolean }[] };
export default function EvaluationPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  async function load() {
    setBusy(true);
    setError("");
    setConfirmed(false);
    try {
      const data = await fetchJson<{ courses: Course[] }>("/api/zju/evaluation");
      setCourses(data.courses);
      setLoaded(true);
      setSelected(
        data.courses.flatMap((course) =>
          course.teacherList.filter((t) => !t.filled).map((t) => `${course.id}:${t.userSid}`)
        )
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "读取失败。");
    } finally {
      setBusy(false);
    }
  }
  const running = jobs.some((job) => ["running", "queued"].includes(job.status));
  useEffect(() => {
    const refresh = () =>
      fetchJson<{ jobs: Job[] }>("/api/zju/jobs")
        .then((data) => setJobs(data.jobs.filter((job) => job.tool === "alt.zju/autojudge")))
        .catch(() => undefined);
    void refresh();
    if (!running) return;
    const timer = setInterval(() => void refresh(), 2500);
    return () => clearInterval(timer);
  }, [running]);
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const selections = courses
        .map((course) => ({
          courseId: course.id,
          teacherIds: course.teacherList
            .filter((t) => selected.includes(`${course.id}:${t.userSid}`))
            .map((t) => t.userSid)
        }))
        .filter((course) => course.teacherIds.length);
      const data = await fetchJson<{ job: Job }>("/api/zju/evaluation", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmed, selections })
      });
      setJobs((old) => [data.job, ...old]);
      setConfirmed(false);
      setSelected([]);
      setCourses([]);
      setLoaded(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "提交失败。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <ZjuToolShell title="自动评教" parent="zju">
      <ZjuErrorMessage message={error} />
      <DashboardCard className="tool-detail-card evaluation">
        <div className="tool-action-row">
          <button className="button primary-button" disabled={busy || running} onClick={() => void load()}>
            {busy ? "处理中…" : loaded ? "刷新待评课程" : "读取待评课程"}
          </button>
          {!!courses.length && (
            <>
              <button
                className="button secondary-button"
                disabled={busy || !courses.length}
                onClick={() => {
                  setSelected(
                    courses.flatMap((c) => c.teacherList.filter((t) => !t.filled).map((t) => `${c.id}:${t.userSid}`))
                  );
                  setConfirmed(false);
                }}
              >
                全选未评教师
              </button>
              <button
                className="button secondary-button"
                disabled={busy}
                onClick={() => {
                  setSelected([]);
                  setConfirmed(false);
                }}
              >
                清空选择
              </button>
            </>
          )}
        </div>
        {!courses.length ? (
          <p className="tool-account-meta">{loaded ? "暂无待评课程" : "确认后将向学校提交满分评价（5/5）。"}</p>
        ) : null}
        {courses.map((course) => (
          <div className="zju-job" key={course.id}>
            <h2>{course.courseName}</h2>
            {course.teacherList.map((teacher) => {
              const key = `${course.id}:${teacher.userSid}`;
              return (
                <label className="tool-checkbox-label" key={key}>
                  <input
                    type="checkbox"
                    checked={selected.includes(key)}
                    disabled={busy}
                    onChange={(e) => {
                      setSelected((old) => (e.target.checked ? [...old, key] : old.filter((x) => x !== key)));
                      setConfirmed(false);
                    }}
                  />
                  {teacher.userName}
                  {teacher.filled ? "（已评）" : ""}
                </label>
              );
            })}
          </div>
        ))}
        {!!selected.length && (
          <>
            <label className="tool-checkbox-label">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              确认向学校提交所选 {selected.length} 位教师的满分评价（5/5）。
            </label>
            <button
              className="button primary-button"
              disabled={busy || !confirmed || !selected.length || running}
              onClick={() => void submit()}
            >
              {busy ? "处理中" : "提交所选评价"}
            </button>
          </>
        )}
      </DashboardCard>
      {!!jobs.length && (
        <DashboardCard className="tool-detail-card evaluation">
          <h2>评教任务</h2>
          {jobs.map((job) => (
            <div className="zju-job" key={job.id}>
              <strong>{toolStatusLabel(job.status)}</strong>
              <JobLog job={job} />
              {["running", "queued"].includes(job.status) ? (
                <button
                  className="button secondary-button"
                  onClick={() =>
                    void fetchJson(`/api/zju/jobs/${job.id}`, { method: "DELETE" }).catch((e) => setError(e.message))
                  }
                >
                  取消剩余提交
                </button>
              ) : null}
            </div>
          ))}
        </DashboardCard>
      )}
    </ZjuToolShell>
  );
}
