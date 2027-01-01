<!--
  ============================================================================
  【P09 专属界面 · 分摊优惠、餐位费、抹零与创意 1 彩蛋抽奖（零闪烁深度还原版）/ DO NOT OVERWRITE】
  ----------------------------------------------------------------------------
  负责人：P07–P09 设计者
  设计基准：v6 Apple Wallet 瓷白雕塑定稿原型
  受保护核心交互（请组员及 AI 编程助手修改前务必告知负责人）：
  1. 零闪烁 Stale-While-Revalidate 重算机制：切换开关或抽彩蛋时绝不卸载 BillWall，
     开奖定格瞬间原地乐观落印 + 60fps Canvas 彩色礼花爆裂 + 倾斜印章弹簧盖章
  2. 一屏清爽布局：将「高级费用设置」与「对比两种分法」优雅收敛进顶栏轻量瓷白弹窗入口，
     主画布保持三联卡 + 深黑总价 Hero + 5 卡凭证墙 + 单行个性化彩蛋条 + 底栏的完整视觉节奏
  3. 顶部三联卡快捷无感体验：优惠卡一键「选最划算」、餐位费独立快速开关滑块、抹零前置预演
  4. Apple Wallet 瓷白雕塑餐位费弹窗 + 4 套彩蛋玩法/5 趣味梗标签/4 色印泥配色
  ============================================================================
-->
<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, nextTick } from "vue";
import {
  Ticket,
  Utensils,
  Dices,
  Coins,
  Minus,
  Plus,
  SlidersHorizontal,
  ArrowLeftRight,
  ArrowRight,
  Sparkles,
  Check,
  X,
  ChevronRight,
  Delete,
  RotateCcw,
} from "lucide-vue-next";
import Modal from "./Modal.vue";
import Money from "./Money.vue";
import { useMoneyPad } from "./useMoneyPad";
import { useFeePreview } from "./useFeePreview";
import Face from "./Face.vue";
import BillWall from "./BillWall.vue";
import SculptMoney from "./SculptMoney.vue";
import {
  type FeeInputErrors,
  money,
  sum,
  type Party,
  type Draft,
} from "./shared";
import {
  fireConfettiOnElement,
  flyCoinsToTarget,
  formatTangibleSaving,
  resolveEggQuip,
  QUICK_EGG_TITLES,
  STAMP_SWATCHES,
  type StampTone,
} from "./p07-p09-kit";

const props = defineProps<{
  d: Draft;
  e: Party;
  busy: boolean;
  editing: boolean;
  syncError: string;
}>();
const emit = defineEmits<{
  back: [];
  save: [];
  publish: [reason: string, snapshot: Draft];
  sync: [];
}>();
const people = props.e.Members;
const reason = defineModel<string>("reason", { required: true });

type MoneyField = InstanceType<typeof Money>;
const minimumField = ref<MoneyField>();
const discountField = ref<MoneyField>();
const seatField = ref<MoneyField>();
const extraField = ref<MoneyField>();
const invalidFees = defineModel<FeeInputErrors>("invalidFees", {
  required: true,
});
const fields = [
  { key: "Minimum", label: "满减门槛", input: minimumField },
  { key: "Discount", label: "优惠", input: discountField },
  { key: "Fee", label: "附加费", input: extraField },
  { key: "SeatFee", label: "每人餐位费", input: seatField },
] as const;
type Field = (typeof fields)[number];
const corrections = computed(() =>
  fields.filter((f) => invalidFees.value[f.key] !== undefined),
);
const invalidCount = computed(() => corrections.value.length);
const reasonInput = ref<HTMLInputElement>();
const advancedForm = ref<HTMLFormElement>();
function restoreAmount(field: Field) {
  field.input.value?.reset();
  delete invalidFees.value[field.key];
}
function clearCouponErrors() {
  restoreAmount(fields[0]);
  restoreAmount(fields[1]);
}
async function openAdvanced() {
  popup.value = "advanced";
  await nextTick();
  const invalid =
    advancedForm.value?.querySelector<HTMLInputElement>("input:invalid");
  invalid?.focus();
  invalid?.scrollIntoView({ block: "nearest" });
}
function submitAdvanced() {
  if (
    invalidCount.value ||
    props.d.Discount > props.d.Total ||
    !advancedForm.value?.reportValidity()
  )
    return;
  popup.value = "";
  void preview();
}

const popup = ref("");
const {
  raw: seatRaw,
  display: seatCalcDisplay,
  cents: price,
  error: seatError,
  input: typeSeat,
  reset: adjust,
  press: pressSeatPad,
} = useMoneyPad(true);
const lastSeatFee = ref(props.d.SeatFee || 150);
const mode = ref(0);
const custom = ref("下顿奶茶你先点");
const customTone = ref<StampTone>("emerald");
const wallWrap = ref<HTMLElement>();
const couponTileEl = ref<HTMLElement>();
const saveHeroEl = ref<HTMLElement>();
const tileTearing = ref(false);
const tearGhostLabel = ref("");
const tearGhostAmt = ref("");
const saveHeroBounce = ref(false);
const peelHover = ref(false);

// 高刺激感 3 阶段悬念抽奖状态（灯光变暗 + 极速随机狂飙 → 窒息假动作减速 → 震撼爆发落印）
const spinning = ref(false);
const spinningIdx = ref(-1);
const spinTension = ref("");
const winnerIdx = ref(-1);
const stampJustLanded = ref(false);
const activeStampTone = ref<StampTone | undefined>(undefined);
const eggRollCount = ref(0);
let spinTimer: number | undefined;

// 餐位费纯计算器式输入状态
function openSeatModal() {
  adjust(props.d.SeatFee || lastSeatFee.value);
  popup.value = "seat";
}
function onSeatKeydown(ev: KeyboardEvent) {
  if (
    popup.value !== "seat" ||
    ev.ctrlKey ||
    ev.metaKey ||
    ev.altKey ||
    ev.isComposing
  )
    return;
  const target = ev.target as HTMLElement | null;
  if (target && target.closest("input,select,textarea")) return;
  if (
    /^\d$/.test(ev.key) ||
    ev.key === "." ||
    ev.key === "Backspace" ||
    ev.key === "Delete"
  ) {
    ev.preventDefault();
    pressSeatPad(
      ev.key === "Backspace" ? "del" : ev.key === "Delete" ? "clear" : ev.key,
    );
  }
}
onMounted(() => window.addEventListener("keydown", onSeatKeydown));

const styles = ["人设专属蛋", "好运锦鲤签", "社交整活蛋", "自定义彩蛋"];
const shortStyles = ["人设蛋", "锦鲤签", "整活蛋", "自定义"];
const hints = [
  "按每位朋友的饮酒、早退与局主身份生成专属称号与评语",
  "每次摇奖随机抽取不同的聚餐好运锦鲤称号",
  "附赠合照站 C 位、下次选店官等趣味聚会特权",
  "亲手设定本次聚餐的专属彩蛋称号与印泥配色",
];

const offers = computed(() => {
  const t = props.d.Total;
  return [
    {
      name: "满 350 打 8.8 折",
      hint: "会员立享 8.8 折优惠",
      min: 35000,
      save: Math.round(t * 0.12),
    },
    { name: "满 300 减 40", hint: "门店满减活动", min: 30000, save: 4000 },
    {
      name: "团购立减券",
      hint: "平台代金券，无门槛抵扣 30 元",
      min: 0,
      save: Math.min(3000, t),
    },
    { name: "不使用优惠", hint: "按照菜品原价直接结算", min: 0, save: 0 },
  ];
});

const best = computed(
  () =>
    offers.value
      .filter((x) => x.min <= props.d.Total)
      .sort((a, b) => b.save - a.save)[0],
);

const effectiveDiscount = computed(() =>
  props.d.Minimum <= props.d.Total ? props.d.Discount : 0,
);
function afterRounding(discount: number) {
  const before =
    props.d.Total + props.d.Fee + props.d.SeatFee * people.length - discount;
  return props.d.RoundTo ? before - (before % props.d.RoundTo) : before;
}
const isBestCoupon = computed(() => extraSavingCents.value === 0);
const extraSavingCents = computed(() =>
  best.value && best.value.save > effectiveDiscount.value
    ? afterRounding(effectiveDiscount.value) - afterRounding(best.value.save)
    : 0,
);
const tangibleSavingText = computed(() =>
  formatTangibleSaving(extraSavingCents.value, people.length),
);
const winnerQuip = computed(() => {
  if (!props.d.Lucky || !props.d.Stamp) return "";
  return resolveEggQuip(props.d.Stamp, (current.value?.Tail || 0) <= 0);
});
const dismissedOfferHint = ref(false);
const prevCouponSnapshot = ref<{
  Coupon?: string;
  Discount: number;
  Minimum: number;
} | null>(null);
const p09Toast = ref("");
let p09ToastTimer: number | undefined;

function showP09Toast(msg: string) {
  p09Toast.value = msg;
  if (p09ToastTimer) clearTimeout(p09ToastTimer);
  p09ToastTimer = window.setTimeout(() => {
    p09Toast.value = "";
  }, 3800);
}
function undoCouponSwitch() {
  if (!prevCouponSnapshot.value) return;
  Object.assign(props.d, prevCouponSnapshot.value);
  prevCouponSnapshot.value = null;
  p09Toast.value = "";
  clearCouponErrors();
}

// 抹零前置预演
const potentialRoundCents = computed(() => {
  const pre =
    props.d.Total -
    effectiveDiscount.value +
    props.d.Fee +
    props.d.SeatFee * people.length;
  return pre > 0 ? pre % 100 : 0;
});

function pick(x: typeof best.value, announce = false) {
  const prevSave = effectiveDiscount.value;
  const prevName = props.d.Coupon || "本单优惠";
  const gained = afterRounding(prevSave) - afterRounding(x.save);
  prevCouponSnapshot.value =
    announce && gained > 0
      ? {
          Coupon: props.d.Coupon,
          Discount: props.d.Discount,
          Minimum: props.d.Minimum,
        }
      : null;
  p09Toast.value = "";
  if (announce && gained > 0) {
    // 票券抽奖式「整张撕开」动效：保留旧券面作覆盖层斜向撕离飞走，露出底层的深翠绿尊享最优券！
    tearGhostLabel.value = prevName;
    tearGhostAmt.value = prevSave > 0 ? "−" + money(prevSave) : "¥0.00";
    tileTearing.value = true;
    peelHover.value = false;
    window.setTimeout(() => {
      tileTearing.value = false;
    }, 560);
    flyCoinsToTarget(couponTileEl.value || null, saveHeroEl.value || null, 4);
    window.setTimeout(() => {
      saveHeroBounce.value = true;
      window.setTimeout(() => (saveHeroBounce.value = false), 440);
    }, 450);
  }
  Object.assign(props.d, { Discount: x.save, Minimum: x.min, Coupon: x.name });
  popup.value = "";
  dismissedOfferHint.value = false;
  clearCouponErrors();
  if (announce && gained > 0) {
    const fun = formatTangibleSaving(gained, people.length);
    showP09Toast(
      `撕开隐藏尊享券「${x.name}」，整桌多省 ${money(gained)}（${fun}）`,
    );
  }
}

function selectEggTheme(i: number) {
  mode.value = i;
  if (i === 3) {
    popup.value = "egg";
  } else if (props.d.Lucky && !spinning.value) {
    draw(false);
  }
}

function toggleSeatFee() {
  if (props.d.SeatFee > 0) {
    lastSeatFee.value = props.d.SeatFee;
    applySeat(0);
  } else {
    applySeat(lastSeatFee.value || 150);
  }
}

const {
  current,
  other,
  error,
  comparisonError,
  stale,
  working,
  verified,
  preview,
} = useFeePreview(
  props,
  () => invalidCount.value > 0 || !!props.syncError,
  () => {
    if (["publish", "better-offer-guard", "compare"].includes(popup.value))
      popup.value = "";
  },
);
const ready = computed(
  () => !!verified.value && !props.busy && !spinning.value,
);
const amountStatus = computed(() => {
  if (props.syncError) return "请先同步";
  if (invalidCount.value || props.d.Discount > props.d.Total)
    return "金额待修正";
  if (error.value) return "试算失败";
  if (working.value) return "重新试算中";
  return spinning.value ? "开奖中" : "";
});
// The stamp can land immediately. Personal amounts always come from the
// server, even when several rounding adjustments must move together.
const visibleBill = computed(
  () =>
    current.value && {
      ...current.value,
      Lucky: props.d.Lucky,
      Stamp: props.d.Stamp,
    },
);
onUnmounted(() => {
  window.removeEventListener("keydown", onSeatKeydown);
  if (spinTimer) clearTimeout(spinTimer);
  if (p09ToastTimer) clearTimeout(p09ToastTimer);
});

function automatic() {
  props.d.Lucky = 0;
  props.d.Stamp = "";
  winnerIdx.value = -1;
  activeStampTone.value = undefined;
  popup.value = "";
}

function buildEggMeta(idx: number, host: boolean) {
  const m = people[idx];
  const isSaving = (current.value?.Tail || 0) <= 0;
  const roll = eggRollCount.value;
  if (host) return { label: "局主兜底", tone: "amber" as StampTone };
  if (mode.value === 3) {
    return {
      label: custom.value.trim() || "聚餐专属彩蛋",
      tone: customTone.value,
    };
  }
  if (mode.value === 2) {
    const pool = isSaving
      ? ["合照站 C 位", "奶茶首点权", "免排队锦鲤"]
      : ["下顿选店官", "气氛组 MVP", "群里夸夸卡"];
    return {
      label: pool[roll % pool.length],
      tone: (isSaving ? "purple" : "coral") as StampTone,
    };
  }
  if (mode.value === 1) {
    const pool = isSaving
      ? ["今日天选欧皇", "财运爆棚免零", "全场最强锦鲤"]
      : ["豪爽请客王", "下顿点菜官", "聚会大善人"];
    return {
      label: pool[roll % pool.length],
      tone: (isSaving ? "emerald" : "amber") as StampTone,
    };
  }
  const personaTitle =
    idx === 0
      ? isSaving
        ? "精算局主"
        : "大气局主"
      : m.Leave
        ? isSaving
          ? "早鸟欧皇"
          : "闪现侠客"
        : m.Drink
          ? isSaving
            ? "酒局锦鲤"
            : "微醺买单侠"
          : isSaving
            ? "干饭欧皇"
            : "暖心兜底侠";
  return {
    label: personaTitle,
    tone: (isSaving ? "emerald" : "amber") as StampTone,
  };
}

/**
 * 创意 1 抽奖：霓虹聚光跑马灯 + 零闪烁原地落印 + 60fps Canvas 彩色礼花爆裂
 */
function draw(host = false) {
  if (!ready.value) return;
  const list = people
    .map((_, j) => j)
    .filter((j) => j + 1 !== props.d.Lucky || people.length === 1);
  const targetIdx = host ? 0 : list[Math.floor(Math.random() * list.length)];
  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  popup.value = "";

  const finalize = () => {
    eggRollCount.value += 1;
    const meta = buildEggMeta(targetIdx, host);

    props.d.Lucky = targetIdx + 1;
    props.d.Stamp = meta.label;
    activeStampTone.value = meta.tone;
    spinning.value = false;
    spinningIdx.value = -1;
    spinTension.value = "";
    winnerIdx.value = targetIdx;
    stampJustLanded.value = true;

    nextTick(() => {
      const cardEl =
        wallWrap.value?.querySelector(
          `.cards article[data-member-idx="${targetIdx}"]`,
        ) || null;
      const kind = (current.value?.Tail || 0) <= 0 ? "saving" : "cost";
      fireConfettiOnElement(cardEl, kind);
      // 第二波延迟礼花，拉满中奖瞬间庆典感
      window.setTimeout(() => fireConfettiOnElement(cardEl, kind), 220);
    });
    window.setTimeout(() => {
      stampJustLanded.value = false;
    }, 900);
  };

  if (host || reduced || people.length <= 1) {
    finalize();
    return;
  }

  // 三阶段高刺激感悬念抽奖：极速乱序追光 → 窒息减速 + 假动作悬停 → 终极锁定爆发！
  spinning.value = true;
  winnerIdx.value = -1;
  stampJustLanded.value = false;
  const n = people.length;
  const nearMiss = (targetIdx + n - 1) % n;
  const preMiss = (targetIdx + n - 2) % n;

  // 构建带有节奏感与假动作的序列
  const seqIdx: number[] = [];
  let cursor = Math.floor(Math.random() * n);
  for (let i = 0; i < 15; i++) {
    // 随机跨跳避免呆板顺时针
    const jump = 1 + ((i * 2 + Math.floor(Math.random() * (n - 1))) % (n - 1));
    cursor = (cursor + jump) % n;
    seqIdx.push(cursor);
  }
  // 决胜最后 4 拍：逼近 → 停顿假动作 → 最终落定中奖者！
  seqIdx.push(preMiss, nearMiss, targetIdx);

  const delays = [
    46, 48, 50, 52, 56, 60, 66, 74, 84, 96, 112, 132, 160, 200, 255, 340, 460,
    180,
  ];
  let step = 0;

  const hop = () => {
    const idx = seqIdx[step];
    spinningIdx.value = idx;
    if (step < 10) {
      spinTension.value = `极速追光中：${people[idx]?.Name}`;
    } else if (step < seqIdx.length - 2) {
      spinTension.value = `减速逼近：${people[idx]?.Name} …`;
    } else if (step === seqIdx.length - 2) {
      spinTension.value = `差点是 ${people[idx]?.Name} ！终极定格…`;
    } else {
      finalize();
      return;
    }
    const wait = delays[step] || 180;
    step++;
    spinTimer = window.setTimeout(hop, wait);
  };
  hop();
}

function applySeat(n: number) {
  if (n > 0) lastSeatFee.value = n;
  props.d.SeatFee = n;
  popup.value = "";
  restoreAmount(fields[3]);
}

const net = computed(() =>
  current.value ? props.d.Total - sum(current.value.Due) : 0,
);
const hasAdvancedOverrides = computed(
  () => props.d.Fee > 0 || props.d.ExtraTo > 0 || Boolean(props.d.Note),
);

function resetDemoP09() {
  if (!props.e.Example || props.busy) return;
  if (spinTimer) clearTimeout(spinTimer);
  spinning.value = false;
  spinningIdx.value = -1;
  spinTension.value = "";
  lastSeatFee.value = 150;
  invalidFees.value = {};
  Object.assign(props.d, {
    Coupon: "满 300 减 40",
    Note: "",
    Minimum: 30000,
    Discount: 4000,
    SeatFee: 0,
    Fee: 0,
    RoundTo: 0,
    Equal: false,
    ExtraTo: 0,
    Lucky: 0,
    Stamp: "",
  });
  dismissedOfferHint.value = false;
  prevCouponSnapshot.value = null;
  winnerIdx.value = -1;
  activeStampTone.value = undefined;
  tileTearing.value = false;
  popup.value = "";
  showP09Toast("已恢复五人示例的默认费用与彩蛋");
}
function validateForPublish() {
  if (!ready.value) return false;
  if (props.editing && !reason.value.trim()) {
    reasonInput.value?.focus();
    reasonInput.value?.reportValidity();
    return false;
  }
  return true;
}
function confirm() {
  if (!validateForPublish()) return;
  popup.value = extraSavingCents.value > 0 ? "better-offer-guard" : "publish";
}
function acceptCurrent() {
  if (validateForPublish()) popup.value = "publish";
}
async function applyBestAndContinue(openPublishAfter: boolean) {
  if (!best.value || !validateForPublish()) return;
  pick(best.value, true);
  if (openPublishAfter && (await preview())) acceptCurrent();
}
function publish() {
  const snapshot = verified.value;
  if (popup.value !== "publish" || !snapshot || !validateForPublish()) return;
  popup.value = "";
  emit("publish", reason.value, snapshot);
}
</script>

<template>
  <div class="fees-page">
    <!-- 顶部深色浮层撤销 Toast（切换最优优惠时反馈） -->
    <div v-if="p09Toast" class="p08-floating-toast" role="status">
      <span>{{ p09Toast }}</span>
      <button
        v-if="prevCouponSnapshot"
        type="button"
        class="p08-toast-undo"
        @click="undoCouponSwitch"
      >
        撤销
      </button>
    </div>

    <div class="title">
      <div>
        <div class="row" style="gap: 8px">
          <h1>分摊优惠与费用</h1>
          <span v-if="e.Example" class="p09-demo-badge">
            <Sparkles :size="11" />五人演示专场
          </span>
        </div>
        <p>
          {{ e.Title }} · {{ people.length }} 人　{{ d.Coupon || "自定义优惠" }}
          {{ d.SeatFee ? " · 餐位费 " + money(d.SeatFee) + "/人" : ""
          }}{{ d.RoundTo ? " · 抹零" : "" }}
        </p>
      </div>
      <div class="row" style="gap: 8px; flex-wrap: wrap">
        <button
          v-if="e.Example"
          type="button"
          class="p09-utility-chip"
          title="一键恢复未撕券、未开奖的初始演示态，方便上台重复展示全部亮点"
          @click="resetDemoP09"
        >
          <RotateCcw :size="13" /><span>重置演示态</span>
        </button>
        <div
          class="segments split-mode"
          role="radiogroup"
          aria-label="分摊优惠方式"
        >
          <label :class="{ on: !d.Equal }">
            <input
              type="radio"
              name="split"
              v-model="d.Equal"
              :value="false"
            />按消费比例分（推荐）
          </label>
          <label :class="{ on: d.Equal }">
            <input
              type="radio"
              name="split"
              v-model="d.Equal"
              :value="true"
            />全员平分优惠
          </label>
        </div>
        <button
          type="button"
          class="p09-utility-chip"
          title="对比按消费比例与全员平分的每人金额差异"
          :disabled="!ready"
          @click="popup = 'compare'"
        >
          <ArrowLeftRight :size="13" /><span>对比两种分法</span>
        </button>
        <button
          type="button"
          class="p09-utility-chip"
          title="自定义满减、附加费、尾差顺位与收款说明"
          @click="openAdvanced"
        >
          <SlidersHorizontal :size="13" />
          <span
            >高级费用{{
              invalidCount
                ? " · " + invalidCount + " 处待修正"
                : hasAdvancedOverrides
                  ? " · 已设"
                  : ""
            }}</span
          >
        </button>
      </div>
    </div>

    <div class="fee-head">
      <section class="coupons">
        <!-- 优惠卡：双层实体票券抽奖式「整张撕开」质感区分 + 清晰可点「更换优惠」胶囊 -->
        <div
          ref="couponTileEl"
          class="p09-coupon-stack"
          :class="{
            'has-peel': !isBestCoupon && best && extraSavingCents > 0,
            'peel-open': peelHover,
            'is-optimal': isBestCoupon && effectiveDiscount > 0,
          }"
        >
          <!-- 底层面板：深翠绿丝绸金属质感「尊享最优券」（撕开前隐约露出右上角，撕开后完整呈现） -->
          <div
            class="p09-coupon-under"
            :inert="!isBestCoupon && !tileTearing"
            :aria-hidden="!isBestCoupon && !tileTearing"
            :class="{
              'is-revealed': isBestCoupon && effectiveDiscount > 0,
              'is-plain-zero': effectiveDiscount === 0 && isBestCoupon,
            }"
            @click="popup = 'coupon'"
          >
            <div class="p09-under-top">
              <span class="p09-under-title">
                <Sparkles :size="13" />
                <span>{{
                  isBestCoupon ? d.Coupon || "本单优惠" : best?.name || d.Coupon
                }}</span>
              </span>
              <span
                v-if="isBestCoupon && effectiveDiscount > 0"
                class="p09-under-ok"
              >
                <Check :size="11" />尊享最优
              </span>
            </div>
            <div class="p09-under-bottom">
              <strong>{{
                (isBestCoupon ? effectiveDiscount : best?.save || 0) > 0
                  ? "−" +
                    money(isBestCoupon ? effectiveDiscount : best?.save || 0)
                  : "¥0.00"
              }}</strong>
              <button
                type="button"
                class="p09-switch-pill on-emerald"
                @click.stop="popup = 'coupon'"
              >
                <span>更换优惠</span>
                <ChevronRight :size="12" />
              </button>
            </div>
          </div>

          <!-- 顶层覆盖面板：暖白哑光纸质当前券面（右上角物理裁切折耳，点击整张斜向撕离飞走！） -->
          <div
            v-if="
              (!isBestCoupon && best && extraSavingCents > 0) || tileTearing
            "
            class="p09-coupon-sheet"
            :inert="tileTearing"
            :aria-hidden="tileTearing"
            :class="{ 'is-tearing': tileTearing, 'peel-hover': peelHover }"
            @click="popup = 'coupon'"
          >
            <div class="p09-sheet-top">
              <span class="p09-sheet-title">
                <Ticket :size="14" />
                <span>{{
                  tileTearing ? tearGhostLabel : d.Coupon || "本单优惠"
                }}</span>
              </span>
            </div>
            <div class="p09-sheet-bottom">
              <strong>{{
                tileTearing
                  ? tearGhostAmt
                  : effectiveDiscount > 0
                    ? "−" + money(effectiveDiscount)
                    : "¥0.00"
              }}</strong>
              <button
                type="button"
                class="p09-switch-pill"
                @click.stop="popup = 'coupon'"
              >
                <span>更换优惠</span>
                <ChevronRight :size="12" />
              </button>
            </div>
          </div>

          <!-- 右上角实体纸质折耳热区（悬停掀起更大角度露出底层绿卡，点击整张撕开！） -->
          <button
            v-if="!isBestCoupon && best && extraSavingCents > 0 && !tileTearing"
            type="button"
            class="p09-tear-ear"
            :aria-label="`撕开切换最优优惠 ${best.name}，多省 ${money(extraSavingCents)}`"
            @mouseenter="peelHover = true"
            @mouseleave="peelHover = false"
            @focus="peelHover = true"
            @blur="peelHover = false"
            @click.stop="pick(best, true)"
          >
            <span class="p09-tear-peek"
              >+¥{{ (extraSavingCents / 100).toFixed(2) }}</span
            >
            <span class="p09-tear-flap" aria-hidden="true"></span>
            <span class="p09-tear-tooltip" role="tooltip">
              <Sparkles :size="12" style="color: #6ee7b7; flex: none" />
              <span>
                点此整张撕开 → 换「{{ best.name }}」多省
                <b class="p09-tip-amt">{{ money(extraSavingCents) }}</b>
                <span v-if="tangibleSavingText" class="p09-tip-fun"
                  >（{{ tangibleSavingText }}）</span
                >
              </span>
            </span>
          </button>
        </div>

        <!-- 餐位费卡（虚线未启态 + 精致 iOS 独立开关 + 始终可见参考单价） -->
        <div class="p09-seat-tile" :class="{ 'is-on': d.SeatFee > 0 }">
          <button
            type="button"
            class="p09-mini-switch"
            :class="{ on: d.SeatFee > 0 }"
            :aria-label="d.SeatFee > 0 ? '关闭餐位费' : '开启餐位费'"
            @click.stop="toggleSeatFee"
          >
            <span class="p09-mini-switch-knob"></span>
          </button>
          <button
            type="button"
            class="p09-tile-main"
            :class="{ blue: d.SeatFee > 0, 'tile-dashed': !d.SeatFee }"
            @click="openSeatModal"
          >
            <span
              ><Utensils /> 餐位费 ·
              {{ money(d.SeatFee || lastSeatFee || 150) }}/人</span
            >
            <strong>{{
              d.SeatFee > 0 ? "+" + money(d.SeatFee * people.length) : "¥0.00"
            }}</strong>
            <b>调单价</b>
          </button>
        </div>

        <!-- 抹零卡（虚线未启态 + 统一 iOS 开关 + 智能预演） -->
        <button
          role="switch"
          class="p09-tile-main p09-round-tile"
          :aria-checked="!!d.RoundTo"
          :class="{ active: d.RoundTo, 'tile-dashed': !d.RoundTo }"
          @click="d.RoundTo = d.RoundTo ? 0 : 100"
        >
          <span><Coins /> 结账抹零</span>
          <strong>{{
            d.RoundTo && current?.Rounding
              ? "−" + money(current.Rounding)
              : "¥0.00"
          }}</strong>
          <b>{{
            d.RoundTo
              ? current?.Rounding
                ? "已抹零"
                : "已是整元"
              : potentialRoundCents > 0
                ? "可抹 " + money(potentialRoundCents)
                : "已是整元"
          }}</b>
        </button>
      </section>

      <section class="dark">
        <div>
          <span
            >菜品原价 {{ money(d.Total) }}　·　{{ people.length }} 人{{
              amountStatus ? "试算参考" : "最终实付"
            }}</span
          >
          <h1>
            <SculptMoney v-if="current" :cents="sum(current.Due)" />
            <template v-else>—</template>
          </h1>
        </div>
        <div
          v-if="current"
          ref="saveHeroEl"
          class="p09-hero-save"
          :class="{ 'coin-bounce': saveHeroBounce }"
        >
          整桌共省
          <h2>{{ money(current.Saving + current.Rounding) }}</h2>
          <span v-if="d.Fee || d.SeatFee"
            >较菜价{{ net >= 0 ? "少付" : "多付" }}
            {{ money(Math.abs(net)) }}</span
          >
        </div>
      </section>
    </div>

    <!-- 第二层注意引导：创意 D 生活化省钱换算横幅（与折角联动，点击同样触发撕角+金币飞入） -->
    <div
      v-if="
        !isBestCoupon && best && extraSavingCents > 0 && !dismissedOfferHint
      "
      class="p09-savings-ribbon"
      role="status"
    >
      <div class="p09-savings-left">
        <button
          type="button"
          class="p09-offer-details"
          @click="popup = 'coupon'"
        >
          {{ best.name }}<ChevronRight :size="13" />
        </button>
        <span class="p09-savings-dot" aria-hidden="true"></span>
        <Sparkles :size="15" style="color: #0b704e; flex: none" />
        <span>
          撕开上方优惠卡右上折角，或一键换「<b>{{ best.name }}</b
          >」再省
          <strong style="color: #0b704e">{{ money(extraSavingCents) }}</strong>
          <span v-if="tangibleSavingText" class="p09-tangible-chip">{{
            tangibleSavingText
          }}</span>
        </span>
      </div>
      <div class="p09-savings-actions">
        <button type="button" class="p09-savings-cta" @click="pick(best, true)">
          撕开立省 {{ money(extraSavingCents) }}
        </button>
        <button
          type="button"
          class="p09-savings-dismiss"
          aria-label="暂时收起优惠提醒"
          title="收起后，确认生成账单前仍会温柔提醒"
          @click="dismissedOfferHint = true"
        >
          <X :size="14" />
        </button>
      </div>
    </div>

    <label v-if="editing" style="margin: 8px 0 0; display: block"
      >改账原因<input
        ref="reasonInput"
        v-model.trim="reason"
        maxlength="200"
        required
    /></label>

    <div
      v-if="invalidCount"
      role="alert"
      class="field-error row p09-validation"
    >
      {{ invalidCount }} 处金额尚未修正。当前试算仅供参考。
      <button type="button" @click="openAdvanced">定位错误</button>
      <button
        type="button"
        v-for="field in corrections"
        :key="field.key"
        @click="restoreAmount(field)"
      >
        恢复{{ field.label }}为 {{ money(d[field.key]) }}
      </button>
    </div>
    <div role="alert" class="field-error row" v-if="error">
      {{ error }}
      <button v-if="d.Discount > d.Total" @click="openAdvanced">
        修正优惠
      </button>
      <button v-else-if="stale" @click="$emit('sync')">重新同步</button>
      <button v-else @click="preview">重新试算</button>
    </div>

    <!-- 中部：零闪烁 5 卡凭证墙 + 单行个性化分厘彩蛋条 -->
    <section
      v-if="current && visibleBill"
      ref="wallWrap"
      class="full-wall"
      :aria-busy="working"
    >
      <BillWall
        :bill="visibleBill"
        :members="people"
        :prior="e.Bills?.at(-1)"
        :spinning="spinning"
        :spinning-idx="spinningIdx"
        :winner-idx="winnerIdx"
        :stamp-tone="activeStampTone"
        :stamp-just-landed="stampJustLanded"
      />

      <!-- 升级版交互彩蛋控制台：内置 4 种玩法快切 + 跑马灯实况 + 中奖趣味评语 -->
      <div
        class="luck p09-egg-console"
        :class="{
          'saving-mode': (current.Tail || 0) <= 0,
          'is-spinning': spinning,
          'has-winner': !spinning && !!d.Lucky,
        }"
      >
        <div class="p09-egg-left">
          <span class="p09-egg-badge" aria-hidden="true">
            <Dices v-if="spinning" :size="15" class="p09-dice-spin" />
            <Sparkles v-else :size="15" />
          </span>
          <div class="p09-egg-copy">
            <div class="row" style="gap: 8px">
              <strong>{{
                current.Tail
                  ? "分厘幸运彩蛋（" +
                    (current.Tail > 0 ? "+" : "") +
                    money(current.Tail) +
                    "）"
                  : "优惠无尾差 · 聚餐趣味彩蛋"
              }}</strong>
              <span
                v-if="spinning && spinningIdx >= 0"
                class="p09-egg-live-pill"
              >
                {{ spinTension || `极速追光：${people[spinningIdx]?.Name}` }} ⚡
              </span>
              <span v-else-if="d.Lucky" class="p09-egg-win-pill">
                {{ people[d.Lucky - 1]?.Name }} · 「{{ d.Stamp }}」
              </span>
            </div>
            <p class="p09-egg-sub">
              {{
                spinning
                  ? "顶部色带与个人凭证卡同步追光中，即将落印盖章…"
                  : d.Lucky
                    ? winnerQuip
                    : "选一种风格，再摇彩蛋，为一位朋友盖上专属印章。"
              }}
            </p>
          </div>
        </div>

        <div class="p09-egg-right">
          <div class="p09-egg-themes" role="group" aria-label="彩蛋风格快切">
            <button
              v-for="(lbl, idx) in shortStyles"
              :key="lbl"
              type="button"
              class="p09-egg-theme-chip"
              :class="{ active: mode === idx }"
              :disabled="!ready"
              @click="selectEggTheme(idx)"
            >
              {{ lbl }}
            </button>
          </div>
          <button
            class="p09-spin-btn"
            :class="{ spinning }"
            type="button"
            :disabled="!ready"
            @click="draw(false)"
          >
            <Dices :size="14" />
            <span>{{
              spinning ? "锁定幸运儿..." : d.Lucky ? "再摇一次" : "摇彩蛋开奖"
            }}</span>
          </button>
          <button
            type="button"
            class="p09-egg-more"
            :disabled="!ready"
            @click="popup = 'egg'"
          >
            尾差与彩蛋
          </button>
        </div>
      </div>
    </section>
    <section v-else-if="working">正在核对分摊金额…</section>

    <button v-if="error && d.Lucky" @click="automatic">恢复自动补齐</button>

    <section class="dock">
      <strong
        >实付合计　<SculptMoney
          v-if="current"
          no-roll
          :cents="sum(current.Due)"
        /><template v-else>—</template></strong
      >
      <small v-if="amountStatus" class="warn" role="status"
        >{{ amountStatus }}{{ current ? " · 仅供参考" : "" }}</small
      >
      <small v-else-if="current"
        >{{ people.length }} 张凭证合计精确等于
        {{ money(sum(current.Due)) }}</small
      >
      <button class="end" @click="$emit('back')">返回调整分账</button>
      <button
        v-if="!editing"
        class="btn-ghost-clean"
        :disabled="busy || !!invalidCount || d.Discount > d.Total || spinning"
        @click="$emit('save')"
      >
        保存草稿
      </button>
      <button class="primary" :disabled="!ready" @click="confirm">
        <span>确认并生成结算账单</span>
        <span class="p07-arrow-nudge"><ArrowRight :size="15" /></span>
      </button>
    </section>
  </div>

  <!-- 弹窗 1：选择本单优惠 -->
  <Modal v-if="popup === 'coupon'" title="选择本单优惠" @close="popup = ''">
    <div class="callout green">
      智能比价 · {{ best.name }} 可省 {{ money(best.save) }}
      <button class="black end" @click="pick(best)">一键选最优</button>
    </div>
    <button
      v-for="x in offers"
      :key="x.name"
      class="dish"
      :class="{ selected: d.Coupon === x.name }"
      :disabled="d.Total < x.min"
      @click="pick(x)"
    >
      <div>
        <strong>{{ x.name }}</strong>
        <small v-if="x.name === best.name">最划算</small>
        <p>
          {{
            d.Total < x.min
              ? "还差 " + money(x.min - d.Total) + " 可用"
              : x.hint
          }}
        </p>
      </div>
      <b class="orange end">−{{ money(x.save) }}</b>
    </button>
  </Modal>

  <!-- 弹窗 2：Apple Wallet 瓷白雕塑风 · 设置餐位费单价 -->
  <Modal v-if="popup === 'seat'" title="设置餐位费单价" @close="popup = ''">
    <p>茶位 / 餐具 / 调料费 · 轻点常用单价，或直接微调每人金额。</p>
    <form @submit.prevent="!seatError && applySeat(price)">
      <div class="p09-seat-presets presets">
        <button
          type="button"
          v-for="n in [0, 100, 150, 200, 300, 500]"
          :key="n"
          :aria-pressed="!seatError && price === n"
          :class="{ sel: !seatError && price === n }"
          @click="adjust(n)"
        >
          {{ n ? "¥" + n / 100 + "/人" : "免收" }}
        </button>
      </div>

      <div
        class="porcelain-modal-hero"
        @wheel.prevent="
          !seatError &&
          adjust(price + (($event as WheelEvent).deltaY < 0 ? 10 : -10))
        "
      >
        <div style="font-size: 12px; color: #7d776c; font-weight: 600">
          每人单价（点金额输入，滚轮微调）
        </div>
        <div
          class="dial porcelain-modal-readout"
          style="margin: 0; padding: 4px 0; background: transparent"
        >
          <button
            type="button"
            class="porcelain-circle"
            aria-label="减 0.5 元"
            :disabled="price <= 0"
            @click="adjust(price - 50)"
          >
            <Minus :size="16" />
          </button>
          <div
            class="porcelain-modal-price porcelain-price-trigger"
            :class="{ 'seat-invalid': seatError }"
          >
            <span class="porcelain-yen">¥</span>
            <span class="porcelain-int">{{ seatCalcDisplay.intPart }}</span>
            <span v-if="seatCalcDisplay.decPart" class="porcelain-dec">{{
              seatCalcDisplay.decPart
            }}</span>
            <span class="porcelain-caret" aria-hidden="true"></span>
            <span v-if="seatCalcDisplay.ghostDec" class="porcelain-ghost-dec">{{
              seatCalcDisplay.ghostDec
            }}</span>
            <input
              class="porcelain-hidden-input"
              aria-label="每人餐位费"
              inputmode="decimal"
              :value="seatRaw"
              :aria-invalid="!!seatError"
              :aria-describedby="seatError ? 'seat-error' : undefined"
              @focus="($event.target as HTMLInputElement).select()"
              @input="typeSeat(($event.target as HTMLInputElement).value)"
            />
          </div>
          <button
            type="button"
            class="porcelain-circle"
            aria-label="加 0.5 元"
            @click="adjust(price + 50)"
          >
            <Plus :size="16" />
          </button>
        </div>

        <div class="row" style="gap: 8px; justify-content: center">
          <span style="font-size: 11.5px; color: #7d776c"
            >直接敲键盘数字录入，或快选尾数：</span
          >
          <button
            type="button"
            class="p09-micro-chip"
            @click="adjust(Math.floor(price / 100) * 100)"
          >
            .00
          </button>
          <button
            type="button"
            class="p09-micro-chip"
            @click="adjust(Math.floor(price / 100) * 100 + 50)"
          >
            .50
          </button>
          <button
            type="button"
            class="p09-micro-chip"
            @click="pressSeatPad('del')"
            aria-label="退格"
          >
            <Delete :size="12" />
          </button>
        </div>
      </div>

      <div class="porcelain-seat-summary">
        <div>
          <strong style="font-size: 14px"
            >{{ people.length }} 人合计餐位费</strong
          >
          <p id="seat-error" v-if="seatError" role="alert" class="field-error">
            {{ seatError }}
          </p>
          <p v-else style="font-size: 12px; color: #7d776c; margin: 2px 0 0">
            {{
              price === 0
                ? "将不收取餐位费"
                : `按人头平摊（${money(price)} × ${people.length} 人）· 不参与满减`
            }}
          </p>
        </div>
        <h2 style="font-size: 24px; color: #1d4ed8; margin: 0">
          <SculptMoney
            v-if="!seatError"
            no-roll
            :cents="price * people.length"
          />
        </h2>
      </div>

      <div class="foot">
        <button type="button" @click="applySeat(0)">关闭餐位费</button>
        <button class="black" :disabled="!!seatError">
          应用餐位费 {{ seatError ? "" : money(price * people.length) }}
        </button>
      </div>
    </form>
  </Modal>

  <!-- 弹窗 3：个性化分厘彩蛋工坊 -->
  <Modal v-if="popup === 'egg'" title="个性化分厘彩蛋工坊" @close="popup = ''">
    <p>
      选择分厘尾差的处理方式与彩蛋风格；点击开奖将原地触发霓虹聚光跑马灯与礼花盖章动效。
    </p>
    <div class="row">
      <button @click="automatic">自动补齐</button>
      <button @click="draw(true)">局主兜底</button>
      <small v-if="d.Lucky"
        >当前 · {{ people[d.Lucky - 1].Name }}「{{ d.Stamp }}」</small
      >
    </div>

    <button
      class="dish"
      v-for="(t, i) in styles"
      :key="t"
      :class="{ selected: mode === i }"
      @click="mode = i"
    >
      <div>
        <strong>{{ t }}</strong>
        <p>{{ hints[i] }}</p>
      </div>
      <b class="end">{{ mode === i ? "当前选用" : "选择" }}</b>
    </button>

    <div
      v-if="mode === 3"
      style="
        background: #faf8f3;
        border: 1px solid rgba(24, 23, 20, 0.08);
        border-radius: 14px;
        padding: 12px 14px;
        margin-top: 10px;
      "
    >
      <label
        >自定义称号<input
          v-model.trim="custom"
          maxlength="12"
          placeholder="例如：下顿奶茶你先点"
      /></label>
      <div class="p09-egg-tags">
        <button
          v-for="tag in QUICK_EGG_TITLES"
          :key="tag"
          type="button"
          class="p09-egg-tag"
          :class="{ active: custom === tag }"
          @click="custom = tag"
        >
          {{ tag }}
        </button>
      </div>
      <div class="p09-swatch-row">
        <span style="font-size: 12px; color: #6c665b; font-weight: 600"
          >印泥配色：</span
        >
        <button
          v-for="sw in STAMP_SWATCHES"
          :key="sw.id"
          type="button"
          class="p09-swatch-btn"
          :class="{ active: customTone === sw.id }"
          @click="customTone = sw.id"
        >
          <span class="p09-swatch-dot" :style="{ background: sw.hex }"></span>
          <span>{{ sw.label }}</span>
        </button>
      </div>
    </div>

    <div class="foot">
      <button @click="popup = ''">取消</button>
      <button class="primary" :disabled="mode === 3 && !custom" @click="draw()">
        {{ d.Lucky ? "保存并重新开奖" : "保存并立即开奖" }}
      </button>
    </div>
  </Modal>

  <!-- 弹窗 4（采纳重设计）：对比两种优惠分法 -->
  <Modal
    v-if="popup === 'compare' && current && ready"
    title="对比两种优惠分摊方案"
    @close="popup = ''"
  >
    <p>直观对比「按消费比例分」与「全员平分优惠」下每位朋友的最终实付金额：</p>
    <div v-if="other" class="chat">
      <div
        class="proofline"
        style="font-size: 12.5px; color: #7d776c; padding-top: 0"
      >
        <span style="min-width: 96px">成员</span>
        <b>当前：{{ d.Equal ? "全员平分" : "按消费比例" }}</b>
        <span>另一方案：{{ d.Equal ? "按消费比例" : "全员平分" }}</span>
      </div>
      <div class="proofline" v-for="(m, j) in people" :key="m.Name">
        <div class="row" style="gap: 8px; min-width: 96px">
          <Face :i="j" style="width: 26px; height: 26px" />
          <strong>{{ m.Name }}</strong>
        </div>
        <b class="orange"><SculptMoney :cents="current.Due[j]" /></b>
        <span style="color: #5c564c">{{ money(other.Due[j]) }}</span>
      </div>
    </div>
    <p v-else>另一方案不可用。{{ comparisonError }}</p>
    <div class="foot">
      <button
        type="button"
        :disabled="!other"
        @click="
          d.Equal = !d.Equal;
          popup = '';
        "
      >
        切换为{{ d.Equal ? "按消费比例分" : "全员平分优惠" }}
      </button>
      <button class="black" @click="popup = ''">我知道了</button>
    </div>
  </Modal>

  <!-- 弹窗 5（采纳重设计）：高级费用与收款说明 -->
  <Modal
    v-if="popup === 'advanced'"
    title="高级费用与收款说明"
    @close="popup = ''"
  >
    <p>按需自定义满减门槛、额外附加费、尾差顺位与收款备注：</p>
    <form ref="advancedForm" @submit.prevent="submitAdvanced">
      <div class="cols">
        <label
          >满减门槛（元）<Money
            ref="minimumField"
            v-model:invalid-text="invalidFees.Minimum"
            zero
            v-model="d.Minimum"
            @update:modelValue="d.Coupon = ''"
        /></label>
        <label
          >优惠（元）<Money
            ref="discountField"
            v-model:invalid-text="invalidFees.Discount"
            zero
            v-model="d.Discount"
            @update:modelValue="d.Coupon = ''"
        /></label>
        <label
          >附加费（元，均摊）<Money
            ref="extraField"
            v-model:invalid-text="invalidFees.Fee"
            zero
            v-model="d.Fee"
        /></label>
        <label
          >每人餐位费（元）<Money
            ref="seatField"
            v-model:invalid-text="invalidFees.SeatFee"
            zero
            v-model="d.SeatFee"
        /></label>
        <label
          >商家抹零<select v-model="d.RoundTo">
            <option :value="0">不抹零</option>
            <option :value="10">抹去分</option>
            <option :value="100">抹去角和分</option>
          </select></label
        >
        <label
          >尾差优先顺序<select v-model="d.ExtraTo">
            <option :value="0">余数相同轮换（默认）</option>
            <option v-for="(m, i) in people" :key="m.Name" :value="i + 1">
              {{ m.Name }}
            </option>
          </select></label
        >
      </div>
      <p class="p09-share-help">
        菜品逐行按分计算，余数相同的成员默认轮流补一分。指定优先人后，从该成员开始分配。
      </p>
      <label style="margin-top: 8px"
        >收款说明<input
          maxlength="200"
          v-model="d.Note"
          placeholder="例如：微信转账请备注姓名"
      /></label>
      <p
        v-if="d.Discount > d.Total"
        class="field-error"
        style="margin-top: 8px"
      >
        优惠金额（{{ money(d.Discount) }}）不能超过票面总额（{{
          money(d.Total)
        }}），请调小优惠金额。
      </p>
      <p v-else-if="d.Minimum > d.Total" class="warn">
        未达到满减门槛，当前优惠暂不生效
      </p>
      <div class="foot">
        <button type="button" @click="popup = ''">关闭</button>
        <button
          class="black"
          :disabled="!!invalidCount || d.Discount > d.Total"
        >
          应用并试算
        </button>
      </div>
    </form>
  </Modal>

  <!-- 弹窗 6：防错拦截 · 发现更划算优惠（用户未选最优直接确认生成账单时触发） -->
  <Modal
    v-if="popup === 'better-offer-guard' && current && best && ready"
    title="等一下，发现更划算的优惠方案"
    @close="popup = ''"
  >
    <p>
      当前仍在使用「<b>{{ d.Coupon || "当前优惠" }}</b
      >」，系统检测到「<b>{{ best.name }}</b
      >」可让整桌再省
      <b class="green">{{ money(extraSavingCents) }}</b><template
        v-if="tangibleSavingText"
        >（<b>{{ tangibleSavingText }}</b
        >）</template
      >：
    </p>
    <div class="p09-guard-grid">
      <div class="p09-guard-card">
        <span class="p09-guard-tag">当前方案</span>
        <strong>{{ d.Coupon || "自定义优惠" }}</strong>
        <div class="p09-guard-price">
          {{ money(sum(current.Due)) }}
        </div>
        <small>已省 {{ money(current.Saving + current.Rounding) }}</small>
      </div>
      <div class="p09-guard-card best">
        <span class="p09-guard-tag best"
          >推荐最优 · 多省 {{ money(extraSavingCents) }}</span
        >
        <strong>{{ best.name }}</strong>
        <div class="p09-guard-price best">
          {{ money(Math.max(0, sum(current.Due) - extraSavingCents)) }}
        </div>
        <small
          >共省
          {{
            money(current.Saving + current.Rounding + extraSavingCents)
          }}</small
        >
      </div>
    </div>
    <div class="p09-guard-actions">
      <button
        type="button"
        class="primary full"
        @click="applyBestAndContinue(true)"
      >
        <Sparkles :size="15" />
        <span
          >切换「{{ best.name }}」并生成账单（多省
          {{ money(extraSavingCents) }}）</span
        >
      </button>
      <div class="row" style="gap: 8px; margin-top: 8px">
        <button
          type="button"
          style="flex: 1; justify-content: center"
          @click="applyBestAndContinue(false)"
        >
          先切换，再核对明细
        </button>
        <button type="button" class="btn-ghost-clean" @click="acceptCurrent">
          仍按当前方案生成
        </button>
      </div>
    </div>
  </Modal>

  <!-- 弹窗 7：确认生成结算账单 -->
  <Modal
    v-if="popup === 'publish' && current && ready"
    title="确认生成结算账单"
    @close="popup = ''"
  >
    <p>
      {{ people.length }} 位成员实付金额合计
      <b class="green">{{
        money(sum(current.Due))
      }}</b>，发布后成员可查看个人凭证。
    </p>
    <div class="chat">
      <div class="proofline" v-for="(m, j) in people" :key="m.Name">
        <Face :i="j" />{{ m.Name }}
        <b class="end"><SculptMoney :cents="current.Due[j]" /></b>
      </div>
    </div>
    <div class="foot">
      <button @click="popup = ''">继续微调</button>
      <button class="primary" :disabled="!ready" @click="publish">
        发布账单
      </button>
    </div>
  </Modal>
</template>

<style>
.split-mode {
  background: #efece6;
  padding: 3px;
  border-radius: 12px;
  gap: 2px;
}
.split-mode label {
  position: relative;
  margin: 0;
  padding: 7px 14px;
  border-radius: 9px;
  cursor: pointer;
  text-align: center;
  color: #6c665b;
  font-weight: 600;
  transition:
    background-color 160ms,
    color 160ms,
    box-shadow 160ms;
}
.split-mode label.on {
  background: #ffffff;
  color: #181714;
  box-shadow: 0 1px 4px rgba(24, 23, 20, 0.09);
}
.split-mode input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
.split-mode label:has(input:focus-visible) {
  outline: 2px solid #e04f22;
  outline-offset: 1px;
}
.fees-page {
  font-size: 14px;
}
.fees-page .dark h1 {
  font-size: 30px;
  line-height: 1.12;
  margin-top: 4px;
}
.fees-page .wall article h2 {
  font-size: 25px;
}
.fees-page .coupons > * > span,
.fees-page .coupons button > span,
.fees-page .coupons b,
.fees-page .wall > .row > span,
.fees-page .wall article > .row > span,
.fees-page .dark > div > span,
.fees-page .wall small,
.fees-page .wall article p,
.fees-page .full-wall .wall article p,
.fees-page .wall summary,
.fees-page .dock small {
  font-size: 13px;
}
.fees-page .coupons strong,
.fees-page .wall > .row h2,
.fees-page .dark h2,
.fees-page .dock strong {
  font-size: 18px;
}
.fees-page .wall .seal {
  overflow-wrap: anywhere;
}
@media (max-width: 1050px) {
  .fees-page {
    display: flex;
    flex-direction: column;
  }
  .fees-page .full-wall {
    order: 2;
    margin-top: 12px;
  }
  .fees-page .dock {
    margin-top: 5px;
  }
  .fees-page .dark {
    grid-row: 1;
  }
  .fees-page .fee-head {
    gap: 9px;
  }
  .fees-page .wall .cards {
    grid-template-columns: 1fr;
    gap: 9px;
  }
  .fees-page .wall article {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 4px 10px;
    border-top: none;
    border-left: 4px solid var(--accent);
    padding: 9px 12px;
  }
  .fees-page .wall article > .row {
    flex-direction: row;
    text-align: left;
    flex-wrap: wrap;
  }
  .fees-page .wall article h2 {
    padding: 0;
    margin: 0;
    font-size: 18px;
    border: none;
  }
  .fees-page .wall article:not(:has(details[open])) > p:not(.change),
  .fees-page .wall article > small {
    display: none;
  }
  .fees-page .wall article p,
  .fees-page .wall article details {
    grid-column: 1/-1;
    margin: 0;
  }
  .fees-page .wall article summary {
    padding: 6px 0;
    text-align: left;
  }
  .fees-page .wall article .face {
    width: 30px;
    height: 30px;
  }
  .fees-page .wall .seal {
    position: static;
    max-width: none;
    grid-column: 1/-1;
    transform: none;
  }
  .fees-page .wall .seal br {
    display: none;
  }
}
@media (max-width: 800px) {
  .fees-page .title h1 {
    font-size: 24px;
  }
  .fees-page .split-mode {
    display: grid;
    grid-template-columns: 1.3fr 1fr;
    order: -1;
    width: 100%;
    gap: 4px;
  }
  .fees-page .split-mode label {
    padding: 8px 2px;
    font-size: 13px;
  }
  .fees-page .coupons {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
  }
  .fees-page .coupons button {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    padding: 7px 8px;
  }
  .fees-page .coupons button strong {
    margin-left: auto;
    font-size: 14px;
  }
  .fees-page .coupons button[role="switch"] span:after {
    display: none;
  }
  .fees-page .coupons b {
    font-weight: 500;
  }
  .fees-page .dock {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    padding: 12px;
  }
  .fees-page .dock strong,
  .fees-page .dock button.primary {
    grid-column: 1/-1;
  }
  .fees-page .dock small:not([role="status"]) {
    display: none;
  }
  .fees-page .dock small[role="status"] {
    grid-column: 1/-1;
  }
  .fees-page .dock button.end {
    margin: 0 !important;
  }
  .fees-page .dock button.end:nth-last-child(2) {
    grid-column: 1/-1;
  }
  .fees-page .dark > div + div {
    padding: 7px 8px;
    min-width: 109px;
  }
  .fees-page .dark > div > span:not(.sc-money) {
    font-size: 12px;
  }
}
</style>
