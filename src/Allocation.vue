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
import Face from "./Face.vue";
import Modal from "./Modal.vue";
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
      rows.value.findIndex((l) => l.Units && sum(l.Weights) !== l.Qty),
    ),
  ),
  person = ref(0),
  byPerson = ref(false),
  popup = ref(""),
  exception = ref(0),
  drag = ref(-1),
  hover = ref(-1),
  stack = ref<Line[][]>([]);
const hint = ref(""),
  announcement = ref("");
function shortcut(event: KeyboardEvent) {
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
onMounted(() => window.addEventListener("keydown", shortcut));
onUnmounted(() => window.removeEventListener("keydown", shortcut));
const line = computed(() => rows.value[active.value]);
const ids = (l: Line) =>
  people.map((m, i) => (excluded(l, m, i) ? -1 : i)).filter((i) => i >= 0);
const complete = (l: Line) =>
  l.Units ? sum(l.Weights) === l.Qty : sum(l.Weights) > 0;
const errors = computed(() => rows.value.filter((l) => !complete(l)));
const exact = computed(() =>
  rows.value.map((l, k) => {
    const n = sum(l.Weights),
      den = l.Units ? l.Qty : n;
    if (!den) return people.map(() => 0);
    const values = l.Weights.map((w) => Math.floor((l.Amount * w) / den));
    const start = props.d.ExtraTo ? props.d.ExtraTo - 1 : k === 4 ? 1 : 0;
    const order = people
      .map((_, i) => (i + start) % people.length)
      .sort(
        (a, b) =>
          ((l.Amount * l.Weights[b]) % den) - ((l.Amount * l.Weights[a]) % den),
      );
    for (const j of order.slice(
      0,
      Math.round((l.Amount * n) / den) - sum(values),
    ))
      values[j]++;
    return values;
  }),
);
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
  announcement.value = "";
  stack.value.push(clone(rows.value));
  if (stack.value.length > 40) stack.value.shift();
}
function undo() {
  if (stack.value.length) {
    props.d.Lines = stack.value.pop()!;
    refresh();
    announcement.value = "已撤销上次分配";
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
  announcement.value =
    l.Name + " · 第 " + (n + 1) + " " + units(l) + " 分给了" + people[j].Name;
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
function update(k: number, j: number, amount: number) {
  const l = rows.value[k];
  if (excluded(l, people[j], j)) return;
  const from = l.Units && amount > 0 ? donor(l, j) : -1;
  if (l.Units && amount > 0 && sum(l.Weights) >= l.Qty && from === -1) return;
  remember();
  if (!l.Units) l.Weights[j] = Number(amount > 0);
  else {
    const text = stepLabel(l, j, amount);
    if (from >= 0) l.Weights[from]--;
    l.Weights[j] = Math.max(0, l.Weights[j] + amount);
    announcement.value =
      text + "，" + people[j].Name + "现有 " + l.Weights[j] + " " + units(l);
  }
  refresh();
}
function drop(j: number) {
  if (drag.value < 0) return;
  active.value = drag.value;
  const l = line.value;
  if (
    excluded(l, people[j], j) === "不喝酒" &&
    !(people[j].Leave && people[j].Leave < l.At)
  ) {
    exception.value = j;
    popup.value = "exception";
  } else update(active.value, j, l.Weights[j] ? -1 : 1);
  drag.value = -1;
}
function allow() {
  remember();
  const l = line.value;
  l.DrinkExceptions = [...(l.DrinkExceptions || []), exception.value];
  popup.value = "";
  const snapshot = stack.value.pop()!;
  update(active.value, exception.value, 1);
  stack.value[stack.value.length - 1] = snapshot;
}
function fill(l: Line, ratio = false) {
  const a = ids(l);
  if (!a.length) return;
  l.Weights = people.map(() => 0);
  for (let k = 0; k < l.Qty; k++)
    l.Weights[a[ratio ? Number(k === l.Qty - 1) : k % a.length]]++;
}
function change() {
  remember();
  const l = line.value;
  l.Units = !l.Units;
  l.Weights = people.map((m, i) => (l.Units || excluded(l, m, i) ? 0 : 1));
  refresh();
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
}
function move(k: number, add: boolean) {
  const l = rows.value[k];
  if (add === !!l.Weights[person.value]) return;
  update(k, person.value, add ? 1 : -1);
}
const colors = ["#c6451b", "#325cab", "#167658"];
function stepHint(l: Line, j: number, amount: number) {
  hint.value = stepLabel(l, j, amount);
  announcement.value = "";
}
watch([active, byPerson], () => {
  hint.value = "";
  announcement.value = "";
});
</script>
<template>
  <div class="title">
    <div>
      <div class="row">
        <h1>分账工作台</h1>
        <div class="segments">
          <button :class="{ on: !byPerson }" @click="byPerson = false">
            按菜分配</button
          ><button :class="{ on: byPerson }" @click="byPerson = true">
            按人核对
          </button>
        </div>
      </div>
      <p>
        {{
          byPerson
            ? "点击成员核对个人账单，拖动菜品可以加入或移出餐盘。"
            : "点选菜品勾选成员，或把左侧菜品拖到右侧成员卡片，再拖一次可移出。"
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
        <Undo2 />撤销 {{ stack.length || "" }}</button
      ><button @click="reset(true)"><RotateCcw />恢复智能分配</button
      ><button @click="reset(false)"><Users />全桌均分</button>
    </div>
  </div>
  <div v-if="!byPerson" class="desk">
    <section>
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
        :class="{ selected: active === k }"
        draggable="true"
        @click="active = k"
        @dragstart="drag = k"
        @dragend="drag = -1"
      >
        <i><Beer v-if="l.Kind === '酒水'" /><Utensils v-else /></i>
        <div>
          <strong>{{ l.Name }}{{ l.Qty > 1 ? " × " + l.Qty : "" }}</strong>
          <p>{{ names(l) || "待分配" }}</p>
        </div>
        <div class="end">
          <b>{{ money(l.Amount) }}</b>
          <p v-if="!complete(l)" class="orange">待分配</p>
          <div class="mini" v-else>
            <template v-for="(m, j) in people"
              ><Face v-if="l.Weights[j]" :i="j"
            /></template>
          </div>
        </div>
      </button>
    </section>
    <section class="tray">
      <div class="band">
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
          ><strong class="end orange">{{ money(line.Amount) }}</strong>
        </div>
        <div v-if="line.Units" class="bottles">
          <button
            v-for="(j, k) in owners"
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
            <Face v-if="j >= 0" :i="j" /><span
              >第 {{ k + 1 }} {{ units(line) }}<br />{{
                people[j]?.Name || "未分配"
              }}</span
            >
          </button>
        </div>
      </div>
      <div class="row tools">
        <button @click="change">
          {{ line.Units ? "改为均分" : "按份分配" }}</button><template
          v-if="line.Units"
          ><button
            @click="
              remember();
              fill(line);
              refresh();
            "
          >
            自动分完</button
          ><button
            v-if="line.Qty === 4 && ids(line).length === 2"
            @click="
              remember();
              fill(line, true);
              refresh();
            "
          >
            3 : 1</button
          ><span
            >点{{ units(line) }}换人 · 已分 {{ sum(line.Weights) }} /
            {{ line.Qty }}</span
          ></template
        >
      </div>
      <div class="people" :class="{ five: people.length === 5 && !line.Units }">
        <div
          v-for="(m, j) in people"
          class="player"
          :class="{ selected: line.Weights[j], off: excluded(line, m, j) }"
          @dragover.prevent="hover = j"
          @dragleave.self="hover = -1"
          @drop.prevent="
            drop(j);
            hover = -1;
          "
        >
          <strong v-if="drag >= 0 && hover === j" class="drop-hint">{{
            excluded(rows[drag], m, j) ||
            (rows[drag].Weights[j] ? "− 松手移出" : "+ 松手加入")
          }}</strong>
          <button
            class="who"
            :aria-pressed="!line.Units ? !!line.Weights[j] : undefined"
            @click="!line.Units && update(active, j, line.Weights[j] ? -1 : 1)"
            :disabled="line.Units || !!excluded(line, m, j)"
          >
            <Face :i="j" />
            <div>
              {{ m.Name }}{{ !j ? "（我）" : "" }}
              <p>全桌累计 {{ money(gross[j]) }}</p>
            </div>
            <span class="end" v-if="!line.Units">{{
              line.Weights[j] ? "☑" : "☐"
            }}</span>
          </button>
          <div class="row">
            <span v-if="!line.Units && !excluded(line, m, j)">本项承担</span>
            <strong class="orange">{{ money(exact[active][j]) }}</strong><span
              v-if="excluded(line, m, j)"
              >{{ excluded(line, m, j) }}</span
            ><button
              v-if="
                excluded(line, m, j) === '不喝酒' &&
                !(m.Leave && m.Leave < line.At)
              "
              @click="
                exception = j;
                popup = 'exception';
              "
            >
              也喝了
            </button>
            <template v-else-if="line.Units && !excluded(line, m, j)"
              ><button
                class="step end"
                :aria-label="stepLabel(line, j, -1)"
                :title="stepLabel(line, j, -1)"
                @focus="stepHint(line, j, -1)"
                @mouseenter="stepHint(line, j, -1)"
                @blur="hint = ''"
                @mouseleave="hint = ''"
                :disabled="!line.Weights[j]"
                @click="update(active, j, -1)"
              >
                −</button
              >{{ line.Weights[j] }} {{ units(line)
              }}<button
                class="step primary"
                :aria-label="stepLabel(line, j, 1)"
                :title="stepLabel(line, j, 1)"
                @focus="stepHint(line, j, 1)"
                @mouseenter="stepHint(line, j, 1)"
                @blur="hint = ''"
                @mouseleave="hint = ''"
                :disabled="line.Weights[j] >= line.Qty"
                @click="update(active, j, 1)"
              >
                ＋
              </button></template
            >
          </div>
        </div>
      </div>
      <div class="row">
        <span class="green" role="status">{{
          announcement ||
          hint ||
          (line.Units && complete(line)
            ? "已分完，加号会从其他成员转来一" + units(line)
            : "")
        }}</span
        ><button class="text end" @click="popup = 'rules'">
          <CircleHelp />规则说明
        </button>
      </div>
    </section>
  </div>
  <template v-else
    ><div class="plate row">
      <button
        v-for="(m, j) in people"
        :class="{ selected: person === j }"
        :aria-pressed="person === j"
        @click="person = j"
      >
        <Face :i="j" />{{ m.Name }} <b>{{ money(gross[j]) }}</b>
      </button>
    </div>
    <p class="green" role="status">{{ announcement || hint }}</p>
    <div class="grid personal">
      <section
        v-for="inside in [true, false]"
        @dragover.prevent
        @drop.prevent="drag >= 0 && move(drag, inside)"
      >
        <div class="row">
          <h2>
            {{ inside ? people[person].Name + "的个人餐盘" : "未计入菜池" }}
          </h2>
          <strong class="end orange" v-if="inside">{{
            money(gross[person])
          }}</strong>
        </div>
        <template v-if="inside"
          ><p>
            占全桌 {{ ((100 * gross[person]) / d.Total).toFixed(1) }}% ·
            悬停色块定位菜品
          </p>
          <div class="composition">
            <template v-for="(r, k) in exact"
              ><button
                v-if="r[person]"
                :style="{
                  flex: r[person],
                  background: colors[k % colors.length],
                }"
                :aria-label="rows[k].Name"
                @mouseenter="hover = k"
                @mouseleave="hover = -1"
                @focus="hover = k"
                @blur="hover = -1"
            /></template></div
        ></template>
        <template v-for="(l, k) in rows"
          ><div
            v-if="!!l.Weights[person] === inside"
            class="dish row"
            :class="{ selected: hover === k }"
            draggable="true"
            @dragstart="drag = k"
            @dragend="drag = -1"
          >
            <GripVertical />
            <div>
              <b>{{ l.Name }}</b>
              <p>
                {{
                  excluded(l, people[person], person) ||
                  (l.Units ? l.Weights[person] + " " + units(l) : "均分")
                }}
              </p>
            </div>
            <b class="end">{{ money(exact[k][person]) }}</b>
            <button
              v-if="inside && l.Units"
              :aria-label="stepLabel(l, person, 1)"
              :title="stepLabel(l, person, 1)"
              @focus="stepHint(l, person, 1)"
              @mouseenter="stepHint(l, person, 1)"
              @blur="hint = ''"
              @mouseleave="hint = ''"
              @click="update(k, person, 1)"
              :disabled="l.Weights[person] >= l.Qty"
            >
              ＋
            </button>
            <button
              :disabled="!!excluded(l, people[person], person)"
              :aria-label="
                l.Units
                  ? stepLabel(l, person, inside ? -1 : 1)
                  : people[person].Name + (inside ? '移出' : '加入') + l.Name
              "
              @click="move(k, !inside)"
            >
              {{ inside ? (l.Units ? "减一份" : "移出") : "加入" }}
            </button>
          </div></template
        >
      </section>
    </div></template
  >
  <section class="dock">
    <strong>已分配合计　{{ money(sum(gross)) }}</strong
    ><small v-if="!errors.length">与小票一致</small
    ><button
      class="text"
      v-else
      @click="
        active = rows.indexOf(errors[0]);
        byPerson = false;
      "
    >
      {{ errors[0].Name }} 尚未分完</button
    ><button class="end" @click="$emit(editing ? 'cancel' : 'back')">
      {{ editing ? "取消改账" : "返回核票" }}</button
    ><button v-if="!editing" :disabled="busy" @click="$emit('save')">
      保存草稿</button
    ><button
      class="primary"
      :disabled="busy || !!errors.length"
      @click="$emit('next')"
    >
      下一步：分摊优惠
    </button>
  </section>
  <Modal
    v-if="popup"
    :title="popup === 'exception' ? '确认本项饮酒例外' : '分账与交互说明'"
    @close="popup = ''"
  >
    <template v-if="popup === 'exception'"
      ><p>
        {{ people[exception].Name }}
        填写了不喝酒。仅在本人确认后将其加入本项，其他酒水不受影响。
      </p>
      <div class="foot">
        <button @click="popup = ''">取消</button
        ><button class="primary" @click="allow">确认也喝了</button>
      </div></template
    >
    <template v-else
      ><p>1. 不喝酒默认排除酒水，提前离场后加点的菜不再计入。</p>
      <p>2. 从菜品清单拖到成员卡可加入或移出。也可在按人核对页调整。</p>
      <p>
        3. 点击瓶子轮换归属。分完后再点加号，将从持有份数最多的其他成员转一份。
      </p>
      <p>4. 下一步可比较优惠、调整餐位费和处理尾差。</p>
      <button class="primary full" @click="popup = ''">
        我知道了
      </button></template
    ></Modal
  >
</template>
