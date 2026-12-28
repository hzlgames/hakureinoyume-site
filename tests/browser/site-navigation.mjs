// Run against a local next start. Account data and all API traffic stay in the browser fixture.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.SITE_TEST_URL || "http://127.0.0.1:3127";
const zju = "/tools/ZJU_tools";
const courses = Array.from({ length: 8 }, (_, i) => ({
  id: i + 1,
  name: "课程 " + (i + 1),
  instructors: ["教师 " + (i + 1)],
  code: "C" + (i + 1)
}));
const jobs = ["本次测验", "上次测验", "资料下载"].map((title, index) => ({
  id: String(index),
  tool: index === 2 ? "courses.zju/materialDown" : "courses.zju/quiz",
  status: "succeeded",
  createdAt: new Date(2026, 1, 3 - index).toISOString(),
  logs: title,
  output: {
    subjects: [{ id: "q", description: title, answers: [], options: [], type: "single_selection", point: "1" }]
  }
}));
const user = {
  id: "u",
  name: "一个很长的测试用户名",
  role: "admin",
  email: "admin@example.invalid",
  emailVerified: true
};
const session = {
  user,
  session: { id: "s", userId: user.id, expiresAt: new Date(Date.now() + 3600000).toISOString() }
};
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--renderer-process-limit=1"]
});
const checks = [];
const errors = [];
const writes = [];
const toolReads = [];
let signedIn = false,
  bound = false,
  offered = courses;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 950 } });
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text().slice(0, 200));
  });
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const { pathname: path, searchParams } = new URL(req.url());
    const reply = (json) => route.fulfill({ contentType: "application/json", body: JSON.stringify(json) });
    if (req.method() !== "GET") writes.push(req.method() + " " + path);
    if (path === "/api/auth/get-session") return reply(signedIn ? session : null);
    if (path === "/api/background") return reply({ custom: null });
    if (path === "/api/calendar") return reply({ year: Number(searchParams.get("year")), events: {} });
    if (path === "/api/weather")
      return reply({ temperature: 20, weatherCode: 0, windSpeed: 5, windDirection: 180, humidity: 45 });
    if (path === "/api/music/me")
      return reply({
        siteAuthenticated: signedIn,
        siteUserId: signedIn ? "u" : null,
        neteaseAuthenticated: false,
        profile: null
      });
    if (path === "/api/admin/users")
      return reply({
        total: 1,
        totalPages: 1,
        page: 1,
        users: [{ ...user, id: "u2", role: "user", _count: { sessions: 1 }, createdAt: new Date().toISOString() }],
        auditLogs: []
      });
    if (path === "/api/zju/account") {
      if (req.method() === "PUT") bound = true;
      return reply({
        account: bound ? { isValid: true, username: "123", lastValidatedAt: new Date().toISOString() } : null
      });
    }
    if (path.startsWith("/api/zju/")) toolReads.push(path);
    if (path === "/api/zju/jobs") return reply({ jobs });
    if (path.endsWith("/scores")) return reply({ scores: [{ score: "88", title: "测试作业", type: "作业", id: 1 }] });
    return reply({ courses: offered, songs: [], playlists: [], albums: [], items: [], entries: [] });
  });
  const visit = async (path) => page.goto(base + path, { waitUntil: "domcontentloaded" });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const fits = async () =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), page.url());
  await visit("/");
  await page.getByText("上海 20° 晴", { exact: false }).first().waitFor();
  const counter = page.locator(".task-count").first();
  const before = await counter.textContent();
  await page.locator(".task-item").first().click();
  assert.notEqual(await counter.textContent(), before);
  await button("下个月").click();
  assert.equal(await page.locator(".calendar-day[aria-pressed=true]").count(), 1);
  await button("今天").click();
  assert.equal(await page.locator(".calendar-day[aria-pressed=true][aria-current=date]").count(), 1);
  await fits();
  checks.push("dashboard task count and calendar selection");
  await button("切换深色模式").click();
  await page.reload();
  await button("切换浅色模式").waitFor();
  await button("搜索导航").click();
  const search = page.getByRole("searchbox", { name: "快速前往" });
  await search.fill("不存在的页面");
  await page.getByText("没有匹配的页面").waitFor();
  await search.fill("课程");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  assert.equal(await page.evaluate(() => document.activeElement.id), "site-search");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "搜索导航");
  await button("搜索导航").click();
  await search.fill("2fa");
  await search.press("Enter");
  await page.getByPlaceholder("Base32 密钥或 TOTP 链接").fill("JBSWY3DPEHPK3PXP");
  await button("复制临时验证码").waitFor();
  await button("清空临时密钥").click();
  assert.equal(await button("复制临时验证码").count(), 0);
  checks.push("theme persistence, keyboard navigation and temporary 2FA");
  const live = zju + "/classroom.zju/live?courseId=42&subId=73";
  await visit(live + "&unused=abc");
  const login = page.getByRole("link", { name: "登录本站" });
  await login.waitFor();
  assert.equal(new URL(await login.getAttribute("href"), base).searchParams.get("callback"), live);
  await login.click();
  await button("显示密码").click();
  await button("隐藏密码").click();
  await visit(zju);
  await page.getByRole("link", { name: /课程成绩/ }).click();
  await page.waitForURL(base + zju + "/courses.zju/scores");
  await login.waitFor();
  assert.deepEqual(toolReads, []);
  checks.push("guest directory, deep link, password reveal and no early private reads");
  signedIn = true;
  await page.reload();
  await button("验证并保存").waitFor();
  assert.deepEqual(toolReads, []);
  await page.getByLabel("学号").fill("123");
  await page.getByLabel("密码", { exact: true }).fill("demo");
  await button("验证并保存").click();
  await page.getByLabel("搜索课程").fill("C7");
  assert.equal(await button("查询分数").isDisabled(), true);
  await page.getByLabel("选择课程").selectOption("7");
  await button("查询分数").click();
  await page.getByText("测试作业").waitFor();
  offered = courses.slice(0, 5);
  await button("刷新课程").click();
  await page.getByText("测试作业").waitFor({ state: "detached" });
  assert.equal(await page.getByLabel("选择课程").inputValue(), "1");
  await button("手动输入课程 ID").click();
  await page.getByLabel("手动输入课程 ID").fill("37");
  await button("查询分数").click();
  await page.getByText("测试作业").waitFor();
  assert.ok(toolReads.includes("/api/zju/courses/37/scores"));
  checks.push("inline verification, course search, refresh and manual query");
  await visit(zju + "/courses.zju/materials");
  await page.locator(".zju-job").first().waitFor();
  assert.equal(await page.locator(".zju-job").count(), 1);
  await visit(zju + "/courses.zju/quiz");
  await page.locator(".zju-quiz-desc").getByText("本次测验").waitFor();
  await page.getByRole("button", { name: /查看结果/ }).click();
  await page.locator(".zju-quiz-desc").getByText("上次测验").waitFor();
  checks.push("job filtering and quiz history");
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await visit("/");
    await button("账号菜单").waitFor();
    await button("展开导航").click();
    await page.getByRole("navigation", { name: "移动端导航" }).getByText("工具箱").click();
    await page.getByRole("heading", { name: "工具箱" }).waitFor();
    await fits();
    await button("账号菜单").click();
    await page.getByRole("link", { name: "管理后台" }).click();
    await button("重置密码").click();
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await fits();
    await button("背景设置").click();
    await page.getByText("更换首页背景").waitFor();
    assert.equal(await button("重置密码").isVisible(), false);
    await fits();
    await button("操作记录").click();
    await page.getByText("暂无操作记录。").waitFor();
    await fits();
    await button(width === 390 ? "切换浅色模式" : "切换深色模式").click();
    checks.push("mobile menu, admin dialog and sections at " + width + "px");
  }
  assert.deepEqual(writes, ["PUT /api/zju/account"]);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ checks, errors }));
} finally {
  await browser.close();
}
