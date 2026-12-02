/**
 * SIY app root.
 *
 * Milestone 0.1c: simple view switching without a routing library.
 * When the app grows enough screens to justify it, routing becomes a
 * documented decision in docs/DECISIONS.md — not an ad-hoc addition.
 */

import { useState } from 'react';
import HomeScreen from './components/navigation/HomeScreen';
import MySongsScreen from './features/song-library/MySongsScreen';
import AddSongScreen from './features/song-library/AddSongScreen';
import AnalyzeScreen from './features/song-analysis/AnalyzeScreen';
import GuidedVocalRangeScreen from './features/vocal-range/GuidedVocalRangeScreen';
import ArrangementsScreen from './features/transposition/ArrangementsScreen';
import type { ScreenId } from './types';

export default function App() {
  const [screen, setScreen] = useState<ScreenId>('home');
  const goHome = () => setScreen('home');

  switch (screen) {
    case 'my-songs':
      return <MySongsScreen onBack={goHome} onAddSong={() => setScreen('add-song')} />;
    case 'add-song':
      return <AddSongScreen onBack={goHome} onSaved={() => setScreen('my-songs')} />;
    case 'analyze':
      return <AnalyzeScreen onBack={goHome} onSetVocalRange={() => setScreen('vocal-range')} />;
    case 'vocal-range':
      return <GuidedVocalRangeScreen onBack={goHome} />;
    case 'arrangements':
      return <ArrangementsScreen onBack={goHome} />;
    default:
      return <HomeScreen onNavigate={setScreen} />;
  }
}
