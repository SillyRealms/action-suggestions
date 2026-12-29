// One instance per bound session, main Run and generation configuration.
export default function manualSuggestions(runData, runId, config, normalize) {
  const address = {threadId:'main', runId, key:'actionSuggestions'};
  const {agentId, apiModelConfigId, thinkingLevel = null} = config;
  const origin = {schemaVersion:2, agentId, apiModelConfigId, thinkingLevel};
  let baseline;

  function decode(row) {
    const value = row?.value;
    const version = row?.version ?? 0;
    if (value?.schemaVersion > origin.schemaVersion) return {version, items:[], error:'newerSuggestions'};
    if (!value || Object.keys(origin).some(key => value[key] !== origin[key])) return {version, items:[]};
    try {
      return {version, items:normalize(value.items)};
    } catch {
      // A malformed row can still be replaced using its real version.
      return {version, items:[]};
    }
  }

  // Restore and a command started during restore must share the same version.
  function read(signal) {
    if (!baseline) {
      baseline = runData.get(address,{signal}).then(decode).catch(() => {
        baseline = undefined;
        return {items:[], error:'readFailed'};
      });
    }
    return baseline;
  }

  async function save(items, version, signal) {
    const value = {...origin, items};
    baseline = undefined;
    try {
      const row = await runData.set({...address, value, version},{signal});
      const result = decode(row);
      baseline = Promise.resolve(result);
      return result;
    } catch (cause) {
      signal.throwIfAborted();
      // A lost response can hide a committed write. Never retry a write blindly.
      const current = await read(signal);
      if (current.error) return current;
      if (cause?.code === 'VERSION_CONFLICT' || cause?.errorCode === 'VERSION_CONFLICT')
        return {...current, error:'suggestionsConflict'};
      if (current.version === version + 1 && current.items.length === items.length &&
          current.items.every((item,index) => item === items[index])) return current;
      return {...current, error:'saveFailed'};
    }
  }
  return {read, save};
}
