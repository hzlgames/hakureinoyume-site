"use client";

import { useSyncExternalStore } from "react";

function subscribe(pop: () => void) {
  window.addEventListener("popstate", pop);
  return () => window.removeEventListener("popstate", pop);
}

function lessonQuery() {
  const params = new URLSearchParams(window.location.search);
  const courseId = params.get("courseId") ?? "";
  const subId = params.get("subId") ?? "";
  return /^\d{1,30}$/.test(courseId) && /^\d{1,30}$/.test(subId) ? `?courseId=${courseId}&subId=${subId}` : "";
}

export function useLoginHref(path: string) {
  const query = useSyncExternalStore(subscribe, lessonQuery, () => "");
  if (!path.startsWith("/tools") && path !== "/admin") return "/login";
  const callback = path === "/tools/ZJU_tools/classroom.zju/live" ? path + query : path;
  return "/login?callback=" + encodeURIComponent(callback);
}
