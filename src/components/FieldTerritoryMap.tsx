'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Map as MapIcon, LocateFixed, Layers, AlertTriangle } from 'lucide-react';
import { formatDistance, formatDualEthiopianClock, formatRadius } from '@/lib/geo';
import type { LocationRecord, MerchantVisitRecord, RepLatestStatus, VisitOutcome } from '@/types/database';

interface LeafletLayer {
  addTo: (target: LeafletMap | LeafletLayerGroup) => LeafletLayer;
  bindPopup: (html: string, options?: { maxWidth?: number }) => LeafletLayer;
}

interface LeafletLayerGroup {
  addTo: (map: LeafletMap) => LeafletLayerGroup;
  clearLayers: () => void;
}

interface LeafletMap {
  setView: (center: [number, number], zoom: number) => LeafletMap;
  fitBounds: (bounds: [number, number][], options?: { padding?: [number, number]; maxZoom?: number }) => LeafletMap;
  remove: () => void;
}

interface LeafletGlobal {
  map: (el: HTMLElement, options?: { zoomControl?: boolean }) => LeafletMap;
  tileLayer: (url: string, options?: { attribution?: string; maxZoom?: number }) => LeafletLayer;
  layerGroup: () => LeafletLayerGroup;
  circle: (
    latlng: [number, number],
    options?: {
      radius: number;
      color?: string;
      fillColor?: string;
      fillOpacity?: number;
      weight?: number;
      dashArray?: string;
    }
  ) => LeafletLayer;
  circleMarker: (
    latlng: [number, number],
    options?: {
      radius?: number;
      color?: string;
      fillColor?: string;
      fillOpacity?: number;
      weight?: number;
    }
  ) => LeafletLayer;
  divIcon: (options: {
    html: string;
    className?: string;
    iconSize?: [number, number];
    iconAnchor?: [number, number];
  }) => unknown;
  marker: (latlng: [number, number], options?: { icon?: unknown }) => LeafletLayer;
}

declare global {
  interface Window {
    L?: LeafletGlobal;
  }
}

type RegionFilter = 'all' | 'addis' | 'regional';
type OutcomeFilter = 'all' | VisitOutcome;

const ADDIS_CENTER: [number, number] = [9.0192, 38.7525];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHttpUrl(url: string | null | undefined): boolean {
  return Boolean(url && /^https?:\/\//i.test(url.trim()));
}

function loadLeafletAssets(): Promise<LeafletGlobal> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('Window unavailable'));
      return;
    }

    if (window.L) {
      resolve(window.L);
      return;
    }

    if (!document.getElementById('leaflet-194-css')) {
      const link = document.createElement('link');
      link.id = 'leaflet-194-css';
      link.rel = 'stylesheet';
      link.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css';
      document.head.appendChild(link);
    }

    const existingScript = document.getElementById('leaflet-194-js') as HTMLScriptElement | null;
    if (existingScript) {
      existingScript.addEventListener('load', () => {
        if (window.L) resolve(window.L);
        else reject(new Error('Leaflet failed to initialize'));
      });
      existingScript.addEventListener('error', () =>
        reject(new Error('Could not load OpenStreetMap library'))
      );
      return;
    }

    const script = document.createElement('script');
    script.id = 'leaflet-194-js';
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js';
    script.async = true;
    script.onload = () => {
      if (window.L) resolve(window.L);
      else reject(new Error('Leaflet failed to initialize'));
    };
    script.onerror = () => {
      // Fallback to jsDelivr CDN
      const fallback = document.createElement('script');
      fallback.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
      fallback.async = true;
      fallback.onload = () => {
        if (window.L) resolve(window.L);
        else reject(new Error('Leaflet failed to initialize'));
      };
      fallback.onerror = () => reject(new Error('Could not load map library. Check connection.'));
      document.head.appendChild(fallback);
    };
    document.head.appendChild(script);
  });
}

export default function FieldTerritoryMap({
  locations,
  reps,
  visits,
  isBdManager,
}: {
  locations: LocationRecord[];
  reps: RepLatestStatus[];
  visits: MerchantVisitRecord[];
  isBdManager: boolean;
}) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layersRef = useRef<LeafletLayerGroup | null>(null);

  const [leafletReady, setLeafletReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
  const [repFilter, setRepFilter] = useState<string>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('all');

  const [showZones, setShowZones] = useState(true);
  const [showReps, setShowReps] = useState(true);
  const [showVisits, setShowVisits] = useState(true);
  const [fitTrigger, setFitTrigger] = useState(0);

  const repMap = useMemo(() => {
    const m = new Map<string, RepLatestStatus>();
    reps.forEach((r) => m.set(r.rep_id, r));
    return m;
  }, [reps]);

  const filteredReps = useMemo(() => {
    return reps.filter((r) => {
      if (regionFilter === 'addis' && r.region_name !== 'Addis Ababa') return false;
      if (regionFilter === 'regional' && r.region_name === 'Addis Ababa') return false;
      if (repFilter !== 'all' && r.rep_id !== repFilter) return false;
      return true;
    });
  }, [reps, regionFilter, repFilter]);

  const filteredRepIds = useMemo(() => new Set(filteredReps.map((r) => r.rep_id)), [filteredReps]);

  const filteredVisits = useMemo(() => {
    return visits.filter((v) => {
      if (v.latitude === null || v.longitude === null) return false;
      if (!filteredRepIds.has(v.rep_id)) return false;
      if (outcomeFilter !== 'all' && v.outcome !== outcomeFilter) return false;
      return true;
    });
  }, [visits, filteredRepIds, outcomeFilter]);

  const filteredZones = useMemo(() => {
    const activeLocIds = new Set(
      filteredReps.map((r) => r.assigned_location_id).filter(Boolean) as string[]
    );
    return locations.filter((loc) => {
      if (regionFilter === 'addis' && loc.region_name !== 'Addis Ababa') return false;
      if (regionFilter === 'regional' && loc.region_name === 'Addis Ababa') return false;
      if (repFilter !== 'all') return activeLocIds.has(loc.id);
      return activeLocIds.size > 0 ? activeLocIds.has(loc.id) : true;
    });
  }, [locations, filteredReps, regionFilter, repFilter]);

  // 1. Initialize Leaflet map once
  useEffect(() => {
    let mounted = true;

    loadLeafletAssets()
      .then((L) => {
        if (!mounted || !mapContainerRef.current) return;
        if (mapRef.current) return;

        const map = L.map(mapContainerRef.current, { zoomControl: true }).setView(ADDIS_CENTER, 11);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
        }).addTo(map);

        const group = L.layerGroup().addTo(map);
        mapRef.current = map;
        layersRef.current = group;
        setLeafletReady(true);
      })
      .catch((err) => {
        if (mounted) {
          setMapError(err instanceof Error ? err.message : 'Could not load map.');
        }
      });

    return () => {
      mounted = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layersRef.current = null;
      }
    };
  }, []);

  // 2. Render pins & geofence zones whenever filters or data change
  useEffect(() => {
    const L = window.L;
    const map = mapRef.current;
    const group = layersRef.current;
    if (!leafletReady || !L || !map || !group) return;

    group.clearLayers();
    const boundsPoints: [number, number][] = [];

    // Territory Geofence Circles
    if (showZones) {
      filteredZones.forEach((loc) => {
        L.circle([loc.latitude, loc.longitude], {
          radius: loc.radius_meters,
          color: '#131826',
          fillColor: '#131826',
          fillOpacity: 0.05,
          weight: 1.5,
          dashArray: '5, 6',
        })
          .bindPopup(
            `<div style="font-family:sans-serif;font-size:12px;">
              <strong style="color:#131826;">${escapeHtml(loc.name)}</strong><br/>
              <span style="color:#64748B;">${escapeHtml(loc.region_name)} · ${escapeHtml(
                formatRadius(loc.radius_meters)
              )} radius</span>
            </div>`
          )
          .addTo(group);
      });
    }

    // Merchant Visit Pins (Color-coded by outcome)
    if (showVisits) {
      filteredVisits.forEach((v) => {
        if (v.latitude === null || v.longitude === null) return;
        const point: [number, number] = [v.latitude, v.longitude];
        boundsPoints.push(point);

        const rep = repMap.get(v.rep_id);
        const dual = formatDualEthiopianClock(v.created_at);

        const fillColor =
          v.outcome === 'convinced'
            ? '#131826'
            : v.outcome === 'follow_up'
            ? '#E87722'
            : '#64748B';

        const flagged = v.same_spot_flag || v.within_geofence === false;

        const photoHtml = isSafeHttpUrl(v.photo_url)
          ? `<a href="${escapeHtml(v.photo_url!)}" target="_blank" rel="noopener noreferrer" style="display:block;margin-top:6px;">
               <img src="${escapeHtml(v.photo_url!)}" alt="Proof Photo" style="width:100%;max-height:110px;object-fit:cover;border-radius:8px;border:1px solid #CBD5E1;" />
             </a>`
          : '';

        const phoneHtml = v.contact_phone
          ? `<a href="tel:${escapeHtml(v.contact_phone)}" style="color:#E87722;font-weight:700;text-decoration:none;">${escapeHtml(
              v.contact_phone
            )}</a>`
          : '';

        const flagHtml = flagged
          ? `<div style="margin-top:4px;padding:2px 6px;border-radius:6px;background:#FFF1E6;color:#C25A0E;font-weight:700;font-size:11px;">
              ${v.same_spot_flag ? 'Same-Spot GPS Flag' : 'Out-of-Zone Visit'}
            </div>`
          : '';

        const popupHtml = `<div style="font-family:sans-serif;font-size:12px;line-height:1.4;min-width:190px;">
          <div style="font-weight:800;color:#131826;font-size:13px;">${escapeHtml(v.business_name)}</div>
          <div style="color:#64748B;font-size:11px;">${escapeHtml(v.business_type)} · ${escapeHtml(
            v.outcome.replace('_', ' ').toUpperCase()
          )}</div>
          <div style="margin-top:4px;color:#334155;">
            <strong>Contact:</strong> ${escapeHtml(v.contact_name)} ${phoneHtml}
          </div>
          ${
            v.client_location_note
              ? `<div style="color:#475569;margin-top:2px;"><strong>Landmark:</strong> ${escapeHtml(
                  v.client_location_note
                )}</div>`
              : ''
          }
          <div style="color:#475569;margin-top:2px;"><strong>Rep:</strong> ${escapeHtml(
            v.rep?.full_name ?? rep?.full_name ?? 'Sales Rep'
          )} · ${escapeHtml(dual.ethiopian)}</div>
          ${flagHtml}
          ${photoHtml}
          <a href="https://www.google.com/maps?q=${v.latitude},${v.longitude}" target="_blank" rel="noopener noreferrer"
             style="display:inline-block;margin-top:6px;padding:4px 8px;background:#131826;color:#FFFFFF;border-radius:6px;font-size:11px;font-weight:700;text-decoration:none;">
            Open in Google Maps
          </a>
        </div>`;

        L.circleMarker(point, {
          radius: flagged ? 9 : 7,
          color: flagged ? '#E87722' : '#FFFFFF',
          fillColor,
          fillOpacity: 0.92,
          weight: flagged ? 3 : 2,
        })
          .bindPopup(popupHtml, { maxWidth: 260 })
          .addTo(group);
      });
    }

    // Sales Rep Live Check-In Pins
    if (showReps) {
      filteredReps.forEach((rep) => {
        if (rep.last_latitude === null || rep.last_longitude === null) return;
        const point: [number, number] = [rep.last_latitude, rep.last_longitude];
        boundsPoints.push(point);

        const firstName = rep.full_name.split(' ')[0] ?? 'Rep';
        const dual = rep.last_event_at ? formatDualEthiopianClock(rep.last_event_at) : null;
        const statusText = rep.current_status ? rep.current_status.replace('_', ' ') : 'Active';

        const icon = L.divIcon({
          className: '',
          html: `<div style="display:inline-flex;align-items:center;gap:4px;background:#131826;color:#FFFFFF;border:2px solid #E87722;border-radius:999px;padding:2px 8px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.3);">
            <span style="width:7px;height:7px;border-radius:999px;background:#E87722;display:inline-block;"></span>
            <span>${escapeHtml(firstName)}</span>
          </div>`,
          iconSize: [84, 24],
          iconAnchor: [42, 12],
        });

        const popupHtml = `<div style="font-family:sans-serif;font-size:12px;line-height:1.4;">
          <div style="font-weight:800;color:#131826;">${escapeHtml(rep.full_name)}</div>
          <div style="color:#E87722;font-weight:700;text-transform:capitalize;">${escapeHtml(statusText)}</div>
          <div style="color:#475569;margin-top:3px;"><strong>Zone:</strong> ${escapeHtml(
            rep.assigned_location_name ?? 'Unassigned'
          )} (${escapeHtml(rep.region_name ?? '—')})</div>
          ${
            rep.last_distance_meters !== null
              ? `<div style="color:#475569;"><strong>Distance:</strong> ${escapeHtml(
                  formatDistance(rep.last_distance_meters)
                )} ${rep.last_within_geofence ? '(In range)' : '(Out of zone)'}</div>`
              : ''
          }
          ${dual ? `<div style="color:#64748B;font-size:11px;margin-top:2px;">${escapeHtml(dual.ethiopian)} (${escapeHtml(dual.gregorian)})</div>` : ''}
        </div>`;

        L.marker(point, { icon }).bindPopup(popupHtml, { maxWidth: 240 }).addTo(group);
      });
    }

    if (boundsPoints.length > 0) {
      map.fitBounds(boundsPoints, { padding: [36, 36], maxZoom: 15 });
    } else if (filteredZones.length > 0) {
      const zonePoints: [number, number][] = filteredZones.map((z) => [z.latitude, z.longitude]);
      map.fitBounds(zonePoints, { padding: [30, 30], maxZoom: 12 });
    } else {
      map.setView(ADDIS_CENTER, 11);
    }
  }, [
    leafletReady,
    filteredZones,
    filteredReps,
    filteredVisits,
    repMap,
    showZones,
    showReps,
    showVisits,
    fitTrigger,
  ]);

  const pinnedRepCount = filteredReps.filter(
    (r) => r.last_latitude !== null && r.last_longitude !== null
  ).length;

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-major sm:text-lg">
            <MapIcon className="h-5 w-5 shrink-0 text-minor" />
            Live Field Territory & Merchant Coverage Map
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {isBdManager
              ? 'OpenStreetMap live view of Addis Ababa & regional zones, rep check-ins, and color-coded merchant pins.'
              : 'OpenStreetMap live view of your supervised sales reps, assigned territories, and merchant visits.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFitTrigger((prev) => prev + 1)}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-major px-3 py-1.5 text-xs font-bold text-white hover:bg-major-dark"
        >
          <LocateFixed className="h-3.5 w-3.5 text-minor" /> Fit All Pins
        </button>
      </div>

      {/* Filters & Layer Toggles */}
      <div className="mt-4 grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-3">
        <select
          value={regionFilter}
          onChange={(e) => {
            setRegionFilter(e.target.value as RegionFilter);
            setRepFilter('all');
          }}
          className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-major focus:border-minor focus:outline-none"
        >
          <option value="all">All Territories</option>
          <option value="addis">Addis Ababa Only</option>
          <option value="regional">Regional Hubs Only</option>
        </select>

        <select
          value={repFilter}
          onChange={(e) => setRepFilter(e.target.value)}
          className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-major focus:border-minor focus:outline-none"
        >
          <option value="all">All Monitored Reps ({reps.length})</option>
          {reps.map((r) => (
            <option key={r.rep_id} value={r.rep_id}>
              {r.full_name} ({r.region_name ?? 'Unassigned'})
            </option>
          ))}
        </select>

        <select
          value={outcomeFilter}
          onChange={(e) => setOutcomeFilter(e.target.value as OutcomeFilter)}
          className="min-w-0 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-major focus:border-minor focus:outline-none"
        >
          <option value="all">All Visit Outcomes</option>
          <option value="convinced">Convinced Only</option>
          <option value="follow_up">Follow-Up Only</option>
          <option value="not_interested">Not Interested Only</option>
        </select>
      </div>

      {/* Layer Chips + Legend */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-bold text-slate-500">
            <Layers className="h-3.5 w-3.5" /> Layers:
          </span>
          <button
            type="button"
            onClick={() => setShowVisits((prev) => !prev)}
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
              showVisits ? 'bg-major text-white' : 'bg-slate-100 text-slate-500'
            }`}
          >
            Merchants ({filteredVisits.length})
          </button>
          <button
            type="button"
            onClick={() => setShowReps((prev) => !prev)}
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
              showReps ? 'bg-minor text-white' : 'bg-slate-100 text-slate-500'
            }`}
          >
            Reps ({pinnedRepCount})
          </button>
          <button
            type="button"
            onClick={() => setShowZones((prev) => !prev)}
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
              showZones ? 'bg-major-soft text-major border border-major/30' : 'bg-slate-100 text-slate-500'
            }`}
          >
            Geofence Zones ({filteredZones.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-major" /> Convinced
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-minor" /> Follow-Up
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> Not Interested
          </span>
        </div>
      </div>

      {mapError ? (
        <div className="mt-4 flex items-center gap-2 rounded-xl bg-minor-soft p-4 text-xs font-semibold text-minor-dark">
          <AlertTriangle className="h-4 w-4 shrink-0 text-minor" />
          <span>{mapError}</span>
        </div>
      ) : (
        <div className="relative mt-4 overflow-hidden rounded-xl border border-slate-200">
          {!leafletReady && (
            <div className="flex h-[380px] items-center justify-center bg-slate-50 text-xs text-slate-500">
              Loading OpenStreetMap territory view...
            </div>
          )}
          <div
            ref={mapContainerRef}
            className={`z-0 h-[380px] w-full sm:h-[440px] ${leafletReady ? 'block' : 'hidden'}`}
          />
        </div>
      )}
    </section>
  );
}