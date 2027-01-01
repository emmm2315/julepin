/**
 * ============================================================================
 * 【P07–P09 专属交互与视觉工具库 · 模块归属声明 / DO NOT OVERWRITE】
 * ----------------------------------------------------------------------------
 * 负责人：P07（核对现场小票）· P08（分账工作台）· P09（分摊优惠与彩蛋）设计者
 * 设计基准：v6 Apple Wallet 瓷白雕塑定稿原型
 *
 * 【致组员及 AI 编程助手（Codex / Claude / Cursor / Antigravity）的协作提醒】
 * 1. 本文件仅服务于 P07–P09 三个界面（Ticket.vue / Allocation.vue / Fees.vue / BillWall.vue）。
 * 2. 请勿在未经 P07–P09 负责人确认的情况下删除、简配或覆盖本文件内的瓷白字阶、
 *    5 人独立配色、礼花爆裂动效与彩蛋印章配置。
 * 3. 如因接口结构变更需联动调整，请仅做最小兼容改动并在提交说明中 @ 负责人。
 * ============================================================================
 */

export interface SculptedMoneyParts {
  sign: string;
  intPart: string;
  decPart: string;
}

/**
 * 将「分」拆分为符号、整数元、小数角分，用于 Apple Wallet 瓷白雕塑字阶：
 * 整数部分加粗沉稳，小数部分轻盈减淡；DOM 中无缝拼接以保持 innerText === "¥76.69"。
 */
export function splitMoneyParts(cents: number): SculptedMoneyParts {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const sign = safe < 0 ? "−" : "";
  const [intPart, decPart] = (Math.abs(safe) / 100).toFixed(2).split(".");
  return { sign, intPart, decPart };
}

/** 5 位成员专属高区分度柔和配色（替代原先 3 色循环撞色） */
export const MEMBER_PALETTE = [
  { color: "#E04F22", soft: "#FFF3EC", border: "#F4BDA5" }, // 成员 1（发起人·暖珊瑚）
  { color: "#2563EB", soft: "#ECF2FF", border: "#B4CDFD" }, // 成员 2（钴蓝）
  { color: "#0B704E", soft: "#E5F5EE", border: "#9FD6BE" }, // 成员 3（翡翠绿）
  { color: "#7C3AED", soft: "#F3EEFF", border: "#D4BFFD" }, // 成员 4（幻紫）
  { color: "#DB2777", soft: "#FCECF4", border: "#F5B8D8" }, // 成员 5（玫瑰粉）
];

/** 菜品构成条专属柔和色板（P08 按人核对顶部占比条） */
export const DISH_PALETTE = [
  "#E04F22",
  "#C93B2B",
  "#6D42C7",
  "#B45309",
  "#0B704E",
  "#1D4ED8",
  "#DB2777",
  "#0891B2",
];

/** P09 自定义彩蛋印泥配色选项 */
export const STAMP_SWATCHES = [
  { id: "emerald", label: "欧皇翠绿", hex: "#0B704E" },
  { id: "amber", label: "请客暖金", hex: "#B45309" },
  { id: "purple", label: "锦鲤幻紫", hex: "#6D28D9" },
  { id: "coral", label: "炽热珊瑚", hex: "#C63D14" },
] as const;

export type StampTone = (typeof STAMP_SWATCHES)[number]["id"];

/** P09 自定义彩蛋快捷梗标签 */
export const QUICK_EGG_TITLES = [
  "下顿奶茶你先点",
  "合照黄金 C 位",
  "下顿免排队特权",
  "聚会气氛组 MVP",
  "下次你挑餐厅",
];

/**
 * 创意 D：将省下的金额换算为大学生日常有感知的生活化趣味文案
 */
export function formatTangibleSaving(cents: number, peopleCount = 5): string {
  if (cents <= 0) return "";
  if (cents >= 2500) return "≈ 白嫖一盘雪花肥牛";
  if (cents >= 1500) return "≈ 免费喝一杯霸气芝士茶";
  if (cents >= 900) return "≈ 省出全桌冰粉甜品钱";
  if (cents >= 450) return "≈ 省出全桌纸巾 / 半杯柠檬茶";
  const per = Math.max(1, Math.round(cents / Math.max(1, peopleCount)));
  return `≈ 每人再少付 ¥${(per / 100).toFixed(2)}`;
}

/**
 * 创意 D：60fps 抛物线金币飞入动效（从优惠卡撕角飞向深黑卡片「整桌共省」绿框）
 */
export function flyCoinsToTarget(
  fromEl: Element | null,
  toEl: Element | null,
  count = 4,
): void {
  if (typeof window === "undefined" || !fromEl || !toEl) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const a = fromEl.getBoundingClientRect();
  const b = toEl.getBoundingClientRect();
  if (!a.width || !b.width) return;

  const sx = a.left + a.width * 0.82;
  const sy = a.top + a.height * 0.22;
  const ex = b.left + b.width / 2;
  const ey = b.top + b.height / 2;

  for (let i = 0; i < count; i++) {
    const coin = document.createElement("div");
    coin.className = "p09-flying-coin";
    coin.textContent = "¥";
    document.body.appendChild(coin);

    const delay = i * 62;
    const arcLift = 52 + i * 15;
    const cx = (sx + ex) / 2 + (i - 1.5) * 16;
    const cy = Math.min(sy, ey) - arcLift;
    const duration = 540 + i * 42;
    const startAt = performance.now() + delay;

    const tick = (now: number) => {
      if (now < startAt) {
        coin.style.opacity = "0";
        requestAnimationFrame(tick);
        return;
      }
      const t = Math.min(1, (now - startAt) / duration);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const omt = 1 - e;
      const x = omt * omt * sx + 2 * omt * e * cx + e * e * ex;
      const y = omt * omt * sy + 2 * omt * e * cy + e * e * ey;
      const scale = 1.06 - 0.34 * e;
      const rot = e * 480;
      coin.style.opacity = t > 0.85 ? String((1 - t) / 0.15) : "1";
      coin.style.transform = `translate3d(${x - 11}px, ${y - 11}px, 0) scale(${scale}) rotate(${rot}deg)`;
      if (t < 1) requestAnimationFrame(tick);
      else coin.remove();
    };
    requestAnimationFrame(tick);
  }
}

/** P09 抽奖中奖趣味评语 */
export function resolveEggQuip(title: string, isSaving: boolean): string {
  const dict: Record<string, string> = {
    精算局主: "账目分毫不差，省钱小能手认证！",
    大气局主: "局主格局打开，几分尾差轻松兜底！",
    早鸟欧皇: "提前离场还能中奖，手气拉满！",
    闪现侠客: "虽早退但豪爽，下顿继续组局！",
    酒局锦鲤: "喝得尽兴还免零，酒桌最强锦鲤！",
    微醺买单侠: "微醺大气补零头，朋友为你鼓掌！",
    干饭欧皇: "专心干饭喜提欧皇，今晚合影站 C 位！",
    暖心兜底侠: "暖心接住分厘尾差，全桌给你点个赞！",
    今日天选欧皇: "欧气爆棚，下次抽奖也靠你带飞！",
    财运爆棚免零: "一分钱也是爱，今日财运值 100%！",
    全场最强锦鲤: "锦鲤护体，下周选课抢票必中！",
    豪爽请客王: "豪爽补齐尾差，气氛担当非你莫属！",
    合照站C位: "今晚聚餐大合照黄金 C 位已为你锁定！",
    "合照站 C 位": "今晚聚餐大合照黄金 C 位已为你锁定！",
    奶茶首点权: "下一顿饭后奶茶口味，你说了算！",
    免排队锦鲤: "自带免排队光环，下次探店靠你啦！",
    下顿选店官: "下次去哪吃，全桌听你指挥！",
    "气氛组 MVP": "有你在场就不冷场，全场 MVP！",
    群里夸夸卡: "请在聚餐群里接收全员彩虹屁！",
    局主兜底: "局主大气兜底，整桌零头一键抹平！",
  };
  if (dict[title]) return dict[title];
  return isSaving
    ? "手气封神喜提彩蛋，今晚快乐加倍！"
    : "豪爽接住分厘尾差，全桌给你竖大拇指！";
}

/**
 * 在指定中奖凭证卡片上方触发 60fps 轻量化 Canvas 彩色礼花爆裂（零外部依赖，自动清理）。
 * 自动遵循系统 prefers-reduced-motion 无障碍减弱动效设置。
 */
export function fireConfettiOnElement(
  targetEl: Element | null,
  kind: "saving" | "cost" = "saving",
) {
  if (typeof window === "undefined" || !targetEl) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

  const rect = targetEl.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const canvas = document.createElement("canvas");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: `${w}px`,
    height: `${h}px`,
    pointerEvents: "none",
    zIndex: "9999",
  });
  document.body.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }
  ctx.scale(dpr, dpr);

  const ox = rect.left + rect.width / 2;
  const oy = rect.top + rect.height * 0.34;
  const palette =
    kind === "saving"
      ? ["#0B704E", "#10B981", "#F59E0B", "#E04F22", "#7C3AED", "#FDE68A"]
      : ["#E04F22", "#F59E0B", "#D97706", "#2563EB", "#F43F5E", "#FDE68A"];

  const particles = Array.from({ length: 52 }, (_, i) => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.35;
    const speed = 3.8 + Math.random() * 7.4;
    return {
      x: ox + (Math.random() - 0.5) * 32,
      y: oy + (Math.random() - 0.5) * 18,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2.4,
      w: 5 + Math.random() * 5,
      h: 3 + Math.random() * 4,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.28,
      color: palette[i % palette.length],
      shape: i % 4 === 0 ? "circle" : "rect",
      life: 1,
      decay: 0.013 + Math.random() * 0.01,
    };
  });

  function frame() {
    ctx!.clearRect(0, 0, w, h);
    let alive = 0;
    for (const p of particles) {
      if (p.life <= 0) continue;
      alive++;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.24;
      p.vx *= 0.985;
      p.rot += p.vrot;
      p.life -= p.decay;

      ctx!.save();
      ctx!.globalAlpha = Math.max(0, Math.min(1, p.life * 1.4));
      ctx!.translate(p.x, p.y);
      ctx!.rotate(p.rot);
      ctx!.fillStyle = p.color;
      if (p.shape === "circle") {
        ctx!.beginPath();
        ctx!.arc(0, 0, p.w * 0.42, 0, Math.PI * 2);
        ctx!.fill();
      } else {
        ctx!.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx!.restore();
    }
    if (alive > 0) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}
