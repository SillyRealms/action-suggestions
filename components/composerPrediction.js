export default function composerPrediction({sessionId, events, runData, readSettings, validate, offer}) {
  const provider = {providerType:'plugin', providerId:'sillyrealms/action-suggestions'};
  const event = 'prediction.ready';
  let current, withdraw, pending;
  let idle = false;

  function hide() {
    withdraw?.();
    withdraw = undefined;
  }

  function select(runId) {
    pending?.abort();
    pending = undefined;
    hide();
    current = {runId, version:0, text:null};
  }

  function accept(version, raw) {
    if (!Number.isSafeInteger(version) || version <= current.version) return;
    const text = validate(raw);
    if (!text) return;
    pending?.abort();
    hide();
    current.version = version;
    current.text = text;
    if (idle) withdraw = offer(text);
  }

  // Only reconnecting, mounting or returning to a retained run needs storage.
  async function restore(runId, signal) {
    const settings = await readSettings();
    if (signal.aborted || settings?.value?.enabled !== true) return;
    const row = await runData.get({threadId:'main', runId, key:'composerPrediction'}, {signal});
    if (signal.aborted) return;
    const value = row?.value;
    if (value?.schemaVersion !== 1 || value.status !== 'ready' ||
        value.settingsId !== settings.id || value.settingsVersion !== settings.version) return;
    const latest = await readSettings();
    if (signal.aborted || latest?.value?.enabled !== true ||
        latest.id !== settings.id || latest.version !== settings.version) return;
    accept(row.version, value.text);
  }

  function recover() {
    if (!current.runId || current.version || pending) return;
    pending = new AbortController();
    void restore(current.runId, pending.signal).catch(() => { /* A missing hint never blocks editing. */ });
  }

  const offReady = events.subscribe({provider, events:[event]}, notice => {
    const {data} = notice;
    if (notice.provider?.providerType !== provider.providerType || notice.provider.providerId !== provider.providerId ||
        notice.event !== event || !current?.runId ||
        data.sessionId !== sessionId || data.threadId !== 'main' || data.runId !== current.runId) return;
    accept(data.payload?.version, data.payload?.text);
  });

  const offTurns = events.subscribe(['run.created','run.deleted'], notice => {
    const {data} = notice;
    if (notice.provider !== null || data.sessionId !== sessionId || data.threadId !== 'main') return;
    if (notice.event === 'run.created' && data.runId !== current?.runId) {
      // The result can arrive before React observes the new main run.
      idle = false;
      select(data.runId);
    }
    if (notice.event === 'run.deleted') {
      if (current?.runId === data.deletedRunId) {
        idle = false;
        select(data.latestRunId);
      }
      if (current?.runId === data.latestRunId) recover();
    }
  });

  function update(runId, status) {
    const initial = !current;
    idle = status === 'idle';
    if (initial || current.runId !== runId) select(runId);
    if (initial) recover();
    if (!idle) hide();
    else if (current.text && !withdraw) withdraw = offer(current.text);
  }

  function close() {
    offReady();
    offTurns();
    pending?.abort();
    hide();
  }
  return {update,close};
}
