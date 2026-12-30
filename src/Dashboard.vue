<script setup lang="ts">
import { computed, ref } from "vue";
import {
  ArrowRight,
  CalendarDays,
  History,
  MapPin,
  Plus,
  Search,
  Users,
  Utensils,
  Wallet,
  X,
} from "lucide-vue-next";
import { photo, type Summary } from "./shared";
const props = defineProps<{ list?: Summary[]; busy: boolean; error: string }>();
defineEmits<{ example: [] }>();
const items = computed(() => props.list || []);
const real = computed(() => items.value.filter((v) => !v.Example));
const practice = computed(() => items.value.filter((v) => v.Example));
const active = computed(() => real.value.filter((v) => v.Stage !== "归档"));
const needsVote = (v: Summary) => v.Stage === "投票" && !v.Voted && !v.Skipped;
const first = computed(
  () =>
    active.value.find(needsVote) ||
    active.value.find((v) => v.Stage === "结算") ||
    active.value[0],
);
const lastPractice = computed(() =>
  practice.value.find((v) => v.Stage !== "归档"),
);
const url = (v: Summary) => (v.Seat ? "/m/" : "/host/") + v.ID;
function label(v: Summary) {
  if (needsVote(v)) return "去投票";
  if (v.Stage === "投票") return v.Seat ? "查看选店" : "查看票数";
  if (v.Stage === "邀请") return v.Seat ? "完善偏好" : "管理邀请";
  if (v.Stage === "点菜") return v.Seat ? "提交心愿" : "核对订单";
  if (v.Stage === "结算") return v.Seat ? "查看凭证" : "核对收款";
  if (v.Seat) return "查看进度";
  return v.Stage === "核票" ? "继续核票" : "继续分账";
}
const groups = [
  { name: "筹备中", icon: Users },
  { name: "待结算", icon: Wallet },
  { name: "已归档", icon: History },
];
const group = (v: Summary) =>
  v.Stage === "归档" ? "已归档" : v.Stage === "结算" ? "待结算" : "筹备中";
const counts = computed(() =>
  groups.map((g) => ({
    ...g,
    count: real.value.filter((v) => group(v) === g.name).length,
  })),
);
const query = ref(""),
  filter = ref("全部"),
  limit = ref(8);
const term = computed(() => query.value.trim().toLowerCase());
const records = computed(() =>
  filter.value === "示例" ? practice.value : real.value,
);
const visible = computed(() =>
  records.value.filter(
    (v) =>
      (["全部", "示例"].includes(filter.value) || filter.value === group(v)) &&
      [v.Title, v.Zone, v.Venue].some((s) =>
        s?.toLowerCase().includes(term.value),
      ),
  ),
);
const listSection = ref<HTMLElement>();
function select(name: string, scroll = false) {
  filter.value = name;
  limit.value = 8;
  if (scroll) {
    query.value = "";
    listSection.value?.focus({ preventScroll: true });
    listSection.value?.scrollIntoView({ block: "nearest" });
  }
}
</script>
<template>
  <div class="title home-title">
    <div>
      <h1>我的聚会</h1>
      <p v-if="!list">{{ error ? "聚会列表暂时不可用" : "正在加载聚会…" }}</p>
      <p v-else>
        {{
          active.length
            ? "还有 " + active.length + " 场聚会正在进行"
            : "约好时间，邀请朋友一起选餐厅。"
        }}
      </p>
    </div>
    <div class="row">
      <button :disabled="busy" @click="$emit('example')">载入五人示例</button>
      <a class="primary" href="/host/new"><Plus />发起新聚会</a>
    </div>
  </div>
  <div class="grid home-grid">
    <section class="hero" :aria-busy="!list && !error">
      <small
        ><Utensils />{{
          first
            ? (needsVote(first) ? "等你投票" : first.Stage + "中") +
              " · " +
              first.People +
              " 人"
            : "聚乐拼 · 好友聚餐"
        }}</small
      >
      <h2>{{ first?.Title || "下一顿，和谁一起吃？" }}</h2>
      <div v-if="first" class="row event-meta">
        <span><CalendarDays />{{ first.Start.replace("T", " ") }}</span>
        <span><MapPin />{{ first.Venue || first.Zone }}</span>
      </div>
      <p v-else>一起投票选店，按实际消费分账。</p>
      <div class="row">
        <a
          class="primary"
          :href="
            first
              ? needsVote(first)
                ? '/m/' + first.ID
                : url(first)
              : '/host/new'
          "
          >{{ first ? label(first) : "约一场聚餐" }}<ArrowRight
        /></a>
        <a v-if="!first && lastPractice" class="ghost" :href="url(lastPractice)"
          >继续练习</a
        >
        <a v-else class="ghost" href="/join">加入聚会</a>
      </div>
    </section>
    <section class="stats">
      <h2>聚会动态</h2>
      <div>
        <button
          v-for="g in counts"
          :key="g.name"
          :aria-pressed="filter === g.name"
          @click="select(g.name, true)"
        >
          <i><component :is="g.icon" /></i>
          <strong>{{ g.name }}</strong><b>{{ list ? g.count : "—" }} 场</b>
        </button>
      </div>
    </section>
  </div>
  <section
    class="event-list"
    id="records"
    ref="listSection"
    tabindex="-1"
    aria-label="聚会记录"
  >
    <div class="row">
      <h2>聚会记录</h2>
      <div class="lookup">
        <Search /><input
          v-model="query"
          type="search"
          aria-label="搜索聚会、商圈或餐厅"
          placeholder="搜索聚会、商圈或餐厅"
          @input="limit = 8"
        />
        <button v-if="query" aria-label="清除搜索" @click="query = ''">
          <X />
        </button>
      </div>
      <div class="segments end" aria-label="按状态筛选">
        <button
          v-for="t in [
            '全部',
            ...groups.map((g) => g.name),
            ...(practice.length ? ['示例'] : []),
          ]"
          :key="t"
          :aria-pressed="filter === t"
          :class="{ on: filter === t }"
          @click="select(t)"
        >
          {{ t }}<span v-if="t === '示例'">{{ practice.length }}</span>
        </button>
      </div>
    </div>
    <p v-if="filter === '示例'" class="list-help">
      练习聚会单独保存，不计入聚会动态。可从上次的步骤继续。
    </p>
    <p v-if="term" class="list-help" role="status">
      本组找到 {{ visible.length }} 场聚会
    </p>
    <a
      class="entry event-entry"
      v-for="v in visible.slice(0, limit)"
      :key="v.ID"
      :href="url(v)"
    >
      <img v-if="v.Venue" :src="photo(v)" alt="" loading="lazy" />
      <time
        v-else
        class="event-day"
        :class="{ urgent: needsVote(v) }"
        :datetime="v.Start"
      >
        <span>{{ v.Start.slice(0, 7).replace("-", " / ") }}</span>
        <strong>{{ v.Start.slice(8, 10) }}</strong>
      </time>
      <div class="event-name">
        <strong
          >{{ v.Title }}<span v-if="v.Example"> #{{ v.ID }}</span></strong
        >
        <p>
          <span
            >{{ v.Venue ? v.Start.replace("T", " ") : v.Start.slice(11) }} ·
            {{ v.People }} 人</span
          >
          <span>{{ v.Zone }}</span>
          <span v-if="v.Venue">{{ v.Venue }}</span>
        </p>
      </div>
      <div class="state">
        <small :class="{ wait: needsVote(v) }">{{
          needsVote(v) ? "待投票" : v.Stage
        }}</small><span>{{ v.Seat ? "成员" : "发起人" }}</span>
      </div>
      <ArrowRight />
    </a>
    <button v-if="limit < visible.length" class="full" @click="limit += 8">
      显示更多 · 还有 {{ visible.length - limit }} 场
    </button>
    <div v-if="!visible.length" class="empty">
      <p v-if="!list">
        {{ error ? "暂时无法读取记录，请重新同步。" : "正在加载记录…" }}
      </p>
      <p v-else-if="term">没有匹配的聚会，请试试其他关键词。</p>
      <p v-else-if="filter !== '全部'">这里暂时没有符合条件的聚会。</p>
      <p v-else>
        创建或加入后，聚会会显示在这里。{{
          practice.length ? "练习记录可在「示例」中查看。" : ""
        }}
      </p>
      <button
        v-if="term || filter !== '全部'"
        class="text"
        @click="select('全部', true)"
      >
        清除筛选
      </button>
      <button v-else-if="practice.length" class="text" @click="select('示例')">
        查看 {{ practice.length }} 场练习
      </button>
    </div>
  </section>
</template>
<style scoped>
.home-grid {
  align-items: stretch;
}
.hero h2 {
  font-size: 28px;
  line-height: 1.35;
  max-width: 100%;
}
.event-meta span {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-wrap: anywhere;
  min-width: 0;
}
.stats > div {
  margin-top: 8px;
}
.stats button {
  width: 100%;
  padding: 14px 0;
  border: 0;
  justify-content: flex-start;
  border-radius: 0;
  font-size: 15px;
}
.stats button + button {
  border-top: 1px solid var(--line);
}
.stats button:last-child {
  padding-bottom: 0;
}
.stats b {
  margin-left: auto;
  color: var(--green);
  font-size: 17px;
}
.stats [aria-pressed="true"] i {
  background: #da4819;
  color: white;
}
.event-list {
  scroll-margin-top: 12px;
}
.event-day {
  display: grid;
  justify-items: center;
  align-content: center;
  width: 75px;
  height: 64px;
  border-radius: 10px;
  background: #edf4ef;
  color: #19644b;
  font-variant-numeric: tabular-nums;
}
.event-day.urgent {
  color: #b5380f;
  background: #fff1e7;
}
.event-day span {
  font-size: 12px;
}
.event-day strong {
  font-size: 22px;
  line-height: 1.3;
}
.event-name p {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
}
.event-name p span {
  overflow-wrap: anywhere;
  min-width: 0;
}
.event-name p span + span {
  padding-left: 9px;
  border-left: 1px solid #d9ded5;
}
.event-list .row {
  gap: 12px;
}
.lookup {
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid #d7ddd5;
  border-radius: 11px;
  color: #657067;
  padding: 0 12px;
  width: 255px;
  max-width: 100%;
}
.lookup:focus-within {
  border-color: #d94714;
  box-shadow: 0 0 0 2px #ffddcd;
}
.lookup input {
  border: none;
  padding: 9px 0;
  margin: 0;
  outline: none;
  color: #253329;
}
.lookup input::-webkit-search-cancel-button {
  display: none;
}
.lookup button {
  min-height: 30px;
  padding: 0 3px;
  border: none;
}
.event-list .segments button {
  gap: 4px;
  padding: 6px 14px;
}
.event-list .segments button span {
  font-size: 12px;
  color: #617261;
}
.event-entry {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
}
.event-name > strong > span {
  font-size: 14px;
  color: #657067;
  font-weight: 500;
}
.event-name p,
.list-help {
  font-size: 13px;
}
.list-help {
  margin-top: 14px;
}
.state {
  display: flex;
  align-items: center;
  gap: 16px;
}
.state span {
  width: 44px;
  text-align: center;
}
.state .wait {
  background: var(--soft);
  color: #a6380e;
}
.empty .text {
  margin: 8px auto;
}
@media (max-width: 940px) {
  .event-list .segments {
    width: 100%;
  }
}
@media (max-width: 800px) {
  .home-grid {
    gap: 12px;
    margin-bottom: 12px;
  }
  .home-title {
    margin-bottom: 15px;
  }
  .hero {
    min-height: 210px;
    gap: 10px;
  }
  .hero h2 {
    font-size: 23px;
  }
  .hero .row:last-child {
    margin-top: 7px;
  }
  .stats {
    padding: 12px;
  }
  .stats h2 {
    display: none;
  }
  .stats > div {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    margin: 0;
  }
  .stats button,
  .stats button:last-child {
    flex-direction: column-reverse;
    gap: 3px;
    padding: 4px;
    border-top: none;
    font-size: 13px;
  }
  .stats button + button {
    border-top: none;
    border-left: 1px solid var(--line);
  }
  .stats b {
    font-size: 18px;
    margin-left: 0;
  }
  .stats button[aria-pressed="true"] {
    background: #eff7f0;
  }
  .stats i {
    display: none;
  }
  .event-list {
    padding: 15px;
  }
  .event-list .segments button {
    padding: 6px;
    font-size: 13px;
  }
  .event-list .lookup {
    flex: 1;
    min-width: min(196px, 100%);
    gap: 5px;
    padding: 0 8px;
  }
  .lookup input {
    font-size: 14px;
  }
  .event-entry {
    gap: 6px 10px;
    grid-template-columns: 56px minmax(0, 1fr) auto;
  }
  .event-entry img,
  .event-entry .event-day {
    grid-row: 1/3;
    width: 56px;
    height: 56px;
  }
  .event-entry .event-day strong {
    font-size: 20px;
  }
  .event-day span {
    font-size: 11px;
    letter-spacing: -0.4px;
  }
  .event-name p {
    gap: 1px 7px;
  }
  .event-name p span + span {
    padding-left: 0;
    border-left: 0;
  }
  .event-entry > svg {
    grid-area: 1/3/3/4;
  }
  .event-entry .event-name strong {
    font-size: 15px;
  }
  .event-entry p {
    margin-top: 2px;
  }
  .event-entry .state {
    grid-column: 2;
    gap: 8px;
    color: #59675f;
    font-size: 13px;
  }
  .event-entry .state span {
    width: auto;
  }
  .state small {
    padding: 2px 8px;
    font-size: 12px;
  }
}
@media (max-width: 415px) {
  .event-list .segments button {
    padding: 6px 4px;
    gap: 2px;
  }
  .event-list .segments button span {
    display: none;
  }
  .home-title .row {
    width: 100%;
  }
  .home-title .row > * {
    flex: 1;
    white-space: nowrap;
    padding: 8px;
  }
  .event-list .lookup {
    min-width: 100%;
  }
}
@media (max-width: 359px) {
  .event-list .segments button {
    font-size: 12px;
    padding: 5px 2px;
  }
  .hero {
    padding: 16px;
  }
}
</style>
