<!--
  ============================================================================
  【P09 专属组件 · 个人账单凭证卡墙（v6 深度还原版）/ DO NOT OVERWRITE】
  ----------------------------------------------------------------------------
  负责人：P07–P09 设计者
  设计基准：v6 Apple Wallet 瓷白雕塑定稿原型
  受保护核心视觉与交互：
  1. 5 位成员独立高区分度柔和配色（MEMBER_PALETTE）与顶部消费占比彩带
  2. 居中头像+发起人徽章、上下虚线包裹的 26px 雕塑平滑滚动金额、翠绿「省 ¥XX.XX」胶囊
  3. 零元隐藏餐位/附加费行（避免视觉噪音），保留轻量化「消费明细」可展开核对
  4. 支持创意 1 抽奖联动（霓虹聚光、获胜光晕、4 色印泥弹簧落印），零卸载闪烁
  ============================================================================
-->
<script setup lang="ts">
import Face from "./Face.vue";
import SculptMoney from "./SculptMoney.vue";
import { computed } from "vue";
import { money, sum, type Bill, type Member } from "./shared";
import { MEMBER_PALETTE, type StampTone } from "./p07-p09-kit";

const props = defineProps<{
  bill: Bill;
  members: Member[];
  prior?: Bill;
  spinning?: boolean;
  spinningIdx?: number;
  winnerIdx?: number;
  stampTone?: StampTone;
  stampJustLanded?: boolean;
}>();

const gross = computed(() =>
  props.members.map((_, i) => sum(props.bill.Shares.map((row) => row[i]))),
);
const percent = (i: number) =>
  props.bill.Total > 0 ? (100 * gross.value[i]) / props.bill.Total : 0;

function resolvedSealTone(i: number): string {
  if (props.stampTone) return `tone-${props.stampTone}`;
  const adj = props.bill.Adjust?.[i] || 0;
  return adj <= 0 ? "tone-emerald" : "tone-amber";
}
</script>

<template>
  <div class="wall">
    <div class="row">
      <h2>个人账单凭证</h2>
      <span class="end">色条表示餐品消费占比 · {{ members.length }} 人</span>
    </div>
    <div class="ribbon" aria-hidden="true">
      <span
        v-for="(m, i) in members"
        :key="m.Name"
        :class="{ 'ribbon-chase': spinningIdx === i }"
        :style="{
          width: percent(i) + '%',
          background: MEMBER_PALETTE[i % MEMBER_PALETTE.length].color,
          opacity:
            spinningIdx !== undefined && spinningIdx >= 0 && spinningIdx !== i
              ? 0.22
              : 0.96,
        }"
      />
    </div>
    <div class="cards">
      <article
        v-for="(m, i) in members"
        :key="m.Name"
        :data-member-idx="i"
        :class="{
          'spin-active': spinningIdx === i,
          'spin-dimmed': spinning && spinningIdx !== i,
          'spin-winner': winnerIdx === i,
          'egg-won-saving':
            bill.Lucky === i + 1 && (bill.Adjust?.[i] || 0) <= 0,
          'egg-won-cost': bill.Lucky === i + 1 && (bill.Adjust?.[i] || 0) > 0,
          'egg-just-landed': stampJustLanded && winnerIdx === i,
        }"
        :style="{
          '--accent': MEMBER_PALETTE[i % MEMBER_PALETTE.length].color,
        }"
      >
        <span
          v-if="spinningIdx === i"
          class="p09-spin-pointer"
          aria-hidden="true"
          >⚡ 幸运锁定</span
        >
        <!-- 中奖后一眼夺目的顶边荣誉缎带（含流光扫过特效） -->
        <div
          v-if="bill.Lucky === i + 1"
          class="p09-winner-banner"
          :class="[
            resolvedSealTone(i),
            { 'just-landed': stampJustLanded && winnerIdx === i },
          ]"
        >
          <span>🏆 彩蛋幸运儿</span>
          <b
            >{{ (bill.Adjust?.[i] || 0) > 0 ? "+" : ""
            }}{{ money(bill.Adjust?.[i] || 0) }}</b
          >
        </div>

        <div class="row">
          <div
            class="p09-avatar-wrap"
            :class="{ 'is-crowned': bill.Lucky === i + 1 }"
          >
            <Face :i="i" />
            <span
              v-if="bill.Lucky === i + 1"
              class="p09-crown-dot"
              aria-hidden="true"
              >👑</span
            >
          </div>
          <div style="display: inline-flex; align-items: center; gap: 5px">
            <strong>{{ m.Name }}</strong>
            <span v-if="i === 0" class="p09-role-tag">发起人</span>
          </div>
        </div>

        <h2><SculptMoney :cents="bill.Due[i]" /></h2>
        <div class="p09-save-pill">
          {{
            bill.Rebate[i] > 0
              ? "省 " + money(bill.Rebate[i])
              : gross[i] >= bill.Due[i]
                ? "较菜价少付 " + money(gross[i] - bill.Due[i])
                : "含附加费用"
          }}
        </div>

        <div
          class="seal"
          :class="[
            resolvedSealTone(i),
            { 'just-landed': stampJustLanded && winnerIdx === i },
          ]"
          v-if="bill.Lucky === i + 1"
        >
          {{ bill.Stamp }}
        </div>

        <p v-if="prior" class="change">
          上版 {{ money(prior.Due[i]) }} ·
          <template v-if="bill.Due[i] === prior.Due[i]">应付不变</template>
          <template v-else
            >{{ bill.Due[i] > prior.Due[i] ? "增加" : "减少" }}
            {{ money(Math.abs(bill.Due[i] - prior.Due[i])) }}</template
          >
        </p>

        <p>
          菜品原价 <b>{{ money(gross[i]) }}</b>
        </p>
        <p>
          消费占比 <b>约 {{ percent(i).toFixed(1) }}%</b>
        </p>
        <!-- 零元隐藏：仅当开启餐位费或附加费时才动态出现，避免视觉噪音 -->
        <p v-if="bill.Service[i] > 0" style="color: #1d4ed8; font-weight: 600">
          餐位/附加费 <b>+{{ money(bill.Service[i]) }}</b>
        </p>
        <p v-if="bill.Adjust?.[i]" style="color: #0b704e; font-weight: 600">
          含分厘尾差
          <b>{{ bill.Adjust[i] > 0 ? "+" : "" }}{{ money(bill.Adjust[i]) }}</b>
        </p>

        <details>
          <summary :aria-label="m.Name + '的消费明细'">查看明细</summary>
          <p>
            餐品小计 <b>{{ money(gross[i]) }}</b>
          </p>
          <p v-if="bill.Service[i]">
            餐位和附加费 <b>+{{ money(bill.Service[i]) }}</b>
          </p>
          <p v-if="bill.Rebate[i]">
            优惠和抹零 <b>−{{ money(bill.Rebate[i]) }}</b>
          </p>
          <template v-for="(l, k) in bill.Lines" :key="k">
            <p v-if="bill.Shares[k][i]">
              {{ l.Name }}{{ l.Units ? " × " + l.Weights[i] : ""
              }}<b>{{ money(bill.Shares[k][i]) }}</b>
            </p>
          </template>
        </details>
      </article>
    </div>
  </div>
</template>

<style scoped>
.wall {
  margin-top: 4px;
}
.wall > .row > span {
  color: #60665d;
  font-size: 12.5px;
}
.ribbon {
  display: flex;
  gap: 3px;
  height: 8px;
  border-radius: 10px;
  overflow: hidden;
  margin: 10px 0 12px;
}
.ribbon span {
  min-width: 0;
  border-radius: 999px;
  transition:
    width 280ms cubic-bezier(0.2, 0, 0, 1),
    opacity 200ms;
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(185px, 100%), 1fr));
  gap: 10px;
}
article {
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  border: 1px solid var(--line);
  border-top: 3px solid var(--accent);
  padding: 14px 12px 12px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--accent) 5%, white),
    white 65%
  );
}
article h2 {
  font-size: 25px;
  margin: 8px 0 6px;
}
p {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: 12.5px;
}
p b {
  white-space: nowrap;
  color: #30382c;
}
.change {
  color: var(--accent);
}
details {
  border-top: 1px dashed var(--line);
  margin-top: auto;
  padding-top: 8px;
}
summary {
  padding: 4px 0 0;
  font-size: 12px;
  color: #6c665b;
  cursor: pointer;
}
</style>
