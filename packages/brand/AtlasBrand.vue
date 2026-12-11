<script setup lang="ts">
defineProps<{ compact?: boolean }>();
</script>
<template>
  <div class="atlas-brand" role="img" aria-label="Limosa Atlas">
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path d="M5 43 29 9 29 29 18 43Z" fill="var(--accent, #245c52)" />
      <path d="M35 9 59 43H46L35 29Z" fill="var(--accent, #245c52)" />
      <path d="m25 39 7-7 7 7-7 16Z" fill="#7b9d91" />
    </svg>
    <span v-if="!compact" class="atlas-wordmark"
      ><span class="atlas-company">Limosa</span><strong>Atlas</strong></span
    >
  </div>
</template>
<style scoped>
.atlas-brand {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  flex-shrink: 0;
  color: var(--ink, #243443);
}
.atlas-brand svg {
  width: 42px;
  height: 42px;
  flex-shrink: 0;
}
.atlas-wordmark {
  display: flex;
  flex-direction: column;
  gap: 1px;
  line-height: 1;
}
.atlas-company {
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.08em;
  color: var(--accent, #245c52);
}
.atlas-wordmark strong {
  font-size: 25px;
  font-weight: 650;
  letter-spacing: -0.035em;
}
@media (max-width: 760px) {
  .atlas-brand svg {
    width: 34px;
    height: 34px;
  }
  .atlas-wordmark {
    display: none;
  }
}
</style>
