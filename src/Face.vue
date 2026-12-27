<script setup lang="ts">
defineProps<{ i: number }>();
</script>
<template>
  <img
    class="face"
    :src="'/' + ['Toto', 'Ming', 'Kiki', 'Jie', 'Sophie'][i % 5] + '.png'"
    alt=""
    :style="{
      background: ['#ffe2cd', '#ffdce4', '#dff1e8', '#d8eee1', '#f3e0fb'][
        i % 5
      ],
    }"
  />
</template>
