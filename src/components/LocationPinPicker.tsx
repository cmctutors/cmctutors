import React, { useState } from 'react';
import { ExternalLink, LocateFixed, Loader2, MapPin, X } from 'lucide-react';
import {
  buildGoogleMapsUrl,
  buildOsmEmbedUrl,
  CHATTOGRAM_AREA_COORDS,
  DetectedLocation,
  findNearestChattogramAreaWithDistance,
  formatCoordinates,
  isValidCoords,
  parseGoogleMapsCoords,
} from '../utils/location';

interface LocationPinPickerProps {
  area: string;
  value: DetectedLocation | null;
  onChange: (next: DetectedLocation | null) => void;
  onCaptureGps?: () => void;
  locating?: boolean;
  label?: string;
}

export const LocationPinPicker: React.FC<LocationPinPickerProps> = ({
  area,
  value,
  onChange,
  onCaptureGps,
  locating = false,
  label = 'Pin Location on Map (Optional)',
}) => {
  const [linkInput, setLinkInput] = useState('');
  const [linkError, setLinkError] = useState('');

  const hasPin = Boolean(value && isValidCoords(value.lat, value.lng));
  const embedUrl = hasPin ? buildOsmEmbedUrl(value?.lat, value?.lng) : '';
  const mapsUrl = hasPin ? buildGoogleMapsUrl(value?.lat, value?.lng) : '';

  const applyCoords = (lat: number, lng: number, accuracyMeters: number | null = null) => {
    const nearest = findNearestChattogramAreaWithDistance(lat, lng);
    const nowMs = Date.now();
    onChange({
      lat: Math.round(lat * 1_000_000) / 1_000_000,
      lng: Math.round(lng * 1_000_000) / 1_000_000,
      accuracyMeters,
      nearestArea: nearest.area,
      distanceKm: nearest.distanceKm,
      capturedAtMs: nowMs,
      capturedAtIso: new Date(nowMs).toISOString(),
    });
    setLinkError('');
  };

  const handlePinFromLink = () => {
    const parsed = parseGoogleMapsCoords(linkInput);
    if (!parsed) {
      setLinkError('Paste a valid Google Maps link or "lat, lng" (e.g. 22.3575, 91.8384).');
      return;
    }
    applyCoords(parsed.lat, parsed.lng, null);
    setLinkInput('');
  };

  const handleUseAreaCenter = () => {
    const found = CHATTOGRAM_AREA_COORDS.find(
      (c) => c.area.toLowerCase() === area.trim().toLowerCase()
    );
    const target = found ?? CHATTOGRAM_AREA_COORDS[0];
    if (!target) return;
    applyCoords(target.lat, target.lng, null);
  };

  return (
    <div className="glass-subtle rounded-2xl p-3.5 space-y-2.5 border border-[var(--line-soft)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="h-4 w-4 shrink-0 text-[var(--accent)]" />
          <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
            {label}
          </span>
        </div>
        {hasPin && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--ink-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] transition-colors cursor-pointer"
          >
            <X className="h-3 w-3" />
            Clear pin
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onCaptureGps && (
          <button
            type="button"
            disabled={locating}
            onClick={onCaptureGps}
            className="btn-glass-3d inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] cursor-pointer disabled:opacity-60"
          >
            {locating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
            ) : (
              <LocateFixed className="h-3.5 w-3.5 text-[var(--accent)]" />
            )}
            {locating ? 'Locating...' : 'Pin Current GPS'}
          </button>
        )}
        <button
          type="button"
          onClick={handleUseAreaCenter}
          className="btn-glass-3d inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
        >
          <MapPin className="h-3.5 w-3.5 text-[var(--accent)]" />
          Use {area || 'Area'} Center
        </button>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={linkInput}
          onChange={(e) => {
            setLinkInput(e.target.value);
            if (linkError) setLinkError('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handlePinFromLink();
            }
          }}
          placeholder="Paste Google Maps URL or lat, lng"
          className="input-glass h-9 flex-1 rounded-xl px-3 text-xs text-[var(--ink-primary)]"
        />
        <button
          type="button"
          onClick={handlePinFromLink}
          className="btn-glass-primary h-9 shrink-0 rounded-xl px-3.5 text-xs font-semibold cursor-pointer"
        >
          Pin
        </button>
      </div>

      {linkError && (
        <p className="text-[11px] font-medium text-[var(--danger)]">{linkError}</p>
      )}

      {hasPin && value && (
        <div className="space-y-2 pt-1">
          {embedUrl && (
            <div className="overflow-hidden rounded-xl border border-[var(--line-soft)] bg-[var(--bg-subtle)]">
              <iframe
                title="Pinned tuition map preview"
                src={embedUrl}
                className="h-40 w-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-secondary)]">
            <span className="font-mono">
              {formatCoordinates(value.lat, value.lng)}
              {value.nearestArea ? ` · Near ${value.nearestArea}` : ''}
            </span>
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
              >
                Open in Google Maps
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
