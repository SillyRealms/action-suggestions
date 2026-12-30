// A change of narrative target also invalidates pending suggestions and their send action.
function source(session) {
  const config = session?.runtimeConfig;
  if (session?.thread.status !== 'idle' || !session.thread.latestRunId || !config.agentId || !config.apiModelConfigId) return null;
  return JSON.stringify([session.thread.latestRunId, config.agentId, config.apiModelConfigId, config.thinkingLevel]);
}

async function generate(agent, agentId, input, signal) {
  signal.throwIfAborted();
  if (typeof input !== 'string' || !input.trim() || input.length > 100000) throw Error('INVALID_TEXT');
  const result = await agent.execute({
    agentId, threadId: 'main', input,
  }, {signal});
  signal.throwIfAborted();
  return result.finishReason === 'stop' ? result.text : null;
}

function suggestions(text, invalidResult) {
  const body = text.trim();
  const fenced = /^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i.exec(body);
  let items;
  try { items = JSON.parse(fenced ? fenced[1] : body); } catch { throw Error(invalidResult); }
  return suggestionItems(items, invalidResult);
}

function suggestionItems(items, invalidResult) {
  if (!Array.isArray(items) || !items.length || !items.every(item =>
    typeof item === 'string' && item.trim() && !/[\r\n\u2028\u2029]/u.test(item.trim())))
    throw Error(invalidResult);
  return [...new Set(items.map(item => item.trim()))];
}

export default function generation() { return {source, generate, suggestions, suggestionItems}; }
