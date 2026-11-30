/**
 * SIY app root.
 *
 * Milestone 0.1b: simple view switching without a routing library.
 * When the app grows enough screens to justify it, routing becomes a
 * documented decision in docs/DECISIONS.md — not an ad-hoc addition.
 */

import { useState } from 'react';
import HomeScreen from './components/navigation/HomeScreen';
import PlaceholderScreen from './components/common/PlaceholderScreen';
import MySongsScreen from './features/song-library/MySongsScreen';
import AddSongScreen from './features/song-library/AddSongScreen';
import type { ScreenId } from './types';

const SCREEN_TITLES: Partial<Record<ScreenId, string>> = {
  'analyze': 'Analyze a Song',
  'vocal-range': 'My Vocal Range',
  'arrangements': 'My Arrangements',
};

const SCREEN_DESCRIPTIONS: Partial<Record<ScreenId, string>> = {
  'analyze': 'Key, BPM, and chord analysis arrives in Milestone 0.1c.',
  'vocal-range': 'Record your comfortable vocal range here. (Milestone 0.1c)',
  'arrangements': 'Your transposed, customized versions will be saved here. (Milestone 0.1c)',
};

export default function App() {
  const [screen, setScreen] = useState<ScreenId>('home');

  switch (screen) {
    case 'home':
      return <HomeScreen onNavigate={setScreen} />;
    case 'my-songs':
      return <MySongsScreen onBack={() => setScreen('home')} onAddSong={() => setScreen('add-song')} />;
    case 'add-song':
      return (
        <AddSongScreen
          onBack={() => setScreen('home')}
          onSaved={() => setScreen('my-songs')}
        />
      );
    default:
      return (
        <PlaceholderScreen
          title={SCREEN_TITLES[screen] ?? 'Coming soon'}
          description={SCREEN_DESCRIPTIONS[screen] ?? ''}
          onBack={() => setScreen('home')}
        />
      );
  }
}
