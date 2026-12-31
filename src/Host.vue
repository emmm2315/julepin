<script setup lang="ts">
import { ref, computed, onMounted, watch } from "vue";
import {
  Soup,
  Plus,
  ArrowRight,
  Users,
  ClipboardCopy,
  Check,
  Beer,
  Clock,
} from "lucide-vue-next";
import {
  api,
  explain,
  RequestError,
  id,
  money,
  blank,
  bans,
  heat,
  demo,
  clone,
  photo,
  type Summary,
  type Party,
  type Shop,
} from "./shared";
import Modal from "./Modal.vue";
import Money from "./Money.vue";
import InfoEditor from "./InfoEditor.vue";
import Accounts from "./Accounts.vue";
import Dashboard from "./Dashboard.vue";
import { newRequestID, submitCreation, type Creation } from "./creation";
const retryDraft = ref(false),
  accounts = ref<InstanceType<typeof Accounts>>();
const budgetField = ref<InstanceType<typeof Money>>();
const creating = location.pathname === "/host/new";
const createKey = creating ? "jlp:pending-party" : "jlp:pending-example";
const pendingCreate = ref<Creation>();
const creationMessage = ref("");
const cancelCreate = ref(false);
const e = ref<Party>(),
  list = ref<Summary[]>(),
  error = ref(""),
  notice = ref(""),
  busy = ref(false);
const editing = ref(false);
const profile = ref(blank()),
  remember = ref(false),
  early = ref(false);
const date = new Date();
date.setHours(18, 30 - date.getTimezoneOffset(), 0, 0);
const form = ref({
  Title: "",
  Start: date.toISOString().slice(0, 16),
  Zone: "",
  Budget: 12000,
  Note: "",
});
const shop = (): Shop => ({
  Name: "",
  Price: 0,
  Kind: "",
  Photo: "feast",
  Note: "",
  Place: "",
});
const keys = new WeakMap<Shop, number>();
let seq = 0;
function shopKeyFor(s: Shop) {
  if (!keys.has(s)) keys.set(s, ++seq);
  return keys.get(s);
}
const shopKey = "candidates-" + id;
const shops = ref<Shop[]>(
  JSON.parse(sessionStorage.getItem(shopKey) || "null") || [shop(), shop()],
);
watch(shops, (v) => sessionStorage.setItem(shopKey, JSON.stringify(v)), {
  deep: true,
});
const sampleRows = ref<Shop[]>([]);
function hasShopData(s: Shop) {
  return !!(s.Name || s.Place || s.Price || s.Note || s.Kind);
}
const availableSlots = computed(
  () => 12 - shops.value.filter(hasShopData).length,
);
function shopExists(s: Shop) {
  return shops.value.some(
    (row) => row.Name.trim().toLowerCase() === s.Name.trim().toLowerCase(),
  );
}
function addShops(items: Shop[], sample = false) {
  const valid = shops.value.filter(hasShopData);
  const added = items
    .filter((s) => !shopExists(s))
    .slice(0, availableSlots.value)
    .map((s) => clone(s));
  if (!added.length) {
    toast(availableSlots.value ? "候选中已有这些餐厅" : "最多添加 12 家餐厅");
    return;
  }
  shops.value = [...valid, ...added];
  if (sample) {
    sampleRows.value = added;
    toast("已追加 " + added.length + " 家示例，保留原有候选");
  }
}
function undoSamples() {
  shops.value = shops.value.filter(
    (row) =>
      !sampleRows.value.includes(row) ||
      !demo.some((item) => JSON.stringify(item) === JSON.stringify(row)),
  );
  if (!shops.value.length) shops.value = [shop(), shop()];
  sampleRows.value = [];
  toast("已撤销未编辑的示例餐厅");
}
const duplicateShop = (i: number) =>
  shops.value.findIndex(
    (s) =>
      s.Name.trim().toLowerCase() === shops.value[i].Name.trim().toLowerCase(),
  ) !== i && !!shops.value[i].Name.trim();
const timeConflict = computed(() =>
  early.value && profile.value.Leave && profile.value.Leave < form.value.Start
    ? "离场时间不能早于聚会开始时间"
    : "",
);
const restored = ref(false);
const steps = ["发起聚会", "投票选店", "点菜核对", "分摊费用", "结算回顾"];
const step = computed(() =>
  ["邀请", "投票", "点菜 核票", "分账", "结算 归档"].findIndex((s) =>
    s.includes(e.value?.Stage || "邀请"),
  ),
);
const voteDialog = ref<"reopen" | "skip" | "">("");
const pendingSeat = ref(0);
const waiting = computed(
  () => e.value?.Members.filter((m) => !m.Vote && !m.Skipped) || [],
);
function voteDecision() {
  if (!e.value || !voteDialog.value) return;
  const action = voteDialog.value;
  voteDialog.value = "";
  send(action, { Index: pendingSeat.value, Value: 1, Round: e.value.Round });
}
watch(
  () => e.value?.Stage,
  (stage, prior) => {
    if (
      stage === "邀请" &&
      e.value?.Shops?.length &&
      (prior === "投票" || !sessionStorage.getItem(shopKey))
    ) {
      shops.value = clone(e.value.Shops);
    }
    editing.value = false;
    sampleRows.value = [];
    voteDialog.value = "";
  },
);
const votes = computed(
  () =>
    e.value?.Shops?.map(
      (_, i) => e.value!.Members.filter((m) => m.Vote === i + 1).length,
    ) || [],
);
function toast(t: string) {
  notice.value = t;
  setTimeout(() => (notice.value = ""), 3000);
}
async function load() {
  try {
    if (id) {
      const v = await api("/" + id);
      if (v.Me) {
        location.replace("/m/" + id);
        return;
      }
      if (!busy.value && (!e.value || v.Revision > e.value.Revision))
        e.value = v;
    } else if (!creating) list.value = await api<Summary[]>();
    error.value = "";
  } catch (err) {
    error.value = explain(err);
  }
}
onMounted(() => {
  const saved = localStorage.getItem("taste");
  if (saved) profile.value = JSON.parse(saved);
  if (
    creating &&
    sessionStorage.getItem("new-party") &&
    !sessionStorage.getItem("reuse")
  ) {
    const data = JSON.parse(sessionStorage.getItem("new-party")!);
    form.value = data.form;
    profile.value = data.profile;
    early.value = data.early;
    restored.value = true;
  }
  if (creating && sessionStorage.getItem("reuse")) {
    Object.assign(form.value, JSON.parse(sessionStorage.getItem("reuse")!));
    sessionStorage.removeItem("reuse");
  }
  if (!id) {
    const savedIntent = sessionStorage.getItem(createKey);
    if (savedIntent) {
      const item: Creation = JSON.parse(savedIntent);
      pendingCreate.value = item;
      if (item.details && item.profile) {
        form.value = clone(item.details);
        profile.value = clone(item.profile);
        early.value = !!item.profile.Leave;
        remember.value = !!item.remember;
      }
    }
  }
  if (creating)
    watch(
      [form, profile, early],
      () =>
        sessionStorage.setItem(
          "new-party",
          JSON.stringify({
            form: form.value,
            profile: profile.value,
            early: early.value,
          }),
        ),
      { deep: true },
    );
  load();
  if (!id && !creating) {
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !busy.value) load();
    });
    return;
  }
  setInterval(() => {
    if (
      !document.hidden &&
      !busy.value &&
      !error.value &&
      ["邀请", "投票", "点菜", "结算", "归档"].includes(e.value?.Stage || "")
    )
      load();
  }, 3000);
});
async function send(op: string, data: object = {}, onSuccess?: () => void) {
  if (busy.value) return;
  busy.value = true;
  retryDraft.value = false;
  error.value = "";
  try {
    const v = await api("/" + id + "/" + op, {
      Revision: e.value!.Revision,
      ...data,
    });
    if (op === "start") sessionStorage.removeItem(shopKey);
    if (e.value && e.value.Stage !== v.Stage)
      sessionStorage.removeItem("jlp:" + id + ":" + e.value.Stage);
    if (op === "info") editing.value = false;
    e.value = v;
    onSuccess?.();
    toast("已保存");
    if (!["draft", "paid", "resolve", "correct-payment"].includes(op))
      window.scrollTo(0, 0);
  } catch (err) {
    if (op === "info" && err instanceof RequestError && err.status === 409) {
      busy.value = false;
      await load();
      return;
    }
    retryDraft.value =
      op === "draft" && err instanceof RequestError && err.status === 0;
    error.value =
      (retryDraft.value ? "本次草稿尚未确认保存。" : "") + explain(err);
  } finally {
    busy.value = false;
  }
}
function forgetCreation() {
  sessionStorage.removeItem(createKey);
  pendingCreate.value = undefined;
  creationMessage.value = "";
  cancelCreate.value = false;
}
async function create() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  creationMessage.value = "";
  try {
    if (!pendingCreate.value) {
      const intent: Creation = { requestID: newRequestID() };
      if (creating) {
        intent.details = clone(form.value);
        intent.profile = clone({
          ...profile.value,
          Leave: early.value ? profile.value.Leave : "",
        });
        intent.remember = remember.value;
      }
      sessionStorage.setItem(createKey, JSON.stringify(intent));
      pendingCreate.value = intent;
    }
    const intent = pendingCreate.value;
    const v = await submitCreation(intent);
    if (creating) {
      if (intent.remember && intent.profile) {
        try {
          localStorage.setItem(
            "taste",
            JSON.stringify({ ...intent.profile, Leave: "" }),
          );
        } catch {
          /* The server already saved the event. */
        }
      }
      sessionStorage.removeItem("new-party");
    }
    forgetCreation();
    if (creating) location.replace("/host/" + v.ID);
    else location.assign("/host/" + v.ID);
  } catch (err) {
    if (err instanceof RequestError && [400, 422].includes(err.status))
      forgetCreation();
    if (pendingCreate.value) creationMessage.value = explain(err);
    else error.value = explain(err);
    busy.value = false;
    window.scrollTo(0, 0);
  }
}
async function copy() {
  const url = location.origin + "/join?code=" + e.value!.Code;
  try {
    await navigator.clipboard.writeText(url);
    toast("邀请链接已复制");
  } catch {
    prompt("复制邀请链接", url);
  }
}
function reuse() {
  const { Title, Budget, Zone } = e.value!;
  sessionStorage.setItem("reuse", JSON.stringify({ Title, Budget, Zone }));
  location.assign("/host/new");
}
</script>
<template>
  <header>
    <div class="wrap bar">
      <a class="logo" href="/host"
        ><i><Soup /></i>聚乐拼</a
      >
      <nav v-if="!id && !creating">
        <a class="current" href="/host">聚会首页</a
        ><a href="#records">聚会记录</a>
      </nav>
      <nav v-else class="steps">
        <span
          v-for="(s, i) in steps"
          :class="{ current: i === step, done: i < step }"
          ><b>{{ i < step ? "✓" : i + 1 }}</b
          >{{ s }}</span
        >
      </nav>
      <a class="end" :href="e ? '/m/' + id : '/join'">{{
        e ? "我的参与页" : "邀请码加入"
      }}</a><img class="avatar" src="/Toto.png" alt="" />
    </div>
  </header>
  <main
    class="wrap"
    :class="{ v6: e && ['核票', '分账', '结算', '归档'].includes(e.Stage) }"
  >
    <div v-if="error" role="alert" class="alert">
      {{ error }}
      <button v-if="retryDraft" :disabled="busy" @click="accounts?.retry()">
        重试保存</button
      ><button v-else-if="creating" @click="error = ''">关闭</button>
      <button v-else @click="load">重新同步</button>
    </div>
    <section v-if="pendingCreate" class="create-progress" role="alert">
      <h2>
        {{ busy ? "正在核对创建结果…" : "创建结果待确认" }} ·
        {{ pendingCreate.details?.Title || "五人示例" }}
      </h2>
      <template v-if="!busy">
        <p v-if="creationMessage">{{ creationMessage }}</p>
        <p>本页保留了这次提交。重试时会核对原请求，已创建的聚会会直接打开。</p>
        <div class="row">
          <button class="primary" type="button" @click="create">
            核对并重试
          </button>
          <a v-if="creating" class="btn" href="/host">查看我的聚会</a>
          <button type="button" class="text" @click="cancelCreate = true">
            放弃重试
          </button>
        </div>
      </template>
    </section>
    <Modal
      v-if="cancelCreate"
      title="放弃本次创建请求？"
      @close="cancelCreate = false"
    >
      <p>请先核对首页。已创建的聚会不会被删除，放弃后再提交会创建新的一场。</p>
      <div class="foot">
        <button @click="cancelCreate = false">保留请求</button
        ><button class="primary" @click="forgetCreation">确认放弃重试</button>
      </div>
    </Modal>
    <div v-if="notice" role="status" class="toast">{{ notice }}</div>
    <Dashboard
      v-if="!creating && !id"
      :list="list"
      :busy="busy || !!pendingCreate"
      :error="error"
      @example="create"
    />
    <form
      v-else-if="creating"
      :inert="!!pendingCreate"
      @submit.prevent="create"
    >
      <div class="title">
        <div>
          <h1>约一场聚餐</h1>
          <p>先定时间和预算，再让每个人选自己的口味。</p>
        </div>
        <a class="btn" href="/host">返回首页</a>
      </div>
      <div class="grid half">
        <section>
          <div class="row">
            <h2>聚会信息</h2>
            <small class="end">{{
              restored ? "已恢复本页草稿" : "本页自动暂存"
            }}</small>
          </div>
          <label
            >聚会名称<input
              v-model.trim="form.Title"
              required
              maxlength="16"
              placeholder="例如，交互设计课结课聚餐"
          /></label>
          <div class="cols">
            <label
              >聚会时间<input
                type="datetime-local"
                required
                v-model="form.Start" /></label
            ><label
              >商圈<input
                required
                v-model.trim="form.Zone"
                maxlength="40"
                list="areas"
                placeholder="输入或选择"
              /><datalist id="areas">
                <option>大学城南门</option>
                <option>学府路</option>
                <option>中心广场</option>
              </datalist></label
            >
          </div>
          <label
            >人均预算上限（元）<Money ref="budgetField" v-model="form.Budget"
          /></label>
          <div class="row">
            <button
              v-for="n in [60, 80, 100, 120, 150]"
              type="button"
              :class="{ sel: form.Budget === n * 100 }"
              @click="
                form.Budget = n * 100;
                budgetField?.reset();
              "
            >
              ¥{{ n }}
            </button>
          </div>
          <label
            >聚会说明<textarea
              rows="3"
              v-model="form.Note"
              maxlength="300"
              placeholder="集合地点、交通方式或其他约定（选填）"
            />
          </label>
          <div class="tip">
            <Users />创建后可复制邀请链接，投票开始前都能加入。
          </div>
        </section>
        <section>
          <h2>我的饮食偏好</h2>
          <label
            >我的昵称<input
              v-model.trim="profile.Name"
              maxlength="16"
              required
              placeholder="朋友怎么称呼你？"
          /></label>
          <label>忌口与过敏原 · 可多选</label>
          <div class="row">
            <button
              type="button"
              v-for="b in bans"
              :class="{ sel: profile.Avoid.includes(b) }"
              :aria-pressed="profile.Avoid.includes(b)"
              @click="
                profile.Avoid = profile.Avoid.includes(b)
                  ? profile.Avoid.filter((v) => v !== b)
                  : [...profile.Avoid, b]
              "
            >
              {{ b }}
            </button>
          </div>
          <label>辣度</label>
          <div class="segments">
            <button
              type="button"
              v-for="h in heat"
              :class="{ on: profile.Heat === h }"
              :aria-pressed="profile.Heat === h"
              @click="profile.Heat = h"
            >
              {{ h }}
            </button>
          </div>
          <label class="row"
            ><Beer />今晚喝酒<input
              class="end"
              type="checkbox"
              v-model="profile.Drink"
          /></label>
          <label class="row"
            ><Clock />准备提前离场<input
              class="end"
              type="checkbox"
              v-model="early"
          /></label>
          <input
            v-if="early"
            type="datetime-local"
            :min="form.Start"
            required
            aria-label="预计离场时间"
            v-model="profile.Leave"
          />
          <label
            >其他饮食要求<input
              v-model="profile.Note"
              maxlength="150"
              placeholder="例如，蘸料单放（选填）"
          /></label>
          <div class="actions">
            <p v-if="timeConflict" class="field-error">{{ timeConflict }}</p>
            <label class="row"
              ><input type="checkbox" v-model="remember" />记为常用</label
            ><button class="primary" :disabled="busy">
              创建聚会并邀请<ArrowRight />
            </button>
          </div>
        </section>
      </div>
    </form>
    <template v-else-if="e">
      <div v-if="!['核票', '分账', '结算'].includes(e.Stage)" class="title">
        <div>
          <h1>
            {{ e.Title }} <small>{{ e.Stage }}</small>
          </h1>
          <p>
            {{ e.Start.replace("T", " ") }}　·　{{ e.Zone }}　·　人均预算
            {{ money(e.Budget) }}　·　{{ e.Members.length }} 人
          </p>
          <p>{{ e.Note }}</p>
        </div>
        <button v-if="e.Stage === '归档'" @click="reuse">再约一场</button>
      </div>
      <div v-if="e.Stage === '邀请' || e.Stage === '投票'" class="grid">
        <section v-if="e.Stage === '邀请'">
          <form @submit.prevent="send('start', { Shops: shops })">
            <div class="row">
              <h2>候选餐厅</h2>
              <button
                v-if="sampleRows.length"
                type="button"
                class="text"
                @click="undoSamples"
              >
                撤销示例
              </button>
              <button
                class="end"
                type="button"
                :disabled="!availableSlots || demo.every(shopExists)"
                @click="addShops(demo, true)"
              >
                {{ shops.some(hasShopData) ? "追加示例餐厅" : "填入示例餐厅" }}
              </button>
            </div>
            <p>
              至少两家。示例会去重追加，不覆盖已填内容。开始投票后关闭加入和偏好修改。
            </p>
            <p v-if="!availableSlots" class="warn">
              已达 12 家上限，请移除一家后再添加。
            </p>
            <template v-for="m in e.Members"
              ><div class="entry" v-if="m.Nomination">
                <div>
                  <strong>{{ m.Name }} 提名 · {{ m.Nomination.Name }}</strong>
                  <p>
                    {{ m.Nomination.Place }} · {{ money(m.Nomination.Price) }} /
                    人 · {{ m.Nomination.Note }}
                  </p>
                </div>
                <button
                  class="end"
                  type="button"
                  :disabled="!availableSlots || shopExists(m.Nomination)"
                  @click="addShops([m.Nomination])"
                >
                  加入候选
                </button>
              </div></template
            >
            <div class="item" v-for="(s, i) in shops" :key="shopKeyFor(s)">
              <div class="row">
                <b>餐厅 {{ i + 1 }}</b
                ><button
                  class="end text"
                  type="button"
                  @click="shops.splice(i, 1)"
                >
                  移除
                </button>
              </div>
              <div class="cols">
                <label
                  >店名<input
                    required
                    maxlength="32"
                    v-model.trim="s.Name"
                    :aria-invalid="duplicateShop(i)" /></label
                ><label>人均（元）<Money v-model="s.Price" /></label
                ><label>菜系<input maxlength="30" v-model="s.Kind" /></label
                ><label>地址<input maxlength="80" v-model="s.Place" /></label>
              </div>
              <label>推荐理由<input maxlength="150" v-model="s.Note" /></label>
              <p v-if="duplicateShop(i)" class="field-error">
                与前面的餐厅重名，请加上分店名。
              </p>
              <p v-if="s.Price" :class="{ warn: s.Price > e.Budget }">
                预计全桌 {{ money(s.Price * e.Members.length) }} ·
                {{
                  s.Price > e.Budget
                    ? "每人超预算 " + money(s.Price - e.Budget)
                    : "预算内"
                }}
              </p>
            </div>
            <div class="actions">
              <button
                type="button"
                :disabled="shops.length >= 12"
                @click="shops.push(shop())"
              >
                <Plus />添加餐厅</button
              ><button
                class="primary"
                :disabled="
                  busy ||
                  shops.length < 2 ||
                  shops.length > 12 ||
                  shops.some((_, i) => duplicateShop(i))
                "
              >
                开始投票
              </button>
            </div>
          </form>
        </section>
        <section v-else>
          <div class="row">
            <h2>第 {{ e.Round }} 轮 · 选店结果</h2>
            <button class="end" :disabled="busy" @click="voteDialog = 'reopen'">
              退回邀请
            </button>
          </div>
          <p v-if="waiting.length">
            等待
            {{ waiting.map((m) => m.Name).join("、") }}
            投票。临时无法投票的成员可在右侧跳过本轮，仍保留就餐资格。
          </p>
          <p v-else>
            本轮有效票 {{ e.Members.filter((m) => m.Vote).length }} 张 · 跳过
            {{ e.Members.filter((m) => m.Skipped).length }} 人
          </p>
          <div class="entry" v-for="(s, i) in e.Shops">
            <img :src="photo(s)" alt="" />
            <div>
              <strong>{{ s.Name }}</strong>
              <p>{{ s.Kind ? s.Kind + " · " : "" }}{{ money(s.Price) }} / 人</p>
            </div>
            <b class="end">{{ votes[i] }} 票</b>
          </div>
          <div class="actions">
            <a class="btn" :href="'/m/' + id">去投票</a
            ><button
              :disabled="busy || waiting.length > 0"
              class="primary"
              @click="
                send(
                  votes.filter((n) => n === Math.max(...votes)).length > 1
                    ? 'runoff'
                    : 'lock',
                  { Round: e.Round },
                )
              "
            >
              {{
                waiting.length > 0
                  ? "等待全员投票"
                  : votes.filter((n) => n === Math.max(...votes)).length > 1
                    ? "平票，开启加赛"
                    : "锁定餐厅"
              }}
            </button>
          </div>
        </section>
        <aside>
          <section v-if="e.Stage === '邀请'">
            <div class="row">
              <h2>邀请朋友</h2>
              <button
                v-if="!editing"
                class="end"
                :disabled="busy"
                @click="editing = true"
              >
                编辑资料
              </button>
            </div>
            <InfoEditor
              v-if="editing"
              :key="e.Round"
              :party="e"
              :busy="busy"
              @save="send('info', $event)"
              @cancel="editing = false"
            />
            <p>邀请码</p>
            <h1 class="code">{{ e.Code }}</h1>
            <button class="primary full" @click="copy">
              <ClipboardCopy />复制邀请链接
            </button>
            <p>同一台电脑请用无痕窗口模拟另一位成员。</p>
          </section>
          <section>
            <h2>成员进度 · {{ e.Members.length }} 人</h2>
            <div class="entry" v-for="(m, i) in e.Members">
              <div>
                <strong>{{ m.Name }} {{ i === 0 ? "· 发起人" : "" }}</strong>
                <p>
                  {{
                    [
                      m.Heat,
                      ...m.Avoid,
                      m.Drink ? "喝酒" : "不喝酒",
                      m.Note,
                      m.Leave && m.Leave.slice(11) + " 离场",
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  }}
                </p>
              </div>
              <div class="end">
                <small>{{
                  e.Stage === "邀请"
                    ? "已填写"
                    : m.Vote
                      ? "已投票"
                      : m.Skipped
                        ? "已跳过"
                        : "待投票"
                }}</small>
                <template v-if="e.Stage === '投票' && i > 0 && !m.Vote">
                  <button
                    v-if="m.Skipped"
                    class="text"
                    :disabled="busy"
                    @click="
                      send('skip', { Index: i, Value: 0, Round: e.Round })
                    "
                  >
                    恢复投票
                  </button>
                  <button
                    v-else
                    class="text"
                    :disabled="busy"
                    @click="
                      pendingSeat = i;
                      voteDialog = 'skip';
                    "
                  >
                    跳过本轮
                  </button>
                </template>
              </div>
            </div>
            <a class="btn full" v-if="e.Stage === '邀请'" :href="'/m/' + id"
              >修改我的偏好</a
            >
          </section>
        </aside>
      </div>
      <Accounts
        v-else
        ref="accounts"
        :error="error"
        @sync="load"
        :key="e.Stage"
        :e="e"
        :busy="busy"
        @send="send"
      />
      <Modal
        v-if="voteDialog"
        :title="voteDialog === 'reopen' ? '重新开放邀请？' : '跳过本轮投票？'"
        @close="voteDialog = ''"
      >
        <p v-if="voteDialog === 'reopen'">
          将清空本轮投票和跳过记录，恢复原候选餐厅。所有成员和偏好都保留，大家可以重新加入、修改偏好，下一轮需重新投票。
        </p>
        <p v-else>
          {{ e.Members[pendingSeat].Name }}
          暂不参与本轮选店。不会替这位成员投票，也不会移出分账。锁店前本人可以直接投票，你也可以恢复其投票资格。
        </p>
        <div class="foot">
          <button @click="voteDialog = ''">取消</button
          ><button
            class="primary"
            :disabled="
              busy || (voteDialog === 'skip' && !!e.Members[pendingSeat].Vote)
            "
            @click="voteDecision"
          >
            {{ voteDialog === "reopen" ? "清票并退回邀请" : "确认跳过" }}
          </button>
        </div>
      </Modal>
    </template>
  </main>
</template>
<style scoped>
.create-progress {
  margin-bottom: 16px;
  background: #fff7ef;
  border-color: #f3c9a6;
}
.create-progress h2 {
  color: #793716;
}
.create-progress .row {
  margin-top: 12px;
}
</style>
