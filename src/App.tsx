/**
 * SIY app root.
 *
 * Milestone 0.1a: simple view switching without a routing library.
 * When the app grows enough screens to justify it, routing becomes a
 * documented decision in docs/DECISIONS.md — not an ad-hoc addition.
 */

import { useState } from 'react';
import HomeScreen from './components/navigation/HomeScreen';
import PlaceholderScreen from './components/common/PlaceholderScreen';
import type { ScreenId } from './types';

const SCREEN_TITLES: Record<Exclude<ScreenId, 'home'>, string> = {
  'my-songs': 'My Songs',
  'add-song': 'Add a Song',
  'analyze': 'Analyze a Song',
  'vocal-range': 'My Vocal Range',
  'arrangements': 'My Arrangements',
};

const SCREEN_DESCRIPTIONS: Record<Exclude<ScreenId, 'home'>, string> = {
  'my-songs': 'Your uploaded songs will live here. (Milestone 0.1b)',
  'add-song': 'Song upload from your device arrives in Milestone 0.1b.',
  'analyze': 'Key, BPM, and chord analysis arrives in Milestone 0.1c.',
  'vocal-range': 'Record your comfortable vocal range here. (Milestone 0.1c)',
  'arrangements': 'Your transposed, customized versions will be saved here. (Milestone 0.1c)',
};

export default function App() {
  const [screen, setScreen] = useState<ScreenId>('home');

  if (screen === 'home') {
    return <HomeScreen onNavigate={setScreen} />;
  }

  return (
    <PlaceholderScreen
      title={SCREEN_TITLES[screen]}
      description={SCREEN_DESCRIPTIONS[screen]}
      onBack={() => setScreen('home')}
    />
  );
}
