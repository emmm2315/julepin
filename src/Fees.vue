<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, nextTick } from "vue";
import { Ticket, Utensils, Dices, Coins } from "lucide-vue-next";
import Modal from "./Modal.vue";
import Money from "./Money.vue";
import Face from "./Face.vue";
import BillWall from "./BillWall.vue";
import {
  api,
  RequestError,
  explain,
  money,
  sum,
  type Party,
  type Draft,
  type Bill,
  type FeeInputErrors,
} from "./shared";
const props = defineProps<{
  d: Draft;
  e: Party;
  busy: boolean;
  editing: boolean;
}>();
const emit = defineEmits(["back", "save", "publish", "sync"]);
const people = props.e.Members;
const reason = defineModel<string>("reason", { required: true });
const invalidFees = defineModel<FeeInputErrors>("invalidFees", {
  required: true,
});
type MoneyField = InstanceType<typeof Money>;
const minimumField = ref<MoneyField>(),
  discountField = ref<MoneyField>(),
  extraField = ref<MoneyField>(),
  seatField = ref<MoneyField>(),
  seatPicker = ref<MoneyField>();
const popup = ref(""),
  price = ref(0),
  mode = ref(0),
  custom = ref(""),
  error = ref("");
const current = ref<Bill>(),
  other = ref<Bill>(),
  working = ref(false),
  form = ref<HTMLFormElement>();
const styles = ["人设专属蛋", "好运锦鲤签", "社交整活蛋", "自定义彩蛋"];
const hints = [
  "根据饮酒、早退和发起人身份生成专属称号",
  "随机抽取一枚聚餐好运称号",
  "合照站 C 位、下次选店等趣味特权",
  "亲手设定这次聚餐的称号与印章",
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
function pick(x: typeof best.value) {
  Object.assign(props.d, { Discount: x.save, Minimum: x.min, Coupon: x.name });
  popup.value = "";
  nextTick(() => {
    minimumField.value?.reset();
    discountField.value?.reset();
    countInvalid();
  });
}
const stale = ref(false);
let timer: number,
  seq = 0;
async function preview() {
  clearTimeout(timer);
  const id = ++seq;
  current.value = undefined;
  other.value = undefined;
  stale.value = false;
  error.value = "";
  if (props.d.Discount > props.d.Total) {
    error.value = "优惠不能高于票面金额";
    working.value = false;
    return;
  }
  working.value = true;
  const request = (Equal: boolean) =>
    api<Bill>("/" + props.e.ID + "/preview", {
      Revision: props.e.Revision,
      Draft: { ...props.d, Equal },
    });
  const [a, b] = await Promise.allSettled([
    request(props.d.Equal),
    request(!props.d.Equal),
  ]);
  if (id !== seq) return;
  working.value = false;
  if (a.status === "fulfilled") current.value = a.value;
  else {
    stale.value = a.reason instanceof RequestError && a.reason.status === 409;
    error.value = explain(a.reason);
  }
  if (b.status === "fulfilled") other.value = b.value;
}
watch(
  () => [props.d, props.e.Revision],
  () => {
    seq++;
    current.value = undefined;
    other.value = undefined;
    popup.value = popup.value === "publish" ? "" : popup.value;
    clearTimeout(timer);
    timer = window.setTimeout(preview, 160);
  },
  { deep: true, immediate: true },
);
onUnmounted(() => {
  seq++;
  clearTimeout(timer);
});
function automatic() {
  props.d.Lucky = 0;
  props.d.Stamp = "";
  popup.value = "";
}
function draw(host = false) {
  const list = people
    .map((_, j) => j)
    .filter((j) => j + 1 !== props.d.Lucky || people.length === 1);
  const idx = host ? 0 : list[Math.floor(Math.random() * list.length)];
  const m = people[idx];
  const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];
  const label = host
    ? "局主兜底"
    : [
        idx === 0
          ? "聚餐召集人"
          : m.Leave
            ? "早退闪电侠"
            : m.Drink
              ? "微醺买单侠"
              : "清醒担当",
        pick(["好运锦鲤", "聚餐福星", "人气担当"]),
        pick(["合照站 C 位", "下次选店官", "甜品点单权"]),
        custom.value.trim(),
      ][mode.value];
  props.d.Lucky = idx + 1;
  props.d.Stamp = label;
  popup.value = "";
}
function adjust(n: number) {
  price.value = Math.min(10000000, Math.max(0, n));
  nextTick(() => seatPicker.value?.reset());
}
function applySeat(n: number) {
  props.d.SeatFee = n;
  popup.value = "";
  nextTick(() => {
    seatField.value?.reset();
    countInvalid();
  });
}
const options = ref<HTMLDetailsElement>();
const fields = [
  { key: "Minimum", label: "满减门槛", input: minimumField },
  { key: "Discount", label: "优惠", input: discountField },
  { key: "Fee", label: "附加费", input: extraField },
  { key: "SeatFee", label: "每人餐位费", input: seatField },
] as const;
const corrections = computed(() =>
  fields.filter((f) => invalidFees.value[f.key] !== undefined),
);
onMounted(() => {
  countInvalid();
  if (invalidCount.value && options.value) options.value.open = true;
});
function restoreAmount(input: MoneyField | undefined) {
  input?.reset();
  nextTick(countInvalid);
}
const invalidCount = ref(0);
const net = computed(() =>
  current.value ? props.d.Total - sum(current.value.Due) : 0,
);
function countInvalid() {
  const fields = options.value?.querySelectorAll("input:invalid") || [];
  invalidCount.value = fields.length;
}
watch(
  () => props.d,
  () => nextTick(countInvalid),
  { deep: true },
);
function checkForm() {
  const invalid =
    options.value?.querySelector<HTMLInputElement>("input:invalid");
  if (invalid && options.value) {
    options.value.open = true;
    nextTick(() => {
      invalid.focus();
      invalid.scrollIntoView({ block: "center", behavior: "instant" });
    });
    return false;
  }
  return !!form.value?.reportValidity();
}
function confirm() {
  if (checkForm() && current.value) popup.value = "publish";
}
</script>
<template>
  <div class="fees-page">
    <div class="title">
      <div>
        <h1>分摊优惠与费用</h1>
        <p>
          {{ e.Title }} · {{ people.length }} 人　{{ d.Coupon || "自定义优惠" }}
          {{ d.SeatFee ? " · 餐位费 " + money(d.SeatFee) + "/人" : ""
          }}{{ d.RoundTo ? " · 抹零" : "" }}
        </p>
      </div>
      <div
        class="segments split-mode"
        role="radiogroup"
        aria-label="分摊优惠方式"
      >
        <label :class="{ on: !d.Equal }"
          ><input
            type="radio"
            name="split"
            v-model="d.Equal"
            :value="false"
          />按消费比例分（推荐）</label
        >
        <label :class="{ on: d.Equal }"
          ><input
            type="radio"
            name="split"
            v-model="d.Equal"
            :value="true"
          />全员平分优惠</label
        >
      </div>
    </div>
    <div class="fee-head">
      <section class="coupons">
        <button @click="popup = 'coupon'">
          <span><Ticket /> {{ d.Coupon || "本单优惠" }}</span
          ><strong>−{{ money(d.Minimum <= d.Total ? d.Discount : 0) }}</strong
          ><b>更换优惠</b>
        </button>
        <button
          :class="{ blue: d.SeatFee }"
          @click="
            price = d.SeatFee || 150;
            popup = 'seat';
          "
        >
          <span><Utensils /> 餐位费 · {{ money(d.SeatFee) }}/人</span
          ><strong>+{{ money(d.SeatFee * people.length) }}</strong
          ><b>调单价</b>
        </button>
        <button
          role="switch"
          :aria-checked="!!d.RoundTo"
          :class="{ active: d.RoundTo }"
          @click="d.RoundTo = d.RoundTo ? 0 : 100"
        >
          <span><Coins /> 结账抹零</span
          ><strong>−{{ money(current?.Rounding || 0) }}</strong
          ><b>{{ d.RoundTo ? "已开启" : "已关闭" }}</b>
        </button>
      </section>
      <section class="dark">
        <div>
          <span
            >菜品原价 {{ money(d.Total) }}　·　{{ people.length }} 人{{
              invalidCount ? "试算参考（金额待修正）" : "最终实付"
            }}</span
          >
          <h1>{{ current ? money(sum(current.Due)) : "—" }}</h1>
        </div>
        <div v-if="current">
          优惠及抹零
          <h2>{{ money(current.Saving + current.Rounding) }}</h2>
          <span v-if="d.Fee || d.SeatFee"
            >较菜价{{ net >= 0 ? "少付" : "多付" }}
            {{ money(Math.abs(net)) }}</span
          >
        </div>
      </section>
    </div>
    <form ref="form" @submit.prevent="preview">
      <details class="options" ref="options" @input="countInvalid">
        <summary>
          自定义优惠、附加费与收款说明<span v-if="invalidCount" class="warn">
            · {{ invalidCount }} 处待修正</span
          >
        </summary>
        <div class="cols">
          <label
            >满减门槛（元）<Money
              ref="minimumField"
              v-model:invalid-text="invalidFees.Minimum"
              zero
              v-model="d.Minimum"
              @update:modelValue="d.Coupon = ''" /></label
          ><label
            >优惠（元）<Money
              ref="discountField"
              v-model:invalid-text="invalidFees.Discount"
              zero
              v-model="d.Discount"
              @update:modelValue="d.Coupon = ''" /></label
          ><label
            >附加费（元，均摊）<Money
              ref="extraField"
              zero
              v-model="d.Fee"
              v-model:invalid-text="invalidFees.Fee" /></label
          ><label
            >每人餐位费（元）<Money
              ref="seatField"
              v-model:invalid-text="invalidFees.SeatFee"
              zero
              v-model="d.SeatFee" /></label
          ><label
            >商家抹零<select v-model="d.RoundTo">
              <option :value="0">不抹零</option>
              <option :value="10">抹去分</option>
              <option :value="100">抹去角和分</option>
            </select></label
          ><label
            >尾差优先顺序<select v-model="d.ExtraTo">
              <option :value="0">同余数轮换（默认）</option>
              <option v-for="(m, i) in people" :value="i + 1">
                {{ m.Name }}
              </option>
            </select></label
          >
        </div>
        <label>收款说明<input maxlength="200" v-model="d.Note" /></label>
        <p v-if="d.Minimum > d.Total" class="warn">未达到门槛，优惠暂不生效</p>
        <button :disabled="working || d.Discount > d.Total">试算分账</button>
      </details>
      <label v-if="editing"
        >改账原因<input v-model.trim="reason" maxlength="200" required
      /></label>
    </form>
    <div v-if="invalidCount" class="field-error row" role="alert">
      有
      {{ invalidCount }} 处金额格式不正确。当前试算使用上一次有效金额。<button
        type="button"
        @click="checkForm"
      >
        定位错误
      </button>
      <button
        v-for="field in corrections"
        :key="field.key"
        type="button"
        @click="restoreAmount(field.input.value)"
      >
        恢复{{ field.label }}为 {{ money(d[field.key]) }}
      </button>
    </div>
    <div role="alert" class="field-error row" v-if="error">
      {{ error }} <button v-if="stale" @click="$emit('sync')">重新同步</button
      ><button v-else @click="preview">重新试算</button>
    </div>
    <section v-if="current" class="full-wall">
      <BillWall :bill="current" :members="people" :prior="e.Bills?.at(-1)" />
      <div class="luck row">
        <strong>{{
          current.Tail
            ? "优惠尾差 " + (current.Tail > 0 ? "+" : "") + money(current.Tail)
            : "优惠无尾差"
        }}</strong><span>{{
          d.ExtraTo
            ? "菜品同余数优先 · " + people[d.ExtraTo - 1].Name
            : "菜品同余数轮流分配"
        }}</span
        ><span v-if="d.Lucky"
          >{{ people[d.Lucky - 1]?.Name }} · {{ d.Stamp }}</span
        ><button class="end" type="button" @click="popup = 'egg'">
          <Dices />尾差与彩蛋
        </button>
      </div>
      <details>
        <summary>个人应付 · 对比优惠方案</summary>
        <div class="compare" v-if="other">
          <b>成员</b><b>当前方案</b><b>{{ d.Equal ? "按比例" : "均分优惠" }}</b
          ><template v-for="(m, j) in people"
            ><span>{{ m.Name }}</span
            ><strong>{{ money(current.Due[j]) }}</strong
            ><span>{{ money(other.Due[j]) }}</span></template
          >
        </div>
        <p v-else>另一方案会使个人金额为负，无法使用。</p>
      </details>
    </section>
    <section v-else-if="!error">正在核对分摊金额…</section>
    <button v-if="error && d.Lucky" @click="automatic">恢复自动补齐</button>
    <section class="dock">
      <strong>实付合计　{{ current ? money(sum(current.Due)) : "—" }}</strong
      ><small v-if="invalidCount" class="warn">先修正费用再发布</small
      ><small v-else-if="current">{{ people.length }} 张凭证合计核验通过</small
      ><button class="end" @click="$emit('back')">返回调整分账</button
      ><button
        v-if="!editing"
        :disabled="busy"
        @click="checkForm() && $emit('save')"
      >
        保存草稿</button
      ><button class="primary" :disabled="!current || busy" @click="confirm">
        确认并生成结算账单
      </button>
    </section>
  </div>
  <Modal v-if="popup === 'coupon'" title="选择本单优惠" @close="popup = ''"
    ><div class="callout green">
      智能比价 · {{ best.name }} 可省 {{ money(best.save)
      }}<button class="black end" @click="pick(best)">一键选最优</button>
    </div>
    <button
      v-for="x in offers"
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
    </button></Modal
  >
  <Modal v-if="popup === 'seat'" title="设置餐位费单价" @close="popup = ''"
    ><p>茶位 / 餐具 / 调料费 · 选择常用单价，或微调每人金额。</p>
    <form @submit.prevent="applySeat(price)">
      <div class="row presets">
        <button
          type="button"
          v-for="n in [0, 100, 150, 200, 300, 500]"
          :class="{ sel: price === n }"
          @click="adjust(n)"
        >
          {{ n ? "¥" + n / 100 + "/人" : "免收" }}
        </button>
      </div>
      <div class="dial">
        <p>每人单价（元）</p>
        <div class="row">
          <button type="button" @click="adjust(price - 50)">−</button
          ><Money
            zero
            ref="seatPicker"
            v-model="price"
            :key="'seat'"
            aria-label="每人餐位费（元）"
          /><button type="button" @click="adjust(price + 50)">＋</button>
        </div>
        <button type="button" @click="adjust(Math.floor(price / 100) * 100)">
          .00</button
        ><button
          type="button"
          @click="adjust(Math.floor(price / 100) * 100 + 50)"
        >
          .50
        </button>
      </div>
      <div class="entry">
        {{ people.length }} 人合计餐位费
        <h2 class="end">{{ money(price * people.length) }}</h2>
      </div>
      <p>按人头平摊，不参与满减</p>
      <div class="foot">
        <button type="button" @click="applySeat(0)">关闭餐位费</button
        ><button class="black">
          应用餐位费 {{ money(price * people.length) }}
        </button>
      </div>
    </form></Modal
  >
  <Modal v-if="popup === 'egg'" title="个性化分厘彩蛋工坊" @close="popup = ''"
    ><p>
      这里仅分配优惠和抹零的尾差。菜品按行计算，若多人余数相同，默认轮流承担多出的分。也可以在费用设置中指定优先人。
    </p>
    <div class="row">
      <button @click="automatic">自动补齐</button
      ><button @click="draw(true)">局主兜底</button>
      <small v-if="d.Lucky"
        >当前 · {{ people[d.Lucky - 1].Name }} {{ d.Stamp }}</small
      >
    </div>
    <button
      class="dish"
      v-for="(t, i) in styles"
      :class="{ selected: mode === i }"
      @click="mode = i"
    >
      <div>
        <strong>{{ t }}</strong>
        <p>{{ hints[i] }}</p>
      </div>
      <b class="end">{{ mode === i ? "当前选用" : "选择" }}</b></button
    ><label v-if="mode === 3"
      >自定义称号<input v-model.trim="custom" maxlength="12"
    /></label>
    <div class="foot">
      <button @click="popup = ''">取消</button
      ><button
        class="primary"
        :disabled="mode === 3 && !custom"
        @click="draw()"
      >
        {{ d.Lucky ? "保存并重新开奖" : "保存并立即开奖" }}
      </button>
    </div></Modal
  >
  <Modal
    v-if="popup === 'publish' && current"
    title="确认生成结算账单"
    @close="popup = ''"
    ><p>
      {{ people.length }} 位成员实付金额合计
      <b class="green">{{
        money(sum(current.Due))
      }}</b>，发布后成员可查看个人凭证。
    </p>
    <div class="chat">
      <div class="proofline" v-for="(m, j) in people">
        <Face :i="j" />{{ m.Name }}
        <b class="end">{{ money(current.Due[j]) }}</b>
      </div>
    </div>
    <div class="foot">
      <button @click="popup = ''">继续微调</button
      ><button
        class="primary"
        :disabled="busy"
        @click="
          popup = '';
          $emit('publish', reason);
        "
      >
        发布账单
      </button>
    </div></Modal
  >
</template>

<style>
.split-mode label {
  position: relative;
  margin: 0;
  padding: 7px 14px;
  border-radius: 9px;
  cursor: pointer;
  text-align: center;
}
.split-mode label.on {
  background: white;
  color: #1a4436;
  box-shadow: 0 1px 4px #19251812;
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
.split-mode label:focus-within {
  outline: 3px solid #e89471;
}
.fees-page {
  font-size: 14px;
}
.fees-page .dark h1,
.fees-page .wall article h2 {
  font-size: 24px;
}
.fees-page .coupons span,
.fees-page .coupons b,
.fees-page .wall span,
.fees-page .dark span,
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
  .fees-page .options {
    margin: 0;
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
  .fees-page .wall article > .row strong {
    overflow-wrap: anywhere;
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
  .fees-page .wall .ribbon {
    margin: 8px 0;
  }
}
@media (max-width: 800px) {
  .fees-page .title h1 {
    font-size: 24px;
  }
  .fees-page .split-mode {
    display: grid;
    grid-template-columns: 1.3fr 1fr;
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
  .fees-page .coupons button span {
    flex: 1;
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
  .fees-page .dock small {
    display: none;
  }
  .fees-page .dock button.end {
    margin: 0 !important;
  }
  .fees-page .dock button.end:nth-last-child(2) {
    grid-column: 1/-1;
  }
  .fees-page .full-wall .wall {
    margin-top: 0;
  }
  .fees-page .dark > div + div {
    padding: 7px 8px;
    min-width: 109px;
  }
  .fees-page .dark span {
    font-size: 12px;
  }
}
</style>
