<template>
  <div class="convai-root">
    <BackgroundAura />

    <div class="convai-center">
      <!-- Status Text -->
      <div class="status-text">
        <h2>
          <template v-if="isConnected">
            <template v-if="isSpeaking">
              <div class="status-message">
                {{ agentMessage || 'Agent is speaking...' }}
              </div>
            </template>
            <template v-else>
              Agent is listening
            </template>
          </template>
          <template v-else>
            Disconnected
          </template>
        </h2>
      </div>

      <!-- Agent Avatar -->
      <div
        class="agent-avatar"
        :class="isConnected ? 'agent-avatar--connected' : 'agent-avatar--disconnected'"
      >
        <img src="/nega.png" alt="Agent Avatar" />
      </div>

      <!-- Live Waveform -->
      <div class="waveform-container">
        <LiveWaveform
          :active="isConnected"
          :conversation="conversation"
          :height="60"
          class="fade-in"
        />
      </div>
    </div>

    <!-- Action Buttons -->
    <div class="convai-actions">
      <button
        v-if="!isConnected"
        class="btn btn-outline btn-lg btn-rounded"
        :disabled="isConnected || isLoading"
        @click="startConversation"
      >
        <span v-if="isLoading" class="btn-loading">
          <span class="spinner"></span>
          Starting...
        </span>
        <span v-else>Start conversation</span>
      </button>

      <button
        v-else
        class="btn btn-destructive btn-lg btn-rounded"
        :disabled="!isConnected"
        @click="endConversation"
      >
        End conversation
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, shallowRef, computed, watch } from 'vue'
import { Conversation } from '@elevenlabs/client'
import { toast } from 'vue-sonner'
import BackgroundAura from './BackgroundAura.vue'
import LiveWaveform from './LiveWaveform.vue'

const agentMessage = ref('')
const status = ref<'connected' | 'connecting' | 'disconnected'>('disconnected')
const isSpeaking = ref(false)
const isStarting = ref(false)
const conversation = shallowRef<Awaited<ReturnType<typeof Conversation.startSession>> | null>(null)

const isConnected = computed(() => status.value === 'connected')
const isConnecting = computed(() => status.value === 'connecting')
const isLoading = computed(() => isStarting.value || isConnecting.value)

// Clear agent message when not speaking
watch(isSpeaking, (speaking) => {
  if (!speaking) {
    agentMessage.value = ''
  }
})

async function getSignedUrl(): Promise<string> {
  const response = await fetch('/api/signed-url')
  if (!response.ok) {
    throw Error('Failed to get signed url')
  }
  const data = await response.json()
  return data.signedUrl
}

async function startConversation() {
  isStarting.value = true
  try {
    const signedUrl = await getSignedUrl()
    status.value = 'connecting'

    conversation.value = await Conversation.startSession({
      signedUrl,
      onConnect: () => {
        console.log('>>> [ElevenLabs] onConnect fired')
        status.value = 'connected'
      },
      onDisconnect: () => {
        console.log('>>> [ElevenLabs] onDisconnect fired')
        status.value = 'disconnected'
        isSpeaking.value = false
        conversation.value = null
      },
      onError: (error: unknown) => {
        console.error('>>> [ElevenLabs] onError fired:', error)
        toast.error('An error occurred during the conversation')
      },
      onModeChange: (mode: { mode: string }) => {
        console.log('>>> [ElevenLabs] onModeChange fired:', mode)
        isSpeaking.value = mode.mode === 'speaking'
      },
      onMessage: (message: any) => {
        console.log('>>> [ElevenLabs] onMessage fired:', message)
        if (message.source === 'ai' || message.role === 'agent') {
          agentMessage.value = message.message || message.text || ''
        }
      },
    })
    console.log('>>> [ElevenLabs] Session started successfully')
  } catch (error) {
    console.error('>>> [ElevenLabs] catch block:', error)
    toast.error('Failed to start conversation')
    status.value = 'disconnected'
  } finally {
    console.log('>>> [ElevenLabs] finally block')
    isStarting.value = false
  }
}

async function endConversation() {
  console.trace('>>> endConversation called')
  if (conversation.value) {
    await conversation.value.endSession()
    conversation.value = null
  }
  status.value = 'disconnected'
  isSpeaking.value = false
}
</script>
