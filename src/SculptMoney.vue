<!--
  ============================================================================
  【P07–P09 专属组件 · Apple Wallet 瓷白雕塑金额字阶 + 平滑滚动动画 / DO NOT OVERWRITE】
  负责人：P07–P09 设计者（核票 / 分账 / 优惠与彩蛋）
  说明：
  1. 实现「整数加粗 + 小数轻盈减淡」金融排版，DOM 内无缝拼接保持 innerText === "¥76.69"。
  2. 内置 260ms cubic-out 数值平滑滚动动画（自动遵循 prefers-reduced-motion）。
  ============================================================================
-->
<script setup lang="ts">
import { computed, ref, watch, onUnmounted } from "vue";
import { splitMoneyParts } from "./p07-p09-kit";

const props = defineProps<{
  cents: number;
  prefix?: string;
  noRoll?: boolean;
}>();

const displayed = ref(props.cents);
let rafId: number | null = null;

watch(
  () => props.cents,
  (target, prev) => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    const reduced =
      props.noRoll ||
      typeof window === "undefined" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || prev === undefined || prev === target) {
      displayed.value = target;
      return;
    }
    const from = displayed.value;
    const start = performance.now();
    const dur = 240;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 3);
      displayed.value = Math.round(from + (target - from) * eased);
      if (t < 1) rafId = requestAnimationFrame(tick);
      else {
        displayed.value = target;
        rafId = null;
      }
    };
    rafId = requestAnimationFrame(tick);
  },
);

onUnmounted(() => {
  if (rafId !== null) cancelAnimationFrame(rafId);
});

const parts = computed(() => splitMoneyParts(displayed.value));
</script>

<template>
  <span class="sc-money"
    ><span class="sc-yen">{{ prefix || "" }}{{ parts.sign }}¥</span
    ><span class="sc-int">{{ parts.intPart }}</span
    ><span class="sc-dec">.{{ parts.decPart }}</span></span
  >
</template>
