import React, {useLayoutEffect, useRef, useState} from 'react';
import {useSRAgentAPI, useSRSessionEvents, useSRRunAPI, useSRComposer, useSRCommand, useSRLocale, useSRPlugin, useSRSession, useSRUI} from '@sillyrealms/sdk';
import messages from '../messages.json';
import promptParts from './promptParts';
import manualSuggestions from './manualSuggestions.js';
import generationTools from './generation.js';
import defaults from '../defaults.json';

const generation = generationTools();
const styles = `
.sr-action-suggestions {
  --gutter: clamp(16px, 4%, 32px);
  --ink: var(--reading-text, var(--text));
  --muted: var(--reading-muted, var(--text-muted));
  --paper: var(--reading-surface, var(--surface));
  --tint: var(--accent, var(--ink));
  --edge: color-mix(in srgb, var(--ink) 10%, transparent);
  width: min(680px, calc(100% - var(--gutter) - var(--gutter)));
  margin: 24px auto 16px;
  color: var(--ink);
  font-family: var(--font-ui, system-ui, sans-serif);
}
.sr-action-suggestions .suggestion-card {
  padding: 8px;
  border: 1px solid var(--edge);
  border-radius: 20px;
  background: var(--paper);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 12%), 0 4px 16px rgb(0 0 0 / 6%);
}
@supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)) {
  .sr-action-suggestions .suggestion-card {
    background:
      radial-gradient(ellipse 75% 60% at 0 0, color-mix(in srgb, var(--tint) 10%, transparent), transparent),
      linear-gradient(150deg, rgb(255 255 255 / 5%), transparent 55%),
      color-mix(in srgb, var(--paper) 70%, transparent);
    -webkit-backdrop-filter: blur(24px) saturate(150%);
    backdrop-filter: blur(24px) saturate(150%);
  }
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
  .sr-action-suggestions .suggestion-card {
    background: var(--paper); -webkit-backdrop-filter: none; backdrop-filter: none;
  }
}
.sr-action-suggestions .suggestion-header,
.sr-action-suggestions li { display: flex; align-items: center; gap: 4px; }
.sr-action-suggestions .suggestion-header { justify-content: space-between; padding-inline-start: 12px; }
.sr-action-suggestions h2 {
  display: flex; align-items: center; gap: 8px; margin: 0;
  font: 600 14px/1.5 var(--font-ui, system-ui, sans-serif); color: var(--ink);
}
.sr-action-suggestions h2 svg { color: var(--tint); }
.sr-action-suggestions ul { margin: 0; padding: 0; list-style: none; }
.sr-action-suggestions li { position: relative; padding-block: 2px; }
.sr-action-suggestions li + li::before {
  content: ""; position: absolute; inset: 0 12px auto; height: 1px; background: var(--edge);
}
.sr-action-suggestions button {
  font: inherit; border: 0; padding: 0; border-radius: 12px; background: transparent; color: inherit; cursor: pointer;
}
.sr-action-suggestions .suggestion-text {
  flex: 1; min-width: 0; min-height: 44px; padding: 10px 12px; text-align: start;
  font-size: var(--sr-story-font-size, 16px); line-height: 1.65; font-weight: 400; overflow-wrap: anywhere;
}
.sr-action-suggestions .suggestion-refresh,
.sr-action-suggestions .suggestion-send {
  display: grid; place-items: center; flex: none; width: 40px; height: 40px;
  border-radius: 50%; color: var(--muted);
}
.sr-action-suggestions .suggestion-send svg { width: 18px; height: 18px; }
.sr-action-suggestions .suggestion-loading {
  display: flex; align-items: center; justify-content: center; gap: 12px;
  min-height: 72px; font-size: 14px; color: var(--muted);
}
.sr-action-suggestions .suggestion-loading::before {
  content: ""; width: 14px; height: 14px; flex: none;
  border: 2px solid var(--edge); border-inline-start-color: var(--tint); border-radius: 50%;
}
.sr-action-suggestions button:disabled { cursor: default; }
.sr-action-suggestions [aria-busy=true] .suggestion-refresh { color: var(--tint); }
.sr-action-suggestions [aria-busy=true] ul { opacity: .65; }
.sr-action-suggestions [role=alert] { display: block; padding: 8px 12px; color: var(--danger); }
.sr-action-suggestions [role=alert] button { text-decoration: underline; }
@media (hover: hover) {
  .sr-action-suggestions button:enabled:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
  .sr-action-suggestions button:enabled:hover svg { color: var(--tint); }
}
.sr-action-suggestions button:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
.sr-action-suggestions button:enabled:active { background: var(--edge); }
@media (max-width: 600px) {
  .sr-action-suggestions { --gutter: 14px; }
  .sr-action-suggestions .suggestion-header { padding-inline-start: 8px; }
  .sr-action-suggestions .suggestion-text { padding-inline: 8px 0; line-height: 1.55; }
  .sr-action-suggestions li + li::before { inset-inline: 8px; }
  .sr-action-suggestions .suggestion-send,.sr-action-suggestions .suggestion-refresh { width: 44px; height: 44px; }
}
@media (prefers-reduced-motion: no-preference) {
  .sr-action-suggestions .suggestion-loading::before,
  .sr-action-suggestions [aria-busy=true] .suggestion-refresh svg { animation: sr-suggestions-spin 900ms linear infinite; }
  .sr-action-suggestions button, .sr-action-suggestions ul { transition: background-color 150ms, opacity 150ms; }
}
@keyframes sr-suggestions-spin { to { transform: rotate(1turn); } }
`;

export default function ActionSuggestions() {
  const session = useSRSession(), {pluginData} = useSRPlugin();
  const agent = useSRAgentAPI(), runs = useSRRunAPI(), events = useSRSessionEvents(), composer = useSRComposer();
  const ui = useSRUI();
  const source = generation.source(session);
  const copy = messages[useSRLocale()];
  const currentCopy = useRef(copy);
  useLayoutEffect(() => { currentCopy.current = copy; }, [copy]);
  const lastArgs = useRef('');
  const [items,setItems] = useState<string[]>([]);
  const [pending,setPending] = useState(false);
  const [sending,setSending] = useState(false);
  const [error,setError] = useState<'tooLong'|'closed'|'sendFailed'|'readFailed'|'saveFailed'|'suggestionsConflict'|'newerSuggestions'|'refreshFailed'|null>(null);
  const [retry,setRetry] = useState(0);
  const storage = useRef<ReturnType<typeof manualSuggestions>|null>(null);
  const active = useRef<AbortController|null>(null);
  const shown = useRef<string|null>(null);
  const sendLock = useRef(false);
  useLayoutEffect(() => {
    const restore = new AbortController();
    function reset() {
      storage.current = source ? manualSuggestions(runs, session.thread.latestRunId, session.runtimeConfig, generation.suggestionItems) : null;
      const prior = active.current;
      active.current = null;
      shown.current = null;
      lastArgs.current = '';
      prior?.abort();
      setItems([]); setPending(false); setError(null);
    }
    reset();
    const target = storage.current;
    if (target) void target.read(restore.signal).then(record => {
      if (restore.signal.aborted || storage.current !== target) return;
      shown.current = record.items.length ? source : null;
      setItems(record.items);
      setError(record.error ?? null);
    });
    const off = events.subscribe(['run.created','run.settled','run.deleted'], event => {
      if ('threadId' in event.data && event.data.threadId !== 'main') return;
      if (event.event === 'run.settled' && (event.data.status !== 'stopped' || event.data.runId !== session.thread.latestRunId)) return;
      restore.abort();
      reset();
    });
    return () => {
      off();
      restore.abort();
      storage.current = null;
      active.current?.abort();
      active.current = null;
      shown.current = null;
    };
  }, [source, events, runs, retry]);
  const disabledReason = session.thread.status !== 'idle' || !session.thread.latestRunId
    ? {default:'等待剧情就绪',translations:{en:'Wait for the story',ja:'物語の準備中'}}
    : source ? undefined : {default:'请先选择预设和文本模型',translations:{en:'Select a preset and text model',ja:'プリセットとテキストモデルを選択してください'}};
  useSRCommand({
    id:'suggest',
    title:{default:'行动建议',translations:{en:'Action suggestions',ja:'行動の提案'}},
    description:{default:'根据当前剧情生成可选行动',translations:{en:'Suggest next actions based on the current scene',ja:'現在の場面に合う行動を提案'}},
    placeholder:{default:'输入额外要求（可选）',translations:{en:'Optional instructions',ja:'追加の条件（任意）'}},
    color:'#0F766E',
    disabledReason,
    execute({rawArgs, signal}) {
      ui.reveal('suggestions');
      return generate(rawArgs, signal);
    },
  });
  async function generate(rawArgs:string, signal?:AbortSignal) {
    const agentId = 'sillyrealms/action-suggestions#suggestions';
    const target = storage.current;
    if (!target || !source || active.current || sendLock.current) return;
    const request = new AbortController();
    active.current = request;
    const lifetime = signal ? AbortSignal.any([request.signal,signal]) : request.signal;
    const valid = () => active.current === request && !lifetime.aborted;
    setPending(true); setError(null);
    try {
      const record = await target.read(lifetime);
      if (!valid()) return;
      if (record.error) { setError(record.error); return; }
      const row = await pluginData.get(defaults.address);
      if (!valid()) return;
      const template = row ? row.value : defaults.promptTemplate;
      if (typeof template !== 'string') throw Error(currentCopy.current.invalidTemplate);
      let input = '';
      for (const {text} of promptParts(template,rawArgs)) {
        if (input.length + text.length > 100000) throw Error(currentCopy.current.promptTooLong);
        input += text;
      }
      if (!input.trim()) throw Error(currentCopy.current.emptyPrompt);
      const result = await generation.generate(agent, agentId, input, lifetime);
      if (!valid()) return;
      if (result === null) throw Error(currentCopy.current.incomplete);
      const suggestions = generation.suggestions(result,currentCopy.current.invalidResult);
      const saved = await target.save(suggestions, record.version, lifetime);
      if (!valid()) return;
      if (saved.error !== 'readFailed') {
        shown.current = saved.items.length ? source : null;
        if (!saved.error) lastArgs.current = rawArgs;
        else if (saved.error === 'suggestionsConflict') lastArgs.current = '';
        setItems(saved.items);
      }
      setError(saved.error ?? null);
    } catch (cause) {
      if (!valid()) return;
      if (signal) throw cause;
      setError('refreshFailed');
    } finally {
      if (active.current===request) { active.current=null; setPending(false); }
    }
  }
  function available() {
    return source && shown.current === source && !sendLock.current && !active.current;
  }
  async function send(text:string) {
    const agentId = session.runtimeConfig.agentId;
    if (!agentId || !available()) return;
    sendLock.current=true; setSending(true); setError(null);
    function accepted() {
      if (shown.current !== source) return;
      shown.current=null;
      setItems([]);
    }
    try {
      await agent.run({agentId,threadId:'main',input:text}, {onAccepted:accepted});
      accepted();
    } catch {
      if (shown.current === source) setError('sendFailed');
    } finally {
      sendLock.current=false; setSending(false);
    }
  }
  if (!items.length && !pending && !error) return null;
  return <section className="sr-action-suggestions" aria-label={copy.title}>
    <style>{styles}</style>
    {(pending || items.length > 0) && <div className="suggestion-card" aria-busy={pending}>
      {!items.length ? (
        <div className="suggestion-loading" role="status">
          {copy.generating}
        </div>
      ) : <div className="suggestion-results">
        <div className="suggestion-header">
          <h2>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M10 3c1.3 7.2 2.8 8.7 10 10-7.2 1.3-8.7 2.8-10 10-1.3-7.2-2.8-8.7-10-10 7.2-1.3 8.7-2.8 10-10ZM19 0c.6 3.6 1.4 4.4 5 5-3.6.6-4.4 1.4-5 5-.6-3.6-1.4-4.4-5-5 3.6-.6 4.4-1.4 5-5Z"/>
            </svg>
            {copy.title}
          </h2>
          <button type="button" className="suggestion-refresh" title={copy.refresh}
            aria-label={pending ? copy.generating : copy.refresh} disabled={pending || sending || !source}
            onClick={()=>{if (available()) void generate(lastArgs.current);}}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 10a8.2 8.2 0 0 0-14-4L3.5 9m0-5v5h5M4 14a8.2 8.2 0 0 0 14 4l2.5-3m0 5v-5h-5"/>
            </svg>
          </button>
        </div>
        <ul>{items.map(text => <li key={text}>
          <button type="button" className="suggestion-text" disabled={pending || sending} onClick={async()=>{
            if (!available()) return;
            setError(null);
            const result=await composer.setDraft(text);
            if (shown.current !== source) return;
            if (!result.ok) setError(result.reason==='draft_too_long' ? 'tooLong' : 'closed');
          }}>{text}</button>
          <button type="button" className="suggestion-send" title={copy.send} aria-label={copy.sendItem+text}
            disabled={pending || sending || session.thread.status!=='idle'} onClick={()=>void send(text)}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12h15m-6-6 6 6-6 6"/></svg>
          </button>
        </li>)}</ul>
      </div>}
    </div>}
    {error && <small role="alert">{copy[error]} {error === 'readFailed' &&
      <button type="button" onClick={()=>setRetry(n=>n+1)}>{copy.retry}</button>}</small>}
  </section>;
}
