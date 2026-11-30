import type { ScreenId } from '../../types';

interface HomeScreenProps {
  onNavigate: (screen: ScreenId) => void;
}

/**
 * Nav items follow the suggested first-run flow:
 * 1. Add a song  2. Set your vocal range  3. Analyze & transpose
 * My Songs and My Arrangements are libraries, not flow steps.
 */
const FLOW_ITEMS: Array<{ id: Exclude<ScreenId, 'home'>; label: string; icon: string; step: number }> = [
  { id: 'add-song', label: 'Add a Song', icon: '➕', step: 1 },
  { id: 'vocal-range', label: 'My Vocal Range', icon: '🎤', step: 2 },
  { id: 'analyze', label: 'Analyze a Song', icon: '🔍', step: 3 },
];

const LIBRARY_ITEMS: Array<{ id: Exclude<ScreenId, 'home'>; label: string; icon: string }> = [
  { id: 'my-songs', label: 'My Songs', icon: '🎵' },
  { id: 'arrangements', label: 'My Arrangements', icon: '🎼' },
];

/**
 * Milestone 0.1a home screen.
 * Functional first, beautiful second — but clean enough to put in front of a person.
 */
export default function HomeScreen({ onNavigate }: HomeScreenProps) {
  return (
    <div className="screen home-screen">
      <header className="home-header">
        <h1 className="home-title">SIY</h1>
        <p className="home-tagline">Make the songs you love work with the voice you've got.</p>
      </header>

      <nav className="home-nav" aria-label="Main navigation">
        {FLOW_ITEMS.map((item) => (
          <button
            key={item.id}
            className="nav-card"
            onClick={() => onNavigate(item.id)}
          >
            <span className="nav-card-step" aria-hidden="true">{item.step}</span>
            <span className="nav-card-icon" aria-hidden="true">{item.icon}</span>
            <span className="nav-card-label">{item.label}</span>
          </button>
        ))}

        <div className="nav-divider" role="separator" aria-hidden="true" />

        {LIBRARY_ITEMS.map((item) => (
          <button
            key={item.id}
            className="nav-card"
            onClick={() => onNavigate(item.id)}
          >
            <span className="nav-card-icon" aria-hidden="true">{item.icon}</span>
            <span className="nav-card-label">{item.label}</span>
          </button>
        ))}
      </nav>

      <footer className="home-footer">v0.1 — Personal Music Assistant</footer>
    </div>
  );
}
