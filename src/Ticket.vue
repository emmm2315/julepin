<!--
  ============================================================================
  【P07 专属界面 · 现场小票光学核对与防错校准（v6 深度还原版）/ DO NOT OVERWRITE】
  ----------------------------------------------------------------------------
  负责人：P07–P09 设计者
  设计基准：v6 Apple Wallet 瓷白雕塑定稿原型
  受保护核心交互（请组员及 AI 编程助手修改前务必告知负责人）：
  1. 左侧拟真热敏小票（等宽收银字体、微倾折痕、异常荧光笔发糊、激光扫描动效、悬停原票脉冲联动）
  2. 动态追踪光学贝塞尔连线（悬停下方 5 项明细实时指向对应卡片，含待确认虚线与锚点圆点）
  3. 焦点卡「疑似误识 → 小票参考价」大字视觉对照 + 呼吸引导主按钮 + 唯一「手改」行内瓷白雕塑改价器
  4. 下方 2×3 对称 Bento 核对网格（前 5 项单点即开 3×4 瓷白软键盘弹窗 + 第 6 格翠绿已核对小计）
  5. 底栏静谧「小票应收」读数（点击铅笔图标按需校准票面总额，杜绝杂乱常驻输入框）
  ============================================================================
-->
<script setup lang="ts">
import {
  computed,
  nextTick,
  ref,
  watchPostEffect,
  onMounted,
  onUnmounted,
} from "vue";
import {
  ZoomIn,
  ScanLine,
  Pencil,
  Undo2,
  Minus,
  Plus,
  Delete,
  Check,
  CheckCircle2,
  Clock,
  ArrowRight,
  Lock,
  RotateCcw,
  Sparkles,
} from "lucide-vue-next";
import {
  clone,
  money,
  parseMoney,
  sum,
  excluded,
  type Line,
  type Draft,
  type Party,
} from "./shared";
import { useMoneyPad } from "./useMoneyPad";
import { splitMoneyParts } from "./p07-p09-kit";
import Modal from "./Modal.vue";
import SculptMoney from "./SculptMoney.vue";

const p = defineProps<{
  e: Party;
  d: Draft;
  sample: boolean;
  sampleTicket: Line[];
  busy: boolean;
}>();
const emit = defineEmits(["demo", "save"]);

const original = computed(() => (p.sample ? p.sampleTicket : p.e.Order));
const index = ref(p.sample && p.d.Lines.length >= 4 ? 3 : 0);
const hover = ref(-1);
const popup = ref("");
const edit = ref<Line>();
const prior = ref<Line[]>();

// P07 v6 瓷白行内改价、扫描动画、悬停小票脉冲、票面总额弹窗与 3×4 软键盘状态
const inlineOpen = ref(false);
const inlineCents = ref(0);
const inlineRaw = ref("");
const inlineInput = ref<HTMLInputElement>();
const inlineAmount = computed(() => parseMoney(inlineRaw.value));
const inlineTick = ref(false);
const snapPreview = ref(false);
const scanning = ref(false);
const shakeFocus = ref(false);
const linePad = useMoneyPad();
const { display: modalDisplay, error: modalError } = linePad;
const {
  cents: totalDraft,
  display: totalDisplay,
  error: totalError,
  reset: setTotal,
  press: pressTotalPad,
} = useMoneyPad(false, 100 * 100000);
const flashKey = ref("");
const zoomLarge = ref(false);

const active = computed(() => p.d.Lines[index.value]);
const total = computed(() => sum(p.d.Lines.map((l) => l.Amount)));
const diff = computed(() => total.value - p.d.Total);

// 下方 2×3 网格显示除当前焦点卡外的其余菜品 + 第 6 格翠绿小计卡
const otherLines = computed(() =>
  p.d.Lines.map((l, k) => ({ l, k })).filter((x) => x.k !== index.value),
);
const otherSubtotal = computed(() =>
  sum(otherLines.value.map((x) => x.l.Amount)),
);

const origin = (l: Line) =>
  l.Source ? original.value[l.Source - 1] : undefined;

function changed(l: Line) {
  const o = origin(l);
  return (
    !o ||
    o.Amount !== l.Amount ||
    o.Qty !== l.Qty ||
    o.Kind !== l.Kind ||
    o.At !== l.At ||
    o.Name !== l.Name
  );
}

function describe(l: Line) {
  return (
    l.Name +
    " × " +
    l.Qty +
    " · " +
    l.Kind +
    " · " +
    l.At.replace("T", " ") +
    " · " +
    money(l.Amount)
  );
}

const changes = computed(() => {
  const rows = p.d.Lines.flatMap((l, i) => {
    if (!changed(l)) return [];
    const o = origin(l);
    return [
      {
        title: o ? "原单第 " + l.Source + " 行" : "新增第 " + (i + 1) + " 项",
        before: o ? describe(o) : "原单未列出",
        after: describe(l),
      },
    ];
  });
  for (const o of original.value)
    if (!p.d.Lines.some((l) => l.Source === o.Source))
      rows.push({
        title: "移除原单第 " + o.Source + " 行",
        before: describe(o),
        after: "未计入本单",
      });
  return rows;
});

const matched = computed(() => p.d.Lines.filter((l) => !changed(l)).length);
const otherPending = computed(
  () => otherLines.value.filter(({ l }) => changed(l)).length,
);
const checked = ref<number[]>([]);
function review() {
  if (p.busy || !total.value || p.d.Discount > p.d.Total) return;
  if (inlineOpen.value || diff.value !== 0) {
    nudgeAttention();
    return;
  }
  if (!changes.value.length) {
    emit("save", false);
    return;
  }
  checked.value = [];
  popup.value = "review";
}
function approve() {
  if (checked.value.length !== changes.value.length) return;
  close();
  emit("save", true);
}
function load() {
  emit("demo");
  index.value = 3;
  prior.value = undefined;
  inlineOpen.value = false;
  popup.value = "";
  scanning.value = true;
  window.setTimeout(() => {
    scanning.value = false;
  }, 950);
}

// ---------- 行内瓷白雕塑改价器 ----------
function openInline() {
  if (!active.value) return;
  inlineCents.value = active.value.Amount;
  inlineRaw.value = (active.value.Amount / 100).toFixed(2);
  inlineOpen.value = true;
  nextTick(() => inlineInput.value?.select());
}
function triggerInlineTick() {
  inlineTick.value = false;
  requestAnimationFrame(() => {
    inlineTick.value = true;
    window.setTimeout(() => (inlineTick.value = false), 170);
  });
}
function stepInline(delta: number) {
  inlineCents.value = Math.max(
    1,
    Math.min(10000000, inlineCents.value + delta),
  );
  inlineRaw.value = (inlineCents.value / 100).toFixed(2);
  triggerInlineTick();
}
function snapInline(target: number) {
  inlineCents.value = target;
  inlineRaw.value = (target / 100).toFixed(2);
  triggerInlineTick();
}
function onInlineInput(ev: Event) {
  const val = (ev.target as HTMLInputElement).value;
  inlineRaw.value = val;
  if (!inlineAmount.value.error) inlineCents.value = inlineAmount.value.cents;
}
function onInlineWheel(ev: WheelEvent) {
  if (inlineAmount.value.error || ev.ctrlKey) return;
  ev.preventDefault();
  stepInline(ev.deltaY < 0 ? 50 : -50);
}
function saveInline() {
  if (!active.value || inlineAmount.value.error) return;
  prior.value = clone(p.d.Lines);
  active.value.Amount = inlineAmount.value.cents;
  inlineOpen.value = false;
  snapPreview.value = false;
}
const inlineParts = computed(() => splitMoneyParts(inlineCents.value));
const inlineDiff = computed(() => {
  const o = active.value ? origin(active.value) : undefined;
  return o ? inlineCents.value - o.Amount : 0;
});

// ---------- 瓷白雕塑弹窗 + 3×4 轻触软键盘 ----------
const editIndex = ref(0);
function split(line: Line) {
  if (active.value === line) prior.value = clone(p.d.Lines);
  line.Units = !line.Units;
  line.Weights = p.e.Members.map((m, i) =>
    line.Units || excluded(line, m, i) ? 0 : 1,
  );
}
function show(i: number) {
  if (inlineOpen.value) return;
  editIndex.value = i;
  edit.value = clone(
    p.d.Lines[i] || {
      Source: 0,
      Name: "",
      Qty: 1,
      Amount: 0,
      Note: "",
      Kind: "菜品",
      At: p.e.Start,
      Weights: [],
      Units: false,
    },
  );
  linePad.reset(edit.value.Amount);
  popup.value = "edit";
}
function stepModalAmount(delta: number) {
  if (!edit.value) return;
  edit.value.Amount = Math.max(
    0,
    Math.min(10000000, edit.value.Amount + delta),
  );
  linePad.reset(edit.value.Amount);
}
function snapModalOrigin() {
  if (!edit.value) return;
  const o = origin(edit.value);
  if (!o) return;
  edit.value.Amount = o.Amount;
  linePad.reset(o.Amount);
}
function pressPad(k: string) {
  if (!edit.value) return;
  flashKey.value = k;
  window.setTimeout(() => {
    if (flashKey.value === k) flashKey.value = "";
  }, 130);
  linePad.press(k);
  edit.value.Amount = linePad.cents.value;
}
const modalOrigin = computed(() =>
  edit.value ? origin(edit.value) : undefined,
);
const modalDiff = computed(() =>
  edit.value && modalOrigin.value
    ? edit.value.Amount - modalOrigin.value.Amount
    : 0,
);
function onModalKeydown(ev: KeyboardEvent) {
  if (popup.value !== "edit" && popup.value !== "total") return;
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing) return;
  const target = ev.target as HTMLElement | null;
  if (target && target.closest("input,select,textarea")) return;
  if (popup.value === "total") {
    if (
      /^\d$/.test(ev.key) ||
      ev.key === "." ||
      ev.key === "Backspace" ||
      ev.key === "Delete"
    ) {
      ev.preventDefault();
      pressTotalPad(
        ev.key === "Backspace" ? "del" : ev.key === "Delete" ? "clear" : ev.key,
      );
    }
    return;
  }
  if (
    /^\d$/.test(ev.key) ||
    ev.key === "." ||
    ev.key === "Backspace" ||
    ev.key === "Delete"
  ) {
    ev.preventDefault();
    pressPad(
      ev.key === "Backspace" ? "del" : ev.key === "Delete" ? "clear" : ev.key,
    );
  }
}

function apply() {
  if (!edit.value || modalError.value) return;
  prior.value = clone(p.d.Lines);
  if (edit.value.Kind !== "酒水") edit.value.DrinkExceptions = [];
  if (
    editIndex.value >= p.d.Lines.length ||
    (edit.value.Units && sum(edit.value.Weights) > edit.value.Qty)
  ) {
    edit.value.Weights = p.e.Members.map((m, i) =>
      edit.value!.Units || excluded(edit.value!, m, i) ? 0 : 1,
    );
  }
  p.d.Lines[editIndex.value] = edit.value;
  popup.value = "";
}
function remove() {
  prior.value = clone(p.d.Lines);
  hover.value = -1;
  p.d.Lines.splice(editIndex.value, 1);
  if (editIndex.value < index.value) index.value--;
  if (index.value >= p.d.Lines.length) index.value = 0;
  popup.value = "";
}
function undo() {
  if (prior.value) {
    const source = active.value?.Source;
    p.d.Lines = prior.value;
    if (source)
      index.value = Math.max(
        0,
        p.d.Lines.findIndex((l) => l.Source === source),
      );
    prior.value = undefined;
    if (index.value >= p.d.Lines.length) index.value = 0;
    inlineOpen.value = false;
  }
}
function openTotalModal() {
  setTotal(p.d.Total);
  popup.value = "total";
}
function saveTotalModal() {
  if (totalError.value) return;
  p.d.Total = totalDraft.value;
  popup.value = "";
}

function isLateAddon(l: Line) {
  if (p.e.Members.some((m) => m.Leave && m.Leave < l.At)) return true;
  const s = Date.parse(p.e.Start);
  const a = Date.parse(l.At);
  return !Number.isNaN(s) && !Number.isNaN(a) && a - s >= 90 * 60 * 1000;
}

function highlight(k: number) {
  return (
    p.d.Lines[hover.value < 0 ? index.value : hover.value]?.Source ===
    original.value[k].Source
  );
}
function receiptRowTone(k: number) {
  if (!highlight(k)) return "";
  const src = original.value[k].Source;
  const matched = p.d.Lines.find((row) => row.Source === src);
  if (matched && changed(matched)) return "bad";
  if (hover.value >= 0 && hover.value !== index.value) return "hover-coral";
  return "ok";
}
function fromReceipt(k: number) {
  if (inlineOpen.value) {
    close();
    inlineInput.value?.focus();
    return;
  }
  const n = p.d.Lines.findIndex((l) => l.Source === original.value[k].Source);
  if (n >= 0) {
    if (n === index.value) {
      close();
      openInline();
    } else show(n);
  } else {
    if (p.d.Lines.length >= 100) return;
    show(p.d.Lines.length);
    edit.value = clone(original.value[k]);
    linePad.reset(edit.value.Amount);
  }
}
function nudgeAttention() {
  if (inlineOpen.value) {
    inlineInput.value?.focus();
    return;
  }
  if (!active.value || !changed(active.value)) {
    const first = p.d.Lines.findIndex(changed);
    if (first < 0) return openTotalModal();
    index.value = first;
  }
  shakeFocus.value = false;
  requestAnimationFrame(() => {
    board.value
      ?.querySelector(".focusline")
      ?.scrollIntoView({ block: "nearest" });
    shakeFocus.value = true;
    window.setTimeout(() => (shakeFocus.value = false), 460);
  });
}
function close() {
  popup.value = "";
  if (!active.value) index.value = 0;
}

// ---------- 动态追踪光学贝塞尔连线（异常琥珀虚线 / 已核对翠绿实线 / 悬停珊瑚实线且避让文字） ----------
const board = ref<HTMLElement>();
const beam = ref({
  d: "",
  x1: 0,
  y1: 0,
  x2: 0,
  y2: 0,
  dashed: false,
  halo: false,
  stroke: "#0b704e",
  opacity: 0.92,
});
function locate() {
  const el = board.value;
  if (!el) return;
  const a = el.querySelector(".ticketrow.lit")?.getBoundingClientRect();
  let targetEl: Element | null = el.querySelector(".focusline");
  let isRightColHover = false;
  if (hover.value >= 0 && hover.value !== index.value) {
    const hoveredDish = el.querySelector(`[data-line-idx="${hover.value}"]`);
    if (hoveredDish) {
      targetEl = hoveredDish;
      const pos = otherLines.value.findIndex((x) => x.k === hover.value);
      isRightColHover = pos % 2 === 1;
    }
  }
  const b = targetEl?.getBoundingClientRect();
  const base = el.getBoundingClientRect();
  if (!a || !b || a.right >= b.left) {
    beam.value.d = "";
    return;
  }
  const x1 = a.right - base.left;
  const y1 = a.top + a.height / 2 - base.top;
  const trackedLine = p.d.Lines[hover.value >= 0 ? hover.value : index.value];
  const isAnomaly = Boolean(trackedLine && changed(trackedLine));
  const isHoverOther = hover.value >= 0 && hover.value !== index.value;

  let x2 = b.left - base.left;
  let y2 = isHoverOther
    ? b.top + b.height / 2 - base.top
    : b.top - base.top + Math.min(b.height / 2, 48);
  let d = "";

  if (isHoverOther && isRightColHover) {
    // 右列卡片：沿卡片上方行间隙柔和绕行至卡片顶部锚点，彻底避开左列菜品金额文字
    const gutterY = b.top - base.top - 5;
    x2 = b.left - base.left + 28;
    y2 = b.top - base.top;
    const midX = x1 + (x2 - x1) * 0.42;
    d = `M ${x1} ${y1} C ${midX} ${y1}, ${x1 + 36} ${gutterY}, ${x2 - 22} ${gutterY} Q ${x2} ${gutterY}, ${x2} ${y2}`;
  } else {
    const cx = (x1 + x2) / 2;
    d = `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`;
  }

  beam.value = {
    d,
    x1,
    y1,
    x2,
    y2,
    dashed: isAnomaly,
    halo: isRightColHover,
    stroke: isAnomaly ? "#d97706" : isHoverOther ? "#d95d39" : "#0b704e",
    opacity: 0.92,
  };
}
const observer = new ResizeObserver(locate);
onMounted(() => {
  if (board.value) observer.observe(board.value);
  window.addEventListener("keydown", onModalKeydown);
});
onUnmounted(() => {
  observer.disconnect();
  window.removeEventListener("keydown", onModalKeydown);
});
watchPostEffect(() => {
  void index.value;
  void hover.value;
  void p.sample;
  void p.d.Lines.length;
  void inlineOpen.value;
  locate();
});
</script>

<template>
  <div class="title">
    <div>
      <div class="row">
        <h1>核对现场小票</h1>
        <span v-if="e.Example" class="p09-demo-badge">
          <Sparkles :size="11" />五人演示专场
        </span>
        <small v-if="changes.length" class="pending-review"
          >{{ diff ? "" : "合计相符，" }}{{ matched }} 项已自动核对 ·
          {{ changes.length }} 项待确认</small
        >
        <small v-else-if="!diff && total && !inlineOpen && d.Discount <= total"
          >已核对一致 · 可直接进入分账</small
        >
      </div>
      <p>对照小票核实明细，逐项确认差异后进入分账。</p>
    </div>
    <div class="row" style="gap: 8px">
      <button
        v-if="e.Example"
        type="button"
        class="p09-utility-chip"
        title="一键重置本页为初始待核对差额态（精酿啤酒 ¥78 vs ¥76），方便上台重复演示"
        @click="load"
      >
        <RotateCcw :size="13" /><span>重置演示态</span>
      </button>
      <button @click="popup = 'sample'"><ScanLine />载入模拟识别小票</button>
    </div>
  </div>

  <div class="desk ticketdesk" ref="board">
    <!-- 动态光学贝塞尔连线 + 起止锚点 -->
    <svg v-if="beam.d" class="connector" aria-hidden="true">
      <path
        v-if="beam.halo"
        :d="beam.d"
        fill="none"
        stroke="#f7f4ee"
        stroke-width="6"
        stroke-linecap="round"
        opacity="0.92"
      />
      <path
        :d="beam.d"
        fill="none"
        :stroke="beam.stroke"
        stroke-width="2.1"
        stroke-linecap="round"
        :stroke-dasharray="beam.dashed ? '5 4' : undefined"
        :opacity="beam.opacity"
      />
      <circle :cx="beam.x1" :cy="beam.y1" r="4" :fill="beam.stroke" />
      <circle :cx="beam.x2" :cy="beam.y2" r="4" :fill="beam.stroke" />
    </svg>

    <!-- 左侧：拟真微倾热敏小票原件 -->
    <section class="paperback">
      <div class="row">
        <strong>{{ sample ? "现场热敏小票原件" : "原始订单小票" }}</strong>
        <button class="end" @click="popup = 'zoom'"><ZoomIn />放大查看</button>
      </div>
      <div class="slip">
        <div v-if="scanning" class="p07-scan-line" aria-hidden="true"></div>
        <p>＊＊＊ 结账单 · 顾客联 ＊＊＊</p>
        <h2>{{ e.Shops[e.Winner].Name }}</h2>
        <p>
          {{ e.Booking || "A08 桌" }} · {{ e.Members.length }} 人 ·
          {{ e.Start.replace("T", " ") }}
        </p>
        <div class="ticketrow">
          <span>品名</span><span>数量</span><span>小计</span>
        </div>
        <button
          class="ticketrow"
          :key="l.Source"
          v-for="(l, k) in original"
          :class="[
            {
              lit: highlight(k),
              'snap-preview-pulse':
                snapPreview && active && active.Source === l.Source,
            },
            receiptRowTone(k),
          ]"
          @mouseenter="
            (() => {
              const idx = d.Lines.findIndex((row) => row.Source === l.Source);
              if (idx >= 0) hover = idx;
            })()
          "
          @mouseleave="hover = -1"
          @click="fromReceipt(k)"
        >
          <span>{{ l.Name }}</span><span>×{{ l.Qty }}</span
          ><b>{{ money(l.Amount) }}</b>
        </button>
        <div class="proofline">
          <b>应收合计 (RMB)</b>
          <h2><SculptMoney :cents="sum(original.map((l) => l.Amount))" /></h2>
        </div>
        <div class="barcode"></div>
        <p>欢迎下次光临 · 请当面核对账单明细</p>
      </div>
    </section>

    <div>
      <!-- 右上：当前明细的焦点卡 -->
      <section
        v-if="active"
        class="focusline"
        :class="{
          bad: changed(active),
          'shake-attention': shakeFocus,
        }"
      >
        <div class="row">
          <span
            class="porcelain-status-dot"
            :class="{
              ok: inlineOpen
                ? !inlineAmount.error && !!origin(active) && inlineDiff === 0
                : !changed(active),
            }"
          ></span>
          <h2>
            {{ active.Name }} × {{ active.Qty
            }}{{ active.Kind === "酒水" ? " 瓶" : " 份" }}
          </h2>
          <small :class="{ 'pending-review': changed(active) }">{{
            inlineOpen
              ? "正在修改"
              : !changed(active)
                ? "✓ 已核对一致"
                : !origin(active)
                  ? "新增明细"
                  : changes.length === 1
                    ? "唯一待确认"
                    : "本项待确认"
          }}</small>
          <button v-if="!inlineOpen" class="end" @click="show(index)">
            编辑明细
          </button>
          <button v-if="!changed(active) && !inlineOpen" @click="openInline">
            <Pencil :size="14" />修改金额
          </button>
        </div>
        <p v-if="inlineOpen">完成或取消本次改价后，可继续核对其他明细。</p>
        <p v-else-if="!changed(active)">
          已按小票确认 {{ money(active.Amount) }}。{{
            changes.length
              ? "其余差异仍需核对。"
              : diff
                ? "请核对票面总额。"
                : d.Discount > total
                  ? "优惠超过票面金额。"
                  : "可以进入分账。"
          }}
        </p>
        <p v-else-if="!origin(active)">新增明细，请核实名称、份数和金额。</p>
        <p v-else-if="origin(active)?.Amount !== active.Amount">
          识别金额与参考价存在差额，请对照小票高亮行确认。
        </p>
        <p v-else>金额一致，其他信息有变动，请核对明细。</p>

        <!-- 状态 A：Apple Wallet 瓷白雕塑行内改价器 -->
        <div v-if="inlineOpen" class="porcelain-editor">
          <div class="porcelain-ref-col">
            <button
              v-if="origin(active)"
              type="button"
              class="porcelain-ref-pill"
              title="点击直接对齐小票原件金额（悬停联动小票脉冲）"
              @mouseenter="snapPreview = true"
              @mouseleave="snapPreview = false"
              @click="snapInline(origin(active)!.Amount)"
            >
              <span
                >小票原件 <b>{{ money(origin(active)!.Amount) }}</b></span
              >
            </button>
            <span
              v-if="inlineAmount.error"
              id="inline-error"
              role="alert"
              class="porcelain-delta-line warn"
              >{{ inlineAmount.error }}</span
            >
            <span
              v-else
              class="porcelain-delta-line"
              :class="inlineDiff === 0 ? 'ok' : 'warn'"
            >
              {{
                !origin(active)
                  ? "新增菜品 · 直接调整金额"
                  : inlineDiff === 0
                    ? "✓ 已与小票完全对齐"
                    : inlineDiff > 0
                      ? `高出 +${money(inlineDiff)} · 点上方对齐`
                      : `低于 −${money(Math.abs(inlineDiff))} · 点上方对齐`
              }}
            </span>
          </div>

          <div
            class="porcelain-hero-ctrl"
            @wheel="onInlineWheel"
            title="点击数字输入，或滚轮 ±¥0.50 微调"
          >
            <button
              type="button"
              class="porcelain-circle"
              aria-label="减 1 元"
              @click="stepInline(-100)"
            >
              <Minus :size="15" />
            </button>
            <div
              class="porcelain-amount-stage"
              :class="{ ticking: inlineTick }"
            >
              <span class="porcelain-yen">¥</span>
              <span class="porcelain-int">{{ inlineParts.intPart }}</span>
              <span class="porcelain-dec">.{{ inlineParts.decPart }}</span>
              <input
                ref="inlineInput"
                class="porcelain-hidden-input"
                :aria-invalid="!!inlineAmount.error"
                :aria-describedby="
                  inlineAmount.error ? 'inline-error' : undefined
                "
                type="text"
                inputmode="decimal"
                :value="inlineRaw"
                aria-label="行内修改金额"
                @input="onInlineInput"
                @keydown.enter.prevent="saveInline"
                @keydown.escape.prevent="inlineOpen = false"
              />
            </div>
            <button
              type="button"
              class="porcelain-circle"
              aria-label="加 1 元"
              @click="stepInline(100)"
            >
              <Plus :size="15" />
            </button>
          </div>

          <div class="row" style="gap: 6px">
            <button
              type="button"
              class="btn-ghost-clean"
              @click="
                inlineOpen = false;
                snapPreview = false;
              "
            >
              取消
            </button>
            <button
              type="button"
              class="btn-ink-pill"
              :disabled="!!inlineAmount.error"
              :title="inlineAmount.error || undefined"
              @click="saveInline"
            >
              完成
            </button>
          </div>
        </div>

        <!-- 状态 B：疑似误识 → 小票参考价 大字视觉对照（仅保留 1 个「手改」入口） -->
        <div v-else-if="changed(active)" class="p07-diff-row">
          <div class="p07-diff-compare">
            <div class="p07-diff-box">
              <span class="p07-diff-lbl">{{
                origin(active) && origin(active)?.Amount !== active.Amount
                  ? "疑似误识"
                  : "当前金额"
              }}</span>
              <span class="p07-diff-wrong">{{ money(active.Amount) }}</span>
            </div>
            <ArrowRight
              v-if="origin(active)"
              :size="16"
              style="color: #9e9688"
            />
            <div v-if="origin(active)" class="p07-diff-box">
              <span class="p07-diff-lbl">小票 / 点菜参考价</span>
              <span class="p07-diff-right"
                ><SculptMoney
                  :cents="
                    origin(active) ? origin(active)!.Amount : active.Amount
                  "
              /></span>
            </div>
          </div>

          <div class="row" style="gap: 8px">
            <button
              class="primary p07-beacon"
              v-if="origin(active) && origin(active)?.Amount !== active.Amount"
              @click="
                prior = clone(d.Lines);
                active.Amount = origin(active)!.Amount;
              "
            >
              <Check :size="15" />
              <span>{{
                sample &&
                active.Name === "精酿啤酒" &&
                origin(active)?.Amount === 7600
                  ? "按原票修正酒水为 ¥76"
                  : "确认按小票改为 " + money(origin(active)!.Amount)
              }}</span>
            </button>
            <button type="button" @click="openInline">手改</button>
          </div>
        </div>

        <!-- 状态 C：核对通过态 -->
        <div v-else class="p07-verified-strip">
          <div class="row" style="gap: 8px; color: #0b704e; font-weight: 700">
            <CheckCircle2 :size="17" />
            <span>金额已与小票原件完全对齐 · {{ money(active.Amount) }}</span>
          </div>
          <button
            v-if="active.Qty > 1 || active.Units"
            :aria-pressed="active.Units"
            @click="split(active)"
          >
            {{
              active.Units
                ? "改为均分"
                : active.Kind === "酒水"
                  ? "拆瓶分配"
                  : "按份分配"
            }}
          </button>
        </div>
      </section>

      <!-- 右下：2×3 对称已核对 Bento 网格（单击直接开瓷白 3×4 软键盘弹窗 + 第 6 格翠绿小计） -->
      <section class="p07-verified-panel">
        <div class="row">
          <h2 v-if="!otherLines.length">其他明细</h2>
          <h2 v-else-if="otherPending">
            其余 {{ otherLines.length }} 项 · {{ otherPending }} 项待核对
          </h2>
          <h2 v-else>其余 {{ otherLines.length }} 项已自动核对无误</h2>
          <button v-if="prior" :disabled="inlineOpen" @click="undo">
            <Undo2 />撤销
          </button>
          <button
            class="p09-utility-chip end"
            @click="show(d.Lines.length)"
            :disabled="inlineOpen || d.Lines.length >= 100"
          >
            ＋ 新增明细
          </button>
        </div>
        <p>悬停联动光学连线定位小票 · 单击任意卡片可校准金额</p>

        <div class="ticketlist">
          <button
            class="dish"
            v-for="item in otherLines"
            :key="item.k"
            :disabled="inlineOpen"
            :data-line-idx="item.k"
            :class="{ selected: hover === item.k }"
            @mouseenter="hover = item.k"
            @mouseleave="hover = -1"
            @click="show(item.k)"
          >
            <div>
              <strong
                >{{ item.l.Name
                }}{{ item.l.Qty > 1 ? " × " + item.l.Qty : "" }}</strong
              >
              <p class="p07-card-meta">
                <span
                  v-if="isLateAddon(item.l) && !changed(item.l)"
                  class="p07-late-pill"
                >
                  <Clock :size="11" />
                  <span>{{ item.l.At.slice(11) }} 加点</span>
                </span>
                <template v-else-if="!changed(item.l)">
                  <CheckCircle2 :size="13" style="color: #0b704e; flex: none" />
                  <span>已核对一致</span>
                </template>
                <span v-else style="color: #b45309; font-weight: 600">
                  {{ origin(item.l) ? "已调整 · 请核价" : "新增明细" }}
                </span>
              </p>
            </div>
            <div
              class="end"
              style="display: flex; align-items: center; gap: 8px"
            >
              <span class="p07-edit-hint">改价</span>
              <b><SculptMoney :cents="item.l.Amount" /></b>
            </div>
          </button>

          <!-- 第 6 格：翠绿已核对小计总结格 -->
          <div
            v-if="otherLines.length"
            class="p07-subtotal-tile"
            :class="{ pending: otherPending }"
          >
            <div>
              <strong style="font-size: 14px"
                >其余 {{ otherLines.length }} 项小计</strong
              >
              <p style="font-size: 12px; color: #0b704e; margin-top: 2px">
                {{
                  otherPending
                    ? otherPending + " 项待核对"
                    : "均与预点菜清单一致"
                }}
              </p>
            </div>
            <b style="font-size: 17px"
              ><SculptMoney :cents="otherSubtotal"
            /></b>
          </div>
        </div>
      </section>
    </div>
  </div>

  <!-- 底栏：静谧小票应收读数（零干扰常驻输入框，点铅笔图标按需改票面总额） -->
  <form @submit.prevent="review" class="dock">
    <div class="p07-total-readout">
      <span style="font-size: 12.5px; color: #6c665b; font-weight: 600"
        >小票应收</span
      >
      <strong style="font-size: 20px"><SculptMoney :cents="d.Total" /></strong>
      <button
        type="button"
        class="p07-total-edit-btn"
        title="手动校准票面总额"
        aria-label="校准票面总额"
        @click="openTotalModal"
      >
        <Pencil :size="13" />
      </button>
    </div>

    <strong
      :class="diff ? 'orange' : 'green'"
      :style="diff ? 'cursor:pointer' : undefined"
      :title="diff ? '点击定位待确认项' : undefined"
      @click="diff && nudgeAttention()"
      >识别总额 <SculptMoney :cents="total" /> ·
      {{
        diff
          ? (diff > 0 ? "多出 " : "少了 ") + money(Math.abs(diff))
          : d.Discount > d.Total
            ? "优惠超过票面"
            : changes.length
              ? "合计相符，请逐项确认"
              : "差额 ¥0.00"
      }}</strong
    >

    <button
      v-if="diff"
      type="button"
      class="end"
      style="background: #ebe6dc; color: #5c564c; border: 0"
      @click="nudgeAttention"
    >
      <Lock :size="14" /><span>{{
        d.Lines.length > matched ? "先确认上方高亮金额" : "核对票面总额"
      }}</span>
    </button>
    <button
      v-else-if="d.Discount > d.Total"
      type="button"
      class="end"
      @click="Object.assign(d, { Discount: 0, Minimum: 0, Coupon: '' })"
    >
      移除超额优惠
    </button>
    <button
      v-else
      class="primary end p07-beacon"
      :disabled="busy || inlineOpen || !total || d.Discount > d.Total"
    >
      <span>{{
        changes.length ? "核对差异（" + changes.length + "）" : "确认小票并分账"
      }}</span>
      <span class="p07-arrow-nudge"><ArrowRight :size="15" /></span>
    </button>
  </form>

  <!-- 弹窗集合 -->
  <Modal
    v-if="popup"
    :title="
      popup === 'review'
        ? '逐项核对差异'
        : popup === 'zoom'
          ? '小票原件高清预览'
          : popup === 'sample'
            ? '载入模拟识别结果？'
            : popup === 'total'
              ? '校准票面应收总额'
              : editIndex === d.Lines.length
                ? '新增一道明细'
                : '校准「' + (edit?.Name || '') + '」金额'
    "
    @close="close"
  >
    <template v-if="popup === 'review'">
      <p>
        合计均为
        {{
          money(total)
        }}，但分摊人可能不同。若明细有误，请返回修正；实际变价或增删请逐项确认。
      </p>
      <label class="review-item" v-for="(row, i) in changes" :key="i">
        <strong>{{ row.title }}</strong>
        <p>原记录　{{ row.before }}</p>
        <p>本次　　{{ row.after }}</p>
        <span class="row"
          ><input
            type="checkbox"
            v-model="checked"
            :value="i"
          />已对照实付小票，确认此项</span
        >
      </label>
      <div class="foot">
        <button @click="close">返回修正</button>
        <button
          class="primary"
          :disabled="busy || checked.length !== changes.length"
          @click="approve"
        >
          确认差异并分账
        </button>
      </div>
    </template>

    <template v-if="popup === 'zoom'">
      <div class="p07-zoom-bar">
        <span style="font-size: 12px; color: #6c665b"
          >真实热敏收银联原件 · 点击任意菜品行可直接校准金额</span
        >
        <button
          type="button"
          class="p09-micro-chip"
          @click="zoomLarge = !zoomLarge"
        >
          {{ zoomLarge ? "恢复标准 100%" : "高清放大 118%" }}
        </button>
      </div>
      <div class="p07-zoom-stage">
        <div class="p07-zoom-paper" :class="{ magnified: zoomLarge }">
          <div class="p07-zoom-crease" aria-hidden="true"></div>
          <div class="p07-zoom-kicker">＊＊＊ 结账单 · 顾客联 ＊＊＊</div>
          <div class="p07-zoom-store">{{ e.Shops[e.Winner].Name }}</div>
          <div class="p07-zoom-meta">
            <span>台号：{{ e.Booking || "A08 · 5人" }}</span>
            <span>收银：04</span>
            <span>单号：{{ e.Start.slice(0, 10).replace(/-/g, "") }}-0084</span>
            <span>{{ e.Start.slice(11) }}</span>
          </div>
          <div class="p07-zoom-rule" aria-hidden="true">
            - - - - - - - - - - - - - - - - - - - - - - - -
          </div>
          <div class="p07-zoom-head">
            <span>品名</span><span>数量</span><span>小计</span>
          </div>
          <button
            v-for="(l, k) in original"
            :key="l.Source"
            type="button"
            class="p07-zoom-row"
            :class="{
              bad: p.d.Lines.some(
                (row) => row.Source === l.Source && changed(row),
              ),
              lit: highlight(k),
            }"
            @click="fromReceipt(k)"
          >
            <span>{{ l.Name }}</span>
            <span class="p07-zoom-qty">×{{ l.Qty }}</span>
            <b class="p07-zoom-amt">{{ (l.Amount / 100).toFixed(2) }}</b>
          </button>
          <div class="p07-zoom-rule" aria-hidden="true">
            - - - - - - - - - - - - - - - - - - - - - - - -
          </div>
          <div class="p07-zoom-total">
            <span>应收合计 (RMB)</span>
            <strong>{{ money(sum(original.map((l) => l.Amount))) }}</strong>
          </div>
          <div class="p07-zoom-barcode" aria-hidden="true"></div>
          <div class="p07-zoom-foot">欢迎下次光临 · 请当面核对账单明细</div>
        </div>
      </div>
      <div class="foot" style="margin-top: 12px">
        <button type="button" class="black full" @click="close">
          返回核对
        </button>
      </div>
    </template>

    <template v-if="popup === 'sample'">
      <p>模拟小票将替换当前核票明细，原订单仍然保留。</p>
      <div class="foot">
        <button @click="close">取消</button>
        <button class="primary" @click="load">替换明细</button>
      </div>
    </template>

    <!-- 校准票面总额轻量瓷白弹窗（纯计算器式输入，零错误提示泄漏） -->
    <form v-if="popup === 'total'" @submit.prevent="saveTotalModal">
      <p>仅当真实小票应收合计与当前不一致时手动校准：</p>
      <div class="porcelain-modal-hero">
        <div class="porcelain-modal-readout">
          <button
            type="button"
            class="porcelain-circle"
            aria-label="减 1 元"
            @click="setTotal(totalDraft - 100)"
          >
            <Minus :size="16" />
          </button>
          <div class="porcelain-modal-price porcelain-price-trigger">
            <span class="porcelain-yen">¥</span>
            <span class="porcelain-int">{{ totalDisplay.intPart }}</span>
            <span v-if="totalDisplay.decPart" class="porcelain-dec">{{
              totalDisplay.decPart
            }}</span>
            <span class="porcelain-caret" aria-hidden="true"></span>
            <span v-if="totalDisplay.ghostDec" class="porcelain-ghost-dec">{{
              totalDisplay.ghostDec
            }}</span>
          </div>
          <button
            type="button"
            class="porcelain-circle"
            aria-label="加 1 元"
            @click="setTotal(totalDraft + 100)"
          >
            <Plus :size="16" />
          </button>
        </div>
        <div class="porcelain-modal-hint">
          <span v-if="totalError" class="field-error" role="alert">{{
            totalError
          }}</span>
          <span v-else>点按下方数字键或直接敲电脑数字键 · 退格逐位删除</span>
        </div>
      </div>
      <div class="porcelain-keypad" role="group" aria-label="数字键盘">
        <button
          v-for="k in [
            '7',
            '8',
            '9',
            '4',
            '5',
            '6',
            '1',
            '2',
            '3',
            '.',
            '0',
            'del',
          ]"
          :key="k"
          type="button"
          class="porcelain-key"
          :class="{ fn: k === '.' || k === 'del' }"
          :aria-label="k === 'del' ? '退格' : k"
          @click="pressTotalPad(k)"
        >
          <Delete v-if="k === 'del'" :size="17" />
          <template v-else>{{ k }}</template>
        </button>
      </div>
      <div class="foot">
        <button type="button" @click="pressTotalPad('clear')">清零</button>
        <button type="button" @click="close">取消</button>
        <button class="black" :disabled="totalDraft <= 0">应用票面总额</button>
      </div>
    </form>

    <!-- Apple Wallet 瓷白雕塑弹窗 + 真实计算器式 3×4 轻触键盘（光标精准落在实际输入位，无冗余框无红字泄漏） -->
    <form v-if="popup === 'edit' && edit" @submit.prevent="apply">
      <div
        class="porcelain-modal-hero"
        @wheel.prevent="
          stepModalAmount(($event as WheelEvent).deltaY < 0 ? 50 : -50)
        "
      >
        <div class="porcelain-modal-top">
          <button
            v-if="modalOrigin"
            type="button"
            class="porcelain-ref-pill"
            @click="snapModalOrigin"
          >
            <span
              >小票原件 <b>{{ money(modalOrigin.Amount) }}</b></span
            >
          </button>
          <span v-else style="font-size: 12px; color: #7d776c"
            >行金额（元 · 滚轮可调）</span
          >
          <span
            v-if="modalOrigin && !modalError"
            class="porcelain-delta-line"
            :class="modalDiff === 0 ? 'ok' : 'warn'"
          >
            {{
              modalDiff === 0
                ? "✓ 已与小票对齐"
                : modalDiff > 0
                  ? `高出 +${money(modalDiff)}`
                  : `低于 −${money(Math.abs(modalDiff))}`
            }}
          </span>
        </div>

        <div
          class="dial porcelain-modal-readout"
          style="margin: 0; padding: 6px 0 4px; background: transparent"
        >
          <button
            type="button"
            class="porcelain-circle"
            aria-label="减 1 元"
            @click="stepModalAmount(-100)"
          >
            <Minus :size="16" />
          </button>
          <div class="porcelain-modal-price porcelain-price-trigger">
            <span class="porcelain-yen">¥</span>
            <span class="porcelain-int">{{ modalDisplay.intPart }}</span>
            <span v-if="modalDisplay.decPart" class="porcelain-dec">{{
              modalDisplay.decPart
            }}</span>
            <span class="porcelain-caret" aria-hidden="true"></span>
            <span v-if="modalDisplay.ghostDec" class="porcelain-ghost-dec">{{
              modalDisplay.ghostDec
            }}</span>
          </div>
          <button
            type="button"
            class="porcelain-circle"
            aria-label="加 1 元"
            @click="stepModalAmount(100)"
          >
            <Plus :size="16" />
          </button>
        </div>
        <div class="porcelain-modal-hint">
          <span
            v-if="modalError"
            role="alert"
            style="color: #b45309; font-weight: 700"
            >{{ modalError }}</span
          >
          <span v-else>像计算器一样直接点按或敲数字键输入 · 退格逐位删除</span>
          <button
            type="button"
            class="p07-calc-clear-link"
            @click="pressPad('clear')"
          >
            归零
          </button>
        </div>
      </div>

      <div class="porcelain-keypad" role="group" aria-label="数字键盘">
        <button
          v-for="k in [
            '7',
            '8',
            '9',
            '4',
            '5',
            '6',
            '1',
            '2',
            '3',
            '.',
            '0',
            'del',
          ]"
          :key="k"
          type="button"
          class="porcelain-key"
          :class="{
            fn: k === '.' || k === 'del',
            'key-flash': flashKey === k,
          }"
          :aria-label="k === 'del' ? '退格' : k"
          @click="pressPad(k)"
        >
          <Delete v-if="k === 'del'" :size="17" />
          <template v-else>{{ k }}</template>
        </button>
      </div>

      <details class="p07-edit-details" :open="editIndex === d.Lines.length">
        <summary>编辑菜名、分类、份数与拆分方式</summary>
        <div class="cols" style="margin-top: 10px">
          <label
            >菜名<input required maxlength="40" v-model.trim="edit.Name"
          /></label>
          <label
            >分类<select v-model="edit.Kind">
              <option v-for="t in ['酒水', '饮料', '主食', '菜品', '其他']">
                {{ t }}
              </option>
            </select></label
          >
          <label
            >份数<input
              type="number"
              min="1"
              max="999"
              required
              v-model.number="edit.Qty"
          /></label>
          <label
            >加点时间<input
              type="datetime-local"
              :min="e.Start"
              required
              v-model="edit.At"
          /></label>
        </div>
        <button type="button" :aria-pressed="edit.Units" @click="split(edit)">
          {{
            edit.Units
              ? "改为均分"
              : edit.Kind === "酒水"
                ? "拆瓶分配"
                : "按份分配"
          }}
        </button>
        <label style="margin-top: 8px"
          >备注<input v-model="edit.Note" maxlength="150"
        /></label>
      </details>

      <div class="foot">
        <button
          type="button"
          v-if="editIndex < d.Lines.length"
          class="text"
          @click="remove"
        >
          删除
        </button>
        <button type="button" @click="close">取消</button>
        <button class="black" :disabled="!edit || edit.Amount <= 0">
          完成
        </button>
      </div>
    </form>
  </Modal>
</template>

<style scoped>
.pending-review {
  background: #fff0cf;
  color: #874718;
}
.review-item {
  display: block;
  background: #faf8f3;
  border-radius: 12px;
  padding: 13px 16px;
}
.review-item .row {
  margin-top: 10px;
  color: #784014;
}
</style>
