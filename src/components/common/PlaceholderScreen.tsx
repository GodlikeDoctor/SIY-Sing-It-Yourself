interface PlaceholderScreenProps {
  title: string;
  description: string;
  onBack: () => void;
}

/**
 * Stub screen used until a feature milestone implements the real one.
 * Keeps the navigation shell honest: every destination exists and is reachable.
 */
export default function PlaceholderScreen({ title, description, onBack }: PlaceholderScreenProps) {
  return (
    <div className="screen placeholder-screen">
      <button className="back-button" onClick={onBack} aria-label="Back to home">
        ← Back
      </button>
      <h1 className="placeholder-title">{title}</h1>
      <p className="placeholder-description">{description}</p>
    </div>
  );
}
