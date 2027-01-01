import {useLayoutEffect, useRef} from 'react';
import {useSRAgentAPI, useSRPlugin, useSRSession, useSRRunAPI, useSRSessionEvents, useSRComposer} from '@sillyrealms/sdk';
import defaults from '../defaults.json';
import predictionText from './predictionText.js';
import composerPrediction from './composerPrediction.js';

export default function ComposerPredictions() {
  const {sessionId, thread:{status, latestRunId}} = useSRSession();
  const events = useSRSessionEvents(), runs = useSRRunAPI(), {offerPrediction} = useSRComposer();
  const agent = useSRAgentAPI();
  const {pluginData} = useSRPlugin();
  const reader = useRef<ReturnType<typeof composerPrediction> | null>(null);
  const connected = status !== 'unknown';

  useLayoutEffect(() => {
    if (!connected) return;
    const active = composerPrediction({
      sessionId, events, runs, agent, defaultPrompt:defaults.predictionPrompt,
      readSettings:() => pluginData.get(defaults.predictionAddress),
      validate:predictionText,
      offer:offerPrediction,
    });
    reader.current = active;
    return () => {
      reader.current = null;
      active.close();
    };
  }, [sessionId, connected, events, runs, agent, pluginData, offerPrediction]);

  useLayoutEffect(() => {
    reader.current?.update(latestRunId, status);
  });
  return null;
}
