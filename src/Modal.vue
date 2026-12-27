<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from "vue";
import { X } from "lucide-vue-next";
defineProps<{ title: string; wide?: boolean }>();
defineEmits(["close"]);
const box = ref<HTMLDialogElement>();
onMounted(() => box.value?.showModal());
onBeforeUnmount(() => box.value?.close());
</script>
<template>
  <Teleport to="body"
    ><dialog
      ref="box"
      class="pop"
      :class="{ wide }"
      :aria-label="title"
      @cancel.prevent="$emit('close')"
      @click.self="$emit('close')"
    >
      <div class="inside">
        <div class="row">
          <h2>{{ title }}</h2>
          <button
            type="button"
            aria-label="关闭"
            class="x end"
            @click="$emit('close')"
          >
            <X />
          </button>
        </div>
        <slot />
      </div></dialog
  ></Teleport>
</template>
