export function loadConfig(env = process.env) {
  const mode = env.APP_MODE ?? 'offline';
  const integer = (name, fallback, min, max) => {
    const raw = env[name] ?? String(fallback);
    if (!/^\d+$/.test(raw) || Number(raw) < min || Number(raw) > max) {
      throw new Error(`Invalid ${name}`);
    }
    return Number(raw);
  };
  const config = {
    mode,
    host: env.APP_HOST ?? '127.0.0.1',
    port: integer('APP_PORT', 3000, 0, 65535),
    provider: env.LLM_PROVIDER ?? 'mock',
    model: env.LLM_MODEL ?? 'gpt-6-luna',
    reasoningEffort: env.LLM_REASONING_EFFORT ?? 'none',
    apiKey: mode === 'twilio' ? env.OPENAI_API_KEY ?? '' : '',
    authToken: mode === 'twilio' ? env.TWILIO_AUTH_TOKEN ?? '' : '',
    publicOrigin: env.PUBLIC_ORIGIN ?? '',
    llmTimeoutMs: integer('LLM_TIMEOUT_MS', 4000, 10, 15000),
    maxSessions: integer('MAX_SESSIONS', 8, 1, 100),
    idleMs: integer('SESSION_IDLE_MS', 90000, 1000, 600000),
    playbackTimeoutMs: integer('PLAYBACK_TIMEOUT_MS', 60000, 1000, 180000),
    maxMs: integer('SESSION_MAX_MS', 600000, 1000, 1800000)
  };
  if (!['offline', 'twilio'].includes(config.mode)) throw new Error('Invalid APP_MODE');
  if (!['mock', 'openai'].includes(config.provider)) throw new Error('Invalid LLM_PROVIDER');
  if (!config.model.trim() || config.model.length > 128) throw new Error('Invalid LLM_MODEL');
  if (!['', 'none', 'low', 'medium', 'high', 'xhigh', 'max'].includes(config.reasoningEffort)) throw new Error('Invalid LLM_REASONING_EFFORT');
  if (config.mode === 'offline' && (config.host !== '127.0.0.1' || config.provider !== 'mock')) {
    throw new Error('Offline mode requires APP_HOST=127.0.0.1 and LLM_PROVIDER=mock');
  }
  if (config.mode === 'twilio') {
    if (config.provider !== 'openai' || !config.apiKey || !config.authToken) {
      throw new Error('Twilio mode requires OpenAI and existing OPENAI_API_KEY / TWILIO_AUTH_TOKEN');
    }
    let origin;
    try { origin = new URL(config.publicOrigin); } catch { throw new Error('Invalid PUBLIC_ORIGIN'); }
    if (origin.protocol !== 'https:' || origin.origin !== config.publicOrigin || origin.username || origin.password) {
      throw new Error('PUBLIC_ORIGIN must be an exact HTTPS origin without a trailing slash');
    }
  }
  return Object.freeze(config);
}
