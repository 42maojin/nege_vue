# NEGA AI (Vue 3 版本)

基于 [ElevenLabs Conversational AI](https://elevenlabs.io/docs/product/introduction) 的语音对话应用，使用 Vue 3 + Vite 重构。

## 教程

详见 `doc` 目录下的图文教程

内置语音配置见 `public/American.mp3`

### Agent 描述提示词

Male voice, bright and powerful tone (no gravelly/no hoarseness), thick African American urban street New York accent, cocky and arrogant demeanor, tough sharp vibe, world-weary cynical tone with playful sarcasm, slight street slang infusion, crisp and clear enunciation for English grammar explanation, domineering and confident, keep urban street swag while speaking clearly

## 配置

1. 复制 `.env.example` 为 `.env`
2. 填入 `VITE_AGENT_ID` 和 `VITE_XI_API_KEY`

## 运行

```bash
npm install
npm run dev
```

## 查看更多

- [Conversational AI Tutorial](https://elevenlabs.io/docs/product/introduction)
- [Conversational AI SDK](https://elevenlabs.io/docs/libraries/conversational-ai-sdk-js)
