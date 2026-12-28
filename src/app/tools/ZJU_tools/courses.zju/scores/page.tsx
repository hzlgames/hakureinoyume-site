"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen } from "lucide-react";
import { DashboardCard } from "../../../../_components/ui";
import {
  Course,
  CoursePicker,
  fetchJson,
  ZjuErrorMessage,
  ZjuMetricCard,
  ZjuStatusPill,
  ZjuToolShell
} from "../_components";

type Score = {
  id: number | string;
  score: string;
  title: string;
  type: "作业" | "考试";
};

function parseScore(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export default function ZjuScoresPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [scores, setScores] = useState<Score[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [loading, setLoading] = useState("");
  const [loadedCourseId, setLoadedCourseId] = useState("");
  const [error, setError] = useState("");

  const loadCourses = useCallback(async () => {
    setLoading("courses");
    setError("");
    try {
      const payload = await fetchJson<{ courses?: Course[] }>("/api/zju/courses");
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

  const loadScores = useCallback(async () => {
    if (!selectedCourseId) return;
    setLoading("scores");
    setError("");
    try {
      const payload = await fetchJson<{ scores?: Score[] }>(`/api/zju/courses/${selectedCourseId}/scores`);
      setScores(payload.scores ?? []);
      setLoadedCourseId(selectedCourseId);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "分数读取失败。");
    } finally {
      setLoading("");
    }
  }, [selectedCourseId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadCourses(), 0);
    return () => window.clearTimeout(timer);
  }, [loadCourses]);

  const stats = useMemo(() => {
    const numericScores = scores
      .map((score) => parseScore(score.score))
      .filter((score): score is number => score !== null);
    const average =
      numericScores.length > 0
        ? Math.round((numericScores.reduce((sum, score) => sum + score, 0) / numericScores.length) * 10) / 10
        : null;

    return {
      average,
      exams: scores.filter((score) => score.type === "考试").length,
      homework: scores.filter((score) => score.type === "作业").length
    };
  }, [scores]);

  const selectedCourse = courses.find((course) => String(course.id) === loadedCourseId);

  return (
    <ZjuToolShell title="课程成绩">
      <ZjuErrorMessage message={error} />

      <div className="zju-detail-layout">
        <CoursePicker
          courses={courses.map((course) => ({ ...course, teacher: course.instructors?.join(" / ") }))}
          disabled={!!loading}
          onRefresh={loadCourses}
          onSelect={(id) => {
            setSelectedCourseId(id);
            setScores([]);
            setLoadedCourseId("");
          }}
          selectedCourseId={selectedCourseId}
        >
          <button
            className="button primary-button"
            disabled={!selectedCourseId || !!loading}
            onClick={loadScores}
            type="button"
          >
            {loading === "scores" ? "读取中…" : "查询分数"}
          </button>
        </CoursePicker>

        <div className="zju-detail-main">
          <div className="zju-metric-grid">
            <ZjuMetricCard detail={selectedCourse?.name ?? "选择课程后查询"} label="记录数" value={scores.length} />
            <ZjuMetricCard detail="仅计数字成绩" label="平均分" value={stats.average ?? "—"} />
            <ZjuMetricCard label="作业 / 考试" value={`${stats.homework} / ${stats.exams}`} />
          </div>

          <DashboardCard className="tool-detail-card">
            <div className="zju-card-heading">
              <div className="card-title">
                <BookOpen size={18} />
                分数明细
              </div>
              {loadedCourseId ? <ZjuStatusPill tone="muted">课程 ID {loadedCourseId}</ZjuStatusPill> : null}
            </div>
            <div className="zju-score-table">
              {scores.length === 0 ? (
                <p className="tool-empty">
                  {loading === "scores" ? "正在读取分数..." : loadedCourseId ? "此课程暂无成绩" : "选择课程后查询分数"}
                </p>
              ) : null}
              {scores.map((score) => (
                <div className="zju-score-row" key={`${score.type}-${score.id}`}>
                  <div>
                    <strong>{score.title}</strong>
                    <span>{score.type}</span>
                  </div>
                  <ZjuStatusPill tone={score.score === "—" ? "muted" : "ok"}>{score.score}</ZjuStatusPill>
                </div>
              ))}
            </div>
          </DashboardCard>
        </div>
      </div>
    </ZjuToolShell>
  );
}
