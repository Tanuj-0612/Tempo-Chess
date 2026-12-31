import { cancelReviews } from "./useReview";
import {
  automatic,
  build as selectedBuild,
  useEngine,
  chooseEngine,
  type Preference,
} from "./engine";
export function EnginePicker() {
  const { preference, build, fallback } = useEngine();
  function choose(next: Preference) {
    chooseEngine(next);
    if (selectedBuild() !== build) cancelReviews();
  }
  return (
    <div className="enginePicker">
      <label className="engine row">
        <i />
        <span>Stockfish 19</span>
        <select
          aria-label="Stockfish engine"
          value={preference}
          onChange={(e) => choose(e.target.value as Preference)}
        >
          <option value="Auto">
            Auto · {preference === "Auto" ? build : automatic}
          </option>
          <option value="Lite">Lite · 1.9 MB</option>
          <option value="Full">Full · 99 MB</option>
        </select>
      </label>
      {fallback && (
        <button className="fallback" onClick={() => choose(preference)}>
          Full unavailable · Using Lite · Retry
        </button>
      )}
    </div>
  );
}
