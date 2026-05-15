import { defineConfig, loadEnv, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

/**
 * A Vite plugin that handles the /api/signed-url endpoint
 * during development - mirrors the Next.js API route from the original project.
 */
function apiPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'api-signed-url',
    configureServer(server) {
      server.middlewares.use('/api/signed-url', async (_req, res) => {
        const agentId = env.AGENT_ID || env.VITE_AGENT_ID
        const apiKey = env.XI_API_KEY || env.VITE_XI_API_KEY

        if (!agentId) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'AGENT_ID is not set' }))
          return
        }

        if (!apiKey) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'XI_API_KEY is not set' }))
          return
        }

        try {
          const response = await fetch(
            `https://api.elevenlabs.io/v1/convai/conversation/get_signed_url?agent_id=${agentId}`,
            {
              method: 'GET',
              headers: {
                'xi-api-key': apiKey,
              },
            }
          )

          if (!response.ok) {
            throw new Error('Failed to get signed URL')
          }

          const data = await response.json()
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ signedUrl: data.signed_url }))
        } catch (error) {
          console.error('Error:', error)
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Failed to get signed URL' }))
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Load env variables including VITE_ prefixed ones
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [vue(), apiPlugin(env)],
  }
})
