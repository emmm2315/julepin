<script setup lang="ts">
import { computed, ref } from "vue";
import type { Draft, Party, Line } from "./shared";
import { clone, money } from "./shared";
import Modal from "./Modal.vue";
const props = defineProps<{
  base: Draft;
  local: Draft;
  party: Party;
  reason?: string;
}>();
const emit = defineEmits<{ resolve: [draft: Draft, discard?: boolean] }>();
const revision = props.party.Stage === "结算";
const dialog = ref(true),
  choices = ref<Record<number, "local" | "remote">>({});
const remote = props.party.Draft;
const people = props.party.Members;
type Change = {
  label: string;
  local: string;
  remote: string;
  overlap: boolean;
  useLocal: boolean;
  apply: (out: Draft) => void;
};
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const identity = (d: Draft) => [
  d.Sample,
  d.Total,
  d.Lines.map((l) => [l.Source, l.Name, l.At, l.Kind, l.Qty, l.Amount, l.Note]),
];
const differentTicket =
  !same(identity(props.base), identity(remote)) ||
  !same(identity(props.local), identity(remote));
function allocation(l: Line) {
  const names = l.Weights.flatMap((w, i) =>
    w ? [people[i].Name + (l.Units ? " × " + w : "")] : [],
  );
  const exceptions = l.DrinkExceptions?.map((i) => people[i].Name).join("、");
  return (
    (l.Units ? "按份 · " : "均分 · ") +
    (names.join("、") || "未分配") +
    (exceptions ? "（本项饮酒例外：" + exceptions + "）" : "")
  );
}
function differences() {
  const result: Change[] = [];
  function compare(
    label: string,
    read: (d: Draft) => unknown,
    describe: (d: Draft) => string,
    apply: (d: Draft) => void,
  ) {
    const left = read(props.local),
      right = read(remote),
      original = read(props.base);
    if (same(left, right)) return;
    const useLocal = !same(left, original);
    result.push({
      label,
      local: describe(props.local),
      remote: describe(remote),
      useLocal,
      overlap: useLocal && !same(right, original),
      apply,
    });
  }
  if (differentTicket) return result;
  props.local.Lines.forEach((l, k) => {
    compare(
      k + 1 + " · " + l.Name,
      (d) => [
        d.Lines[k].Weights,
        d.Lines[k].Units,
        d.Lines[k].DrinkExceptions || [],
      ],
      (d) => allocation(d.Lines[k]),
      (d) => {
        d.Lines[k] = clone(l);
      },
    );
  });
  const groups: {
    label: string;
    fields: (keyof Draft)[];
    show: (d: Draft) => string;
  }[] = [
    {
      label: "优惠",
      fields: ["Coupon", "Discount", "Minimum"],
      show: (d) =>
        (d.Coupon || "自定义") +
        " · 满 " +
        money(d.Minimum) +
        " 减 " +
        money(d.Discount),
    },
    {
      label: "分摊方式",
      fields: ["Equal"],
      show: (d) => (d.Equal ? "全员平分" : "按消费比例"),
    },
    {
      label: "餐位费",
      fields: ["SeatFee"],
      show: (d) => money(d.SeatFee) + "/人",
    },
    { label: "附加费", fields: ["Fee"], show: (d) => money(d.Fee) },
    {
      label: "抹零",
      fields: ["RoundTo"],
      show: (d) =>
        d.RoundTo === 100 ? "抹去角和分" : d.RoundTo ? "抹去分" : "不抹零",
    },
    {
      label: "尾差顺序",
      fields: ["ExtraTo"],
      show: (d) => people[d.ExtraTo - 1]?.Name || "同余数轮换（默认）",
    },
    {
      label: "分厘彩蛋",
      fields: ["Lucky", "Stamp"],
      show: (d) =>
        d.Lucky ? people[d.Lucky - 1].Name + " · " + d.Stamp : "自动补齐",
    },
    { label: "收款说明", fields: ["Note"], show: (d) => d.Note || "无" },
  ];
  for (const { label, fields, show } of groups)
    compare(
      label,
      (d) => fields.map((k) => d[k]),
      show,
      (d) => {
        for (const k of fields) Object.assign(d, { [k]: props.local[k] });
      },
    );
  return result;
}
const changes = differences();
const ready = computed(() =>
  changes.every((v, i) => !v.overlap || !!choices.value[i]),
);
function merge() {
  if (!ready.value || differentTicket) return;
  const out = clone(remote);
  changes.forEach((c, i) => {
    if (c.overlap ? choices.value[i] === "local" : c.useLocal) c.apply(out);
  });
  emit("resolve", out);
}
function download() {
  const copy = revision
    ? { Draft: props.local, Text: props.reason }
    : props.local;
  const blob = new Blob([JSON.stringify(copy, null, 2)], {
    type: "application/json",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "聚乐拼-" + props.party.ID + "-本地草稿.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
</script>
<template>
  <div class="draft-banner" role="alert">
    {{
      revision
        ? "另一窗口已发布第 " + party.Bills?.length + " 版账单。"
        : "另一窗口已更新分账。"
    }}核对差异后才能继续。
    <button @click="dialog = true">对比草稿</button>
  </div>
  <Modal
    v-if="dialog"
    :title="revision ? '核对改账草稿' : '核对分账草稿'"
    wide
    @close="dialog = false"
  >
    <p>本页修改尚未写入。可先下载本地副本留存，再决定使用哪份内容。</p>
    <p v-if="reason">本页改账原因 · {{ reason }}</p>
    <div v-if="differentTicket" class="callout amber">
      核对过的小票已变化，不能自动合并。请载入最新版后对照本地副本重新分配。
    </div>
    <template v-else>
      <p v-if="changes.length">
        不同项的改动可合并。同一项两边都改过时，请选择要保留的版本。
      </p>
      <p v-else>分配和费用与最新账单相同，请检查是否仍需改账。</p>
      <div class="diff-item" v-for="(c, i) in changes" :key="i">
        <strong>{{ c.label }}</strong>
        <small v-if="c.overlap" class="warn">双方都修改过</small>
        <div class="cols">
          <label
            v-for="s in ['remote', 'local'] as const"
            :class="{
              chosen: c.overlap
                ? choices[i] === s
                : c.useLocal === (s === 'local'),
            }"
          >
            <input
              v-if="c.overlap"
              type="radio"
              :name="'choice' + i"
              v-model="choices[i]"
              :value="s"
            />
            {{ s === "local" ? "本页" : "最新" }} · {{ c[s] }}
          </label>
        </div>
      </div></template
    >
    <div class="foot">
      <button class="text" @click="download">下载本地副本</button
      ><button @click="emit('resolve', clone(remote), true)">
        放弃本页并载入最新</button
      ><button
        class="primary"
        v-if="!differentTicket"
        :disabled="!ready"
        @click="merge"
      >
        合并到本页
      </button>
    </div>
    <p>
      {{
        revision
          ? "合并后请核对新旧应付金额与改账原因，再确认发布。合并操作不会修改已收金额。"
          : "合并后请检查分配，再点“保存草稿”。"
      }}
    </p>
  </Modal>
</template>
<style scoped>
.diff-item {
  border-top: 1px solid var(--line);
  padding: 12px 0;
}
.diff-item label {
  background: #f6f6f2;
  padding: 12px;
  border-radius: 10px;
  margin: 6px 0;
  overflow-wrap: anywhere;
  font-weight: 400;
}
.diff-item .chosen {
  background: #e2f5eb;
  color: #0b694d;
}
.diff-item input {
  display: inline;
  width: auto;
  margin: 0 6px 0 0;
}
.foot {
  flex-wrap: wrap;
}
</style>
