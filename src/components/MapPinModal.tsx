'use client';

import { useState } from 'react';
import { X, MapPin, ExternalLink, Copy, CheckCircle2, AlertTriangle } from 'lucide-react';
import { getOsmEmbedUrl, getSafeGoogleMapsUrl, hasValidCoordinates } from '@/lib/map-utils';

export interface MapPinSelection {
  title: string;
  subtitle?: string;
  landmark?: string | null;
  latitude: number | null;
  longitude: number | null;
  mapsUrl?: string | null;
}

export default function MapPinModal({
  pin,
  onClose,
}: {
  pin: MapPinSelection | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  if (!pin) return null;

  const validCoords = hasValidCoordinates(pin.latitude, pin.longitude);
  const externalMapUrl = getSafeGoogleMapsUrl(pin.mapsUrl, pin.latitude, pin.longitude);
  const embedUrl = validCoords
    ? getOsmEmbedUrl(Number(pin.latitude), Number(pin.longitude))
    : null;

  const coordText = validCoords
    ? `${Number(pin.latitude).toFixed(6)}, ${Number(pin.longitude).toFixed(6)}`
    : null;

  async function handleCopyCoords() {
    if (!coordText) return;
    try {
      await navigator.clipboard.writeText(coordText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert(coordText);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-major/60 p-3 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b-2 border-minor bg-major px-4 py-3.5 text-white sm:px-5">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-sm font-extrabold sm:text-base">
              <MapPin className="h-4 w-4 shrink-0 text-minor" />
              <span className="truncate">{pin.title}</span>
            </h3>
            {pin.subtitle && <p className="mt-0.5 text-xs text-slate-300">{pin.subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close map preview"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-3 p-4 sm:p-5">
          {pin.landmark && (
            <div className="rounded-xl border border-major/15 bg-major-soft/60 px-3.5 py-2 text-xs text-major">
              <strong>Landmark / Note:</strong> {pin.landmark}
            </div>
          )}

          {embedUrl ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
              <iframe
                title={`Map pin for ${pin.title}`}
                src={embedUrl}
                className="h-72 w-full border-0 sm:h-80"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-minor/30 bg-minor-soft/70 p-4 text-xs text-minor-dark">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-minor" />
              <div>
                <p className="font-bold">Live GPS coordinates were not attached to this record.</p>
                <p className="mt-0.5 text-slate-700">
                  {externalMapUrl
                    ? 'A valid shared map link is available — use the button below to open it in Google Maps.'
                    : 'No valid GPS coordinates or map link was saved for this entry.'}
                </p>
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {coordText ? (
              <button
                type="button"
                onClick={() => void handleCopyCoords()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-xs font-semibold text-major hover:bg-major-soft"
              >
                {copied ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-minor" /> Copied {coordText}
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-slate-500" /> {coordText}
                  </>
                )}
              </button>
            ) : (
              <span className="text-xs text-slate-400">Coordinates unavailable</span>
            )}

            <div className="flex items-center gap-2">
              {externalMapUrl && (
                <a
                  href={externalMapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-minor px-4 py-2 text-xs font-bold text-white hover:bg-minor-dark"
                >
                  Open in Google Maps <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] rounded-xl bg-major px-4 py-2 text-xs font-bold text-white hover:bg-major-dark"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}