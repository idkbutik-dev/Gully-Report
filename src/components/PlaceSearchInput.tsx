import { useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Search, X } from 'lucide-react';

interface SuggestionItem {
  id: string;
  mainText: string;
  secondaryText: string;
  prediction: google.maps.places.PlacePrediction;
}

export interface SelectedPlaceResult {
  lat: number;
  lng: number;
  label: string;
}

interface PlaceSearchInputProps {
  placeholder?: string;
  onSelectPlace: (place: SelectedPlaceResult) => void;
  className?: string;
  compact?: boolean;
}

function isQuotaError(err: unknown): boolean {
  const msg = String(err || '');
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('429') ||
    msg.includes('Quota')
  );
}

export function PlaceSearchInput({
  placeholder = 'Search area or street...',
  onSelectPlace,
  className = '',
  compact = false,
}: PlaceSearchInputProps) {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, []);

  const trimmed = query.trim();

  useEffect(() => {
    if (!placesLib || trimmed.length < 3) {
      setSuggestions([]);
      setErrorMsg(null);
      return;
    }

    if (lastFetchedKeyRef.current === trimmed) return;

    const timer = window.setTimeout(async () => {
      lastFetchedKeyRef.current = trimmed;
      setLoading(true);
      setErrorMsg(null);
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          language: 'en',
        });

        const items: SuggestionItem[] = (res.suggestions || [])
          .filter((s) => Boolean(s.placePrediction))
          .slice(0, 5)
          .map((s) => {
            const p = s.placePrediction!;
            return {
              id: p.placeId || p.text.text,
              mainText: p.mainText?.text || p.text.text,
              secondaryText: p.secondaryText?.text || '',
              prediction: p,
            };
          });
        setSuggestions(items);
        setOpen(true);
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setErrorMsg('Search quota reached. Tap directly on the map instead.');
        } else {
          setErrorMsg('Unable to search right now. Tap the map to choose a point.');
        }
        setSuggestions([]);
      } finally {
        setLoading(false);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [placesLib, trimmed]);

  const handleSelect = async (item: SuggestionItem) => {
    setOpen(false);
    setQuery(item.mainText);
    lastFetchedKeyRef.current = item.mainText;
    try {
      const place = item.prediction.toPlace();
      await place.fetchFields({
        fields: ['location', 'displayName', 'formattedAddress'],
      });
      sessionTokenRef.current = null;
      if (place.location) {
        onSelectPlace({
          lat: place.location.lat(),
          lng: place.location.lng(),
          label: item.mainText || place.displayName || 'Selected location',
        });
      }
    } catch (err) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setErrorMsg('Could not read location details. Try tapping the map.');
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Search
          className="w-4 h-4 text-slate-500 absolute left-3.5 pointer-events-none z-10"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim().length >= 3) setOpen(true);
          }}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className={`w-full pl-10 pr-10 ${compact ? 'h-11 text-sm shadow-sm' : 'h-11 text-sm'} civic-input rounded-xl`}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSuggestions([]);
              lastFetchedKeyRef.current = '';
              setOpen(false);
            }}
            aria-label="Clear search"
            className="absolute right-1.5 h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer z-10"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {open && (loading || suggestions.length > 0 || errorMsg) && (
        <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#C2D4D6] rounded-xl shadow-lg z-40 overflow-hidden">
          {loading && (
            <div className="px-4 py-3 text-sm text-slate-500">Searching places...</div>
          )}
          {!loading && errorMsg && (
            <div className="px-4 py-3 text-sm text-slate-700 bg-[#EDF4F4]">{errorMsg}</div>
          )}
          {!loading &&
            !errorMsg &&
            suggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item)}
                className="w-full min-h-[44px] text-left px-4 py-2.5 hover:bg-[#F3F8F8] transition-colors border-b last:border-b-0 border-[#E3ECEC] cursor-pointer"
              >
                <div className="text-sm font-medium text-slate-900 truncate">
                  {item.mainText}
                </div>
                {item.secondaryText && (
                  <div className="text-xs text-slate-500 truncate mt-0.5">
                    {item.secondaryText}
                  </div>
                )}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
