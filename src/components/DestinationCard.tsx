import React, {useState} from 'react';
import {
  Bookmark,
  CalendarCheck,
  CalendarPlus,
  Check,
  Clock,
  MapPin,
  Scale,
  Star,
} from 'lucide-react';
import {
  formatIdr,
  getBudgetLabel,
  getCategoryLabel,
  getDefaultCoverForCategory,
  type Destination,
} from '../types/travel';

interface DestinationCardProps {
  destination: Destination;
  averageRating: number;
  reviewCount: number;
  isSelected?: boolean;
  isSaved?: boolean;
  isCompared?: boolean;
  isInItinerary?: boolean;
  onSelectDetail: (destination: Destination) => void;
  onFocusOnMap: (destination: Destination) => void;
  onToggleSave?: (destinationId: string) => void;
  onToggleCompare?: (destinationId: string) => void;
  onQuickAddItinerary?: (destinationId: string) => void;
}

export const DestinationCard: React.FC<DestinationCardProps> = ({
  destination,
  averageRating,
  reviewCount,
  isSelected = false,
  isSaved = false,
  isCompared = false,
  isInItinerary = false,
  onSelectDetail,
  onFocusOnMap,
  onToggleSave,
  onToggleCompare,
  onQuickAddItinerary,
}) => {
  const [imgError, setImgError] = useState(false);
  const coverSrc = destination.imageUrl || getDefaultCoverForCategory(destination.category);

  return (
    <article
      className={`group bg-white rounded-xl border transition-all duration-300 ease-out hover:scale-[1.02] hover:shadow-lg overflow-hidden flex flex-col ${
        isSelected
          ? 'border-teal-700 ring-1 ring-teal-700/20'
          : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      {/* 4:3 Image Frame with Zero-Broken-Image Fallback */}
      <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
        {!imgError && coverSrc ? (
          <img
            src={coverSrc}
            alt={`${destination.title} di ${destination.city}`}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-200 via-slate-100 to-teal-50 flex flex-col items-center justify-center p-4 text-center">
            <MapPin className="w-8 h-8 text-teal-700/70 mb-2" aria-hidden="true" />
            <span className="text-xs font-medium text-slate-600 line-clamp-1">
              {destination.title}
            </span>
          </div>
        )}

        {onToggleCompare && (
          <button
            type="button"
            aria-pressed={isCompared}
            onClick={(e) => {
              e.stopPropagation();
              onToggleCompare(destination.id);
            }}
            className={`absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              isCompared
                ? 'bg-slate-900 text-white'
                : 'bg-white/90 text-slate-800 hover:bg-white'
            }`}
          >
            {isCompared ? (
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Scale className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {isCompared ? 'Dibandingkan' : 'Bandingkan'}
          </button>
        )}

        {averageRating > 4.5 && reviewCount > 0 && (
          <div className="absolute top-3 right-14 bg-amber-500 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 shadow-sm">
            <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            Populer
          </div>
        )}

        {onToggleSave && (
          <button
            type="button"
            aria-label={isSaved ? 'Hapus dari daftar tersimpan' : 'Simpan destinasi'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(destination.id);
            }}
            className={`absolute top-3 right-3 w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              isSaved
                ? 'bg-teal-700 text-white'
                : 'bg-white/90 text-slate-700 hover:bg-white'
            }`}
          >
            <Bookmark
              className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      {/* Card Content - Zero-Pill Unboxed Metadata */}
      <div className="p-4 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate">
            <span className="font-medium text-teal-800">
              {getCategoryLabel(destination.category)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">
              {destination.city}, {destination.region}
            </span>
          </div>

          <h3 className="text-base font-semibold text-slate-900 leading-snug line-clamp-1">
            {destination.title}
          </h3>

          <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">
            {destination.description}
          </p>

          <p className="text-xs text-slate-500 truncate pt-0.5">
            {destination.activities.slice(0, 3).join(' · ')}
          </p>
        </div>

        <div className="pt-3 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
            <div>
              <span className="font-mono font-semibold text-sm text-slate-900">
                {formatIdr(destination.estimatedCostIdr)}
              </span>
              <span className="text-slate-500">
                {' '}/ hari · {getBudgetLabel(destination.budgetTier)}
              </span>
            </div>

            <div className="inline-flex items-center gap-1 text-slate-700 shrink-0">
              <Star
                className={`w-3.5 h-3.5 ${
                  reviewCount > 0 ? 'fill-amber-500 text-amber-500' : 'text-slate-300'
                }`}
                aria-hidden="true"
              />
              <span className="font-semibold">
                {reviewCount > 0 ? averageRating.toFixed(1) : 'Baru'}
              </span>
              {reviewCount > 0 && (
                <span className="text-slate-500">({reviewCount})</span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5">
            <label
              htmlFor={`duration-card-${destination.id}`}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
              Durasi (Hari)
            </label>
            <div className="inline-flex items-center gap-1.5">
              <input
                id={`duration-card-${destination.id}`}
                type="number"
                readOnly
                aria-label="Durasi (Hari) yang disarankan"
                value={destination.estimatedDurationDays || 1}
                onClick={(e) => e.stopPropagation()}
                className="w-12 px-1.5 py-0.5 text-xs font-mono font-semibold text-center text-slate-900 bg-white border border-slate-200 rounded focus:outline-none tabular-nums cursor-default"
              />
              <span className="text-[11px] text-slate-500 whitespace-nowrap">
                hari disarankan
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectDetail(destination)}
              className="flex-1 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Lihat Detail &amp; Ulasan
            </button>
            <button
              type="button"
              onClick={() => onFocusOnMap(destination)}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Peta
            </button>
            {onQuickAddItinerary && (
              <button
                type="button"
                aria-label={
                  isInItinerary
                    ? 'Sudah masuk di Itinerary Saya'
                    : 'Tambahkan ke Itinerary Saya'
                }
                title={
                  isInItinerary
                    ? 'Sudah masuk di Itinerary Saya'
                    : 'Tambahkan ke Itinerary Saya'
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickAddItinerary(destination.id);
                }}
                className={`p-2 rounded-lg border transition-colors shrink-0 cursor-pointer ${
                  isInItinerary
                    ? 'bg-teal-50 border-teal-300 text-teal-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {isInItinerary ? (
                  <CalendarCheck className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <CalendarPlus className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
};
