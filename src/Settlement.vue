<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  CheckCircle2,
  Eye,
  Send,
  ChevronRight,
  ReceiptText,
  Link2,
  Check,
  Clock,
} from "lucide-vue-next";
import { money, sum, type Party } from "./shared";
import Money from "./Money.vue";
import Face from "./Face.vue";
import Modal from "./Modal.vue";
import BillWall from "./BillWall.vue";
const props = defineProps<{
  e: Party;
  busy: boolean;
  error: string;
  pendingRevision: boolean;
}>();
const emit = defineEmits<{
  send: [op: string, data?: object, onSuccess?: () => void];
  edit: [];
  sync: [];
}>();
const b = computed(() => props.e.Bills!.at(-1)!),
  all = computed(() => props.e.Members);
const i = ref(0),
  person = computed(() => all.value[i.value]),
  diff = (j: number) => b.value.Due[j] - all.value[j].Paid;
const open = ref(""),
  tone = ref(0),
  pay = ref(0),
  method = ref("现金"),
  memo = ref(""),
  reply = ref(""),
  filter = ref("全部"),
  sent = ref(false);
const total = computed(() => sum(b.value.Due)),
  paid = computed(() => sum(all.value.map((m) => m.Paid)));
const pending = computed(() =>
  all.value.map((m, j) => j).filter((j) => diff(j) > 0),
);
const due = computed(() => sum(pending.value.map(diff))),
  refund = computed(() => paid.value + due.value - total.value);
const done = computed(
  () => all.value.filter((m, j) => !m.Issue && !diff(j)).length,
);
const reviewNames = computed(() =>
  all.value.filter((m) => m.NeedsReview).map((m) => m.Name),
);
const recipients = computed(() =>
  pending.value.filter(
    (j) => j !== 0 && !all.value[j].Issue && !all.value[j].Reported,
  ),
);
const blocked = computed(() =>
  all.value.some((m, j) => m.Issue || diff(j) < 0),
);
const status = (j: number) => {
  const m = all.value[j];
  return m.Issue
    ? "有异议"
    : !diff(j)
      ? m.NeedsReview
        ? "待复核"
        : "已结清"
      : diff(j) < 0
        ? "待退"
        : m.Reported
          ? "已报转账"
          : m.Paid
            ? "待补"
            : m.Confirmed
              ? "已核账"
              : "待付款";
};
const texts = computed(() => [
  "聚餐结束，快乐打包！已按实际点菜分好账，酒水只算喝了的人。点开凭证看看，方便时转我就好～",
  "本次聚餐已分账，请核对个人凭证后转账，谢谢！",
  "本次聚餐实付 " + money(total.value) + "，明细附在下方。请核对后转账，谢谢！",
]);
const titles: Record<string, string> = {
  proof: "消费凭证",
  correct: "更正收款记录",
  pay: "核对付款记录",
  issue: "处理账单修正",
  remind: "确认提醒内容",
  batch: "核对收款",
  archive: "确认归档",
  history: "核账记录",
};
const entries = computed(() =>
  (props.e.Ledger || []).filter((x) => x.Member === i.value),
);
const limit = computed(() =>
  Math.max(
    b.value.Due[i.value],
    person.value.Paid,
    ...entries.value.map((x) => Math.max(x.Balance, x.Previous)),
  ),
);
const canCorrect = computed(
  () =>
    props.e.Stage === "结算" &&
    !person.value.Issue &&
    (person.value.Paid > 0 || entries.value.length > 0),
);
function snapshot() {
  const m = person.value;
  return {
    version: props.e.Bills!.length,
    paid: m.Paid,
    due: b.value.Due[i.value],
    issue: m.Issue,
    reported: m.Reported,
  };
}
const previous = ref(snapshot());
const stale = computed(
  () =>
    ["pay", "correct", "issue"].includes(open.value) &&
    JSON.stringify(previous.value) !== JSON.stringify(snapshot()),
);
const changedBatch = ref(false);
const locked = computed(
  () =>
    props.busy || stale.value || (open.value === "batch" && changedBatch.value),
);
function show(name: string, j = 0) {
  i.value = j;
  open.value = name;
  previous.value = snapshot();
  changedBatch.value = false;
  pay.value = name === "correct" ? person.value.Paid : Math.abs(diff(j));
  method.value = all.value[j].Method || "现金";
  memo.value = "";
  reply.value = "";
}
function send(op: string, data: object = {}) {
  if (!locked.value)
    emit("send", op, data, () => {
      open.value = "";
    });
}
const history = ref(0);
watch(
  () => props.e.Revision,
  () => {
    if (open.value === "batch") changedBatch.value = true;
    sent.value = false;
    if (!all.value.some((_, j) => status(j) === filter.value))
      filter.value = "全部";
  },
);
</script>
<template>
  <div class="title">
    <div>
      <h1>{{ e.Stage === "归档" ? "结算明细" : "结算与收款" }}</h1>
      <p>
        {{ all.length }} 人聚餐　·　{{ e.Shops[e.Winner].Name }}　·　{{
          b.Equal ? "全员平分优惠" : "按消费比例分优惠"
        }}　·　第 {{ e.Bills?.length }} 版
      </p>
    </div>
    <button
      v-if="e.Stage === '结算'"
      class="primary"
      :disabled="busy || (done === all.length && reviewNames.length > 0)"
      :aria-describedby="reviewNames.length ? 'pending-reviews' : undefined"
      @click="show(done === all.length ? 'archive' : 'batch')"
    >
      <CheckCircle2 />{{ done === all.length ? "结清并归档" : "核对收款" }}
    </button>
  </div>
  <p
    v-if="reviewNames.length"
    class="draft-banner"
    id="pending-reviews"
    role="status"
  >
    <b>新版待复核 · {{ reviewNames.join("、") }}</b>
    请以上成员在个人凭证中确认新版明细。已收款项保留，复核完成后才能归档。
  </p>
  <section class="metrics">
    <div>
      <p>实付总额</p>
      <h1>{{ money(total) }}</h1>
    </div>
    <div>
      <p>已收金额（含我）</p>
      <h1 class="green">{{ money(paid) }}</h1>
    </div>
    <div>
      <p>待收金额</p>
      <h1 class="orange">{{ money(due) }}</h1>
      <p v-if="refund">待退 {{ money(refund) }}</p>
    </div>
    <div>
      <div class="row">
        <strong>{{
          done === all.length
            ? "已全部结清"
            : "还有 " + (all.length - done) + " 人未结清"
        }}</strong><b class="end">{{ done }} / {{ all.length }} 人</b>
      </div>
      <progress :value="done" :max="all.length" />
    </div>
  </section>
  <div class="grid collection">
    <section>
      <div class="row">
        <h2>全员账单</h2>
        <p class="end">点成员看凭证，点状态核对付款记录</p>
      </div>
      <div class="row tools">
        <select v-model="filter" aria-label="筛选付款状态">
          <option value="全部">全部状态</option>
          <option v-for="t in new Set(all.map((_, j) => status(j)))">
            {{ t }}
          </option></select
        ><button v-if="e.Stage === '结算'" class="text" @click="$emit('edit')">
          修改分摊</button
        ><button class="text end" @click="show('history')">核账记录</button>
      </div>
      <div
        v-for="(m, j) in all"
        v-show="filter === '全部' || filter === status(j)"
        class="ledger"
      >
        <button class="who" @click="show('proof', j)">
          <Face :i="j" />
          <div>
            {{ m.Name }}{{ j ? "" : "（我）" }}
            <p>{{ !j ? "发起人" : m.Drink ? "饮酒成员" : "聚会成员" }}</p>
          </div>
        </button>
        <button class="who" @click="show('proof', j)">
          <div>
            {{ money(b.Due[j]) }}
            <p v-if="m.Paid && diff(j)">
              {{ diff(j) < 0 ? "待退" : "待补" }} {{ money(Math.abs(diff(j))) }}
            </p>
          </div>
        </button>
        <button
          class="badge"
          :class="{ clear: !diff(j) && !m.Issue && !m.NeedsReview }"
          @click="show(m.Issue ? 'issue' : diff(j) ? 'pay' : 'proof', j)"
        >
          <Check v-if="!diff(j) && !m.Issue && !m.NeedsReview" /><Clock
            v-else
          />{{ status(j) }}</button
        ><button @click="show('proof', j)">凭证 <ChevronRight /></button>
        <p v-if="m.Stars" class="across">
          {{ "★".repeat(m.Stars) }}　{{ m.Review }}
        </p>
      </div>
      <a class="btn full" :href="'/m/' + e.ID">我的凭证与评价</a>
    </section>
    <section v-if="e.Stage === '结算'">
      <div class="row">
        <h2>温和收款</h2>
        <button class="muted end" @click="show('remind')">
          <Eye />消息预览
        </button>
      </div>
      <div class="segments">
        <button
          v-for="(t, j) in ['幽默', '极简', '正式']"
          :class="{ on: tone === j }"
          @click="
            tone = j;
            sent = false;
          "
        >
          {{ t }}
        </button>
      </div>
      <div class="chat">
        <div class="row"><Face :i="0" />{{ all[0].Name }}</div>
        <div class="bubble">
          {{ texts[tone] }}
          <div class="entry">
            <i><ReceiptText /></i>
            <div>
              <strong>本次聚餐 · 个人凭证</strong>
              <p>按菜品核对每笔支出</p>
            </div>
            <ChevronRight class="end" />
          </div>
        </div>
      </div>
      <button
        class="primary full"
        @click="show('remind')"
        :disabled="!recipients.length"
      >
        <Send />预览并提醒未付成员
      </button>
      <p>
        {{
          sent
            ? "已完成本地模拟，未向外部发送消息。"
            : "仅模拟提醒，已转账、待退款和有异议的成员不会收到提醒。"
        }}
      </p>
    </section>
    <section v-else>
      <h2>聚餐回顾</h2>
      <p>{{ e.Booking }}</p>
      <p>
        人均消费 {{ money(total / all.length) }} · 收到
        {{ all.filter((m) => m.Stars).length }} 份评价
      </p>
      <button class="full" @click="show('history')">查看历次账单</button>
    </section>
  </div>
  <Modal
    v-if="open"
    :wide="open === 'history'"
    :title="
      open === 'proof'
        ? person.Name + '的消费凭证'
        : open === 'batch' && !blocked
          ? '还有 ' + pending.length + ' 位成员待确认'
          : titles[open]
    "
    @close="open = ''"
  >
    <div v-if="error" role="alert" class="callout amber">
      {{ error }}<button type="button" @click="emit('sync')">重新同步</button>
    </div>
    <div v-if="stale" role="alert" class="callout amber">
      <strong>这笔记录已更新，原输入已保留</strong>
      <p>
        原来应付 {{ money(previous.due) }}，已收
        {{ money(previous.paid) }}。当前应付 {{ money(b.Due[i]) }}，已收
        {{ money(person.Paid) }}（{{ status(i) }}）。
      </p>
      <button
        type="button"
        v-if="
          open === 'pay'
            ? diff(i) !== 0 && !person.Issue
            : open === 'correct'
              ? canCorrect
              : person.Issue === previous.issue
        "
        @click="previous = snapshot()"
      >
        已核对最新记录
      </button>
      <button type="button" v-else @click="show('proof', i)">
        查看最新凭证
      </button>
    </div>
    <template v-if="open === 'proof'"
      ><div class="row"><Face :i="i" />{{ person.Name }} · {{ status(i) }}</div>
      <div
        class="proofline"
        v-for="(l, k) in b.Lines"
        :class="{ faint: !b.Shares[k][i] }"
      >
        <span
          >{{ l.Name }}{{ l.Qty > 1 ? " × " + l.Qty : ""
          }}{{
            l.Units && l.Weights[i] ? " · 个人 " + l.Weights[i] + " 份" : ""
          }}</span
        ><b>{{ b.Shares[k][i] ? money(b.Shares[k][i]) : "未参与" }}</b>
      </div>
      <div class="proofline green">
        <span>优惠与尾差</span><b>−{{ money(b.Rebate[i]) }}</b>
      </div>
      <div v-if="b.Service[i]" class="proofline">
        餐位及附加费<b>{{ money(b.Service[i]) }}</b>
      </div>
      <div class="entry">
        <h2>应付合计</h2>
        <h2 class="orange end">{{ money(b.Due[i]) }}</h2>
      </div>
      <p>已收 {{ money(person.Paid) }}　{{ person.Method }}</p>
      <details v-if="entries.length">
        <summary>收退款明细（{{ entries.length }}）</summary>
        <div v-for="entry in entries" class="item">
          <b
            >{{ entry.Action }} {{ entry.Amount > 0 ? "+" : ""
            }}{{ money(entry.Amount) }} · 已收 {{ money(entry.Balance) }}</b
          >
          <p>
            第 {{ entry.Version }} 版 ·
            {{ new Date(entry.At).toLocaleString() }}
          </p>
          <p>{{ entry.Reason }}</p>
        </div>
      </details>
      <div class="foot">
        <button v-if="canCorrect" @click="show('correct', i)">更正收款</button>
        <button @click="open = ''">关闭</button
        ><button
          v-if="person.Issue || diff(i)"
          class="primary"
          @click="show(person.Issue ? 'issue' : 'pay', i)"
        >
          {{ person.Issue ? "查看修正" : "核对收款" }}
        </button>
      </div></template
    >
    <form
      v-if="open === 'correct'"
      @submit.prevent="
        send('correct-payment', {
          Index: i,
          Previous: previous.paid,
          Payment: pay,
          Text: memo,
        })
      "
    >
      <div class="callout amber">
        <Face :i="i" />{{ person.Name }} · 已登记 {{ money(person.Paid) }} ·
        应付 {{ money(b.Due[i]) }}
      </div>
      <p>仅更正手工记录，原流水会保留。此操作不会发起转账或退款。</p>
      <label>更正后累计实收（元）<Money zero v-model="pay" /></label>
      <p v-if="pay > limit" class="field-error">不能超过 {{ money(limit) }}</p>
      <p v-else-if="pay !== person.Paid">
        本次调整 {{ money(pay - person.Paid) }} ·
        {{
          b.Due[i] === pay
            ? "已结清"
            : (b.Due[i] > pay ? "待收 " : "待退 ") +
              money(Math.abs(b.Due[i] - pay))
        }}
      </p>
      <label
        >更正原因<input
          v-model.trim="memo"
          required
          maxlength="160"
          placeholder="例如，只收到了部分款项"
      /></label>
      <div class="foot">
        <button type="button" @click="show('proof', i)">取消</button>
        <button
          class="primary"
          :disabled="
            locked || !canCorrect || !memo || pay === person.Paid || pay > limit
          "
        >
          确认更正
        </button>
      </div>
    </form>
    <form
      v-if="open === 'pay'"
      @submit.prevent="
        send('paid', {
          Index: i,
          Text: [method, memo].filter(Boolean).join(' · '),
          Payment: pay,
        })
      "
    >
      <div class="callout">
        <Face :i="i" />{{ person.Name }} · 已收 {{ money(person.Paid) }} ·
        {{ diff(i) > 0 ? "待收" : "待退" }} {{ money(Math.abs(diff(i))) }}
      </div>
      <label
        >本次{{ diff(i) > 0 ? "收款" : "退款" }}金额（元）<Money v-model="pay"
      /></label>
      <p v-if="pay > Math.abs(diff(i))" class="field-error">不能超过剩余差额</p>
      <label
        >结算方式<select v-model="method">
          <option v-for="t in ['现金', '微信', '支付宝', '本人垫付', '其他']">
            {{ t }}
          </option>
        </select></label
      >
      <label
        >登记备注<input maxlength="120" v-model="memo" placeholder="选填"
      /></label>
      <div class="foot">
        <button type="button" v-if="canCorrect" @click="show('correct', i)">
          更正收款
        </button>
        <button type="button" @click="open = ''">再核对一下</button
        ><button
          class="primary"
          :disabled="
            locked || !diff(i) || !!person.Issue || pay > Math.abs(diff(i))
          "
        >
          {{ diff(i) > 0 ? "确认到账" : "确认已退" }}
        </button>
      </div>
    </form>
    <form
      v-if="open === 'issue'"
      @submit.prevent="send('resolve', { Index: i, Text: reply })"
    >
      <div class="callout amber">{{ person.Name }} · {{ person.Issue }}</div>
      <p>如需调整，先核对分摊并重新发布。回复后将关闭本条异议。</p>
      <label
        >处理说明<input v-model.trim="reply" required maxlength="200"
      /></label>
      <div class="foot">
        <button type="button" @click="$emit('edit')">修改分摊</button
        ><button class="primary" :disabled="locked">回复并关闭异议</button>
      </div>
    </form>
    <template v-if="open === 'batch'">
      <div class="callout amber" v-if="changedBatch">
        待收记录有更新，请重新核对名单和金额。<button
          @click="changedBatch = false"
        >
          已核对最新名单
        </button>
      </div>
      <p>只有收到款后才标记付款，避免把未收款误当成结清。</p>
      <div class="callout amber">
        {{ pending.map((j) => all[j].Name).join("、") || "无待收款成员" }}　共
        {{ money(due) }}
      </div>
      <p>
        {{
          blocked
            ? "请先处理未解决的异议和退款。"
            : "如果已在线下收齐，可一次标记剩余成员。"
        }}
      </p>
      <div class="foot">
        <button @click="open = ''">再核对一下</button
        ><button
          :disabled="locked || blocked || !due"
          class="primary"
          @click="send('collect', { Value: due })"
        >
          已收齐，全部标记已付
        </button>
      </div></template
    >
    <template v-if="open === 'remind'"
      ><p>仅提醒待付款的人，不会向真实聊天群发送消息。</p>
      <h3>
        收件人　{{
          recipients.map((j) => all[j].Name).join("、") || "暂无待提醒成员"
        }}
      </h3>
      <div class="chat">
        {{ texts[tone] }}
        <p class="green"><Link2 /> 附个人消费凭证</p>
      </div>
      <div class="foot">
        <button @click="open = ''">再改改</button
        ><button
          class="primary"
          :disabled="!recipients.length"
          @click="
            sent = true;
            open = '';
          "
        >
          模拟发送
        </button>
      </div></template
    >
    <template v-if="open === 'archive'"
      ><div class="callout">
        {{ all.length }} 位成员已结清 · {{ money(total) }}
      </div>
      <p v-if="pendingRevision" class="field-error" role="alert">
        本页有未发布的改账草稿。请先继续改账或放弃草稿，再归档。
      </p>
      <p v-else-if="reviewNames.length" class="field-error" role="alert">
        等待 {{ reviewNames.join("、") }} 复核新版明细。
      </p>
      <p v-else>归档后不能再改账，成员仍可提交评价。</p>
      <div class="foot">
        <button @click="open = ''">取消</button
        ><button
          class="primary"
          :disabled="
            busy ||
            pendingRevision ||
            !!reviewNames.length ||
            done !== all.length
          "
          @click="send('archive')"
        >
          确认归档
        </button>
      </div></template
    >
    <template v-if="open === 'history'"
      ><p v-for="log in e.Log">{{ log }}</p>
      <label
        >账单版本<select v-model="history">
          <option v-for="(item, j) in e.Bills" :value="j">
            第 {{ j + 1 }} 版 · {{ money(sum(item.Due)) }}
          </option>
        </select></label
      ><BillWall
        v-if="e.Bills"
        :bill="e.Bills[history]"
        :prior="e.Bills[history - 1]"
        :members="all"
    /></template>
  </Modal>
</template>
<style scoped>
.pop .callout[role="alert"] {
  display: block;
}
.callout[role="alert"] button {
  margin-top: 10px;
}
.foot {
  flex-wrap: wrap;
}
</style>
