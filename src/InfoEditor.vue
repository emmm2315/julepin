<script setup lang="ts">
import { computed, ref, watch } from "vue";
import Money from "./Money.vue";
import { money, type Party } from "./shared";

const props = defineProps<{ party: Party; busy: boolean }>();
const emit = defineEmits<{ cancel: []; save: [data: object] }>();
const names = {
  Title: "聚会名称",
  Start: "开餐时间",
  Zone: "商圈",
  Budget: "人均预算",
  Note: "聚会说明",
};
type Key = keyof typeof names;
type Fields = Pick<Party, Key>;
const keys = Object.keys(names) as Key[];
const { Title, Start, Zone, Budget, Note } = props.party;
const base = ref<Fields>({ Title, Start, Zone, Budget, Note });
const form = ref<Fields>({ ...base.value });
const budget = ref<InstanceType<typeof Money>>();
const synced = ref("");
const leaveConflict = computed(() =>
  props.party.Members.filter((m) => m.Leave && m.Leave < form.value.Start)
    .map((m) => m.Name + " 将在开餐前离场")
    .join("、"),
);
const conflicts = computed(() =>
  keys.filter(
    (k) =>
      props.party[k] !== base.value[k] &&
      (props.party[k] !== form.value[k] ||
        (k === "Budget" && budget.value?.issue)),
  ),
);
function choose<K extends Key>(key: K, remote: boolean) {
  base.value[key] = props.party[key];
  if (remote) {
    form.value[key] = props.party[key];
    if (key === "Budget") budget.value?.reset();
  }
}
function display(v: string | number) {
  return typeof v === "number"
    ? money(v)
    : v.replace(/^(\d{4}-\d\d-\d\d)T/, "$1 ") || "（空）";
}
watch(
  () => props.party.Revision,
  () => {
    const updated = [];
    for (const key of keys) {
      if (props.party[key] === base.value[key]) continue;
      if (key === "Budget" && budget.value?.issue) continue;
      if (form.value[key] === base.value[key]) {
        choose(key, true);
        updated.push(names[key]);
      } else if (form.value[key] === props.party[key]) {
        choose(key, false);
      }
    }
    if (updated.length)
      synced.value =
        "已同步另一窗口的" + updated.join("、") + "，保留了本页修改。";
  },
);
function save() {
  if (!props.busy && !conflicts.value.length && !leaveConflict.value)
    emit("save", {
      ...form.value,
      InfoBase: base.value,
      Round: props.party.Round,
    });
}
</script>
<template>
  <form @submit.prevent="save">
    <p v-if="synced" role="status" class="tip">{{ synced }}</p>
    <div v-if="conflicts.length" class="info-conflict" role="alert">
      <strong>同一项有两份修改，请选择保留的值</strong>
      <div v-for="key in conflicts" :key="key">
        <b>{{ names[key] }}</b>
        <p>最新　{{ display(party[key]) }}</p>
        <p>
          本页　{{
            key === "Budget" && budget?.issue
              ? "金额待修正"
              : display(form[key])
          }}
        </p>
        <div class="row">
          <button type="button" @click="choose(key, true)">使用最新值</button>
          <button
            type="button"
            :disabled="!!(key === 'Budget' && budget?.issue)"
            @click="choose(key, false)"
          >
            保留本页值
          </button>
        </div>
      </div>
    </div>
    <fieldset :disabled="busy">
      <label
        >聚会名称<input required maxlength="16" v-model.trim="form.Title"
      /></label>
      <label
        >开餐时间<input type="datetime-local" required v-model="form.Start"
      /></label>
      <label
        >商圈<input required maxlength="40" v-model.trim="form.Zone"
      /></label>
      <label>人均预算（元）<Money ref="budget" v-model="form.Budget" /></label>
      <label>聚会说明<textarea v-model="form.Note" maxlength="300" /></label>
      <div class="actions">
        <button type="button" @click="$emit('cancel')">取消</button>
        <button
          class="primary"
          :disabled="!!leaveConflict || !!conflicts.length"
        >
          保存资料
        </button>
        <p v-if="leaveConflict" class="field-error">{{ leaveConflict }}</p>
      </div>
    </fieldset>
  </form>
</template>
<style scoped>
fieldset {
  padding: 0;
  margin: 0;
  min-width: 0;
  border: 0;
}
.info-conflict {
  background: var(--soft);
  color: #85330e;
  font-size: 14px;
  border-radius: 12px;
  margin-top: 12px;
  padding: 12px;
}
.info-conflict > div {
  padding-top: 9px;
}
.info-conflict p {
  color: inherit;
}
.info-conflict .row {
  margin-top: 7px;
  gap: 7px;
}
.info-conflict button {
  font-size: 13px;
  padding: 6px 10px;
}
</style>
