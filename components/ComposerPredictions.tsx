import {useLayoutEffect, useRef} from 'react';
import {useSRPlugin, useSRSession} from '@sillyrealms/sdk';
import defaults from '../defaults.json';
import predictionText from './predictionText.js';
import composerPrediction from './composerPrediction.js';

export default function ComposerPredictions() {
  const {sessionId, status, latestRunId, events, runData, offerComposerPrediction} = useSRSession();
  const {pluginData} = useSRPlugin();
  const reader = useRef<ReturnType<typeof composerPrediction> | null>(null);
  const connected = status !== 'unknown';

  useLayoutEffect(() => {
    if (!connected) return;
    const active = composerPrediction({
      sessionId, events, runData,
      readSettings:() => pluginData.get(defaults.predictionAddress),
      validate:predictionText,
      offer:offerComposerPrediction,
    });
    reader.current = active;
    return () => {
      reader.current = null;
      active.close();
    };
  }, [sessionId, connected, events, runData, pluginData, offerComposerPrediction]);

  useLayoutEffect(() => {
    reader.current?.update(latestRunId, status);
  });
  return null;
}
