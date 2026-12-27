<script setup lang="ts">
import { ref, watch, useId } from "vue";
defineOptions({ inheritAttrs: false });
const cents = defineModel<number>({ required: true });
const props = defineProps<{ zero?: boolean }>();
const issue = ref("");
const messageId = useId();
const input = ref<HTMLInputElement>();
const display = () =>
  cents.value === 0 && !props.zero ? "" : String(cents.value / 100);
const raw = ref(display());
watch(cents, () => {
  if (
    (Number(raw.value) * 100 !== cents.value &&
      Math.round(Number(raw.value) * 100) !== cents.value) ||
    issue.value
  ) {
    raw.value = display();
    issue.value = "";
    input.value?.setCustomValidity("");
  }
});
function update(el: HTMLInputElement) {
  raw.value = el.value;
  issue.value = !/^\d+(\.\d{1,2})?$/.test(raw.value)
    ? "请输入金额，最多两位小数"
    : Number(raw.value) > 100000
      ? "金额不能超过 10 万元"
      : !props.zero && Number(raw.value) === 0
        ? "金额必须大于零"
        : "";
  el.setCustomValidity(issue.value);
  if (!issue.value) cents.value = Math.round(Number(raw.value) * 100);
}
</script>
<template>
  <input
    ref="input"
    v-bind="$attrs"
    inputmode="decimal"
    required
    :value="raw"
    placeholder="0.00"
    :aria-invalid="!!issue"
    :aria-describedby="issue ? messageId : undefined"
    @input="update($event.target as HTMLInputElement)"
    @invalid="update($event.target as HTMLInputElement)"
  /><span v-if="issue" :id="messageId" class="field-error" role="alert">{{
    issue
  }}</span>
</template>
