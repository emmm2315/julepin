<script setup lang="ts">
import { ref, watch, useId, onMounted } from "vue";
import { parseMoney } from "./shared";
defineOptions({ inheritAttrs: false });
const cents = defineModel<number>({ required: true });
const invalidText = defineModel<string>("invalidText");
const props = defineProps<{ zero?: boolean }>();
const issue = ref("");
const messageId = useId();
const input = ref<HTMLInputElement>();
const display = () =>
  cents.value === 0 && !props.zero ? "" : String(cents.value / 100);
const raw = ref(invalidText.value ?? display());
onMounted(() => {
  if (invalidText.value !== undefined && input.value) update(input.value);
});
function reset() {
  raw.value = display();
  issue.value = "";
  invalidText.value = undefined;
  input.value?.setCustomValidity("");
}
defineExpose({ reset, issue });
watch(cents, () => {
  if (parseMoney(raw.value, props.zero).cents !== cents.value || issue.value)
    reset();
});
function update(el: HTMLInputElement) {
  raw.value = el.value;
  const value = parseMoney(raw.value, props.zero);
  issue.value = value.error;
  el.setCustomValidity(issue.value);
  invalidText.value = issue.value ? raw.value : undefined;
  if (!issue.value) cents.value = value.cents;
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
