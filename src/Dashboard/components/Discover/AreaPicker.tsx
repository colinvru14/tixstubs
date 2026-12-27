import { FormEvent, useEffect, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faLocationCrosshairs, faLocationDot } from '@fortawesome/free-solid-svg-icons';
import { Notice } from '../../../CrowdNote/Message';
import { api } from '../../../api';
import { DiscoverArea } from './useDiscover';

const RADII = [25, 50, 100, 200];

interface Props {
  area: DiscoverArea | null;
  onSaved: (area: DiscoverArea) => void;
  /** Editing an area that's already set: a way out without changing it. */
  onCancel?: () => void;
  /** The area was forgotten (deleted on the server). */
  onCleared?: () => void;
}

function errorMessage(error: unknown, fallback: string) {
  const message = (error as { response?: { data?: { message?: string } } }).response?.data?.message;
  return message || fallback;
}

/** Where you go to shows: a city (found through Ticketmaster) or your location, and how far you'll travel. */
export function AreaPicker({ area, onSaved, onCancel, onCleared }: Props) {
  const [city, setCity] = useState('');
  const [radius, setRadius] = useState(area?.radius_km ?? 50);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [busy, setBusy] = useState<'city' | 'here' | 'radius' | 'clear' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get<{ suggestions: string[] }>('discover/area/').then(({ data }) => setSuggestions(data.suggestions)).catch(() => {});
  }, []);

  const save = (body: object, what: 'city' | 'here' | 'radius') => {
    setBusy(what);
    setError('');
    api
      .post<{ area: DiscoverArea }>('discover/area/', { ...body, radius_km: radius })
      .then(({ data }) => onSaved(data.area))
      .catch((e) => setError(errorMessage(e, "That didn't work. Check your connection and try again.")))
      .finally(() => setBusy(null));
  };

  const clear = () => {
    setBusy('clear');
    api
      .delete('discover/area/')
      .then(() => onCleared?.())
      .catch((e) => {
        setError(errorMessage(e, "That didn't work. Check your connection and try again."));
        setBusy(null);
      });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (city.trim()) save({ city: city.trim() }, 'city');
    else if (area && radius !== area.radius_km) save({}, 'radius');
    else if (area) onCancel?.();
    else setError('Type the city you go to shows in, or use your location.');
  };

  const useHere = () => {
    if (!navigator.geolocation) {
      setError("This browser can't share your location. Type your city instead.");
      return;
    }
    setBusy('here');
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => save({ lat: pos.coords.latitude, lng: pos.coords.longitude }, 'here'),
      () => {
        setBusy(null);
        setError("Your browser didn't share your location. Type your city instead.");
      },
      { timeout: 15000, maximumAge: 10 * 60 * 1000 },
    );
  };

  return (
    <form className={`area-picker${area ? ' editing' : ''}`} onSubmit={submit}>
      {!area && (
        <>
          <span className="area-icon" aria-hidden="true"><FontAwesomeIcon icon={faLocationDot} /></span>
          <h2>Where do you go to shows?</h2>
          <p className="area-lead">We'll look for concerts nearby by the artists you love, and more like them.</p>
        </>
      )}
      {area && (
        <p className="area-now">
          Now: <strong>{area.label}</strong>, within {area.radius_km} km
        </p>
      )}

      <div className="area-row">
        <label className="sr-only" htmlFor="area-city">City</label>
        <input
          id="area-city"
          className="glass-input"
          placeholder={area ? 'Another city' : 'Your city, e.g. Toronto'}
          value={city}
          onChange={(e) => setCity(e.target.value)}
          maxLength={80}
          autoComplete="address-level2"
          autoFocus={Boolean(area)}
        />
        <button type="button" className="glass area-here" onClick={useHere} disabled={busy !== null}>
          <FontAwesomeIcon icon={faLocationCrosshairs} />
          {busy === 'here' ? 'Finding you…' : 'Use my location'}
        </button>
      </div>

      {suggestions.length > 0 && (
        <p className="area-suggest">
          <span>From your shows:</span>
          {suggestions.map((s) => (
            <button type="button" key={s} className="glass area-chip" onClick={() => save({ city: s }, 'city')} disabled={busy !== null}>
              {s}
            </button>
          ))}
        </p>
      )}

      <div className="area-radius">
        <span id="area-radius-label">How far you'll go</span>
        <div className="glass-track area-radius-track" role="radiogroup" aria-labelledby="area-radius-label">
          {RADII.map((r) => (
            <button
              type="button"
              key={r}
              role="radio"
              aria-checked={radius === r}
              className={`area-radius-option${radius === r ? ' active' : ''}`}
              onClick={() => setRadius(r)}
            >
              {r} km
            </button>
          ))}
        </div>
      </div>

      {error && <Notice className="area-error">{error}</Notice>}

      <div className="area-actions">
        {area && onCleared && (
          <button type="button" className="area-forget" onClick={clear} disabled={busy !== null}>
            {busy === 'clear' ? 'Forgetting…' : 'Forget my area'}
          </button>
        )}
        {onCancel && (
          <button type="button" className="glass" onClick={onCancel} disabled={busy !== null}>Cancel</button>
        )}
        <button type="submit" className="glass glass-primary" disabled={busy !== null}>
          {busy === 'city' || busy === 'radius' ? 'Looking…' : area ? 'Save' : 'Find shows'}
        </button>
      </div>
    </form>
  );
}
