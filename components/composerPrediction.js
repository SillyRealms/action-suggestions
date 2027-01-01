// One listener per mounted session. Opening or returning to a turn only reads saved data.
export default function composerPrediction({sessionId, events, runs, agent, defaultPrompt, readSettings, validate, offer}) {
  const key = 'composerPrediction';
  let current, withdraw;
  let idle = false;

  function hide() {
    withdraw?.();
    withdraw = undefined;
  }

  function select(runId) {
    current?.task?.abort();
    hide();
    current = {runId, started:false, text:null};
  }

  function show() {
    if (idle && current.text && !withdraw) withdraw = offer(current.text);
  }

  function delay(ms, signal) {
    return new Promise(resolve => {
      const timer = setTimeout(done, ms);
      function done() {
        clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve();
      }
      signal.addEventListener('abort', done, {once:true});
    });
  }

  async function prediction(address, generate, signal) {
    const settings = await readSettings();
    if (signal.aborted || settings?.value?.enabled !== true) return;
    const valid = async () => {
      const latest = await readSettings();
      return !signal.aborted && latest?.value?.enabled === true &&
        latest.id === settings.id && latest.version === settings.version;
    };
    const origin = {schemaVersion:2, settingsId:settings.id, settingsVersion:settings.version};
    const matches = value => value && Object.keys(origin).every(k => value[k] === origin[k]);
    const read = () => runs.getData(address, {signal});
    let row = await read();
    if (signal.aborted) return;

    if (generate && !row) {
      const input = settings.value.prompt ?? defaultPrompt;
      if (typeof input !== 'string' || !input.trim() || input.length > 100000) return;
      // Only the page which creates version 1 may start a paid request.
      const pending = {...origin, status:'requested', requestedAt:Date.now()};
      let claim;
      try {
        claim = await runs.setData({...address, version:0, value:pending}, {signal});
      } catch {
        if (signal.aborted) return;
        row = await read();
      }
      if (claim) {
        if (signal.aborted || !await valid()) return;
        const result = await agent.execute({
          agentId:'sillyrealms/action-suggestions#prediction',
          threadId:'main', input, tag:'composer-prediction',
        }, {signal});
        if (signal.aborted || result.finishReason !== 'stop') return;
        const text = validate(result.text);
        if (!text || !await valid()) return;
        row = await runs.setData({...address, version:claim.version, value:{...origin, status:'ready', text}}, {signal});
      }
    }

    // A second page may arrive during inference. Wait for the owner without retrying generation.
    for (let i = 0; i < 18 && !signal.aborted && matches(row?.value) && row.value.status === 'requested'; i++) {
      const age = Date.now() - row.value.requestedAt;
      if (!Number.isFinite(age) || age < 0 || age > 120000) return;
      await delay(Math.min(250 * 2**i, 8000), signal);
      if (signal.aborted) return;
      row = await read();
    }
    if (signal.aborted || !matches(row?.value) || row.value.status !== 'ready') return;
    const text = validate(row.value.text);
    if (text && await valid()) return text;
  }

  function load(generate) {
    const turn = current;
    if (!turn?.runId || turn.text || turn.started || (!generate && turn.task)) return;
    turn.started = generate;
    turn.task?.abort();
    const task = turn.task = new AbortController();
    const address = {threadId:'main', runId:turn.runId, key};
    void prediction(address, generate, task.signal).then(text => {
      if (!text || task.signal.aborted || current !== turn) return;
      turn.text = text;
      show();
    }).catch(() => { /* An optional hint must never block the composer or retry a paid request. */ });
  }

  const off = events.subscribe(['run.created','run.settled','run.deleted'], ({provider, event, data}) => {
    if (provider !== null || data.sessionId !== sessionId || data.threadId !== 'main') return;
    if (event === 'run.created' && data.runId !== current?.runId) {
      idle = false;
      select(data.runId);
    }
    if (event === 'run.settled' && data.status === 'completed' && data.runId === current?.runId) load(true);
    if (event === 'run.deleted') {
      if (current?.runId === data.deletedRunId) {
        idle = false;
        select(data.latestRunId);
      }
      if (current?.runId === data.latestRunId) load(false);
    }
  });

  function update(runId, status) {
    const initial = !current;
    idle = status === 'idle';
    if (initial || current.runId !== runId) select(runId);
    if (initial && idle) load(false);
    if (!idle) hide();
    else show();
  }

  function close() {
    off();
    current?.task?.abort();
    hide();
  }
  return {update,close};
}
