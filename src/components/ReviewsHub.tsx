import React, {useMemo, useState} from 'react';
import {MessageSquare, Star} from 'lucide-react';
import {
  TRIP_TYPES,
  type Destination,
  type Review,
  type TripType,
} from '../types/travel';

interface ReviewsHubProps {
  reviews: Review[];
  destinations: Destination[];
  onOpenDestination: (destination: Destination) => void;
}

export const ReviewsHub: React.FC<ReviewsHubProps> = ({
  reviews,
  destinations,
  onOpenDestination,
}) => {
  const [tripFilter, setTripFilter] = useState<TripType | 'all'>('all');
  const [minRating, setMinRating] = useState<number>(0);

  const destinationLookup = useMemo(() => {
    const lookup: Record<string, Destination> = {};
    destinations.forEach((d) => {
      lookup[d.id] = d;
    });
    return lookup;
  }, [destinations]);

  const filteredReviews = useMemo(() => {
    return reviews.filter((r) => {
      if (tripFilter !== 'all' && r.tripType !== tripFilter) return false;
      if (r.rating < minRating) return false;
      return true;
    });
  }, [reviews, tripFilter, minRating]);

  return (
    <section className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Ulasan &amp; Pengalaman Wisatawan
          </h2>
          <p className="text-sm text-slate-600">
            Catatan jujur dari pengunjung untuk membantu Anda memperkirakan budget dan suasana lokasi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTripFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
              tripFilter === 'all'
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
          >
            Semua Tipe
          </button>
          {TRIP_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTripFilter(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                tripFilter === t
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              {t}
            </button>
          ))}
          <select
            aria-label="Filter rating minimum"
            value={minRating}
            onChange={(e) => setMinRating(Number(e.target.value))}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-teal-700"
          >
            <option value={0}>Semua Rating</option>
            <option value={4}>Rating 4+ Bintang</option>
            <option value={5}>Rating 5 Bintang</option>
          </select>
        </div>
      </div>

      {filteredReviews.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <MessageSquare className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-900">
            Belum Ada Ulasan yang Sesuai
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Pilih salah satu destinasi di halaman Jelajah untuk menulis ulasan perjalanan pertama Anda.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredReviews.map((review) => {
            const targetDest = destinationLookup[review.destinationId];
            return (
              <article
                key={review.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="truncate font-medium text-teal-800">
                      {review.destinationTitle}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900 tabular-nums shrink-0">
                      <Star
                        className="w-3.5 h-3.5 fill-amber-500 text-amber-500"
                        aria-hidden="true"
                      />
                      {review.rating.toFixed(1)}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-base font-semibold text-slate-900 line-clamp-1">
                      {review.title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed line-clamp-3">
                      {review.comment}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="truncate">
                    <strong className="font-medium text-slate-800">
                      {review.authorName}
                    </strong>{' '}
                    · {review.tripType}
                  </span>
                  {targetDest && (
                    <button
                      type="button"
                      onClick={() => onOpenDestination(targetDest)}
                      className="text-xs font-semibold text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Lihat Destinasi
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
