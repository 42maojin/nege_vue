<template>
  <div
    class="waveform-wrapper"
    ref="containerRef"
    :style="{ height: heightStyle }"
    :aria-label="ariaLabel"
    role="img"
  >
    <div v-if="!active && !processing" class="waveform-idle-line"></div>
    <canvas ref="canvasRef" aria-hidden="true"></canvas>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'

interface Props {
  active?: boolean
  processing?: boolean
  deviceId?: string
  barWidth?: number
  barHeight?: number
  barGap?: number
  barRadius?: number
  barColor?: string
  fadeEdges?: boolean
  fadeWidth?: number
  height?: string | number
  sensitivity?: number
  smoothingTimeConstant?: number
  fftSize?: number
  historySize?: number
  updateRate?: number
  mode?: 'scrolling' | 'static'
  conversation?: any
}

const props = withDefaults(defineProps<Props>(), {
  active: false,
  processing: false,
  barWidth: 3,
  barHeight: 4,
  barGap: 1,
  barRadius: 1.5,
  fadeEdges: true,
  fadeWidth: 24,
  height: 64,
  sensitivity: 1,
  smoothingTimeConstant: 0.8,
  fftSize: 256,
  historySize: 60,
  updateRate: 30,
  mode: 'static',
})

const emit = defineEmits<{
  error: [error: Error]
  streamReady: [stream: MediaStream]
  streamEnd: []
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const containerRef = ref<HTMLDivElement | null>(null)

const heightStyle = computed(() =>
  typeof props.height === 'number' ? `${props.height}px` : props.height
)

const ariaLabel = computed(() => {
  if (props.active) return 'Live audio waveform'
  if (props.processing) return 'Processing audio'
  return 'Audio waveform idle'
})

// Internal state
let history: number[] = []
let analyser: AnalyserNode | null = null
let audioContext: AudioContext | null = null
let stream: MediaStream | null = null
let animationId = 0
let lastUpdate = 0
let processingAnimationId: number | null = null
let lastActiveData: number[] = []
let transitionProgress = 0
let staticBars: number[] = []
let needsRedraw = true
let gradientCache: CanvasGradient | null = null
let lastWidth = 0
let resizeObserver: ResizeObserver | null = null
let mainRafId: number | null = null

function setupCanvas() {
  const canvas = canvasRef.value
  const container = containerRef.value
  if (!canvas || !container) return

  resizeObserver = new ResizeObserver(() => {
    const rect = container.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1

    canvas.width = rect.width * dpr
    canvas.height = rect.height * dpr
    canvas.style.width = `${rect.width}px`
    canvas.style.height = `${rect.height}px`

    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.scale(dpr, dpr)
    }

    gradientCache = null
    lastWidth = rect.width
    needsRedraw = true
  })

  resizeObserver.observe(container)
}

function cleanupMicrophone() {
  if (stream) {
    stream.getTracks().forEach((track) => track.stop())
    stream = null
    emit('streamEnd')
  }
  if (audioContext && audioContext.state !== 'closed') {
    audioContext.close()
    audioContext = null
  }
  if (animationId) {
    cancelAnimationFrame(animationId)
    animationId = 0
  }
}

async function setupMicrophone() {
  try {
    const mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: props.deviceId
        ? {
            deviceId: { exact: props.deviceId },
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          }
        : {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
    })
    stream = mediaStream
    emit('streamReady', mediaStream)

    const AudioContextConstructor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ac = new AudioContextConstructor()
    const an = ac.createAnalyser()
    an.fftSize = props.fftSize
    an.smoothingTimeConstant = props.smoothingTimeConstant

    const source = ac.createMediaStreamSource(mediaStream)
    source.connect(an)

    audioContext = ac
    analyser = an
    history = []
  } catch (error) {
    emit('error', error as Error)
  }
}

function startProcessingAnimation() {
  let time = 0
  transitionProgress = 0

  const animateProcessing = () => {
    time += 0.03
    transitionProgress = Math.min(1, transitionProgress + 0.02)

    const processingData: number[] = []
    const barCount = Math.floor(
      (containerRef.value?.getBoundingClientRect().width || 200) / (props.barWidth + props.barGap)
    )

    if (props.mode === 'static') {
      const halfCount = Math.floor(barCount / 2)

      for (let i = 0; i < barCount; i++) {
        const normalizedPosition = (i - halfCount) / halfCount
        const centerWeight = 1 - Math.abs(normalizedPosition) * 0.4

        const wave1 = Math.sin(time * 1.5 + normalizedPosition * 3) * 0.25
        const wave2 = Math.sin(time * 0.8 - normalizedPosition * 2) * 0.2
        const wave3 = Math.cos(time * 2 + normalizedPosition) * 0.15
        const combinedWave = wave1 + wave2 + wave3
        const processingValue = (0.2 + combinedWave) * centerWeight

        let finalValue = processingValue
        if (lastActiveData.length > 0 && transitionProgress < 1) {
          const lastDataIndex = Math.min(i, lastActiveData.length - 1)
          const lastValue = lastActiveData[lastDataIndex] || 0
          finalValue =
            lastValue * (1 - transitionProgress) + processingValue * transitionProgress
        }

        processingData.push(Math.max(0.05, Math.min(1, finalValue)))
      }
    } else {
      for (let i = 0; i < barCount; i++) {
        const normalizedPosition = (i - barCount / 2) / (barCount / 2)
        const centerWeight = 1 - Math.abs(normalizedPosition) * 0.4

        const wave1 = Math.sin(time * 1.5 + i * 0.15) * 0.25
        const wave2 = Math.sin(time * 0.8 - i * 0.1) * 0.2
        const wave3 = Math.cos(time * 2 + i * 0.05) * 0.15
        const combinedWave = wave1 + wave2 + wave3
        const processingValue = (0.2 + combinedWave) * centerWeight

        let finalValue = processingValue
        if (lastActiveData.length > 0 && transitionProgress < 1) {
          const lastDataIndex = Math.floor((i / barCount) * lastActiveData.length)
          const lastValue = lastActiveData[lastDataIndex] || 0
          finalValue =
            lastValue * (1 - transitionProgress) + processingValue * transitionProgress
        }

        processingData.push(Math.max(0.05, Math.min(1, finalValue)))
      }
    }

    if (props.mode === 'static') {
      staticBars = processingData
    } else {
      history = processingData
    }

    needsRedraw = true
    processingAnimationId = requestAnimationFrame(animateProcessing)
  }

  animateProcessing()
}

function stopProcessingAnimation() {
  if (processingAnimationId) {
    cancelAnimationFrame(processingAnimationId)
    processingAnimationId = null
  }
}

function fadeToIdle() {
  const hasData = props.mode === 'static' ? staticBars.length > 0 : history.length > 0

  if (hasData) {
    let fadeProgress = 0
    const doFade = () => {
      fadeProgress += 0.03
      if (fadeProgress < 1) {
        if (props.mode === 'static') {
          staticBars = staticBars.map((value) => value * (1 - fadeProgress))
        } else {
          history = history.map((value) => value * (1 - fadeProgress))
        }
        needsRedraw = true
        requestAnimationFrame(doFade)
      } else {
        if (props.mode === 'static') {
          staticBars = []
        } else {
          history = []
        }
      }
    }
    doFade()
  }
}

function startAnimationLoop() {
  const canvas = canvasRef.value
  if (!canvas) return

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const animate = (currentTime: number) => {
    const rect = canvas.getBoundingClientRect()

    // Update audio data if active
    if (props.active && currentTime - lastUpdate > props.updateRate) {
      lastUpdate = currentTime

      // Try to get data from conversation object, otherwise fallback to analyser
      let outData: Uint8Array | undefined
      if (props.conversation) {
        try {
          outData = props.conversation.getOutputByteFrequencyData?.()
        } catch(e) {}
      }
      
      const dataArray = outData || (analyser ? new Uint8Array(analyser.frequencyBinCount) : null)
      if (analyser && !outData && dataArray) {
        analyser.getByteFrequencyData(dataArray)
      }

      if (dataArray) {

        if (props.mode === 'static') {
          const startFreq = Math.floor(dataArray.length * 0.05)
          const endFreq = Math.floor(dataArray.length * 0.4)
          const relevantData = dataArray.slice(startFreq, endFreq)

          const barCount = Math.floor(rect.width / (props.barWidth + props.barGap))
          const halfCount = Math.floor(barCount / 2)
          const newBars: number[] = []

          for (let i = halfCount - 1; i >= 0; i--) {
            const dataIndex = Math.floor((i / halfCount) * relevantData.length)
            const value = Math.min(1, (relevantData[dataIndex] / 255) * props.sensitivity)
            newBars.push(Math.max(0.05, value))
          }

          for (let i = 0; i < halfCount; i++) {
            const dataIndex = Math.floor((i / halfCount) * relevantData.length)
            const value = Math.min(1, (relevantData[dataIndex] / 255) * props.sensitivity)
            newBars.push(Math.max(0.05, value))
          }

          staticBars = newBars
          lastActiveData = newBars
        } else {
          let sum = 0
          const startFreq = Math.floor(dataArray.length * 0.05)
          const endFreq = Math.floor(dataArray.length * 0.4)
          const relevantData = dataArray.slice(startFreq, endFreq)

          for (let i = 0; i < relevantData.length; i++) {
            sum += relevantData[i]
          }
          const average = (sum / relevantData.length / 255) * props.sensitivity

          history.push(Math.min(1, Math.max(0.05, average)))
          lastActiveData = [...history]

          if (history.length > props.historySize) {
            history.shift()
          }
        }
        needsRedraw = true
      }
    }

    // Only redraw if needed
    if (!needsRedraw && !props.active) {
      mainRafId = requestAnimationFrame(animate)
      return
    }

    needsRedraw = props.active
    ctx.clearRect(0, 0, rect.width, rect.height)

    const computedBarColor =
      props.barColor ||
      (() => {
        const style = getComputedStyle(canvas)
        return style.color || '#000'
      })()

    const step = props.barWidth + props.barGap
    const barCount = Math.floor(rect.width / step)
    const centerY = rect.height / 2

    if (props.mode === 'static') {
      const dataToRender =
        props.processing || props.active
          ? staticBars
          : staticBars.length > 0
            ? staticBars
            : []

      for (let i = 0; i < barCount && i < dataToRender.length; i++) {
        const value = dataToRender[i] || 0.1
        const x = i * step
        const bh = Math.max(props.barHeight, value * rect.height * 0.8)
        const y = centerY - bh / 2

        ctx.fillStyle = computedBarColor
        ctx.globalAlpha = 0.4 + value * 0.6

        if (props.barRadius > 0) {
          ctx.beginPath()
          ctx.roundRect(x, y, props.barWidth, bh, props.barRadius)
          ctx.fill()
        } else {
          ctx.fillRect(x, y, props.barWidth, bh)
        }
      }
    } else {
      for (let i = 0; i < barCount && i < history.length; i++) {
        const dataIndex = history.length - 1 - i
        const value = history[dataIndex] || 0.1
        const x = rect.width - (i + 1) * step
        const bh = Math.max(props.barHeight, value * rect.height * 0.8)
        const y = centerY - bh / 2

        ctx.fillStyle = computedBarColor
        ctx.globalAlpha = 0.4 + value * 0.6

        if (props.barRadius > 0) {
          ctx.beginPath()
          ctx.roundRect(x, y, props.barWidth, bh, props.barRadius)
          ctx.fill()
        } else {
          ctx.fillRect(x, y, props.barWidth, bh)
        }
      }
    }

    // Apply edge fading
    if (props.fadeEdges && props.fadeWidth > 0 && rect.width > 0) {
      if (!gradientCache || lastWidth !== rect.width) {
        const gradient = ctx.createLinearGradient(0, 0, rect.width, 0)
        const fadePercent = Math.min(0.3, props.fadeWidth / rect.width)

        gradient.addColorStop(0, 'rgba(255,255,255,1)')
        gradient.addColorStop(fadePercent, 'rgba(255,255,255,0)')
        gradient.addColorStop(1 - fadePercent, 'rgba(255,255,255,0)')
        gradient.addColorStop(1, 'rgba(255,255,255,1)')

        gradientCache = gradient
        lastWidth = rect.width
      }

      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = gradientCache
      ctx.fillRect(0, 0, rect.width, rect.height)
      ctx.globalCompositeOperation = 'source-over'
    }

    ctx.globalAlpha = 1
    mainRafId = requestAnimationFrame(animate)
  }

  mainRafId = requestAnimationFrame(animate)
}

function stopAnimationLoop() {
  if (mainRafId) {
    cancelAnimationFrame(mainRafId)
    mainRafId = null
  }
}

// Watch active state
watch(
  () => props.active,
  async (active) => {
    if (active) {
      // await setupMicrophone()
    } else {
      cleanupMicrophone()
    }
  }
)

// Watch processing state
watch(
  [() => props.processing, () => props.active],
  ([processing, active]) => {
    stopProcessingAnimation()
    if (processing && !active) {
      startProcessingAnimation()
    } else if (!active && !processing) {
      fadeToIdle()
    }
  }
)

onMounted(() => {
  setupCanvas()
  startAnimationLoop()
})

onBeforeUnmount(() => {
  stopAnimationLoop()
  stopProcessingAnimation()
  cleanupMicrophone()
  if (resizeObserver) {
    resizeObserver.disconnect()
  }
})
</script>
