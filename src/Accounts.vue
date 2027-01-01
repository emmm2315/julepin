<script setup lang="ts">
import { ref, computed, watch } from "vue";
import {
  clone,
  excluded,
  money,
  sum,
  type Line,
  type Party,
  type Draft,
  type FeeInputErrors,
} from "./shared";
import DraftConflict from "./DraftConflict.vue";
import Ticket from "./Ticket.vue";
import Allocation from "./Allocation.vue";
import Fees from "./Fees.vue";
import Settlement from "./Settlement.vue";
import Money from "./Money.vue";
import Modal from "./Modal.vue";
const props = defineProps<{ e: Party; busy: boolean; error: string }>();
const emit = defineEmits<{
  sync: [];
  send: [op: string, data?: object, onSuccess?: () => void];
}>();
const party = props.e;
const fees = ref(false);
watch(fees, () => window.scrollTo(0, 0));
const fresh = (): Line => ({
  Name: "",
  Qty: 1,
  Amount: 0,
  Kind: "菜品",
  At: party.Start,
  Note: "",
  Units: false,
  Weights: [],
});
const order = party.Stage === "点菜";
const draft = ref<Draft>(
  party.Draft.Lines
    ? clone(party.Draft)
    : {
        Lines: clone(party.Order || [fresh()]),
        Minimum: 0,
        SeatFee: 0,
        RoundTo: 0,
        ExtraTo: 0,
        Total: 0,
        Discount: 0,
        Fee: 0,
        Equal: false,
        Note: "",
      },
);
const d = draft;
const sample = ref(!!party.Example || !!party.Draft.Sample);
function demoReceipt() {
  sample.value = true;
  d.value.Total = 37800;
  d.value.Lines = clone(sampleTicket);
  d.value.Lines[3].Amount = 7800;
  undo.value = undefined;
}
const sampleTicket: Line[] = party.Example
  ? clone(party.Order)
  : [
      "三味鸳鸯锅底",
      "雪花肥牛",
      "手打黑虎虾滑",
      "精酿啤酒",
      "鲜榨西瓜汁",
      "红糖糍粑",
    ].map((Name, i) => ({
      ...fresh(),
      Source: i + 1,
      Name,
      Kind: i === 3 ? "酒水" : "菜品",
      Qty: [1, 2, 1, 4, 1, 1][i],
      Amount: [6800, 11600, 5200, 7600, 3800, 2800][i],
    }));
function conflicts(l: Line) {
  return party.Members.flatMap((m) =>
    (m.Avoid || [])
      .filter((t) =>
        t === "海鲜过敏"
          ? /[虾蟹贝鱼蚝]/.test(l.Name)
          : l.Name.includes(t.replace("不吃", "")),
      )
      .map((t) => m.Name + " · " + t),
  ).join("，");
}
const table = ref(""),
  guests = ref(party.Members.length),
  arrival = ref(party.Start);
const booking = ref(""),
  editing = ref(false),
  undo = ref<{ index: number; line: Line }>();
const settling = party.Stage === "结算";
const revisionKey = "jlp:" + party.ID + ":改账";
const cacheKey = settling ? revisionKey : "jlp:" + party.ID + ":" + party.Stage;
const reason = ref("");
const discardPrompt = ref(false);
const storageError = ref(false);
const originalVersion = ref(party.Bills?.length || 0);
function readCache() {
  try {
    if (party.Stage === "归档") sessionStorage.removeItem(revisionKey);
    const data = JSON.parse(sessionStorage.getItem(cacheKey) || "null");
    if (!Array.isArray(data?.d?.Lines)) return null;
    if (settling && !Array.isArray(data.base?.Lines)) return null;
    return data;
  } catch {
    storageError.value = true;
    return null;
  }
}
const cache = readCache();
const invalidFees = ref<FeeInputErrors>({});
const pendingFees = computed(
  () =>
    d.value.Discount > d.value.Total ||
    Object.values(invalidFees.value).some((v) => typeof v === "string"),
);
const restored = ref(false);
const base = ref<Draft>(clone(party.Draft));
const split = party.Stage === "分账";
const resetKey = ref(0);
const sameDraft = (a: Draft, b: Draft) =>
  JSON.stringify(a) === JSON.stringify(b);
const pendingRevision = computed(
  () =>
    settling &&
    (pendingFees.value || !!reason.value || !sameDraft(d.value, base.value)),
);
const conflict = ref(false);
function reconcile() {
  if (!split && !editing.value) return;
  const remote = props.e.Draft;
  if (editing.value && props.e.Bills?.length !== originalVersion.value) {
    discardPrompt.value = false;
    if (pendingRevision.value) {
      conflict.value = true;
      return;
    }
    resolveDraft(clone(remote));
    return;
  }
  if (sameDraft(remote, base.value)) return;
  if (sameDraft(remote, d.value)) {
    base.value = clone(remote);
    return;
  }
  if (sameDraft(base.value, d.value)) {
    resolveDraft(clone(remote));
    return;
  }
  conflict.value = true;
}
function resolveDraft(next: Draft, discard = false) {
  if (discard) invalidFees.value = {};
  if (discard && settling) {
    discardRevision();
    return;
  }
  base.value = clone(props.e.Draft);
  originalVersion.value = props.e.Bills?.length || 0;
  d.value = next;
  conflict.value = false;
  fees.value = false;
  resetKey.value++;
  restored.value = !settling && !sameDraft(next, base.value);
}
watch(() => props.e.Revision, reconcile);
defineExpose({
  retry: () => {
    if (split && !conflict.value) submit("draft");
  },
});

// Old tabs predate stable receipt IDs. In the split step, the server has
// already verified the immutable rows, so only carry over allocation changes.
function restoreCachedDraft(saved: Draft, wasSample: boolean): Draft {
  if (order || saved.Lines.every((l) => l.Source !== undefined)) return saved;
  if (split) {
    const latest = party.Draft;
    if (
      latest.Lines.length !== saved.Lines.length ||
      latest.Lines.some((l, i) => {
        const old = saved.Lines[i];
        return (
          l.Name !== old.Name ||
          l.At !== old.At ||
          l.Kind !== old.Kind ||
          l.Qty !== old.Qty ||
          l.Amount !== old.Amount
        );
      })
    ) {
      conflict.value = true;
      return saved;
    }
    return {
      ...clone(latest),
      ...saved,
      Sample: latest.Sample,
      Lines: latest.Lines.map((line, i) => {
        const old = saved.Lines[i];
        return {
          ...line,
          Weights: old.Weights,
          Units: old.Units,
          DrinkExceptions: old.DrinkExceptions,
        };
      }),
    };
  }
  const source = wasSample ? sampleTicket : party.Order;
  const used = new Set(saved.Lines.map((l) => l.Source));
  for (const row of saved.Lines) {
    if (row.Source !== undefined) continue;
    const matches = source.filter(
      (l) => !used.has(l.Source) && l.Name === row.Name && l.At === row.At,
    );
    const match =
      matches.find((l) => l.Amount === row.Amount && l.Qty === row.Qty) ||
      matches[0];
    row.Source = match?.Source || 0;
    used.add(row.Source);
  }
  return saved;
}
if (
  (order || party.Stage === "核票" || party.Stage === "分账") &&
  cache &&
  (cache.rev === party.Revision || order || (split && cache.base))
) {
  d.value = restoreCachedDraft(cache.d, cache.sample);
  if (split) invalidFees.value = cache.invalidFees || {};
  if (split && cache.base) base.value = cache.base;
  reconcile();
  table.value = cache.table;
  guests.value = cache.guests;
  arrival.value = cache.arrival;
  booking.value = cache.booking;
  sample.value = cache.sample;
  restored.value = true;
}
if (settling && cache) {
  invalidFees.value = cache.invalidFees || {};
  base.value = cache.base;
  d.value = cache.d;
  reason.value = cache.reason || "";
  originalVersion.value = cache.version;
}
if (["点菜", "核票", "分账", "结算"].includes(party.Stage))
  watch(
    [
      d,
      table,
      guests,
      arrival,
      booking,
      sample,
      base,
      reason,
      originalVersion,
      invalidFees,
    ],
    () => {
      try {
        if (settling && !pendingRevision.value) {
          sessionStorage.removeItem(cacheKey);
        } else {
          const saved = settling
            ? {
                base: base.value,
                d: d.value,
                version: originalVersion.value,
                reason: reason.value,
              }
            : {
                rev: props.e.Revision,
                base: split ? base.value : undefined,
                d: d.value,
                table: table.value,
                guests: guests.value,
                arrival: arrival.value,
                booking: booking.value,
                sample: sample.value,
              };
          sessionStorage.setItem(
            cacheKey,
            JSON.stringify({ ...saved, invalidFees: invalidFees.value }),
          );
        }
        storageError.value = false;
      } catch {
        storageError.value = true;
      }
    },
    { deep: true },
  );
const arrivalWrong = computed(
  () => arrival.value.slice(0, 10) !== party.Start.slice(0, 10),
);
const rowKeys = new WeakMap<Line, number>();
let nextKey = 0;
function rowKey(l: Line) {
  if (!rowKeys.has(l)) rowKeys.set(l, ++nextKey);
  return rowKeys.get(l);
}
const amount = (l: Line) => l.Amount * (order ? l.Qty : 1);
const total = computed(() => sum(d.value.Lines.map(amount)));
const over = computed(() => total.value - party.Budget * party.Members.length);
function remove(i: number) {
  undo.value = { index: i, line: d.value.Lines[i] };
  d.value.Lines.splice(i, 1);
}
function restoreLine() {
  const deleted = undo.value;
  if (!deleted || d.value.Lines.length >= 100) return;
  d.value.Lines.splice(deleted.index, 0, deleted.line);
  undo.value = undefined;
}
function adopted(seat: number) {
  return d.value.Lines.find((l) => l.wishFrom === seat);
}
function adopt(seat: number, wish: Line) {
  if (adopted(seat)) return;
  const empty = d.value.Lines.findIndex(
    (l) =>
      !l.Name &&
      !l.Amount &&
      !l.Note &&
      l.Kind === "菜品" &&
      l.Qty === 1 &&
      l.At === party.Start,
  );
  const row = {
    ...clone(wish),
    wishFrom: seat,
    wishSnapshot: JSON.stringify(wish),
  };
  if (empty >= 0) d.value.Lines.splice(empty, 1, row);
  else if (d.value.Lines.length < 100) d.value.Lines.push(row);
  else return;
  if (undo.value?.line.wishFrom === seat) undo.value = undefined;
}
function reset(l: Line) {
  l.Units = false;
  l.Weights = party.Members.map((m, i) => (excluded(l, m, i) ? 0 : 1));
}
function save(acceptChanges = false) {
  if (order)
    emit("send", "order", {
      Order: d.value.Lines.map((l) => ({ ...l, Amount: amount(l) })),
      Reservation: {
        Table: table.value,
        Guests: guests.value,
        Arrival: arrival.value,
        Note: booking.value,
      },
    });
  else {
    for (const l of d.value.Lines) {
      if (l.Weights?.length !== party.Members.length) {
        reset(l);
        continue;
      }
      l.Weights = l.Weights.map((w, i) =>
        excluded(l, party.Members[i], i) ? 0 : w,
      );
      if (l.Units && sum(l.Weights) > l.Qty) l.Weights = l.Weights.map(() => 0);
      if (!l.Units && !sum(l.Weights)) reset(l);
    }
    if (d.value.Coupon === "满 350 打 8.8 折")
      d.value.Discount = Math.round(d.value.Total * 0.12);
    if (d.value.Coupon === "团购立减券")
      d.value.Discount = Math.min(d.value.Total, 3000);
    d.value.Sample = sample.value;
    emit("send", "receipt", { Draft: d.value, AcceptChanges: acceptChanges });
  }
}
function beginRevision() {
  if (!pendingRevision.value) {
    base.value = clone(props.e.Draft);
    d.value = clone(props.e.Draft);
    originalVersion.value = props.e.Bills?.length || 0;
  }
  editing.value = true;
  reconcile();
  window.scrollTo(0, 0);
}
function pauseRevision() {
  fees.value = false;
  editing.value = false;
  conflict.value = false;
  window.scrollTo(0, 0);
}
function discardRevision() {
  pauseRevision();
  invalidFees.value = {};
  discardPrompt.value = false;
  reason.value = "";
  base.value = clone(props.e.Draft);
  d.value = clone(props.e.Draft);
}
function submit(action: string, text = "", snapshot: Draft = d.value) {
  if (pendingFees.value) {
    fees.value = true;
    return;
  }
  if (!conflict.value && sameDraft(snapshot, d.value))
    emit(
      "send",
      action,
      { Draft: snapshot, Text: text },
      settling && action === "publish" ? discardRevision : undefined,
    );
}
</script>
<template>
  <p v-if="storageError" role="alert" class="field-error">
    此标签页暂时无法保存草稿，请保留页面并检查浏览器存储权限。
  </p>
  <div
    v-if="settling && (editing || pendingRevision)"
    class="draft-banner row revision-banner"
    role="status"
  >
    <strong>{{ editing ? "正在改账" : "有一份未发布的改账草稿" }}</strong>
    <span
      >基于第 {{ originalVersion }} 版 ·
      {{
        storageError
          ? "尚未暂存"
          : pendingRevision
            ? "本页已暂存"
            : "发布前不影响收款"
      }}</span
    >
    <button class="end" v-if="editing" :disabled="busy" @click="pauseRevision">
      返回收款
    </button>
    <template v-else
      ><button class="end" :disabled="busy" @click="discardPrompt = true">
        放弃草稿</button
      ><button class="primary" :disabled="busy" @click="beginRevision">
        继续改账
      </button></template
    >
  </div>
  <Modal
    v-if="discardPrompt"
    title="放弃未发布的改账？"
    @close="discardPrompt = false"
  >
    <p>
      本页的分配修改、费用和改账原因将被清除，已发布的账单和实收流水保持不变。
    </p>
    <div class="foot">
      <button @click="discardPrompt = false">保留草稿</button
      ><button class="primary" @click="discardRevision">确认放弃</button>
    </div>
  </Modal>
  <p v-if="restored" class="draft-banner" role="status">
    已恢复此标签页的未提交草稿
    <button type="button" class="text" @click="restored = false">知道了</button>
  </p>
  <form v-if="order" @submit.prevent="save()" class="grid">
    <section>
      <div class="row">
        <h2>共享点菜</h2>
        <button
          class="end"
          type="button"
          v-if="undo"
          :disabled="d.Lines.length >= 100"
          @click="restoreLine"
        >
          撤销删除
        </button>
      </div>
      <p>按单价和份数计算小计。每条心愿只采纳一次，追加请调整份数。</p>
      <template v-for="(m, seat) in e.Members">
        <div class="entry" v-if="m.Wish">
          <div>
            {{ m.Name }} 想吃 {{ m.Wish.Name }} × {{ m.Wish.Qty }}
            <p>{{ m.Wish.Note }}</p>
            <p
              class="warn"
              v-if="
                adopted(seat) &&
                adopted(seat)?.wishSnapshot !== JSON.stringify(m.Wish)
              "
            >
              心愿已变更，请核对下方明细。原订单未自动改动。
            </p>
          </div>
          <small v-if="adopted(seat)" class="end"
            >已加入 {{ adopted(seat)?.Qty }} 份</small
          >
          <button
            v-else
            type="button"
            class="end"
            @click="adopt(seat, m.Wish)"
            :disabled="d.Lines.length >= 100"
          >
            加入订单
          </button>
        </div>
      </template>
      <div class="item" v-for="(l, i) in d.Lines" :key="rowKey(l)">
        <p v-if="conflicts(l)" class="warn">
          菜名匹配到忌口 · {{ conflicts(l) }}，请向店员核实
        </p>
        <div class="row">
          <b>明细 {{ i + 1 }}　{{ money(amount(l)) }}</b
          ><template v-if="l.wishFrom !== undefined"
            ><small>{{ e.Members[l.wishFrom].Name }} 的心愿</small>
            <button
              type="button"
              :disabled="!Number.isInteger(l.Qty) || l.Qty < 1 || l.Qty >= 999"
              @click="l.Qty++"
            >
              再加一份
            </button></template
          ><button class="end text" type="button" @click="remove(i)">
            删除
          </button>
        </div>
        <div class="cols">
          <label
            >菜名<input required maxlength="40" v-model.trim="l.Name" /></label
          ><label
            >分类<select v-model="l.Kind">
              <option v-for="v in ['菜品', '主食', '酒水', '饮料', '其他']">
                {{ v }}
              </option>
            </select></label
          >
          <label
            >份数<input
              type="number"
              required
              min="1"
              max="999"
              v-model.number="l.Qty" /></label
          ><label
            >{{ order ? "单价" : "行金额" }}（元）<Money v-model="l.Amount"
          /></label>
          <label
            >加点时间<input
              type="datetime-local"
              required
              :min="e.Start"
              v-model="l.At" /></label
          ><label
            >做法与备注<input
              maxlength="150"
              v-model="l.Note"
              placeholder="例如，免辣"
          /></label>
        </div>
        <p
          class="field-error"
          v-if="e.Members.every((m) => excluded(l, m) && l.Kind !== '酒水')"
        >
          没有符合条件的成员，请核对分类、时间或删除该项。
        </p>
        <p class="field-error" v-if="amount(l) > 10000000">
          单行合计不可超过 10 万元
        </p>
        <p v-for="m in e.Members" class="warn">
          {{
            excluded(l, m)
              ? m.Name + " · " + excluded(l, m) + "，不参与分摊"
              : ""
          }}
        </p>
      </div>
      <button
        type="button"
        class="full"
        @click="d.Lines.push(fresh())"
        :disabled="d.Lines.length >= 100"
      >
        ＋ 新增明细
      </button>
    </section>
    <aside>
      <section>
        <h2>{{ e.Shops[e.Winner].Name }}</h2>
        <p>{{ e.Shops[e.Winner].Place }}</p>
        <template v-if="order"
          ><label
            >包间或桌号<input
              maxlength="40"
              v-model="table"
              placeholder="选填" /></label
          ><label
            >订位人数<input
              type="number"
              :min="e.Members.length"
              max="100"
              required
              v-model.number="guests" /></label
          ><label
            >预计到店<input
              type="datetime-local"
              required
              v-model="arrival" /></label
          ><label
            >订位备注<input
              maxlength="150"
              v-model="booking"
              placeholder="例如，靠窗、有儿童椅"
          /></label>
          <p class="field-error" v-if="guests < e.Members.length">
            已有 {{ e.Members.length }} 人参加，请增加订位人数。
          </p>
          <p class="field-error" v-if="arrivalWrong">
            到店日期应与聚会日期相同。
          </p>
          <p v-if="guests > e.Members.length">
            多订 {{ guests - e.Members.length }} 位，餐位费仍按
            {{ e.Members.length }} 名实际成员计算。
          </p></template
        >
        <div class="entry">
          明细合计 <b class="end">{{ money(total) }}</b>
        </div>
        <div v-if="order" class="tip">
          {{ over > 0 ? "超预算" : "剩余预算" }} {{ money(Math.abs(over)) }}
        </div>
        <button
          class="primary full"
          :disabled="
            busy ||
            !d.Lines.length ||
            (order && (arrivalWrong || guests < e.Members.length)) ||
            d.Lines.some(
              (l) =>
                amount(l) > 10000000 ||
                e.Members.every((m) => excluded(l, m) && l.Kind !== '酒水'),
            ) ||
            (!order && (total !== d.Total || d.Discount > d.Total))
          "
        >
          保存订单并核票
        </button>
      </section>
      <section>
        <h2>全桌饮食要求</h2>
        <div class="entry" v-for="m in e.Members">
          <div>
            {{ m.Name }} · {{ m.Heat }}
            <p>
              {{
                [...m.Avoid, m.Note, m.Drink ? "" : "不喝酒"]
                  .filter(Boolean)
                  .join("、")
              }}
            </p>
          </div>
        </div>
      </section>
    </aside>
  </form>
  <Ticket
    v-else-if="e.Stage === '核票'"
    :d="d"
    :sample="sample"
    :sampleTicket="sampleTicket"
    :e="e"
    :busy="busy"
    @demo="demoReceipt"
    @save="save"
  />
  <template v-else-if="e.Stage === '分账' || editing">
    <DraftConflict
      v-if="conflict"
      :key="e.Bills?.length || 0"
      :reason="reason"
      :base="base"
      :local="d"
      :party="e"
      @resolve="resolveDraft"
    />
    <div v-else :key="resetKey">
      <div class="draft-banner row" role="alert" v-if="!fees && pendingFees">
        费用中有未修正的金额，保存或返回核票前请先处理。
        <button class="end" @click="fees = true">返回修正费用</button>
      </div>
      <div v-show="!fees">
        <Allocation
          :e="e"
          :d="d"
          :editing="editing"
          :busy="busy"
          @cancel="pendingRevision ? (discardPrompt = true) : discardRevision()"
          @save="submit('draft')"
          @back="submit('recheck')"
          @next="fees = true"
        />
      </div>
      <Fees
        v-if="fees"
        v-model:reason="reason"
        v-model:invalid-fees="invalidFees"
        :sync-error="error"
        :e="e"
        :d="d"
        :editing="editing"
        :busy="busy"
        @save="submit('draft')"
        @back="fees = false"
        @sync="emit('sync')"
        @publish="
          (reason: string, snapshot: Draft) =>
            submit('publish', reason, snapshot)
        "
      />
    </div>
  </template>
  <Settlement
    v-else
    :e="e"
    :pending-revision="pendingRevision"
    :busy="busy"
    :error="error"
    @sync="emit('sync')"
    @send="(op, data, done) => emit('send', op, data, done)"
    @edit="beginRevision"
  />
</template>
