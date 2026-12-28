import {
  Archive,
  BookOpen,
  ClipboardList,
  Download,
  FileQuestion,
  GraduationCap,
  Library,
  ListChecks,
  MonitorPlay,
  PlayCircle,
  Presentation,
  ShieldCheck,
  Star
} from "lucide-react";

export const zju = {
  href: "/tools/ZJU_tools",
  label: "ZJU 工具合集",
  icon: GraduationCap,
  hint: "课程、智云课堂和校园服务"
};
export const otp = {
  href: "/tools/2fa",
  label: "2FA 验证器",
  shortLabel: "2FA",
  icon: ShieldCheck,
  hint: "临时验证码、账号管理与扫码导入"
};
export const courses = { href: zju.href + "/courses.zju", label: "学在浙大" };
const todos = {
  href: courses.href + "/todos",
  label: "待办中心",
  shortLabel: "待办",
  icon: ListChecks,
  hint: "作业截止时间与 Pintia 待办"
};
const materials = {
  href: courses.href + "/materials",
  label: "课程资料",
  shortLabel: "资料",
  icon: Download,
  hint: "筛选、批量下载课件"
};
const live = {
  href: zju.href + "/classroom.zju/live",
  label: "直播与回放",
  shortLabel: "直播",
  icon: MonitorPlay,
  hint: "今日直播、我的课程与实时字幕"
};
const replay = {
  href: zju.href + "/classroom.zju",
  label: "回放与转录",
  shortLabel: "转录",
  icon: Presentation,
  hint: "录播链接、PPT 与字幕导出"
};

export const courseTools = [
  todos,
  materials,
  { href: courses.href + "/scores", label: "课程成绩", icon: ClipboardList, hint: "作业和考试分数" },
  { href: courses.href + "/quiz", label: "测验答案", icon: FileQuestion, hint: "课堂互动与参考答案" },
  { href: courses.href + "/autoplay", label: "自动刷课", icon: PlayCircle, hint: "课程活动与观看进度" }
];
export const toolGroups = [
  { label: courses.label, href: courses.href, tools: courseTools },
  { label: "智云课堂", tools: [live, replay] },
  {
    label: "教务与校园",
    tools: [
      { href: zju.href + "/zdbk.zju", label: "正式成绩与监控", icon: BookOpen, hint: "本科成绩、绩点与钉钉通知" },
      { href: zju.href + "/lib.zju", label: "借阅续借", icon: Library, hint: "图书馆在借书目与到期时间" },
      { href: zju.href + "/alt.zju", label: "自动评教", icon: Star, hint: "查看待评教师，确认后提交满分评价" },
      { href: zju.href + "/webplus.zju", label: "通知存档", icon: Archive, hint: "保存 WebPlus 通知与附件" }
    ]
  }
];
export const zjuTools = toolGroups.flatMap((group) => group.tools);
export const shortcuts = [todos, materials, live, replay, otp];
