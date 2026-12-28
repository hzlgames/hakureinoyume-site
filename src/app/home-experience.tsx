"use client";

import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, MapPin } from "lucide-react";
import { CardHeader, DashboardCard, ProgressBar } from "./_components/ui";
import { siteName, type BackgroundResponse } from "./site-theme";
import { shortcuts } from "./tools/catalog";
import { InteractiveMascot } from "./_components/interactive-mascot";
import { NeteasePlayer } from "./_components/netease-player";

type WeatherState = {
  temperature: number | null;
  condition: string;
  windDirection: string;
  windSpeed: number | null;
  humidity: number | null;
  location: string;
  status: "ready" | "error";
};

type CalendarEvent = {
  title: string;
  type: "holiday" | "workday" | "observance";
  description: string;
  source: "timor.tech" | "Nager.Date" | "local-fallback";
};

type CalendarDay = {
  key: string;
  date: Date;
  day: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  events: CalendarEvent[];
};

type CalendarApiResponse = {
  year: number;
  events: Record<string, CalendarEvent[]>;
};

type WeatherApiResponse = {
  temperature: number | null;
  weatherCode: number | null;
  windDirection: number | null;
  windSpeed: number | null;
  humidity: number | null;
  source: "Open-Meteo";
};

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
const DEFAULT_COORDS = { latitude: 31.2304, longitude: 121.4737, location: "上海" };

const tasks = [
  ["复习线性代数", "09:00"],
  ["阅读《东方求闻史纪》", "11:30"],
  ["算法题训练", "14:00"],
  ["日记记录", "21:00"],
  ["锻炼身体", ""],
  ["整理笔记", ""]
];
const week = [2.5, 3.1, 1.8, 2.6, 3.8, 1.6, 3.2];
const diary = [
  ["05/18", "博丽神社的清晨", "清晨的阳光透过鸟居，洒在石板路上。今天也要好好努力呢。"],
  ["05/16", "关于梦想的碎片", "梦想就像是远方的结界，既神秘又指引着我前进。"],
  ["05/14", "学习使我快乐", "解决一道难题后的成就感，真是太棒了！"]
];
const collections = [
  ["东方雅乐集 · Vol.4", "森罗万象", "音乐"],
  ["幻想乡缘起", "ZUN", "设定集"],
  ["东方梦想", "黄昏 Frontier", "音乐"],
  ["异变解读笔记", "个人笔记", "随笔"]
];
const projects = [
  ["个人网站重构", 75],
  ["毕业设计", 60],
  ["日语 N2 备考", 40],
  ["游戏开发练习", 20]
] as const;

function StudyCards() {
  const [done, setDone] = useState([2, 3]);
  return (
    <section id="study" className="study-grid" aria-label="学习">
      <DashboardCard>
        <CardHeader
          title="今日任务"
          action={
            <span className="task-count" role="status">
              {done.length} / {tasks.length} 已完成
            </span>
          }
        />
        <ProgressBar value={(100 * done.length) / tasks.length} />
        <div className="task-list">
          {tasks.map(([name, time], index) => (
            <label className={done.includes(index) ? "task-item completed" : "task-item"} key={name}>
              <input
                type="checkbox"
                checked={done.includes(index)}
                onChange={(e) => {
                  setDone(e.target.checked ? [...done, index] : done.filter((id) => id !== index));
                }}
              />
              <span className="task-text">{name}</span>
              <time className="task-time">{time}</time>
            </label>
          ))}
        </div>
      </DashboardCard>
      <DashboardCard className="study-chart">
        <CardHeader title="学习轨迹" action={<span className="task-count">本周</span>} />
        <div className="chart-stats">
          <strong>{week.reduce((sum, h) => sum + h, 0).toFixed(1)}</strong> 小时
        </div>
        <div className="week-chart">
          {week.map((hours, i) => (
            <div key={i} className={hours === Math.max(...week) ? "peak" : ""}>
              <span>{hours}</span>
              <div style={{ height: (hours / 4) * 70 + "%" }} />
              <span>周{WEEKDAYS[(i + 1) % 7]}</span>
            </div>
          ))}
        </div>
      </DashboardCard>
    </section>
  );
}

const weatherDescriptions: Record<number, string> = {
  0: "晴",
  1: "大部晴朗",
  2: "局部多云",
  3: "多云",
  45: "有雾",
  48: "雾凇",
  51: "小毛毛雨",
  53: "毛毛雨",
  55: "大毛毛雨",
  61: "小雨",
  63: "中雨",
  65: "大雨",
  71: "小雪",
  73: "中雪",
  75: "大雪",
  80: "阵雨",
  81: "强阵雨",
  82: "暴雨",
  95: "雷暴",
  96: "雷暴伴冰雹",
  99: "强雷暴伴冰雹"
};

function formatDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}年${month}月${day}日 星期${WEEKDAYS[date.getDay()]}`;
}

function formatTime(date: Date) {
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(date);
}

function formatWindDirection(degrees: number | null) {
  if (degrees === null) return "风向未知";
  const directions = ["北风", "东北风", "东风", "东南风", "南风", "西南风", "西风", "西北风"];
  return directions[Math.round(degrees / 45) % 8];
}

function fullDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatLunarDate(date: Date) {
  try {
    return new Intl.DateTimeFormat("zh-CN-u-ca-chinese", {
      month: "long",
      day: "numeric"
    }).format(date);
  } catch {
    return "";
  }
}

function sameDate(left: Date, right: Date) {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

function moveMonth(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

function moveYear(date: Date, amount: number) {
  return new Date(date.getFullYear() + amount, date.getMonth(), 1);
}

function buildCalendarDays(
  viewDate: Date,
  today: Date,
  selectedDate: Date,
  eventsByDate: Record<string, CalendarEvent[]>
): CalendarDay[] {
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const start = new Date(year, month, 1 - firstDay.getDay());

  return Array.from({ length: 42 }, (_, index) => {
    const cellDate = new Date(start);
    cellDate.setDate(start.getDate() + index);
    const key = fullDateKey(cellDate);
    const events = eventsByDate[key] ?? [];
    return {
      key,
      date: cellDate,
      day: cellDate.getDate(),
      isCurrentMonth: cellDate.getMonth() === month,
      isToday: sameDate(cellDate, today),
      isSelected: sameDate(cellDate, selectedDate),
      events
    };
  });
}

function Calendar() {
  // A deterministic first render prevents clock/calendar hydration mismatches.
  const [now, setNow] = useState(() => new Date(2000, 0, 1));
  const [calendarViewDate, setCalendarViewDate] = useState(() => new Date(2000, 0, 1));
  const [selectedDate, setSelectedDate] = useState(() => new Date(2000, 0, 1));
  const [calendarEvents, setCalendarEvents] = useState<Record<string, CalendarEvent[]>>({});
  const [failedYears, setFailedYears] = useState<number[]>([]);
  const [loadedCalendarYears, setLoadedCalendarYears] = useState<number[]>([]);
  useEffect(() => {
    const initialize = window.setTimeout(() => {
      const today = new Date();
      setNow(today);
      setCalendarViewDate(today);
      setSelectedDate(today);
    }, 0);
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => {
      window.clearTimeout(initialize);
      window.clearInterval(timer);
    };
  }, []);

  const clockReady = now.getFullYear() !== 2000;

  useEffect(() => {
    let isMounted = true;
    const viewYear = calendarViewDate.getFullYear();
    if (!clockReady) return;
    const yearsToLoad = new Set([viewYear]);

    if (viewYear > 1900 && calendarViewDate.getMonth() === 0) yearsToLoad.add(viewYear - 1);
    if (viewYear < 2100 && calendarViewDate.getMonth() === 11) yearsToLoad.add(viewYear + 1);

    const missingYears = Array.from(yearsToLoad).filter((year) => !loadedCalendarYears.includes(year));

    if (missingYears.length === 0) {
      return () => {
        isMounted = false;
      };
    }

    Promise.all(
      missingYears.map(async (year) => {
        try {
          const response = await fetch(`/api/calendar?year=${year}`);
          if (!response.ok) return null;
          const payload: CalendarApiResponse = await response.json();
          return payload.year === year ? payload : null;
        } catch {
          return null;
        }
      })
    ).then((payloads) => {
      if (!isMounted) return;
      setCalendarEvents((current) => Object.assign({}, current, ...payloads.map((payload) => payload?.events)));
      setFailedYears((current) => [...current, ...missingYears.filter((_, i) => !payloads[i])]);
      setLoadedCalendarYears((current) => [...current, ...missingYears]);
    });

    return () => {
      isMounted = false;
    };
  }, [calendarViewDate, loadedCalendarYears, clockReady]);

  const calendarDays = useMemo(
    () => buildCalendarDays(calendarViewDate, now, selectedDate, calendarEvents),
    [calendarViewDate, now, selectedDate, calendarEvents]
  );
  const selectedEvents = calendarEvents[fullDateKey(selectedDate)] ?? [];
  const calendarTitle = `${calendarViewDate.getFullYear()}年${calendarViewDate.getMonth() + 1}月`;
  const selectedDateLabel = `${selectedDate.getFullYear()}年${selectedDate.getMonth() + 1}月${selectedDate.getDate()}日 星期${WEEKDAYS[selectedDate.getDay()]}`;
  const selectedLunarDate = formatLunarDate(selectedDate);
  function navigate(date: Date) {
    const day = Math.min(selectedDate.getDate(), new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate());
    setCalendarViewDate(date);
    setSelectedDate(new Date(date.getFullYear(), date.getMonth(), day));
  }

  const selectCalendarDay = (day: CalendarDay) => {
    setSelectedDate(day.date);

    if (!day.isCurrentMonth) {
      setCalendarViewDate(new Date(day.date.getFullYear(), day.date.getMonth(), 1));
    }
  };

  const jumpToToday = () => {
    const today = new Date();
    setCalendarViewDate(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedDate(today);
  };

  if (!clockReady)
    return (
      <DashboardCard id="calendar">
        <p role="status">正在加载日历…</p>
      </DashboardCard>
    );
  return (
    <DashboardCard id="calendar">
      <CardHeader
        title="日历"
        action={
          <button className="calendar-today-button" type="button" onClick={jumpToToday}>
            今天
          </button>
        }
      />
      <div className="calendar-toolbar">
        <button
          className="calendar-nav-button"
          type="button"
          aria-label="上一年"
          disabled={moveYear(calendarViewDate, -1).getFullYear() < 1900}
          onClick={() => navigate(moveYear(calendarViewDate, -1))}
        >
          <ChevronsLeft size={16} />
        </button>
        <button
          className="calendar-nav-button"
          type="button"
          aria-label="上个月"
          disabled={moveMonth(calendarViewDate, -1).getFullYear() < 1900}
          onClick={() => navigate(moveMonth(calendarViewDate, -1))}
        >
          <ChevronLeft size={16} />
        </button>
        <div className="calendar-title">{calendarTitle}</div>
        <button
          className="calendar-nav-button"
          type="button"
          aria-label="下个月"
          disabled={moveMonth(calendarViewDate, 1).getFullYear() > 2100}
          onClick={() => navigate(moveMonth(calendarViewDate, 1))}
        >
          <ChevronRight size={16} />
        </button>
        <button
          className="calendar-nav-button"
          type="button"
          aria-label="下一年"
          disabled={moveYear(calendarViewDate, 1).getFullYear() > 2100}
          onClick={() => navigate(moveYear(calendarViewDate, 1))}
        >
          <ChevronsRight size={16} />
        </button>
      </div>
      <div className="calendar-grid">
        {WEEKDAYS.map((day) => (
          <div className="calendar-day-name" key={day}>
            {day}
          </div>
        ))}
        {calendarDays.map((day) => (
          <button
            className={`calendar-day${day.isCurrentMonth ? "" : " muted"}${day.isToday ? " active" : ""}${day.isSelected ? " selected" : ""}${day.events.some((event) => event.type === "workday") ? " workday" : ""}`}
            key={day.key}
            aria-label={[formatDate(day.date), ...day.events.map((event) => event.title)].join(" ")}
            aria-pressed={day.isSelected}
            aria-current={day.isToday ? "date" : undefined}
            disabled={day.date.getFullYear() < 1900 || day.date.getFullYear() > 2100}
            type="button"
            onClick={() => selectCalendarDay(day)}
          >
            <span className="calendar-day-number">{day.day}</span>
            {day.events.length > 0 && <span className="calendar-event-dot" />}
          </button>
        ))}
      </div>
      <div className="calendar-detail" aria-live="polite" key={fullDateKey(selectedDate)}>
        <div>
          <div className="calendar-detail-date">{selectedDateLabel}</div>
          <div className="calendar-detail-note">农历 {selectedLunarDate}</div>
        </div>
        <div className="calendar-event-list">
          {selectedEvents.length > 0 ? (
            selectedEvents.map((event) => (
              <div className={`calendar-event-item ${event.type}`} key={`${event.title}-${event.type}`}>
                <span className="calendar-event-marker" />
                <div>
                  <div className="calendar-event-title">{event.title}</div>
                  <div className="calendar-event-desc">{event.description}</div>
                </div>
              </div>
            ))
          ) : failedYears.includes(selectedDate.getFullYear()) ? (
            <button
              className="calendar-today-button"
              onClick={() => {
                setLoadedCalendarYears((years) => years.filter((year) => year !== selectedDate.getFullYear()));
                setFailedYears((years) => years.filter((year) => year !== selectedDate.getFullYear()));
              }}
            >
              重新加载节日
            </button>
          ) : null}
        </div>
      </div>
    </DashboardCard>
  );
}

function ClockWeather() {
  const [now, setNow] = useState<Date | null>(null);
  const [coords, setCoords] = useState(DEFAULT_COORDS);
  const [weather, setWeather] = useState<WeatherState | null>(null);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const initial = setTimeout(() => setNow(new Date()), 0);
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ lat: String(coords.latitude), lon: String(coords.longitude) });
    fetch(`/api/weather?${params}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data: WeatherApiResponse = await response.json();
        if (controller.signal.aborted) return;
        setWeather({
          ...data,
          location: coords.location,
          status: "ready",
          condition: weatherDescriptions[data.weatherCode ?? -1] ?? "",
          windDirection: formatWindDirection(data.windDirection)
        });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setWeather({
            status: "error",
            condition: "天气暂不可用",
            location: coords.location,
            temperature: null,
            humidity: null,
            windSpeed: null,
            windDirection: ""
          });
      });
    return () => controller.abort();
  }, [coords]);

  function locate() {
    setNotice("");
    setLocating(true);
    function failed() {
      setNotice("无法定位，仍显示上海天气");
      setLocating(false);
    }
    if (!navigator.geolocation) return failed();
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({ latitude: position.coords.latitude, longitude: position.coords.longitude, location: "当前位置" });
        setWeather(null);
        setLocating(false);
      },
      failed,
      { timeout: 6000, maximumAge: 600000 }
    );
  }
  return (
    <div className="hero-info">
      <a href="#calendar">{now ? formatDate(now) : "正在同步日期…"}</a>
      <time>{now ? formatTime(now) : "--:--:--"}</time>
      <details className="weather">
        <summary>
          <MapPin size={14} />
          {coords.location} {weather?.temperature != null && `${weather.temperature}°`} {weather?.condition}
        </summary>
        <div className="weather-details">
          {weather?.status === "ready" && (
            <span>
              {weather.windDirection} {weather.windSpeed ?? "—"} km/h · 湿度 {weather.humidity ?? "—"}%
            </span>
          )}
          {notice && <span role="status">{notice}</span>}
          {weather?.status === "error" && (
            <button
              onClick={() => {
                setCoords({ ...coords });
                setWeather(null);
              }}
            >
              重试
            </button>
          )}
          {coords.location === DEFAULT_COORDS.location ? (
            <button disabled={locating} onClick={locate}>
              {locating ? "定位中…" : "使用当前位置"}
            </button>
          ) : (
            <button
              onClick={() => {
                setCoords(DEFAULT_COORDS);
                setWeather(null);
              }}
            >
              切换至上海
            </button>
          )}
        </div>
      </details>
    </div>
  );
}

export default function HomeExperience() {
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/background", { signal: controller.signal, cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then(async (data: BackgroundResponse | null) => {
        const src = data?.custom?.src;
        if (!src || !/^\/api\/background\?image=\d+$/.test(src)) return;
        const image = new Image();
        image.src = src;
        await image.decode();
        if (controller.signal.aborted) return;
        document.body.style.setProperty("--home-image", `url("${src}")`);
        document.body.dataset.customBackground = "";
      })
      .catch(() => {
        /* The theme preset stays visible if the image cannot load. */
      });
    return () => {
      controller.abort();
      document.body.style.removeProperty("--home-image");
      delete document.body.dataset.customBackground;
    };
  }, []);

  return (
    <div className="app-container">
      <main className="main-container">
        <section className="top-section">
          <InteractiveMascot />
          <div className="hero-text">
            <h1 className="hero-title">{siteName}</h1>
            <p className="hero-subtitle">一个记录学习与生活的小站</p>
            <ClockWeather />
          </div>
        </section>
        <div className="home-dashboard">
          <div className="home-primary">
            <DashboardCard className="home-tools">
              <CardHeader
                title="常用工具"
                action={
                  <Link className="card-link" href="/tools">
                    全部工具
                    <ChevronRight size={15} />
                  </Link>
                }
              />
              <nav className="quick-links" aria-label="常用工具">
                {shortcuts.map(({ href, label, shortLabel, icon: Icon }) => (
                  <Link href={href} key={href} aria-label={label}>
                    <Icon size={22} />
                    <span className="full-label">{label}</span>
                    <span className="short-label">{shortLabel}</span>
                  </Link>
                ))}
              </nav>
            </DashboardCard>
            <StudyCards />
            <div className="study-grid home-notes">
              <Calendar />
              <div className="notes-stack">
                <DashboardCard id="life">
                  <CardHeader title="日记碎片" />
                  <div className="diary-list">
                    {diary.map(([date, title, body]) => (
                      <article className="diary-item" key={date}>
                        <div className="diary-item-header">
                          <h3 className="diary-title">{title}</h3>
                          <time>{date}</time>
                        </div>
                        <p className="diary-desc">{body}</p>
                      </article>
                    ))}
                  </div>
                </DashboardCard>
                <DashboardCard>
                  <CardHeader title="项目进度" />
                  <div className="project-list">
                    {projects.map(([label, value]) => (
                      <div className="project-item" key={label}>
                        <div className="project-info">
                          <span>{label}</span>
                          <span className="project-percent">{value}%</span>
                        </div>
                        <ProgressBar value={value} />
                      </div>
                    ))}
                  </div>
                </DashboardCard>
              </div>
            </div>
          </div>
          <aside className="home-music" aria-label="音乐与收藏">
            <NeteasePlayer />
            <DashboardCard id="touhou">
              <CardHeader title="东方收藏" />
              <div className="collection-list">
                {collections.map(([name, artist, type]) => (
                  <div className="collection-item" key={name}>
                    <div className="collection-info">
                      <h3 className="collection-title">{name}</h3>
                      <p className="collection-desc">{artist}</p>
                    </div>
                    <span>{type}</span>
                  </div>
                ))}
              </div>
            </DashboardCard>
          </aside>
        </div>
      </main>
      <footer className="footer" id="about">
        <span>© 博麗の夢</span>
        <span>愿你在幻想乡的每一天都充满奇迹</span>
      </footer>
    </div>
  );
}
