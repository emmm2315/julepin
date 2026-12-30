<script setup lang="ts">
import Face from "./Face.vue";
import { computed } from "vue";
import { money, sum, type Bill, type Member } from "./shared";
const props = defineProps<{ bill: Bill; members: Member[]; prior?: Bill }>();
const colors = ["#ce4a21", "#355ca8", "#17765c"];
const gross = computed(() =>
  props.members.map((_, i) => sum(props.bill.Shares.map((row) => row[i]))),
);
const percent = (i: number) => (100 * gross.value[i]) / props.bill.Total;
</script>
<template>
  <div class="wall">
    <div class="row">
      <h2>分摊凭证</h2>
      <span class="end">按餐品原价计算消费占比</span>
    </div>
    <div class="ribbon" aria-hidden="true">
      <span
        v-for="(m, i) in members"
        :style="{
          width: percent(i) + '%',
          background: colors[i % colors.length],
        }"
      />
    </div>
    <div class="cards">
      <article
        v-for="(m, i) in members"
        :style="{ '--accent': colors[i % colors.length] }"
      >
        <div class="row">
          <Face :i="i" /><strong>{{ m.Name }}</strong
          ><span class="end">{{ percent(i).toFixed(1) }}%</span>
        </div>
        <h2>{{ money(bill.Due[i]) }}</h2>
        <small
          >{{ gross[i] >= bill.Due[i] ? "较菜价少付" : "较菜价多付" }}
          {{ money(Math.abs(gross[i] - bill.Due[i])) }}</small
        >
        <div class="seal" v-if="bill.Lucky === i + 1">
          {{ bill.Stamp }}<br />{{ (bill.Adjust?.[i] || 0) > 0 ? "+" : ""
          }}{{ money(bill.Adjust?.[i] || 0) }}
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
          餐品小计 <b>{{ money(gross[i]) }}</b>
        </p>
        <p>
          餐位和附加费 <b>+{{ money(bill.Service[i]) }}</b>
        </p>
        <p>
          优惠和抹零 <b>−{{ money(bill.Rebate[i]) }}</b>
        </p>
        <p v-if="bill.Adjust?.[i]">
          已含尾差 <b>{{ money(bill.Adjust[i]) }}</b>
        </p>
        <details>
          <summary :aria-label="m.Name + '的消费明细'">消费明细</summary>
          <template v-for="(l, k) in bill.Lines"
            ><p v-if="bill.Shares[k][i]">
              {{ l.Name }}{{ l.Units ? " × " + l.Weights[i] : ""
              }}<b>{{ money(bill.Shares[k][i]) }}</b>
            </p></template
          >
        </details>
      </article>
    </div>
  </div>
</template>
<style scoped>
.wall {
  margin-top: 22px;
}
.wall span {
  color: #60665d;
  font-size: 13px;
}
.ribbon {
  display: flex;
  gap: 2px;
  height: 7px;
  border-radius: 10px;
  overflow: hidden;
  margin: 14px 0;
}
.ribbon span {
  min-width: 0;
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(193px, 100%), 1fr));
  gap: 12px;
}
article {
  border-radius: 13px;
  border: 1px solid var(--line);
  border-top: 3px solid var(--accent);
  padding: 14px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--accent) 6%, white),
    white 65%
  );
}
.initial {
  border-radius: 50%;
  color: white;
  background: var(--accent);
  min-width: 30px;
  text-align: center;
  line-height: 30px;
}
article h2 {
  font-size: 23px;
  margin: 10px 0;
}
p {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: 13px;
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
  margin-top: 12px;
}
summary {
  padding-bottom: 0;
}
</style>
