import { useEffect, useRef } from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  ColorScheme,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps';
import { AlertCircle, Crosshair, Loader2, MapPin } from 'lucide-react';
import {
  CATEGORY_MAP,
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  PATTERN_ALERT_META,
  SEVERITY_META,
} from '../lib/constants';
import type { DeadZoneCluster, MultiFailureArea } from '../types';
import { CategoryIcon } from './CategoryIcon';
import { PlaceSearchInput, type SelectedPlaceResult } from './PlaceSearchInput';

interface DeadZoneMapProps {
  apiKeyPresent: boolean;
  apiError: string | null;
  zones: DeadZoneCluster[];
  multiAreas: MultiFailureArea[];
  selectedZoneId: string | null;
  onSelectZone: (zoneId: string) => void;
  showMultiOverlays: boolean;
  showIndividualPins: boolean;
  pickMode: boolean;
  draftPin: { lat: number; lng: number } | null;
  onPickLocation: (lat: number, lng: number, label?: string) => void;
  focusTarget: { lat: number; lng: number; zoom?: number; seq: number } | null;
  onViewportCenterChange?: (center: { lat: number; lng: number }) => void;
}

function ZoneCircleOverlays({
  zones,
  multiAreas,
  selectedZoneId,
  showMultiOverlays,
  onSelectZone,
}: {
  zones: DeadZoneCluster[];
  multiAreas: MultiFailureArea[];
  selectedZoneId: string | null;
  showMultiOverlays: boolean;
  onSelectZone: (zoneId: string) => void;
}) {
  const map = useMap();
  const circlesRef = useRef<google.maps.Circle[]>([]);
  const onSelectZoneRef = useRef(onSelectZone);
  onSelectZoneRef.current = onSelectZone;

  useEffect(() => {
    if (!map) return;

    circlesRef.current.forEach((c) => {
      google.maps.event.clearInstanceListeners(c);
      c.setMap(null);
    });
    circlesRef.current = [];

    if (showMultiOverlays) {
      multiAreas.forEach((area) => {
        const ring = new google.maps.Circle({
          map,
          center: area.centroid,
          radius: Math.max(500, area.radiusMeters),
          fillColor: '#0E8587',
          fillOpacity: 0.08,
          strokeColor: '#0E8587',
          strokeOpacity: 0.55,
          strokeWeight: 1.5,
          clickable: false,
          zIndex: 1,
        });
        circlesRef.current.push(ring);
      });
    }

    zones.forEach((zone) => {
      const sev = SEVERITY_META[zone.maxSeverity];
      const isSelected = zone.id === selectedZoneId;
      const fillOpacity =
        zone.maxSeverity === 'critical'
          ? 0.2
          : zone.maxSeverity === 'high'
            ? 0.16
            : zone.maxSeverity === 'medium'
              ? 0.14
              : 0.12;

      const circle = new google.maps.Circle({
        map,
        center: zone.centroid,
        radius: zone.radiusMeters,
        fillColor: sev.dotColor,
        fillOpacity: isSelected ? Math.min(0.32, fillOpacity + 0.1) : fillOpacity,
        strokeColor: isSelected ? '#0F172A' : sev.dotColor,
        strokeOpacity: isSelected ? 0.92 : 0.72,
        strokeWeight: isSelected ? 2.5 : 1.5,
        clickable: true,
        zIndex: isSelected ? 10 : zone.maxSeverity === 'critical' ? 6 : 3,
      });

      circle.addListener('click', () => {
        onSelectZoneRef.current(zone.id);
      });

      circlesRef.current.push(circle);
    });

    return () => {
      circlesRef.current.forEach((c) => {
        google.maps.event.clearInstanceListeners(c);
        c.setMap(null);
      });
      circlesRef.current = [];
    };
  }, [map, zones, multiAreas, selectedZoneId, showMultiOverlays]);

  return null;
}

function MapCameraController({
  focusTarget,
  onCenterChange,
}: {
  focusTarget: { lat: number; lng: number; zoom?: number; seq: number } | null;
  onCenterChange?: (center: { lat: number; lng: number }) => void;
}) {
  const map = useMap();
  const lastSeqRef = useRef(-1);
  const onCenterRef = useRef(onCenterChange);
  onCenterRef.current = onCenterChange;

  useEffect(() => {
    if (!map || !focusTarget || focusTarget.seq === lastSeqRef.current) return;
    lastSeqRef.current = focusTarget.seq;
    map.panTo({ lat: focusTarget.lat, lng: focusTarget.lng });
    if (typeof focusTarget.zoom === 'number') {
      map.setZoom(focusTarget.zoom);
    }
  }, [map, focusTarget]);

  useEffect(() => {
    if (!map) return;
    const listener = map.addListener('idle', () => {
      const c = map.getCenter();
      if (c && onCenterRef.current) {
        onCenterRef.current({ lat: c.lat(), lng: c.lng() });
      }
    });
    return () => listener.remove();
  }, [map]);

  return null;
}

export function DeadZoneMap({
  apiKeyPresent,
  apiError,
  zones,
  multiAreas,
  selectedZoneId,
  onSelectZone,
  showMultiOverlays,
  showIndividualPins,
  pickMode,
  draftPin,
  onPickLocation,
  focusTarget,
  onViewportCenterChange,
}: DeadZoneMapProps) {
  const loadingStatus = useApiLoadingStatus();
  const selectedZone = zones.find((z) => z.id === selectedZoneId) || null;

  const handleMapClick = (e: MapMouseEvent) => {
    if (!pickMode) return;
    const latLng = e.detail.latLng;
    if (latLng) {
      onPickLocation(latLng.lat, latLng.lng);
    }
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onPickLocation(pos.coords.latitude, pos.coords.longitude, 'Current location');
      },
      (err) => {
        console.warn('Geolocation denied or unavailable:', err.message);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handlePlaceSelect = (place: SelectedPlaceResult) => {
    onPickLocation(place.lat, place.lng, place.label);
  };

  const mapUnavailable =
    !apiKeyPresent ||
    Boolean(apiError) ||
    loadingStatus === APILoadingStatus.AUTH_FAILURE ||
    loadingStatus === APILoadingStatus.FAILED;

  const unavailableMessage = !apiKeyPresent
    ? 'Google Maps key is missing from this environment. Add VITE_GOOGLE_MAPS_API_KEY in project settings to display live map tiles.'
    : loadingStatus === APILoadingStatus.AUTH_FAILURE
      ? 'Google Maps authentication failed for this key or domain. Check key restrictions or billing status.'
      : apiError || 'Google Maps failed to load. Check your network connection and try refreshing the page.';

  return (
    <div className="relative w-full h-full bg-[#E9F2F2]">
      {/* Search + Locate controls overlay */}
      <div className="absolute top-3 left-3 right-3 sm:right-auto sm:w-80 z-20 flex items-center gap-2">
        <PlaceSearchInput
          placeholder="Search street or area..."
          onSelectPlace={handlePlaceSelect}
          className="flex-1"
          compact
        />
        <button
          type="button"
          onClick={handleLocateMe}
          title="Center on my current location"
          aria-label="Center on my current location"
          className="h-11 w-11 shrink-0 flex items-center justify-center bg-white border border-[#C2D4D6] rounded-xl text-slate-700 hover:bg-[#F4FAFA] hover:text-[#0E8587] shadow-sm transition-colors cursor-pointer"
        >
          <Crosshair className="w-4 h-4" />
        </button>
      </div>

      {pickMode && (
        <div className="absolute top-[64px] left-3 z-20 civic-btn-primary px-3.5 py-2 rounded-xl text-xs flex items-center gap-2 pointer-events-none">
          <MapPin className="w-3.5 h-3.5 shrink-0" />
          <span>Tap anywhere on the map to place your pin</span>
        </div>
      )}

      {/* Map wrapper uses absolute inset-0 so GoogleMap never collapses to 0x0 inside flex parents */}
      <div className="absolute inset-0">
        {mapUnavailable ? (
          <div className="w-full h-full flex items-center justify-center p-6 bg-[#EDF4F4]">
            <div className="civic-card rounded-2xl p-6 max-w-md w-full text-center space-y-3">
              <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-center justify-center mx-auto">
                <AlertCircle className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-slate-900">
                Live map unavailable
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {unavailableMessage}
              </p>
              <p className="text-xs text-slate-500">
                You can still browse incidents, view the dashboard, and submit reports using coordinates or the list panel.
              </p>
            </div>
          </div>
        ) : (
          <>
            {loadingStatus === APILoadingStatus.LOADING && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#EDF4F4]/90 pointer-events-none">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-700 bg-white border border-[#D7E3E4] rounded-xl px-4 py-2.5 shadow-sm">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0E8587]" />
                  <span>Loading live map...</span>
                </div>
              </div>
            )}

            <GoogleMap
              defaultCenter={DEFAULT_MAP_CENTER}
              defaultZoom={DEFAULT_MAP_ZOOM}
              mapId="DEMO_MAP_ID"
              colorScheme={ColorScheme.LIGHT}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              gestureHandling="greedy"
              disableDefaultUI={false}
              mapTypeControl={false}
              streetViewControl={false}
              fullscreenControl={false}
              onClick={handleMapClick}
              style={{ width: '100%', height: '100%' }}
            >
              <MapCameraController
                focusTarget={focusTarget}
                onCenterChange={onViewportCenterChange}
              />

              <ZoneCircleOverlays
                zones={zones}
                multiAreas={multiAreas}
                selectedZoneId={selectedZoneId}
                showMultiOverlays={showMultiOverlays}
                onSelectZone={onSelectZone}
              />

              {zones.map((zone) => {
                const cat = CATEGORY_MAP[zone.category];
                const sev = SEVERITY_META[zone.maxSeverity];
                const isSelected = zone.id === selectedZoneId;
                const alertSummary = zone.alerts
                  .map((a) => PATTERN_ALERT_META[a].label)
                  .join(', ');

                return (
                  <AdvancedMarker
                    key={zone.id}
                    position={zone.centroid}
                    zIndex={isSelected ? 60 : zone.maxSeverity === 'critical' ? 40 : 18}
                    onClick={() => onSelectZone(zone.id)}
                    title={`${zone.areaLabel} — ${zone.dominantIssueType} (${sev.label}, Priority ${zone.priority.score}/100, ${zone.reportCount} report${zone.reportCount === 1 ? '' : 's'}${alertSummary ? ` · ${alertSummary}` : ''})`}
                  >
                    <button
                      type="button"
                      className={`min-h-[40px] min-w-[46px] px-2.5 inline-flex items-center justify-center gap-1 rounded-xl tabular-nums text-xs font-semibold transition-transform cursor-pointer ${
                        isSelected ? 'scale-110 ring-4 ring-[#0E8587]/35' : 'hover:scale-105'
                      }`}
                      style={{
                        backgroundColor: isSelected ? '#0E8587' : sev.dotColor,
                        border: '2px solid #FFFFFF',
                        color: '#FFFFFF',
                        boxShadow: '0 4px 12px -2px rgba(15, 23, 42, 0.32)',
                      }}
                      aria-label={`${zone.areaLabel}: ${sev.label} severity ${cat.label} incident, ${zone.reportCount} reports`}
                    >
                      <CategoryIcon category={zone.category} className="w-3.5 h-3.5 shrink-0" />
                      <span>{zone.reportCount}</span>
                    </button>
                  </AdvancedMarker>
                );
              })}

              {(showIndividualPins || selectedZone) &&
                (showIndividualPins ? zones.flatMap((z) => z.reports) : selectedZone!.reports).map(
                  (report) => {
                    const stColor =
                      report.status === 'resolved'
                        ? '#16A34A'
                        : report.status === 'in_progress'
                          ? '#EA580C'
                          : '#CA8A04';
                    return (
                      <AdvancedMarker
                        key={`pt-${report.id}`}
                        position={{ lat: report.lat, lng: report.lng }}
                        zIndex={12}
                        title={`${report.issueType} (${report.status})`}
                      >
                        <div
                          className="w-3.5 h-3.5 rounded-full border-2 border-white shadow-md"
                          style={{ backgroundColor: stColor }}
                        />
                      </AdvancedMarker>
                    );
                  }
                )}

              {draftPin && (
                <AdvancedMarker position={draftPin} zIndex={99} title="New report location">
                  <div className="flex flex-col items-center -translate-y-1">
                    <div className="w-10 h-10 rounded-full bg-[#0E8587] text-white border-2 border-white shadow-lg flex items-center justify-center">
                      <MapPin className="w-5 h-5" />
                    </div>
                  </div>
                </AdvancedMarker>
              )}
            </GoogleMap>
          </>
        )}
      </div>

      {/* Compact severity legend with explicit text labels (desktop / tablet) */}
      {!mapUnavailable && (
        <div className="absolute bottom-3 left-3 z-20 hidden sm:flex items-center gap-3.5 bg-white border border-[#D7E3E4] rounded-xl px-3.5 py-2 text-xs font-medium text-slate-700 shadow-sm">
          <span className="text-slate-500">Severity:</span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" aria-hidden="true" />
            <span>Critical</span>
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-full bg-[#EA580C]" aria-hidden="true" />
            <span>High</span>
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-full bg-[#CA8A04]" aria-hidden="true" />
            <span>Medium</span>
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" aria-hidden="true" />
            <span>Low</span>
          </span>
        </div>
      )}
    </div>
  );
}
