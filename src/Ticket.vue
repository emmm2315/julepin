<script setup lang="ts">
import { computed, ref, watchPostEffect, onMounted, onUnmounted } from "vue";
import { ZoomIn, ScanLine, Pencil, CheckCircle2, Undo2 } from "lucide-vue-next";
import {
  clone,
  money,
  sum,
  excluded,
  type Line,
  type Draft,
  type Party,
} from "./shared";
import Money from "./Money.vue";
import Modal from "./Modal.vue";
const p = defineProps<{
  e: Party;
  d: Draft;
  sample: boolean;
  sampleTicket: Line[];
  busy: boolean;
}>();
const emit = defineEmits(["demo", "save"]);
const original = computed(() => (p.sample ? p.sampleTicket : p.e.Order));
const index = ref(p.sample && p.d.Lines.length >= 4 ? 3 : 0),
  hover = ref(-1),
  popup = ref(""),
  edit = ref<Line>(),
  prior = ref<Line[]>();
const active = computed(() => p.d.Lines[index.value]),
  total = computed(() => sum(p.d.Lines.map((l) => l.Amount)));
const diff = computed(() => total.value - p.d.Total);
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
const checked = ref<number[]>([]);
function review() {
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
  popup.value = "";
}
function show(i: number) {
  index.value = i;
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
  popup.value = "edit";
}
function apply() {
  if (!edit.value) return;
  prior.value = clone(p.d.Lines);
  if (edit.value.Kind !== "酒水") edit.value.DrinkExceptions = [];
  p.d.Lines[index.value] = edit.value;
  popup.value = "";
}
function remove() {
  prior.value = clone(p.d.Lines);
  p.d.Lines.splice(index.value, 1);
  index.value = 0;
  popup.value = "";
}
function undo() {
  if (prior.value) {
    p.d.Lines = prior.value;
    prior.value = undefined;
    index.value = 0;
  }
}
function split() {
  const l = active.value;
  l.Units = !l.Units;
  l.Weights = p.e.Members.map((m, i) => (l.Units || excluded(l, m, i) ? 0 : 1));
}
function highlight(k: number) {
  return (
    p.d.Lines[hover.value < 0 ? index.value : hover.value]?.Source ===
    original.value[k].Source
  );
}
function fromReceipt(k: number) {
  const n = p.d.Lines.findIndex((l) => l.Source === original.value[k].Source);
  if (n >= 0) index.value = n;
  else {
    show(p.d.Lines.length);
    edit.value = clone(original.value[k]);
  }
}
function close() {
  popup.value = "";
  if (!active.value) index.value = 0;
}
const board = ref<HTMLElement>(),
  path = ref("");
function locate() {
  const el = board.value;
  if (!el) return;
  const a = el.querySelector(".ticketrow.lit")?.getBoundingClientRect();
  const b = el.querySelector(".focusline")?.getBoundingClientRect();
  const base = el.getBoundingClientRect();
  if (!a || !b || a.right >= b.left) {
    path.value = "";
    return;
  }
  const x = a.right - base.left,
    y = a.top + a.height / 2 - base.top,
    z = b.left - base.left,
    w = b.top - base.top + 43;
  path.value =
    "M" +
    x +
    " " +
    y +
    " C" +
    (x + 24) +
    " " +
    y +
    " " +
    (z - 24) +
    " " +
    w +
    " " +
    z +
    " " +
    w;
}
const observer = new ResizeObserver(locate);
onMounted(() => {
  if (board.value) observer.observe(board.value);
});
onUnmounted(() => observer.disconnect());
watchPostEffect(() => {
  void index.value;
  void hover.value;
  void p.sample;
  void p.d.Lines.length;
  locate();
});
</script>
<template>
  <div class="title">
    <div>
      <div class="row">
        <h1>核对现场小票</h1>
        <small v-if="changes.length" class="pending-review"
          >{{ diff ? "" : "合计相符，" }}仍有
          {{ changes.length }} 项待核对</small
        ><small v-else-if="!diff && total">已核对一致</small>
      </div>
      <p>
        {{
          sample
            ? "模拟识别 · 请对照原票修正识别金额"
            : "从订单带入明细，按实际票面总额核对。"
        }}
        行金额已含全部份数。
      </p>
    </div>
    <button @click="popup = 'sample'"><ScanLine />载入模拟识别小票</button>
  </div>
  <div class="desk ticketdesk" ref="board">
    <svg v-if="path" class="connector" aria-hidden="true">
      <path
        :d="path"
        fill="none"
        :stroke="diff || (active && changed(active)) ? '#d5792b' : '#187954'"
        stroke-width="2"
      />
    </svg>
    <section class="paperback">
      <div class="row">
        <strong>{{
          sample ? "现场热敏小票原件 · 模拟" : "原始订单"
        }}</strong><button class="end" @click="popup = 'zoom'">
          <ZoomIn />放大查看
        </button>
      </div>
      <div class="slip">
        <p>＊＊＊ 结账单 · 顾客联 ＊＊＊</p>
        <h2>{{ e.Shops[e.Winner].Name }}</h2>
        <p>{{ e.Members.length }} 人　·　{{ e.Start.replace("T", " ") }}</p>
        <div class="ticketrow">
          <span>品名</span><span>数量</span><span>小计</span>
        </div>
        <button
          class="ticketrow"
          :key="l.Source"
          v-for="(l, k) in original"
          :class="{
            lit: highlight(k),
            bad:
              highlight(k) &&
              p.d.Lines.some((row) => row.Source === l.Source && changed(row)),
          }"
          @click="fromReceipt(k)"
        >
          <span>{{ l.Name }}</span><span>× {{ l.Qty }}</span
          ><b>{{ money(l.Amount) }}</b>
        </button>
        <div class="proofline">
          <b>合计（RMB）</b>
          <h2>{{ money(sum(original.map((l) => l.Amount))) }}</h2>
        </div>
        <div class="barcode"></div>
        <p>仅供核对 · 请以真实票据为准</p>
      </div>
    </section>
    <div>
      <section
        v-if="active"
        class="focusline"
        :class="{ bad: changed(active) }"
      >
        <div class="row">
          <h2>
            {{ active.Name }} × {{ active.Qty
            }}{{ active.Kind === "酒水" ? " 瓶" : " 份" }}
          </h2>
          <small :class="{ 'pending-review': changed(active) }">{{
            !changed(active)
              ? "已核对一致"
              : origin(active)
                ? "请核对变化"
                : "新增明细"
          }}</small><button class="end" @click="show(index)">
            <Pencil />修改金额
          </button>
        </div>
        <p>
          {{ active.Units ? "已按份拆分" : "合计" }}
          {{ money(active.Amount) }} · 单价约
          {{ money(active.Amount / active.Qty) }}
        </p>
        <div class="band row">
          <strong
            >{{ sample ? "小票原件" : "原始订单" }}
            {{
              origin(active) ? money(origin(active)!.Amount) : "未列出"
            }}</strong
          >
          <h2 class="end">{{ money(active.Amount) }}</h2>
          <button
            class="black"
            v-if="origin(active) && origin(active)?.Amount !== active.Amount"
            @click="
              prior = clone(d.Lines);
              active.Amount = origin(active)!.Amount;
            "
          >
            {{
              sample && active.Name === "精酿啤酒"
                ? "按原票修正酒水为 ¥76"
                : "采用原金额"
            }}
          </button>
          <button
            v-if="active.Qty > 1"
            :class="{ sel: active.Units }"
            @click="split"
          >
            {{
              active.Units
                ? "取消拆分"
                : active.Kind === "酒水"
                  ? "拆瓶分配"
                  : "按份拆分"
            }}
          </button>
        </div>
      </section>
      <section>
        <div class="row">
          <h2>核对明细 · {{ d.Lines.length }} 项</h2>
          <button v-if="prior" @click="undo"><Undo2 />撤销</button
          ><button
            class="end"
            @click="show(d.Lines.length)"
            :disabled="d.Lines.length >= 100"
          >
            ＋ 新增明细
          </button>
        </div>
        <p>悬停定位原票，点选明细核价，双击可编辑。</p>
        <div class="ticketlist">
          <button
            class="dish"
            v-for="(l, k) in d.Lines"
            :class="{ selected: k === index }"
            @mouseenter="hover = k"
            @mouseleave="hover = -1"
            @click="index = k"
            @dblclick="show(k)"
          >
            <div>
              <strong>{{ l.Name }} × {{ l.Qty }}</strong>
              <p>
                {{ !changed(l) ? "✓ 金额一致" : origin(l) ? "请核价" : "新增" }}
                · {{ l.At.slice(11) }} {{ l.Units ? " · 已拆分" : "" }}
              </p>
            </div>
            <b class="end">{{ money(l.Amount) }}</b>
          </button>
        </div>
      </section>
    </div>
  </div>
  <form @submit.prevent="review" class="dock">
    <label>票面总额（元）<Money v-model="d.Total" /></label
    ><span
      >明细合计 <b>{{ money(total) }}</b></span
    >
    <label v-if="d.Discount || e.Draft.Discount"
      >沿用优惠（元）<Money zero v-model="d.Discount" /></label
    ><strong :class="diff ? 'orange' : 'green'">{{
      diff
        ? (diff > 0 ? "明细多出 " : "明细少了 ") + money(Math.abs(diff))
        : d.Discount > d.Total
          ? "优惠超过票面"
          : changes.length
            ? "合计相符，仍需逐项核对"
            : "金额一致"
    }}</strong
    ><button
      class="primary end"
      :disabled="busy || !total || !!diff || d.Discount > d.Total"
    >
      {{
        !diff && changes.length
          ? "核对差异（" + changes.length + "）"
          : "确认小票并分账"
      }}
    </button>
  </form>
  <Modal
    v-if="popup"
    :title="
      popup === 'review'
        ? '逐项核对差异'
        : popup === 'zoom'
          ? '放大查看小票'
          : popup === 'sample'
            ? '载入模拟识别结果？'
            : index === d.Lines.length
              ? '新增明细'
              : '核对明细金额'
    "
    @close="close"
  >
    <template v-if="popup === 'review'">
      <p>
        合计均为
        {{
          money(total)
        }}，但分摊人可能不同。若明细有误，请返回修正。实际变价或增删请逐项确认。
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
        <button @click="close">返回修正</button
        ><button
          class="primary"
          :disabled="busy || checked.length !== changes.length"
          @click="approve"
        >
          确认差异并分账
        </button>
      </div>
    </template>
    <template v-if="popup === 'zoom'"
      ><div class="slip">
        <h2>{{ e.Shops[e.Winner].Name }}</h2>
        <div
          class="proofline"
          v-for="(l, k) in original"
          :class="{ lit: highlight(k) }"
        >
          {{ l.Name }} × {{ l.Qty }} <b>{{ money(l.Amount) }}</b>
        </div>
        <div class="proofline">
          合计
          <h2>{{ money(sum(original.map((l) => l.Amount))) }}</h2>
        </div>
      </div>
      <button class="primary full" @click="close">返回核对</button></template
    >
    <template v-if="popup === 'sample'"
      ><p>模拟小票将替换当前核票明细，原订单仍然保留。</p>
      <div class="foot">
        <button @click="close">取消</button
        ><button class="primary" @click="load">替换明细</button>
      </div></template
    >
    <form v-if="popup === 'edit' && edit" @submit.prevent="apply">
      <div class="cols">
        <label
          >菜名<input required maxlength="40" v-model.trim="edit.Name" /></label
        ><label
          >分类<select v-model="edit.Kind">
            <option v-for="t in ['酒水', '饮料', '主食', '菜品', '其他']">
              {{ t }}
            </option>
          </select></label
        ><label
          >份数<input
            type="number"
            min="1"
            max="999"
            required
            v-model.number="edit.Qty" /></label
        ><label
          >加点时间<input
            type="datetime-local"
            :min="e.Start"
            required
            v-model="edit.At"
        /></label>
      </div>
      <div class="dial">
        <p>行金额（元）</p>
        <div class="row">
          <button
            type="button"
            @click="edit.Amount = Math.max(1, edit.Amount - 100)"
          >
            −</button
          ><Money aria-label="行金额（元）" v-model="edit.Amount" /><button
            type="button"
            @click="edit.Amount = Math.min(10000000, edit.Amount + 100)"
          >
            ＋
          </button>
        </div>
      </div>
      <label>备注<input v-model="edit.Note" maxlength="150" /></label>
      <div class="foot">
        <button type="button" v-if="active" class="text" @click="remove">
          删除</button
        ><button type="button" @click="close">取消</button
        ><button class="black">完成</button>
      </div>
    </form></Modal
  >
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
