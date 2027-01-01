<!--
  ============================================================================
  【P08 专属界面 · 60fps 悬浮拖拽分账工作台（v6 深度还原版）/ DO NOT OVERWRITE】
  ----------------------------------------------------------------------------
  负责人：P07–P09 设计者
  设计基准：v6 Apple Wallet 瓷白雕塑定稿原型
  受保护核心交互（请组员及 AI 编程助手修改前务必告知负责人）：
  1. 60fps 自定义指针悬浮拖拽引擎（微倾跟手幽灵卡片 + 实时绿/红气泡 + 目标卡片磁吸浮起 + 人均实算）
     同时兼容 Playwright HTML5 dragTo 回归测试
  2. 按菜分配酒水两段式布局：顶部 4 瓶头像槽位条内嵌 3:1 / 各 2 瓶 / 1:3 胶囊、上方饮酒大卡、
     下方独立柔和底纹 3 列「不喝酒已自动排除」专区（悬停「也喝了」无感预演「加入后 +¥19.00」）
  3. 按人核对完整还原：顶部 5 人丝带含个人消费进度条与身份副标、左右双向 60fps 拖放磁吸提示条、
     行内一体式圆形瓷白瓶数步进器、6 色构成条图例 + 右侧豁免菜「斜纹呼吸鬼影预演」
  4. 全局数值平滑滚动动画 + 顶部深色浮层撤销 Toast（不遮挡顶栏导航）
  ============================================================================
-->
<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from "vue";
import {
  Undo2,
  CircleHelp,
  Beer,
  Utensils,
  Users,
  GripVertical,
  RotateCcw,
  Check,
  Minus,
  Plus,
  ArrowRight,
  Hand,
  Lock,
  AlertTriangle,
  Sparkles,
} from "lucide-vue-next";
import {
  money,
  sum,
  clone,
  excluded,
  type Party,
  type Draft,
  type Line,
} from "./shared";
import { DISH_PALETTE, MEMBER_PALETTE } from "./p07-p09-kit";
import Face from "./Face.vue";
import Modal from "./Modal.vue";
import SculptMoney from "./SculptMoney.vue";
import { allocateLines } from "./lineShares";

const props = defineProps<{
  e: Party;
  d: Draft;
  busy: boolean;
  editing: boolean;
}>();
const emit = defineEmits(["back", "next", "save", "cancel"]);

const people = props.e.Members;
const rows = computed(() => props.d.Lines);
const active = ref(
  Math.max(
    0,
    rows.value.findIndex((l) => l.Units),
  ),
);
const person = ref(0);
const byPerson = ref(false);
const popup = ref("");
const exception = ref(0);
const exceptionLine = ref(-1);
const htmlDrag = ref(-1);
const hover = ref(-1);
const stack = ref<Line[][]>([]);
const hint = ref("");

// 顶部精致深色浮层撤销 Toast（永不与顶栏重叠）+ 未分完项一键补齐救援
const toastMsg = ref("");
const toastUndoable = ref(false);
const toastQuickFixIdx = ref(-1);
let toastTimer: number | undefined;
function showToast(msg: string, canUndo = true, quickFixIdx = -1) {
  toastMsg.value = msg;
  toastUndoable.value = canUndo;
  toastQuickFixIdx.value = quickFixIdx;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMsg.value = "";
    toastQuickFixIdx.value = -1;
  }, 4200);
}

// 转瓶高亮脉冲 & 未分完聚焦轻抖提醒 & 悬停无感预演状态
const pulseIds = ref<number[]>([]);
const shakeIncomplete = ref(false);
const hoveredPlayer = ref(-1);
const hoveredExclJoin = ref(-1);
const exemptPreviewIdx = ref(-1);

function errorDetail(l: Line) {
  if (l.Units) {
    const gap = l.Qty - sum(l.Weights);
    return gap > 0
      ? `还差 ${gap} ${units(l)}`
      : `超出 ${Math.abs(gap)} ${units(l)}`;
  }
  return "尚未选承担人";
}

function focusFirstIncomplete() {
  if (!errors.value.length) return;
  const target = errors.value[0];
  const idx = rows.value.indexOf(target);
  byPerson.value = false;
  active.value = idx;
  shakeIncomplete.value = false;
  requestAnimationFrame(() => {
    shakeIncomplete.value = true;
    document
      .querySelector(".tray")
      ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    window.setTimeout(() => (shakeIncomplete.value = false), 700);
  });
  showToast(
    `「${target.Name}」${errorDetail(target)}，已为您定位到该菜品`,
    false,
    idx,
  );
}

function quickFixLine(idx: number) {
  const l = rows.value[idx];
  if (!l) return;
  const a = ids(l);
  if (!a.length) {
    showToast("没有符合条件的成员，请核对加点时间或确认饮酒例外", false);
    return;
  }
  remember();
  if (l.Units) {
    while (sum(l.Weights) < l.Qty) {
      // 补给当前瓶数最少的饮酒成员
      const minIdx = a.reduce(
        (best, cur) => (l.Weights[cur] < l.Weights[best] ? cur : best),
        a[0],
      );
      l.Weights[minIdx]++;
    }
    while (sum(l.Weights) > l.Qty) {
      const maxIdx = a.reduce(
        (best, cur) => (l.Weights[cur] > l.Weights[best] ? cur : best),
        a[0],
      );
      l.Weights[maxIdx]--;
    }
  } else {
    l.Weights = people.map((m, i) => (excluded(l, m, i) ? 0 : 1));
  }
  active.value = idx;
  refresh();
  showToast(
    `已补齐「${l.Name}」分配` +
      (errors.value.length
        ? "，仍有 " + errors.value.length + " 项待分配"
        : "，可以进入下一步"),
    true,
  );
}

function triggerPulse(memberIndices: number[]) {
  pulseIds.value = [...memberIndices];
  window.setTimeout(() => {
    pulseIds.value = [];
  }, 520);
}

// ---------- 60fps 自定义指针悬浮拖拽引擎（全面支持 P08-A 拖入+拖出 与 P08-B 双向拖放） ----------
interface PtrDragState {
  pointerId: number;
  mode: "dish" | "member-out" | "member-in" | "person";
  lineIdx: number;
  memberIdx?: number;
  fromZone?: "include" | "exempt";
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
  hoverMember: number;
  hoverOut: boolean;
  hoverActiveZone: boolean;
  hoverZone: "include" | "exempt" | null;
}
const ptr = ref<PtrDragState | null>(null);
// Suppress only the synthetic click generated on release, not a subsequent tap.
let dragged = false;

function startDishPointer(ev: PointerEvent, lineIdx: number) {
  if (!ev.isPrimary || ev.button !== 0) return;
  ptr.value = {
    pointerId: ev.pointerId,
    mode: "dish",
    lineIdx,
    startX: ev.clientX,
    startY: ev.clientY,
    x: ev.clientX,
    y: ev.clientY,
    active: false,
    hoverMember: -1,
    hoverOut: false,
    hoverActiveZone: false,
    hoverZone: null,
  };
}
function startMemberPointer(
  ev: PointerEvent,
  memberIdx: number,
  isExcludedDrinker = false,
) {
  if (!ev.isPrimary || ev.button !== 0) return;
  dragged = false;
  const target = ev.target as HTMLElement | null;
  if (target?.closest(".p08-stepper-pill button, .p08-excl-join")) return;
  const l = line.value;
  if (!l) return;
  if (!isExcludedDrinker && excluded(l, people[memberIdx], memberIdx)) return;
  const canDragOut = !isExcludedDrinker && Boolean(l.Weights[memberIdx]);
  const canDragIn = isExcludedDrinker || (!l.Units && !l.Weights[memberIdx]);
  if (!canDragOut && !canDragIn) return;
  ptr.value = {
    pointerId: ev.pointerId,
    mode: canDragOut ? "member-out" : "member-in",
    lineIdx: active.value,
    memberIdx,
    startX: ev.clientX,
    startY: ev.clientY,
    x: ev.clientX,
    y: ev.clientY,
    active: false,
    hoverMember: -1,
    hoverOut: false,
    hoverActiveZone: false,
    hoverZone: null,
  };
}
function startPersonPointer(
  ev: PointerEvent,
  lineIdx: number,
  fromZone: "include" | "exempt",
) {
  if (
    !ev.isPrimary ||
    ev.button !== 0 ||
    (ev.target as HTMLElement)?.closest("button")
  )
    return;
  ptr.value = {
    pointerId: ev.pointerId,
    mode: "person",
    lineIdx,
    fromZone,
    startX: ev.clientX,
    startY: ev.clientY,
    x: ev.clientX,
    y: ev.clientY,
    active: false,
    hoverMember: -1,
    hoverOut: false,
    hoverActiveZone: false,
    hoverZone: null,
  };
}

function onGlobalPointerMove(ev: PointerEvent) {
  const s = ptr.value;
  if (!s || s.pointerId !== ev.pointerId) return;
  if (
    !s.active &&
    Math.hypot(ev.clientX - s.startX, ev.clientY - s.startY) > 7
  ) {
    s.active = true;
    if (s.mode === "dish" && active.value !== s.lineIdx) {
      active.value = s.lineIdx;
    }
  }
  if (!s.active) return;
  s.x = ev.clientX;
  s.y = ev.clientY;

  const elUnder = document.elementFromPoint(ev.clientX, ev.clientY);
  if (s.mode === "dish") {
    const card = elUnder?.closest<HTMLElement>("[data-drop-member]");
    s.hoverMember = card ? Number(card.dataset.dropMember) : -1;
  } else if (s.mode === "member-out") {
    const l = rows.value[s.lineIdx];
    const card = elUnder?.closest<HTMLElement>("[data-drop-member]");
    const targetMember = card ? Number(card.dataset.dropMember) : -1;
    // 酒水模式拖到另一位饮酒者卡片 → 转 1 瓶给他
    if (
      l?.Units &&
      targetMember >= 0 &&
      targetMember !== s.memberIdx &&
      !excluded(l, people[targetMember], targetMember)
    ) {
      s.hoverMember = targetMember;
      s.hoverOut = false;
    } else {
      s.hoverMember = -1;
      const outZone = elUnder?.closest<HTMLElement>("[data-drop-out]");
      const ownCard = card && Number(card.dataset.dropMember) === s.memberIdx;
      s.hoverOut = Boolean(outZone) && !ownCard;
    }
  } else if (s.mode === "member-in") {
    const inZone = elUnder?.closest<HTMLElement>("[data-drop-active-zone]");
    s.hoverActiveZone = Boolean(inZone);
  } else {
    const zone = elUnder?.closest<HTMLElement>("[data-person-drop]");
    const want = s.fromZone === "include" ? "exempt" : "include";
    s.hoverZone =
      zone && zone.dataset.personDrop === want
        ? (want as "include" | "exempt")
        : null;
  }
}

function cancelDrag() {
  if (ptr.value?.active) dragged = true;
  ptr.value = null;
  htmlDrag.value = -1;
}
function onGlobalPointerUp(ev: PointerEvent) {
  const s = ptr.value;
  if (!s || s.pointerId !== ev.pointerId) return;
  if (s.active) onGlobalPointerMove(ev);
  ptr.value = null;
  if (!s.active) {
    if (s.mode === "dish") active.value = s.lineIdx;
    return;
  }
  dragged = true;
  if (s.mode === "dish" && s.hoverMember >= 0) {
    applyDishDrop(s.lineIdx, s.hoverMember);
  } else if (s.mode === "member-out" && s.memberIdx !== undefined) {
    const l = rows.value[s.lineIdx];
    if (
      l?.Units &&
      l.Weights[s.memberIdx] > 0 &&
      s.hoverMember >= 0 &&
      s.hoverMember !== s.memberIdx
    ) {
      remember();
      l.Weights[s.memberIdx] = Math.max(0, l.Weights[s.memberIdx] - 1);
      l.Weights[s.hoverMember] += 1;
      refresh();
      triggerPulse([s.memberIdx, s.hoverMember]);
      showToast(
        `已从${people[s.memberIdx].Name}转 1 ${units(l)}给${people[s.hoverMember].Name}`,
        true,
      );
    } else if (s.hoverOut) {
      if (!l.Units && sum(l.Weights) <= 1 && l.Weights[s.memberIdx]) {
        showToast(`至少保留 1 位朋友承担「${l.Name}」哦`, false);
        return;
      }
      update(s.lineIdx, s.memberIdx, -1);
    }
  } else if (
    s.mode === "member-in" &&
    s.memberIdx !== undefined &&
    s.hoverActiveZone
  ) {
    const l = rows.value[s.lineIdx];
    const ex = excluded(l, people[s.memberIdx], s.memberIdx);
    if (
      ex === "不喝酒" &&
      !(people[s.memberIdx].Leave && people[s.memberIdx].Leave < l.At)
    ) {
      openDrinkException(s.lineIdx, s.memberIdx);
    } else if (!ex) {
      update(s.lineIdx, s.memberIdx, 1);
    }
  } else if (s.mode === "person" && s.hoverZone) {
    move(s.lineIdx, s.hoverZone === "include");
  }
}

const activeDragLine = computed(() => {
  if (ptr.value?.active && ptr.value.mode === "dish") return ptr.value.lineIdx;
  return htmlDrag.value;
});
const activeHoverMember = computed(() =>
  ptr.value?.active ? ptr.value.hoverMember : hover.value,
);

const ghostMeta = computed(() => {
  const s = ptr.value;
  if (!s || !s.active) return null;
  const l = rows.value[s.lineIdx];
  if (!l) return null;
  if (s.mode === "member-out" && s.memberIdx !== undefined) {
    const who = people[s.memberIdx].Name;
    if (l.Units && s.hoverMember >= 0) {
      return {
        name: `${who} · 1 ${units(l)}`,
        isDrink: true,
        cls: "add",
        tip: `松手转 1 ${units(l)}给 ${people[s.hoverMember].Name}`,
      };
    }
    const curCnt = sum(l.Weights);
    if (!l.Units && curCnt <= 1) {
      return {
        name: `${who} · ${l.Name}`,
        isDrink: l.Kind === "酒水",
        cls: "warn",
        tip: "⚠ 至少保留 1 人承担本道菜",
      };
    }
    const nextAvg =
      !l.Units && curCnt > 1
        ? ` · 其余人均 ${money(Math.round(l.Amount / (curCnt - 1)))}`
        : "";
    return {
      name: `${who} · ${l.Name}`,
      isDrink: l.Kind === "酒水",
      cls: s.hoverOut ? "remove" : "",
      tip: s.hoverOut
        ? l.Units
          ? `松手减 1 ${units(l)}`
          : `松手移出本项${nextAvg}`
        : l.Units
          ? `拖给别人转让，或拖到左侧或底部减 1 ${units(l)}`
          : "拖到左侧菜品区或底部红条即可移出",
    };
  }
  if (s.mode === "member-in" && s.memberIdx !== undefined) {
    const who = people[s.memberIdx].Name;
    return {
      name: `${who} · ${l.Name}`,
      isDrink: l.Kind === "酒水",
      cls: s.hoverActiveZone ? "add" : "",
      tip: s.hoverActiveZone
        ? l.Units
          ? "松手确认例外并加入"
          : `松手加入「${l.Name}」分摊`
        : "拖到上方参与区即可加入",
    };
  }
  if (s.mode === "dish") {
    if (s.hoverMember < 0) {
      return {
        name: l.Name,
        isDrink: l.Kind === "酒水",
        cls: "add",
        tip: l.Units
          ? `拖到亮绿的朋友卡片松手 +1 ${units(l)}`
          : "拖到亮绿的未参与卡片松手加入",
      };
    }
    const st = dropStateFor(s.hoverMember, s.lineIdx);
    return {
      name: l.Name,
      isDrink: l.Kind === "酒水",
      cls: st.cls,
      tip:
        st.cls === "add"
          ? l.Units
            ? `松手给 ${people[s.hoverMember].Name} +1 ${units(l)}`
            : `松手加入 ${people[s.hoverMember].Name}`
          : st.text,
    };
  }
  const m = people[person.value];
  if (!s.hoverZone) {
    return {
      name: l.Name,
      isDrink: l.Kind === "酒水",
      cls: "",
      tip:
        s.fromZone === "include"
          ? `往右拖移出${m.Name}餐盘`
          : `往左拖放入${m.Name}餐盘`,
    };
  }
  return {
    name: l.Name,
    isDrink: l.Kind === "酒水",
    cls: s.hoverZone === "include" ? "add" : "remove",
    tip:
      s.hoverZone === "include"
        ? `松手加入${m.Name}餐盘`
        : `松手移出${m.Name}餐盘`,
  };
});

function shortcut(event: KeyboardEvent) {
  if (event.key === "Escape" && ptr.value?.active) {
    event.preventDefault();
    cancelDrag();
    showToast("已取消拖拽操作", false);
    return;
  }
  if (
    event.key.toLowerCase() !== "z" ||
    !(event.ctrlKey || event.metaKey) ||
    event.shiftKey ||
    event.altKey ||
    event.defaultPrevented ||
    popup.value
  )
    return;
  const target = event.target as HTMLElement;
  if (
    target.closest("input,textarea,select,[contenteditable],dialog") ||
    !document.querySelector(".tray,.personal")?.getClientRects().length
  )
    return;
  if (stack.value.length) {
    event.preventDefault();
    undo();
  }
}
onMounted(() => {
  window.addEventListener("keydown", shortcut);
  window.addEventListener("pointermove", onGlobalPointerMove);
  window.addEventListener("pointerup", onGlobalPointerUp);
  window.addEventListener("pointercancel", cancelDrag);
  window.addEventListener("blur", cancelDrag);
});
onUnmounted(() => {
  window.removeEventListener("keydown", shortcut);
  window.removeEventListener("pointermove", onGlobalPointerMove);
  window.removeEventListener("pointerup", onGlobalPointerUp);
  window.removeEventListener("pointercancel", cancelDrag);
  window.removeEventListener("blur", cancelDrag);
  if (toastTimer) clearTimeout(toastTimer);
});

const line = computed(() => rows.value[active.value]);
const ids = (l: Line) =>
  people.map((m, i) => (excluded(l, m, i) ? -1 : i)).filter((i) => i >= 0);
const complete = (l: Line) =>
  l.Units ? sum(l.Weights) === l.Qty : sum(l.Weights) > 0;
const errors = computed(() => rows.value.filter((l) => !complete(l)));

// 酒水两段式分区：上方活跃饮酒成员，下方独立「不喝酒已自动排除」3 列专区
const activeDrinkers = computed(() =>
  people
    .map((m, j) => ({ m, j }))
    .filter(({ m, j }) => !excluded(line.value, m, j)),
);
const excludedDrinkers = computed(() =>
  people
    .map((m, j) => ({ m, j, reason: excluded(line.value, m, j) }))
    .filter((x) => Boolean(x.reason)),
);
const excludedNotice = computed(() =>
  excludedDrinkers.value.some(({ reason }) => reason === "不喝酒")
    ? "下列成员已自动排除。本人确认喝酒后，可点「也喝了」加入本项。"
    : "以下成员在加点前已离场，本项已自动排除。",
);

const exact = computed(() => allocateLines(rows.value, props.d.ExtraTo));
const gross = computed(() =>
  people.map((_, i) => sum(exact.value.map((r) => r[i]))),
);

const units = (l: Line) => (l.Kind === "酒水" ? "瓶" : "份");
const names = (l: Line) =>
  people
    .map((m, j) =>
      l.Weights[j]
        ? m.Name + (l.Units ? " " + l.Weights[j] + units(l) : "")
        : "",
    )
    .filter(Boolean)
    .join("、");

const owners = ref<number[]>([]);
function refresh() {
  owners.value = line.value.Weights.flatMap((w, i) => Array(w).fill(i));
  while (owners.value.length < line.value.Qty) owners.value.push(-1);
}
watch(active, refresh, { immediate: true });

function remember() {
  stack.value.push(clone(rows.value));
  if (stack.value.length > 40) stack.value.shift();
}
function undo() {
  if (stack.value.length) {
    props.d.Lines = stack.value.pop()!;
    refresh();
    showToast("已撤销上次分配", false);
  }
}
function cycle(n: number) {
  const l = line.value,
    a = ids(l),
    old = owners.value[n];
  if (!a.length) return;
  remember();
  const j = a[(a.indexOf(old) + 1) % a.length];
  if (old >= 0) l.Weights[old]--;
  l.Weights[j]++;
  owners.value[n] = j;
  triggerPulse(old >= 0 ? [old, j] : [j]);
  showToast(`已将第 ${n + 1} ${units(l)}转给${people[j].Name}`, true);
}
function donor(l: Line, j: number) {
  if (sum(l.Weights) < l.Qty) return -1;
  const weights = l.Weights.map((v, i) => (i === j ? 0 : v));
  const highest = Math.max(...weights);
  return highest ? weights.indexOf(highest) : -1;
}
function stepLabel(l: Line, j: number, amount: number) {
  const from = amount > 0 ? donor(l, j) : -1;
  const action =
    from >= 0
      ? "从" + people[from].Name + "转 1 " + units(l) + "给" + people[j].Name
      : people[j].Name + (amount > 0 ? "增加" : "减少") + " 1 " + units(l);
  return l.Name + " · " + action;
}
function update(k: number, j: number, amount: number, record = true) {
  const l = rows.value[k];
  if (excluded(l, people[j], j)) return;
  const from = l.Units && amount > 0 ? donor(l, j) : -1;
  if (l.Units && amount > 0 && sum(l.Weights) >= l.Qty && from === -1) return;
  if (!l.Units) {
    const next = Number(amount > 0);
    // 防呆保护：点击与拖出保持一致，绝不允许将均分菜清空为 0 人
    if (!next && l.Weights[j] && sum(l.Weights) <= 1) {
      showToast(
        `至少保留 1 位朋友承担「${l.Name}」哦（想换人请先点选另一位朋友）`,
        false,
      );
      return;
    }
    if (l.Weights[j] === next) return;
    if (record) remember();
    l.Weights[j] = next;
    showToast(
      `已将${people[j].Name}${next ? "加入" : "移出"}「${l.Name}」分摊`,
      true,
    );
  } else {
    if (amount < 0 && !l.Weights[j]) return;
    if (record) remember();
    const text = stepLabel(l, j, amount);
    if (from >= 0) l.Weights[from]--;
    l.Weights[j] = Math.max(0, l.Weights[j] + amount);
    triggerPulse(from >= 0 ? [from, j] : [j]);
    showToast(
      `${text}，${people[j].Name}现有 ${l.Weights[j]} ${units(l)}`,
      true,
    );
  }
  refresh();
}
function applyDishDrop(lineIdx: number, j: number) {
  active.value = lineIdx;
  const l = rows.value[lineIdx];
  if (
    excluded(l, people[j], j) === "不喝酒" &&
    !(people[j].Leave && people[j].Leave < l.At)
  ) {
    openDrinkException(lineIdx, j);
  } else if (l.Units) {
    if (l.Weights[j] >= l.Qty) {
      showToast(`${people[j].Name}已包揽全部 ${l.Qty} ${units(l)}`, false);
      return;
    }
    update(lineIdx, j, 1);
  } else {
    // 严格语义：拖入只能「加」！若已在分摊中则温柔提示（如需移出请把卡片往左拖出）
    if (l.Weights[j]) {
      showToast(
        `${people[j].Name}已在「${l.Name}」分摊中；如需移出请把 TA 的卡片往左拖出`,
        false,
      );
      return;
    }
    update(lineIdx, j, 1);
  }
}
function onHtmlDrop(j: number) {
  if (htmlDrag.value < 0) return;
  applyDishDrop(htmlDrag.value, j);
  htmlDrag.value = -1;
  hover.value = -1;
}
function openDrinkException(lineIdx: number, memberIdx: number) {
  exceptionLine.value = lineIdx;
  exception.value = memberIdx;
  popup.value = "exception";
}
function allow() {
  const targetLineIdx =
    exceptionLine.value >= 0 ? exceptionLine.value : active.value;
  const l = rows.value[targetLineIdx];
  const member = people[exception.value];
  if (
    !l ||
    !member ||
    excluded(l, member, exception.value) !== "不喝酒" ||
    (member.Leave && member.Leave < l.At)
  )
    return;
  remember();
  l.DrinkExceptions = [...(l.DrinkExceptions || []), exception.value];
  popup.value = "";
  update(targetLineIdx, exception.value, 1, false);
}

function setTwoDrinkerRatio(firstCount: number, secondCount: number) {
  const l = line.value;
  const a = ids(l);
  if (a.length !== 2 || l.Qty !== firstCount + secondCount) return;
  remember();
  l.Weights = people.map(() => 0);
  l.Weights[a[0]] = firstCount;
  l.Weights[a[1]] = secondCount;
  refresh();
  triggerPulse(a);
  showToast(
    `已设为${people[a[0]].Name} ${firstCount} ${units(l)}、${people[a[1]].Name} ${secondCount} ${units(l)}`,
    true,
  );
}
function fill(l: Line) {
  const a = ids(l);
  if (!a.length) return;
  l.Weights = people.map(() => 0);
  for (let k = 0; k < l.Qty; k++) l.Weights[a[k % a.length]]++;
}
function equalizeCurrent() {
  remember();
  const l = line.value;
  if (l.Units) {
    fill(l);
    showToast(`已恢复「${l.Name}」默认均分`, true);
  } else {
    l.Weights = people.map((m, i) => (excluded(l, m, i) ? 0 : 1));
    showToast(`已将「${l.Name}」设为参与成员均分`, true);
  }
  refresh();
}
function changeMode() {
  remember();
  const l = line.value;
  l.Units = !l.Units;
  l.Weights = people.map((m, i) => (l.Units || excluded(l, m, i) ? 0 : 1));
  if (l.Units) fill(l);
  refresh();
  showToast(
    `「${l.Name}」已切换为${l.Units ? "按" + units(l) + "分配" : "按人头均分"}`,
    true,
  );
}
function reset(smart: boolean) {
  remember();
  for (const l of rows.value) {
    l.DrinkExceptions = [];
    const original = props.e.Order.find(
      (x) =>
        x.Source === l.Source &&
        x.Name === l.Name &&
        x.At === l.At &&
        x.Kind === l.Kind &&
        x.Qty === l.Qty,
    );
    if (smart && props.e.Example && original) {
      l.Units = original.Units;
      l.Weights = clone(original.Weights);
      continue;
    }
    l.Units = smart && l.Qty > 1 && l.Kind === "酒水";
    l.Weights = people.map((m, i) => (excluded(l, m, i) ? 0 : 1));
    if (l.Units) fill(l);
  }
  refresh();
  showToast(smart ? "已按偏好与离场时间恢复智能分配" : "已设为全桌均分", true);
}
function move(k: number, add: boolean) {
  const l = rows.value[k];
  if (!l || add === !!l.Weights[person.value]) return;
  const ex = excluded(l, people[person.value], person.value);
  if (
    add &&
    ex === "不喝酒" &&
    !(people[person.value].Leave && people[person.value].Leave < l.At)
  ) {
    openDrinkException(k, person.value);
    return;
  }
  if (!add && l.Units) {
    const cnt = l.Weights[person.value];
    const others = ids(l).filter((idx) => idx !== person.value);
    remember();
    l.Weights[person.value] = 0;
    if (others.length) l.Weights[others[0]] += cnt;
    refresh();
    showToast(`已将「${l.Name}」移出${people[person.value].Name}餐盘`, true);
    return;
  }
  update(k, person.value, add ? 1 : -1);
}

// ---------- 严格拖入（只加）状态 & 均分悬停后果预演 ----------
function canAddOnDishDrag(j: number, lineIdx = activeDragLine.value) {
  if (lineIdx < 0) return false;
  const l = rows.value[lineIdx];
  if (!l) return false;
  const ex = excluded(l, people[j], j);
  if (ex) {
    return ex === "不喝酒" && !(people[j].Leave && people[j].Leave < l.At);
  }
  if (l.Units) return l.Weights[j] < l.Qty;
  return !l.Weights[j];
}

const allEligibleAlreadyIn = computed(() => {
  if (activeDragLine.value < 0) return false;
  const l = rows.value[activeDragLine.value];
  if (!l || l.Units) return false;
  return people.every((m, j) => !!l.Weights[j] || !!excluded(l, m, j));
});

function dropStateFor(j: number, lineIdx = activeDragLine.value) {
  if (lineIdx < 0) return { cls: "add", text: "" };
  const l = rows.value[lineIdx];
  const ex = excluded(l, people[j], j);
  if (ex) {
    return {
      cls: "warn",
      text: ex === "不喝酒" ? "不喝酒 · 松手确认例外加入" : `${ex} · 不可加入`,
    };
  }
  if (l.Units) {
    return {
      cls: l.Weights[j] >= l.Qty ? "muted" : "add",
      text:
        l.Weights[j] >= l.Qty
          ? `已满 ${l.Qty} ${units(l)}`
          : `+ 松手给${people[j].Name}加 1 ${units(l)}`,
    };
  }
  const curCnt = sum(l.Weights);
  if (l.Weights[j]) {
    return {
      cls: "muted",
      text: "✓ 已在分摊中（移出请把卡片往左拖）",
    };
  }
  const nextCnt = curCnt + 1;
  return {
    cls: "add",
    text: `+ 松手加入（人均降至 ${money(Math.round(l.Amount / nextCnt))}）`,
  };
}

function equalTileCaption(j: number) {
  const l = line.value;
  const curCnt = sum(l.Weights);
  const inc = Boolean(l.Weights[j]);
  const isHover = hoveredPlayer.value === j;
  if (inc) {
    if (isHover && curCnt > 1) {
      return `点击移出 · 其余人均 ${money(Math.round(l.Amount / (curCnt - 1)))}`;
    }
    return "本项承担";
  }
  const nextAvg = money(Math.round(l.Amount / (curCnt + 1)));
  return isHover
    ? `点击加入 · 人均降至 ${nextAvg}`
    : `点击加入（约 ${nextAvg}）`;
}

// ---------- P08-B 个人餐盘构成条图例 & 斜纹鬼影预演 ----------
function estimateJoinCents(k: number) {
  const l = rows.value[k];
  if (!l) return 0;
  if (l.Units) return Math.round(l.Amount / Math.max(1, l.Qty));
  return Math.round(l.Amount / (sum(l.Weights) + 1));
}
const topPersonItem = computed(() => {
  let bestK = -1;
  let bestAmt = 0;
  exact.value.forEach((row, k) => {
    if (row[person.value] > bestAmt) {
      bestAmt = row[person.value];
      bestK = k;
    }
  });
  return bestK >= 0
    ? { k: bestK, name: rows.value[bestK].Name, amt: bestAmt }
    : null;
});
const compLegend = computed(() => {
  const pTot = gross.value[person.value] || 0;
  if (exemptPreviewIdx.value >= 0) {
    const k = exemptPreviewIdx.value;
    return {
      mode: "ghost",
      text: `悬停预演：加入「${rows.value[k].Name}」后本项约 +${money(estimateJoinCents(k))}`,
    };
  }
  if (hover.value >= 0 && exact.value[hover.value]?.[person.value]) {
    const k = hover.value;
    const amt = exact.value[k][person.value];
    const pct = pTot > 0 ? ((amt / pTot) * 100).toFixed(1) : "0";
    return {
      mode: "focus",
      text: `当前定位：${rows.value[k].Name} · ${money(amt)}（占个人 ${pct}%）`,
    };
  }
  if (topPersonItem.value) {
    const pct =
      pTot > 0 ? Math.round((topPersonItem.value.amt / pTot) * 100) : 0;
    return {
      mode: "default",
      text: `消费构成 · 最大项为 ${topPersonItem.value.name}（${money(topPersonItem.value.amt)}，占 ${pct}%）`,
    };
  }
  return { mode: "default", text: "餐盘暂无菜品，从右侧拖入或点击加入" };
});

function stepHint(l: Line, j: number, amount: number) {
  hint.value = stepLabel(l, j, amount);
}
watch([active, byPerson, person], () => {
  hint.value = "";
  hoveredPlayer.value = -1;
  hoveredExclJoin.value = -1;
  exemptPreviewIdx.value = -1;
});
</script>

<template>
  <!-- 顶部浮层撤销 Toast（清晰不与顶栏重叠，支持未分完菜品一键补齐） -->
  <div v-if="toastMsg" class="p08-floating-toast" role="status">
    <span>{{ toastMsg }}</span>
    <button
      v-if="toastQuickFixIdx >= 0"
      type="button"
      class="p08-toast-fix"
      @click="quickFixLine(toastQuickFixIdx)"
    >
      一键补齐
    </button>
    <button
      v-if="toastUndoable && stack.length"
      type="button"
      class="p08-toast-undo"
      @click="undo"
    >
      撤销
    </button>
  </div>

  <!-- 60fps 悬浮微倾跟手拖拽卡片 -->
  <div
    v-if="ghostMeta && ptr?.active"
    class="p08-drag-ghost"
    :style="{ left: ptr.x + 'px', top: ptr.y + 'px' }"
  >
    <Beer v-if="ghostMeta.isDrink" :size="17" style="color: #b45309" />
    <Utensils v-else :size="17" style="color: #e04f22" />
    <strong style="font-size: 13.5px">{{ ghostMeta.name }}</strong>
    <span class="p08-ghost-tip" :class="ghostMeta.cls">{{
      ghostMeta.tip
    }}</span>
  </div>

  <div class="title">
    <div>
      <div class="row">
        <h1>分账工作台</h1>
        <span v-if="e.Example" class="p09-demo-badge">
          <Sparkles :size="11" />五人演示专场
        </span>
        <div class="segments">
          <button :class="{ on: !byPerson }" @click="byPerson = false">
            按菜分配
          </button>
          <button :class="{ on: byPerson }" @click="byPerson = true">
            按人核对
          </button>
        </div>
      </div>
      <p>
        {{
          byPerson
            ? "选择成员核对个人餐盘。把菜拖入餐盘即可加入，拖到未计入菜池即可移出。"
            : "把菜拖到成员卡上即可加入分摊，或增加一份。把成员卡拖回菜品清单即可移出，或减少一份。"
        }}
      </p>
    </div>
    <div class="row">
      <button
        :disabled="!stack.length"
        @click="undo"
        aria-keyshortcuts="Control+Z Meta+Z"
        title="撤销上次分配（Ctrl+Z）"
      >
        <Undo2 />撤销 {{ stack.length || "" }}
      </button>
      <button @click="reset(true)"><RotateCcw />恢复智能分配</button>
      <button @click="reset(false)"><Users />全桌均分</button>
    </div>
  </div>

  <!-- ================= 视图 1：按菜分配（P08-A） ================= -->
  <div v-if="!byPerson" class="desk">
    <section
      class="p08-dish-col"
      data-drop-out="1"
      :class="{
        'p08-drop-out-guide': ptr?.active && ptr.mode === 'member-out',
        'p08-drop-out-surface':
          ptr?.active && ptr.mode === 'member-out' && ptr.hoverOut,
      }"
    >
      <div
        v-if="ptr?.active && ptr.mode === 'member-out'"
        class="p08-left-out-overlay"
        aria-hidden="true"
      >
        <div class="p08-left-out-pill">
          {{
            !line.Units && sum(line.Weights) <= 1
              ? "⚠ 至少保留 1 人承担本道菜"
              : line.Units
                ? `← 拖到此处松手：减 1 ${units(line)}`
                : `← 拖到此处松手：移出「${line.Name}」`
          }}
        </div>
      </div>
      <div class="row">
        <h2>菜品清单</h2>
        <small class="end"
          >{{ rows.length - errors.length }} / {{ rows.length }} 已分配</small
        >
      </div>
      <button
        class="dish"
        :aria-pressed="active === k"
        v-for="(l, k) in rows"
        :key="k"
        :class="{
          selected: active === k,
          'is-being-dragged': activeDragLine === k,
        }"
        style="cursor: grab; user-select: none; touch-action: none"
        @pointerdown="startDishPointer($event, k)"
        @click="active = k"
      >
        <i><Beer v-if="l.Kind === '酒水'" /><Utensils v-else /></i>
        <div>
          <strong>{{ l.Name }}{{ l.Qty > 1 ? " × " + l.Qty : "" }}</strong>
          <p>{{ names(l) || "待分配" }}</p>
        </div>
        <div class="end">
          <b><SculptMoney :cents="l.Amount" /></b>
          <p v-if="!complete(l)" class="orange">待分配</p>
          <div class="mini" v-else>
            <template v-for="(m, j) in people" :key="m.Name">
              <Face v-if="l.Weights[j]" :i="j" />
            </template>
          </div>
        </div>
      </button>
    </section>

    <section class="tray" :class="{ 'p08-attention-pulse': shakeIncomplete }">
      <div
        class="band"
        data-drop-active-zone="1"
        :class="{
          'p08-drop-in-zone':
            ptr?.active && ptr.mode === 'member-in' && ptr.hoverActiveZone,
        }"
      >
        <div class="row">
          <h2>
            {{ line.Name }} ·
            {{
              line.Units
                ? "逐" + units(line) + "归属"
                : "已选 " + sum(line.Weights) + " 人"
            }}
          </h2>
          <span v-if="line.Units"
            >{{ money(line.Amount / line.Qty) }} / {{ units(line) }} · 共
            {{ line.Qty }} {{ units(line) }}</span
          >
          <span v-else
            >人均
            {{
              money(Math.round(line.Amount / Math.max(1, sum(line.Weights))))
            }}</span
          >
          <strong class="end orange"
            ><SculptMoney :cents="line.Amount"
          /></strong>
        </div>

        <!-- 4 瓶带头像槽位条 + 内嵌右侧 3:1 / 各 2 瓶 / 1:3 比例胶囊（零多余工具栏！） -->
        <div v-if="line.Units" class="p08-bottle-bar-row">
          <div class="bottles">
            <button
              v-for="(j, k) in owners"
              :key="k"
              :style="
                j >= 0
                  ? {
                      background:
                        MEMBER_PALETTE[j % MEMBER_PALETTE.length].soft,
                      color: MEMBER_PALETTE[j % MEMBER_PALETTE.length].color,
                      borderColor:
                        MEMBER_PALETTE[j % MEMBER_PALETTE.length].border,
                    }
                  : undefined
              "
              :disabled="
                ids(line).length === 0 || (ids(line).length === 1 && j >= 0)
              "
              :aria-label="
                line.Name +
                ' 第 ' +
                (k + 1) +
                units(line) +
                '，' +
                (people[j]?.Name || '未分配') +
                '，轮换归属'
              "
              @click="cycle(k)"
            >
              <Face v-if="j >= 0" :i="j" />
              <span
                >第 {{ k + 1 }} {{ units(line) }}<br />{{
                  people[j]?.Name || "未分配"
                }}</span
              >
            </button>
          </div>

          <div
            v-if="line.Qty === 4 && ids(line).length === 2"
            class="p08-ratio-group"
          >
            <button
              class="p08-ratio-chip"
              :class="{
                active:
                  line.Weights[ids(line)[0]] === 3 &&
                  line.Weights[ids(line)[1]] === 1,
              }"
              @click="setTwoDrinkerRatio(3, 1)"
            >
              3 : 1
            </button>
            <button
              class="p08-ratio-chip"
              :class="{
                active:
                  line.Weights[ids(line)[0]] === 2 &&
                  line.Weights[ids(line)[1]] === 2,
              }"
              @click="setTwoDrinkerRatio(2, 2)"
            >
              各 2 {{ units(line) }}
            </button>
            <button
              class="p08-ratio-chip"
              :class="{
                active:
                  line.Weights[ids(line)[0]] === 1 &&
                  line.Weights[ids(line)[1]] === 3,
              }"
              @click="setTwoDrinkerRatio(1, 3)"
            >
              1 : 3
            </button>
          </div>
          <span v-else style="font-size: 12px; color: #7d776c"
            >点{{ units(line) }}换人 · 已分 {{ sum(line.Weights) }} /
            {{ line.Qty }}</span
          >
        </div>

        <!-- 拖入时全员已参与的清晰防呆引导 -->
        <div v-if="allEligibleAlreadyIn" class="p08-drag-in-full-banner">
          ✓ 全部可选成员均已参与「{{ line.Name }}」—— 如需移出某位朋友，请按住
          TA 的卡片往左拖出
        </div>
      </div>

      <!-- 酒水两段式布局：上方活跃饮酒大卡 + 下方独立 3 列「不喝酒已自动排除」专区 -->
      <template v-if="line.Units">
        <div
          class="people"
          data-drop-active-zone="1"
          :class="{
            'p08-drop-in-zone':
              ptr?.active && ptr.mode === 'member-in' && ptr.hoverActiveZone,
          }"
          :style="{
            minHeight: 'auto',
            margin: '14px 0 0',
            gridTemplateColumns:
              activeDrinkers.length >= 3
                ? 'repeat(3, minmax(0, 1fr))'
                : 'repeat(2, minmax(0, 1fr))',
          }"
        >
          <div
            v-for="{ m, j } in activeDrinkers"
            :key="m.Name"
            class="player"
            :data-drop-member="j"
            :class="{
              selected: line.Weights[j],
              'is-being-dragged':
                ptr?.active && ptr.mode === 'member-out' && ptr.memberIdx === j,
              'drop-in-target': activeDragLine >= 0 && canAddOnDishDrag(j),
              'drop-in-disabled': activeDragLine >= 0 && !canAddOnDishDrag(j),
              ['drop-hover-' + dropStateFor(j).cls]:
                activeDragLine >= 0 && activeHoverMember === j,
              'drop-hover-add':
                ptr?.active &&
                ptr.mode === 'member-out' &&
                ptr.hoverMember === j,
              'pulse-transfer': pulseIds.includes(j),
            }"
            style="cursor: grab; user-select: none; touch-action: none"
            @pointerdown="startMemberPointer($event, j, false)"
            @dragover.prevent="hover = j"
            @dragleave.self="hover = -1"
            @drop.prevent="onHtmlDrop(j)"
          >
            <div
              v-if="activeDragLine >= 0 && canAddOnDishDrag(j)"
              class="p08-card-in-overlay"
              :class="{ hot: activeHoverMember === j }"
              aria-hidden="true"
            >
              <span class="p08-card-in-pill">{{
                activeHoverMember === j
                  ? dropStateFor(j).text
                  : `＋ 拖到这里 +1 ${units(line)}`
              }}</span>
            </div>
            <span
              v-if="
                ptr?.active &&
                ptr.mode === 'member-out' &&
                ptr.hoverMember === j
              "
              class="p08-drop-pill add"
              >+ 松手转 1 {{ units(line) }}给{{ m.Name }}</span
            >
            <div class="who row">
              <Face :i="j" />
              <div>
                <strong>{{ m.Name }}{{ !j ? "（我）" : "" }}</strong>
                <p>全桌累计 <SculptMoney :cents="gross[j]" /></p>
              </div>
              <small
                class="end"
                :style="{
                  background: MEMBER_PALETTE[j % MEMBER_PALETTE.length].soft,
                  color: MEMBER_PALETTE[j % MEMBER_PALETTE.length].color,
                  fontWeight: 700,
                }"
                >{{ line.Kind === "酒水" ? "饮酒成员" : "按份分配" }}</small
              >
            </div>
            <div class="row">
              <div>
                <strong class="orange" style="font-size: 23px"
                  ><SculptMoney :cents="exact[active][j]"
                /></strong>
                <p style="margin-top: 2px">
                  本项{{ line.Kind === "酒水" ? "酒水" : "餐品" }}花费
                </p>
              </div>
              <div class="p08-stepper-pill end">
                <button
                  class="step porcelain-circle"
                  :aria-label="stepLabel(line, j, -1)"
                  :title="stepLabel(line, j, -1)"
                  @focus="stepHint(line, j, -1)"
                  @mouseenter="stepHint(line, j, -1)"
                  @blur="hint = ''"
                  @mouseleave="hint = ''"
                  :disabled="!line.Weights[j]"
                  @click="update(active, j, -1)"
                >
                  <Minus :size="14" />
                </button>
                <span class="p08-stepper-val"
                  >{{ line.Weights[j] }} {{ units(line) }}</span
                >
                <button
                  class="step porcelain-circle p08-step-plus"
                  :aria-label="stepLabel(line, j, 1)"
                  :title="stepLabel(line, j, 1)"
                  @focus="stepHint(line, j, 1)"
                  @mouseenter="stepHint(line, j, 1)"
                  @blur="hint = ''"
                  @mouseleave="hint = ''"
                  :disabled="line.Weights[j] >= line.Qty"
                  @click="update(active, j, 1)"
                >
                  <Plus :size="14" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <div
          v-if="excludedDrinkers.length"
          class="p08-excluded-zone"
          data-drop-out="1"
          :class="{
            'p08-drop-out-surface':
              ptr?.active && ptr.mode === 'member-out' && ptr.hoverOut,
          }"
        >
          <span class="p08-excluded-label">{{
            ptr?.active && ptr.mode === "member-out"
              ? "拖到此处松手，减少 1 " +
                units(line) +
                "。拖到另一位参与者的卡片上可直接转给对方。"
              : excludedNotice
          }}</span>
          <div
            class="p08-excluded-grid"
            :style="{
              gridTemplateColumns: `repeat(${Math.min(3, excludedDrinkers.length)}, minmax(0, 1fr))`,
            }"
          >
            <div
              v-for="{ m, j, reason } in excludedDrinkers"
              :key="m.Name"
              class="p08-excl-card"
              :data-drop-member="j"
              :class="{
                'is-being-dragged':
                  ptr?.active &&
                  ptr.mode === 'member-in' &&
                  ptr.memberIdx === j,
                'drop-ready': activeDragLine >= 0,
                ['drop-hover-' + dropStateFor(j).cls]:
                  activeDragLine >= 0 && activeHoverMember === j,
              }"
              :style="
                reason === '不喝酒' && !(m.Leave && m.Leave < line.At)
                  ? 'cursor: grab; user-select: none; touch-action: none'
                  : undefined
              "
              @pointerdown="
                reason === '不喝酒' &&
                !(m.Leave && m.Leave < line.At) &&
                startMemberPointer($event, j, true)
              "
              @dragover.prevent="hover = j"
              @dragleave.self="hover = -1"
              @drop.prevent="onHtmlDrop(j)"
            >
              <span
                v-if="activeDragLine >= 0 && activeHoverMember === j"
                class="p08-drop-pill warn"
                >{{ dropStateFor(j).text }}</span
              >
              <div class="row" style="gap: 8px">
                <Face :i="j" style="width: 32px; height: 32px" />
                <div>
                  <strong style="font-size: 13.5px"
                    >{{ m.Name }}{{ !j ? "（我）" : "" }}</strong
                  >
                  <p style="font-size: 11.5px; color: #7d776c; margin: 1px 0 0">
                    全桌累计 {{ money(gross[j]) }}
                  </p>
                </div>
              </div>
              <button
                v-if="reason === '不喝酒' && !(m.Leave && m.Leave < line.At)"
                type="button"
                class="p08-excl-join"
                :aria-label="m.Name + '也喝了'"
                @mouseenter="hoveredExclJoin = j"
                @mouseleave="hoveredExclJoin === j && (hoveredExclJoin = -1)"
                @click="openDrinkException(active, j)"
              >
                <Plus :size="13" />
                <span>{{
                  hoveredExclJoin === j
                    ? "加入后 +" + money(line.Amount / Math.max(1, line.Qty))
                    : "也喝了"
                }}</span>
              </button>
              <span
                v-else
                style="font-size: 11.5px; color: #1d4ed8; font-weight: 600"
                >{{ reason }}</span
              >
            </div>
          </div>
        </div>
      </template>

      <!-- 非酒水均分菜：无排除成员时用 2+3 对称网格；存在「不喝酒/早退」排除成员时统一用上方参与大卡 + 下方整齐排除专区（彻底杜绝 2+2+1 歪斜空洞） -->
      <template v-else-if="excludedDrinkers.length">
        <div
          class="people"
          data-drop-active-zone="1"
          :class="{
            'p08-drop-in-zone':
              ptr?.active && ptr.mode === 'member-in' && ptr.hoverActiveZone,
          }"
          :style="{
            minHeight: 'auto',
            margin: '14px 0 0',
            gridTemplateColumns:
              activeDrinkers.length === 1
                ? '1fr'
                : activeDrinkers.length === 3
                  ? 'repeat(3, minmax(0, 1fr))'
                  : 'repeat(2, minmax(0, 1fr))',
          }"
        >
          <div
            v-for="{ m, j } in activeDrinkers"
            :key="m.Name"
            class="player"
            :data-drop-member="j"
            :class="{
              selected: line.Weights[j],
              'is-being-dragged':
                ptr?.active &&
                (ptr.mode === 'member-out' || ptr.mode === 'member-in') &&
                ptr.memberIdx === j,
              'drop-in-target': activeDragLine >= 0 && canAddOnDishDrag(j),
              'drop-in-disabled': activeDragLine >= 0 && !canAddOnDishDrag(j),
              ['drop-hover-' + dropStateFor(j).cls]:
                activeDragLine >= 0 && activeHoverMember === j,
            }"
            style="cursor: grab; user-select: none; touch-action: none"
            @pointerdown="startMemberPointer($event, j, false)"
            @mouseenter="hoveredPlayer = j"
            @mouseleave="hoveredPlayer === j && (hoveredPlayer = -1)"
            @dragover.prevent="hover = j"
            @dragleave.self="hover = -1"
            @drop.prevent="onHtmlDrop(j)"
          >
            <div
              v-if="activeDragLine >= 0 && canAddOnDishDrag(j)"
              class="p08-card-in-overlay"
              :class="{ hot: activeHoverMember === j }"
              aria-hidden="true"
            >
              <span class="p08-card-in-pill">{{
                activeHoverMember === j
                  ? dropStateFor(j).text
                  : `＋ 拖到这里加入「${line.Name}」`
              }}</span>
            </div>
            <span
              v-else-if="activeDragLine >= 0 && !canAddOnDishDrag(j)"
              class="p08-drop-pill muted"
              >✓ 已参与</span
            >
            <button
              class="who"
              :aria-pressed="!!line.Weights[j]"
              @click="
                (!dragged || !$event.detail) &&
                update(active, j, line.Weights[j] ? -1 : 1)
              "
            >
              <Face :i="j" />
              <div>
                {{ m.Name }}{{ !j ? "（我）" : "" }}
                <p>全桌累计 <SculptMoney :cents="gross[j]" /></p>
              </div>
              <GripVertical
                class="p08-card-grip"
                :size="14"
                aria-hidden="true"
              />
              <span
                class="p08-tile-check end"
                :class="{ checked: !!line.Weights[j] }"
                aria-hidden="true"
              >
                <Check v-if="line.Weights[j]" :size="13" :stroke-width="2.6" />
              </span>
            </button>
            <div class="row">
              <span>{{ equalTileCaption(j) }}</span>
              <strong class="orange end"
                ><SculptMoney :cents="exact[active][j]"
              /></strong>
            </div>
          </div>
        </div>

        <div
          class="p08-excluded-zone"
          data-drop-out="1"
          :class="{
            'p08-drop-out-surface':
              ptr?.active && ptr.mode === 'member-out' && ptr.hoverOut,
          }"
        >
          <span class="p08-excluded-label">{{ excludedNotice }}</span>
          <div
            class="p08-excluded-grid"
            :style="{
              gridTemplateColumns: `repeat(${Math.min(3, excludedDrinkers.length)}, minmax(0, 1fr))`,
            }"
          >
            <div
              v-for="{ m, j, reason } in excludedDrinkers"
              :key="m.Name"
              class="p08-excl-card"
              :data-drop-member="j"
              :class="{
                'is-being-dragged':
                  ptr?.active &&
                  ptr.mode === 'member-in' &&
                  ptr.memberIdx === j,
                'drop-ready': activeDragLine >= 0,
                ['drop-hover-' + dropStateFor(j).cls]:
                  activeDragLine >= 0 && activeHoverMember === j,
              }"
              :style="
                reason === '不喝酒' && !(m.Leave && m.Leave < line.At)
                  ? 'cursor: grab; user-select: none; touch-action: none'
                  : undefined
              "
              @pointerdown="
                reason === '不喝酒' &&
                !(m.Leave && m.Leave < line.At) &&
                startMemberPointer($event, j, true)
              "
              @dragover.prevent="hover = j"
              @dragleave.self="hover = -1"
              @drop.prevent="onHtmlDrop(j)"
            >
              <span
                v-if="activeDragLine >= 0 && activeHoverMember === j"
                class="p08-drop-pill warn"
                >{{ dropStateFor(j).text }}</span
              >
              <div class="row" style="gap: 8px">
                <Face :i="j" style="width: 32px; height: 32px" />
                <div>
                  <strong style="font-size: 13.5px"
                    >{{ m.Name }}{{ !j ? "（我）" : "" }}</strong
                  >
                  <p style="font-size: 11.5px; color: #7d776c; margin: 1px 0 0">
                    全桌累计 {{ money(gross[j]) }}
                  </p>
                </div>
              </div>
              <button
                v-if="reason === '不喝酒' && !(m.Leave && m.Leave < line.At)"
                type="button"
                class="p08-excl-join"
                :aria-label="m.Name + '也喝了'"
                @mouseenter="hoveredExclJoin = j"
                @mouseleave="hoveredExclJoin === j && (hoveredExclJoin = -1)"
                @click="openDrinkException(active, j)"
              >
                <Plus :size="13" />
                <span>{{
                  hoveredExclJoin === j
                    ? "加入后人均 " +
                      money(Math.round(line.Amount / (sum(line.Weights) + 1)))
                    : "也喝了"
                }}</span>
              </button>
              <span
                v-else
                style="font-size: 11.5px; color: #1d4ed8; font-weight: 600"
                >{{ reason }}</span
              >
            </div>
          </div>
        </div>
      </template>

      <!-- 全员 5 人均可参与：经典 2+3 对称 Bento 大卡网格（支持按住卡片往外拖出移出分摊） -->
      <div v-else class="people five">
        <div
          v-for="(m, j) in people"
          :key="m.Name"
          class="player"
          :data-drop-member="j"
          :class="{
            selected: line.Weights[j],
            'is-being-dragged':
              ptr?.active &&
              (ptr.mode === 'member-out' || ptr.mode === 'member-in') &&
              ptr.memberIdx === j,
            'drop-in-target': activeDragLine >= 0 && canAddOnDishDrag(j),
            'drop-in-disabled': activeDragLine >= 0 && !canAddOnDishDrag(j),
            ['drop-hover-' + dropStateFor(j).cls]:
              activeDragLine >= 0 && activeHoverMember === j,
          }"
          style="cursor: grab; user-select: none; touch-action: none"
          @pointerdown="startMemberPointer($event, j, false)"
          @mouseenter="hoveredPlayer = j"
          @mouseleave="hoveredPlayer === j && (hoveredPlayer = -1)"
          @dragover.prevent="hover = j"
          @dragleave.self="hover = -1"
          @drop.prevent="onHtmlDrop(j)"
        >
          <div
            v-if="activeDragLine >= 0 && canAddOnDishDrag(j)"
            class="p08-card-in-overlay"
            :class="{ hot: activeHoverMember === j }"
            aria-hidden="true"
          >
            <span class="p08-card-in-pill">{{
              activeHoverMember === j
                ? dropStateFor(j).text
                : `＋ 拖到这里加入「${line.Name}」`
            }}</span>
          </div>
          <span
            v-else-if="activeDragLine >= 0 && !canAddOnDishDrag(j)"
            class="p08-drop-pill muted"
            >✓ 已参与</span
          >
          <button
            class="who"
            :aria-pressed="!!line.Weights[j]"
            @click="
              (!dragged || !$event.detail) &&
              update(active, j, line.Weights[j] ? -1 : 1)
            "
          >
            <Face :i="j" />
            <div>
              {{ m.Name }}{{ !j ? "（我）" : "" }}
              <p>全桌累计 <SculptMoney :cents="gross[j]" /></p>
            </div>
            <GripVertical class="p08-card-grip" :size="14" aria-hidden="true" />
            <span
              class="p08-tile-check end"
              :class="{ checked: !!line.Weights[j] }"
              aria-hidden="true"
            >
              <Check v-if="line.Weights[j]" :size="13" :stroke-width="2.6" />
            </span>
          </button>

          <div class="row">
            <span>{{ equalTileCaption(j) }}</span>
            <strong class="orange end"
              ><SculptMoney :cents="exact[active][j]"
            /></strong>
          </div>
        </div>
      </div>

      <!-- 拖出移出专属磁吸区（拖动已参与成员卡片时浮现） -->
      <div
        v-if="ptr?.active && ptr.mode === 'member-out'"
        class="p08-drop-out-bar"
        data-drop-out="1"
        :class="{ active: ptr.hoverOut }"
      >
        {{
          line.Units
            ? `− 拖到此处松手：为 ${people[ptr.memberIdx || 0].Name} 减少 1 ${units(line)}`
            : `− 拖到此处松手：将 ${people[ptr.memberIdx || 0].Name} 移出「${line.Name}」分摊`
        }}
      </div>

      <!-- 底部轻量引导条 -->
      <div class="row p08-tray-foot">
        <button class="text" @click="equalizeCurrent">
          <Users :size="14" />{{
            line.Units
              ? line.Kind === "酒水" && line.Qty === 4 && ids(line).length === 2
                ? "恢复默认（各 2 瓶）"
                : "自动分完本项"
              : "符合条件的成员均分本项"
          }}
        </button>
        <button class="text" style="color: #6c665b" @click="changeMode">
          {{ line.Units ? "切换为按人均分" : "切换为按份分配" }}
        </button>
        <span
          style="
            display: inline-flex;
            align-items: center;
            gap: 5px;
            font-size: 12px;
            color: #6c665b;
            background: #f4f1ea;
            padding: 3px 10px;
            border-radius: 999px;
          "
        >
          <Hand :size="13" />
          <span role="status">{{
            hint || "拖入菜品可加入分摊，拖出成员卡可移出"
          }}</span>
        </span>
        <button class="text end" @click="popup = 'rules'">
          <CircleHelp />规则说明
        </button>
      </div>
    </section>
  </div>

  <!-- ================= 视图 2：按人核对 · 个人餐盘双向拖放工作台（P08-B） ================= -->
  <template v-else>
    <!-- 顶部 5 人横向丝带（补回身份标签 + 个人消费占比进度条） -->
    <div class="p08-member-ribbon plate">
      <button
        v-for="(m, j) in people"
        :key="m.Name"
        class="p08-ribbon-btn"
        :class="{ selected: person === j }"
        :aria-pressed="person === j"
        @click="person = j"
      >
        <div class="p08-ribbon-top">
          <div class="row" style="gap: 8px">
            <Face :i="j" style="width: 32px; height: 32px" />
            <div>
              <strong style="font-size: 13.5px">{{ m.Name }}</strong>
              <div
                style="font-size: 11px; font-weight: 600"
                :style="{ color: m.Leave ? '#1d4ed8' : '#7d776c' }"
              >
                {{
                  m.Leave
                    ? m.Leave.slice(11) + " 离场"
                    : m.Drink
                      ? "饮酒"
                      : "不喝酒"
                }}
              </div>
            </div>
          </div>
          <b
            style="font-size: 15px"
            :style="{ color: person === j ? '#e04f22' : '#181714' }"
            ><SculptMoney :cents="gross[j]"
          /></b>
        </div>
        <div class="p08-ribbon-bar">
          <div
            class="p08-ribbon-fill"
            :style="{
              width:
                Math.min(
                  100,
                  Math.round((gross[j] / Math.max(1, d.Total)) * 340),
                ) + '%',
            }"
          ></div>
        </div>
      </button>
    </div>

    <div class="grid personal">
      <section
        v-for="inside in [true, false]"
        :key="String(inside)"
        :data-person-drop="inside ? 'include' : 'exempt'"
        :class="{
          'person-drop-ready':
            ptr?.active &&
            ptr.mode === 'person' &&
            ((inside && ptr.fromZone === 'exempt') ||
              (!inside && ptr.fromZone === 'include')),
          'person-drop-add':
            inside &&
            ptr?.active &&
            ptr.fromZone === 'exempt' &&
            ptr.hoverZone === 'include',
          'person-drop-remove':
            !inside &&
            ptr?.active &&
            ptr.fromZone === 'include' &&
            ptr.hoverZone === 'exempt',
        }"
        @dragover.prevent
        @drop.prevent="
          htmlDrag >= 0 && move(htmlDrag, inside);
          htmlDrag = -1;
        "
      >
        <div class="row">
          <div class="row" style="gap: 10px">
            <Face v-if="inside" :i="person" style="width: 36px; height: 36px" />
            <div>
              <h2>
                {{ inside ? people[person].Name + "的个人餐盘" : "未计入菜池" }}
              </h2>
            </div>
          </div>
          <strong class="end orange" v-if="inside" style="font-size: 22px"
            ><SculptMoney :cents="gross[person]"
          /></strong>
        </div>

        <div v-if="inside" class="p08-comp-box">
          <div class="p08-comp-meta">
            <span
              :style="
                compLegend.mode === 'ghost'
                  ? 'color:#0b704e;font-weight:700'
                  : compLegend.mode === 'focus'
                    ? 'color:#e04f22;font-weight:700'
                    : undefined
              "
              >{{ compLegend.text }}</span
            >
            <span style="color: #7d776c"
              >占全桌
              {{ ((100 * gross[person]) / (d.Total || 1)).toFixed(1) }}%</span
            >
          </div>
          <div class="composition" :class="{ 'has-focus': hover >= 0 }">
            <template v-for="(r, k) in exact" :key="k">
              <button
                v-if="r[person]"
                :class="{ 'is-active': hover === k }"
                :style="{
                  flex: r[person],
                  background: DISH_PALETTE[k % DISH_PALETTE.length],
                }"
                :aria-label="rows[k].Name"
                @mouseenter="hover = k"
                @mouseleave="hover = -1"
                @focus="hover = k"
                @blur="hover = -1"
              />
            </template>
            <div
              v-if="exemptPreviewIdx >= 0"
              class="p08-comp-ghost"
              :style="{
                flex: Math.max(1, estimateJoinCents(exemptPreviewIdx)),
                '--ghost-color':
                  DISH_PALETTE[exemptPreviewIdx % DISH_PALETTE.length],
              }"
              aria-hidden="true"
            />
          </div>
        </div>
        <p v-else style="font-size: 12.5px; color: #5c564c; margin: 4px 0 8px">
          悬停预演加入后的占比变化；按住菜品往左拖入餐盘即可补加：
        </p>

        <template v-for="(l, k) in rows" :key="k">
          <div
            v-if="!!l.Weights[person] === inside"
            class="dish row"
            :class="{
              selected: hover === k,
              'is-being-dragged':
                ptr?.active && ptr.mode === 'person' && ptr.lineIdx === k,
            }"
            style="cursor: grab; user-select: none; touch-action: none"
            @pointerdown="
              startPersonPointer($event, k, inside ? 'include' : 'exempt')
            "
            @mouseenter="inside ? (hover = k) : (exemptPreviewIdx = k)"
            @mouseleave="
              inside && hover === k && (hover = -1);
              !inside && exemptPreviewIdx === k && (exemptPreviewIdx = -1);
            "
          >
            <GripVertical :size="15" style="color: #9e9688; flex: none" />
            <div>
              <b style="display: inline-flex; align-items: center; gap: 6px">
                <span>{{ l.Name }}</span>
                <span
                  v-if="inside"
                  :style="{
                    width: '7px',
                    height: '7px',
                    borderRadius: '50%',
                    background: DISH_PALETTE[k % DISH_PALETTE.length],
                    display: 'inline-block',
                  }"
                ></span>
              </b>
              <p>
                {{
                  excluded(l, people[person], person)
                    ? `${excluded(l, people[person], person)} · 加入约 +${money(estimateJoinCents(k))}`
                    : l.Units
                      ? `${l.Weights[person]} ${units(l)} × ${money(l.Amount / Math.max(1, l.Qty))}`
                      : inside
                        ? "均分"
                        : `未参与 · 加入约 +${money(estimateJoinCents(k))}`
                }}
              </p>
            </div>

            <div v-if="inside && l.Units" class="p08-stepper-pill end">
              <button
                class="porcelain-circle"
                :aria-label="stepLabel(l, person, -1)"
                :title="stepLabel(l, person, -1)"
                :disabled="!l.Weights[person]"
                @click="update(k, person, -1)"
              >
                <Minus :size="13" />
              </button>
              <span class="p08-stepper-val"
                >{{ l.Weights[person] }} {{ units(l) }}</span
              >
              <button
                class="porcelain-circle p08-step-plus"
                :aria-label="stepLabel(l, person, 1)"
                :title="stepLabel(l, person, 1)"
                :disabled="l.Weights[person] >= l.Qty"
                @click="update(k, person, 1)"
              >
                <Plus :size="13" />
              </button>
            </div>

            <b :class="inside && l.Units ? '' : 'end'"
              ><SculptMoney :cents="exact[k][person]"
            /></b>

            <button
              v-if="
                !inside &&
                excluded(l, people[person], person) === '不喝酒' &&
                !(people[person].Leave && people[person].Leave < l.At)
              "
              @click="openDrinkException(k, person)"
            >
              也喝了
            </button>
            <button
              v-else
              :disabled="!inside && !!excluded(l, people[person], person)"
              :aria-label="
                l.Units
                  ? stepLabel(l, person, inside ? -1 : 1)
                  : people[person].Name + (inside ? '移出' : '加入') + l.Name
              "
              @click="move(k, !inside)"
            >
              {{ inside ? "移出" : l.Units ? "加入 1 " + units(l) : "加入" }}
            </button>
          </div>
        </template>

        <div
          v-if="!inside && rows.every((r) => !!r.Weights[person])"
          class="p08-empty-pool"
        >
          把左侧任意菜品按住拖到这里，即可移出 {{ people[person].Name }} 的餐盘
        </div>

        <div
          v-if="
            inside &&
            ptr?.active &&
            ptr.mode === 'person' &&
            ptr.fromZone === 'exempt'
          "
          class="p08-person-zone-overlay add"
          :class="{ hot: ptr.hoverZone === 'include' }"
          aria-hidden="true"
        >
          <span class="p08-person-zone-pill add">
            {{
              ptr.hoverZone === "include"
                ? `＋ 松手放入 ${people[person].Name} 的餐盘（立即加入）`
                : `← 拖到此处加入 ${people[person].Name} 的餐盘`
            }}
          </span>
        </div>
        <div
          v-if="
            !inside &&
            ptr?.active &&
            ptr.mode === 'person' &&
            ptr.fromZone === 'include'
          "
          class="p08-person-zone-overlay remove"
          :class="{ hot: ptr.hoverZone === 'exempt' }"
          aria-hidden="true"
        >
          <span class="p08-person-zone-pill remove">
            {{
              ptr.hoverZone === "exempt"
                ? `− 松手移出 ${people[person].Name} 的餐盘`
                : `→ 拖到此处移出 ${people[person].Name} 的餐盘`
            }}
          </span>
        </div>
      </section>
    </div>
  </template>

  <section class="dock">
    <strong>已分配合计　<SculptMoney :cents="sum(gross)" /></strong>
    <small v-if="!errors.length">与小票一致 · 差额 ¥0.00</small>
    <button
      v-else
      type="button"
      class="p08-warn-pill"
      @click="focusFirstIncomplete"
    >
      <AlertTriangle :size="13" />
      <span>{{ errors[0].Name }} {{ errorDetail(errors[0]) }}（点此定位）</span>
    </button>
    <button class="end" @click="$emit(editing ? 'cancel' : 'back')">
      {{ editing ? "取消改账" : "返回核票" }}
    </button>
    <button
      v-if="!editing"
      class="btn-ghost-clean"
      :disabled="busy"
      @click="$emit('save')"
    >
      保存草稿
    </button>
    <!-- 未分完时绝不做静默灰掉死按钮：在用户视线落点直接说明原因，点击即自动定位并支持一键补齐！ -->
    <button
      v-if="errors.length"
      type="button"
      class="p08-locked-cta"
      @click="focusFirstIncomplete"
    >
      <Lock :size="14" />
      <span>先分完「{{ errors[0].Name }}」({{ errorDetail(errors[0]) }})</span>
    </button>
    <button v-else class="primary" :disabled="busy" @click="$emit('next')">
      <span>下一步：分摊优惠</span>
      <span class="p07-arrow-nudge"><ArrowRight :size="15" /></span>
    </button>
  </section>

  <Modal
    v-if="popup"
    :title="popup === 'exception' ? '确认本项饮酒例外' : '分账与交互说明'"
    @close="popup = ''"
  >
    <template v-if="popup === 'exception'">
      <p>
        {{ people[exception].Name }}
        填写了不喝酒。仅在本人确认后将其加入本项，其他酒水不受影响。
      </p>
      <div class="foot">
        <button @click="popup = ''">取消</button>
        <button class="black" @click="allow">确认也喝了</button>
      </div>
    </template>
    <template v-else>
      <p>1. 不喝酒默认排除酒水，提前离场后加点的菜不再计入。</p>
      <p>
        2.
        把菜拖到成员卡上可以加入分摊。把成员卡拖回菜品清单可移出分摊，拖动时按
        Esc 可取消。
      </p>
      <p>
        3.
        点瓶子可换人。两人分四瓶时可选三比一、各两瓶或一比三。也可以进入按人核对页，直接调整每个人的份数。
      </p>
      <p>
        4.
        每道菜按分计算，先分给余数较大的人。余数相同的成员轮流承担多出的一分，下一步也可指定优先人。
      </p>
      <p>5. 按 Ctrl+Z 或点顶部的撤销，可恢复上一步分配。</p>
      <button class="primary full" @click="popup = ''">我知道了</button>
    </template>
  </Modal>
</template>
