// Провайдеры нейросетей. kind: gemini | openai (совместимый) | anthropic. vision: умеет ли читать скриншоты.
const PROVIDERS = [
  { id: 'gemini', label: 'Google Gemini', kind: 'gemini', url: '', model: 'gemini-2.5-flash', vision: true, audio: true },
  { id: 'openai', label: 'OpenAI', kind: 'openai', url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini', vision: true },
  { id: 'anthropic', label: 'Claude (Anthropic)', kind: 'anthropic', url: 'https://api.anthropic.com/v1/messages', model: 'claude-3-5-haiku-latest', vision: true },
  { id: 'groq', label: 'Groq', kind: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', model: 'meta-llama/llama-4-scout-17b-16e-instruct', vision: true },
  { id: 'openrouter', label: 'OpenRouter', kind: 'openai', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openrouter/free', vision: true },
  { id: 'mistral', label: 'Mistral', kind: 'openai', url: 'https://api.mistral.ai/v1/chat/completions', model: 'mistral-small-latest', vision: true },
  { id: 'xai', label: 'xAI Grok', kind: 'openai', url: 'https://api.x.ai/v1/chat/completions', model: 'grok-4-fast', vision: true },
  { id: 'deepseek', label: 'DeepSeek', kind: 'openai', url: 'https://api.deepseek.com/chat/completions', model: 'deepseek-chat', vision: false },
  { id: 'together', label: 'Together AI', kind: 'openai', url: 'https://api.together.xyz/v1/chat/completions', model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', vision: false },
  { id: 'cerebras', label: 'Cerebras', kind: 'openai', url: 'https://api.cerebras.ai/v1/chat/completions', model: 'llama-3.3-70b', vision: false },
  { id: 'sambanova', label: 'SambaNova', kind: 'openai', url: 'https://api.sambanova.ai/v1/chat/completions', model: 'Meta-Llama-3.3-70B-Instruct', vision: false },
  { id: 'nvidia', label: 'NVIDIA NIM', kind: 'openai', url: 'https://integrate.api.nvidia.com/v1/chat/completions', model: 'meta/llama-3.3-70b-instruct', vision: false },
  { id: 'perplexity', label: 'Perplexity', kind: 'openai', url: 'https://api.perplexity.ai/chat/completions', model: 'sonar', vision: false },
  { id: 'ollama', label: 'Ollama (локально)', kind: 'openai', url: 'http://localhost:11434/v1/chat/completions', model: 'llama3.2-vision', vision: true, local: true },
  { id: 'lmstudio', label: 'LM Studio (локально)', kind: 'openai', url: 'http://localhost:1234/v1/chat/completions', model: '', vision: true, local: true },
  { id: 'custom', label: 'Свой (OpenAI-совместимый)', kind: 'openai', url: '', model: '', vision: true, local: true }
];

const keyOf = s => ((s.keys && s.keys[s.provider]) || s.apiKey || '').trim();

function resolve(s) {
  const p = PROVIDERS.find(x => x.id === s.provider) || PROVIDERS[0];
  const vision = typeof s.vision === 'boolean' && (p.id === 'custom' || p.local) ? s.vision : p.vision;
  return { ...p, url: (s.url || '').trim() || p.url, model: (s.model || '').trim() || p.model, key: keyOf(s), vision, needsKey: !p.local };
}

module.exports = { PROVIDERS, resolve, keyOf };
