<template>
  <div class="layout-center">
    <ConvAI />
    <Toaster position="bottom-center" :rich-colors="true" />
  </div>
</template>

<script setup lang="ts">
import ConvAI from './components/ConvAI.vue'
import { Toaster } from 'vue-sonner'
</script>
