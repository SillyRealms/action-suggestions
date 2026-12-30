import {useLayoutEffect, useRef} from 'react';
import {useSRPlugin, useSRSession, useSRRunAPI, useSRSessionEvents, useSRComposer} from '@sillyrealms/sdk';
import defaults from '../defaults.json';
import predictionText from './predictionText.js';
import composerPrediction from './composerPrediction.js';

export default function ComposerPredictions() {
  const {sessionId, thread:{status, latestRunId}} = useSRSession();
  const events = useSRSessionEvents(), runs = useSRRunAPI(), {offerPrediction} = useSRComposer();
  const {pluginData} = useSRPlugin();
  const reader = useRef<ReturnType<typeof composerPrediction> | null>(null);
  const connected = status !== 'unknown';

  useLayoutEffect(() => {
    if (!connected) return;
    const active = composerPrediction({
      sessionId, events, runs,
      readSettings:() => pluginData.get(defaults.predictionAddress),
      validate:predictionText,
      offer:offerPrediction,
    });
    reader.current = active;
    return () => {
      reader.current = null;
      active.close();
    };
  }, [sessionId, connected, events, runs, pluginData, offerPrediction]);

  useLayoutEffect(() => {
    reader.current?.update(latestRunId, status);
  });
  return null;
}
