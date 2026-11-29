<template>
  <v-app>
      <router-view />
      <!-- Only in a tab that opened the owner's payments preview link -->
      <p v-if="previewKey" class="payments-preview-note" role="status">
        Payments preview. You are seeing deposits as visitors will once they are live on your site. Close this tab to leave the preview.
      </p>
  </v-app>
</template>

<script lang="ts" setup>
import { previewKey } from '@/utils/paymentsPreview'
</script>

<style scoped>
.payments-preview-note {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 3000;
  margin: 0;
  padding: 10px 16px;
  background: #1f2933;
  color: #fff;
  font-size: 0.875rem;
  line-height: 1.4;
  text-align: center;
}
</style>
