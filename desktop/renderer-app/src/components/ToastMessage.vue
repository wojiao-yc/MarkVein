<template>
  <div v-if="toast.show" class="toast" role="status" aria-live="polite">{{ toast.text }}</div>
</template>

<script setup>
defineProps({
  toast: {
    type: Object,
    required: true
  }
});
</script>
