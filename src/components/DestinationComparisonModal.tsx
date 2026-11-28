import React from 'react';
import {
  CalendarPlus,
  Check,
  Clock,
  ExternalLink,
  MapPin,
  Plus,
  Scale,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatIdr,
  getBudgetLabel,
  getCategoryLabel,
  getDefaultCoverForCategory,
  type Destination,
} from '../types/travel';

interface DestinationComparisonModalProps {
  selectedDestinations: Destination[];
  allDestinations: Destination[];
  reviewStats: Record<string, {avg: number; count: number; sum: number}>;
  itineraryDestinationSet: Set<string>;
  onAddDestination: (destinationId: string) => void;
  onRemoveDestination: (destinationId: string) => void;
  onClearAll: () => void;
  onOpenDetail: (destination: Destination) => void;
  onFocusMap: (destination: Destination) => void;
  onQuickAddItinerary: (destinationId: string) => void;
  onClose: () => void;
}

export const DestinationComparisonModal: React.FC<
  DestinationComparisonModalProps
> = ({
  selectedDestinations,
  allDestinations,
  reviewStats,
  itineraryDestinationSet,
  onAddDestination,
  onRemoveDestination,
  onClearAll,
  onOpenDetail,
  onFocusMap,
  onQuickAddItinerary,
  onClose,
}) => {
  const selectedIds = new Set(selectedDestinations.map((d) => d.id));
  const availableToAdd = allDestinations.filter((d) => !selectedIds.has(d.id));

  const lowestCost =
    selectedDestinations.length >= 2
      ? Math.min(...selectedDestinations.map((d) => d.estimatedCostIdr))
      : null;

  const ratedValues = selectedDestinations
    .map((d) => reviewStats[d.id]?.avg ?? 0)
    .filter((v) => v > 0);
  const highestRating =
    ratedValues.length >= 2 ? Math.max(...ratedValues) : null;

  // Hitung aktivitas yang sama jika ada >= 2 destinasi dibandingkan
  const activityFrequency = new Map<string, number>();
  selectedDestinations.forEach((d) => {
    d.activities.forEach((act) => {
      activityFrequency.set(act, (activityFrequency.get(act) ?? 0) + 1);
    });
  });

  const emptySlotsCount = Math.max(0, 3 - selectedDestinations.length);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-5xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden max-h-screen sm:max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white sticky top-0 z-10">
          <div className="min-w-0">
            <div className="text-xs font-medium text-teal-800 flex items-center gap-1.5">
              <Scale className="w-3.5 h-3.5" aria-hidden="true" />
              Perbandingan Destinasi ({selectedDestinations.length}/3)
            </div>
            <h2
              id="compare-modal-title"
              className="text-lg sm:text-xl font-bold text-slate-900 truncate"
            >
              Bandingkan Biaya, Rating, dan Pilihan Aktivitas
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {selectedDestinations.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Kosongkan
              </button>
            )}
            <button
              type="button"
              aria-label="Tutup perbandingan"
              onClick={onClose}
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-5 sm:p-6 space-y-6">
          {selectedDestinations.length === 0 ? (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-8 text-center space-y-4">
              <Scale
                className="w-8 h-8 text-teal-700 mx-auto"
                aria-hidden="true"
              />
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-base font-semibold text-slate-900">
                  Belum Ada Destinasi untuk Dibandingkan
                </h3>
                <p className="text-sm text-slate-600">
                  Pilih hingga 3 destinasi langsung di bawah ini atau klik tombol{' '}
                  <strong>Bandingkan</strong> pada kartu destinasi.
                </p>
              </div>
              {availableToAdd.length > 0 && (
                <div className="max-w-xs mx-auto">
                  <select
                    aria-label="Pilih destinasi pertama untuk dibandingkan"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        onAddDestination(e.target.value);
                      }
                    }}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-teal-700"
                  >
                    <option value="">+ Pilih destinasi pertama...</option>
                    {availableToAdd.map((dest) => (
                      <option key={dest.id} value={dest.id}>
                        {dest.title} ({dest.city})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full min-w-[680px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 align-top">
                    <th className="w-44 p-4 text-xs font-semibold text-slate-600">
                      Kriteria Perbandingan
                    </th>
                    {selectedDestinations.map((dest) => {
                      const coverSrc =
                        dest.imageUrl ||
                        getDefaultCoverForCategory(dest.category);
                      return (
                        <th key={dest.id} className="p-4 min-w-[210px] font-normal">
                          <div className="space-y-3">
                            <div className="relative aspect-[16/10] rounded-lg overflow-hidden bg-slate-100 border border-slate-200">
                              <img
                                src={coverSrc}
                                alt={dest.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              <button
                                type="button"
                                aria-label={`Hapus ${dest.title} dari perbandingan`}
                                onClick={() => onRemoveDestination(dest.id)}
                                className="absolute top-2 right-2 w-7 h-7 rounded-md bg-white/95 hover:bg-white text-slate-700 flex items-center justify-center shadow-xs cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                            <div className="space-y-1">
                              <p className="text-xs text-slate-500">
                                <span className="font-medium text-teal-800">
                                  {getCategoryLabel(dest.category)}
                                </span>
                                {' · '}
                                {dest.city}
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenDetail(dest);
                                }}
                                className="text-sm font-bold text-slate-900 hover:text-teal-800 text-left line-clamp-2 cursor-pointer"
                              >
                                {dest.title}
                              </button>
                            </div>
                          </div>
                        </th>
                      );
                    })}
                    {emptySlotsCount > 0 &&
                      Array.from({length: emptySlotsCount}).map((_, slotIdx) => (
                        <th
                          key={`empty-${slotIdx}`}
                          className="p-4 min-w-[200px] font-normal align-middle bg-slate-50/40"
                        >
                          {availableToAdd.length > 0 ? (
                            <div className="border border-dashed border-slate-300 rounded-lg p-3.5 space-y-2 text-center bg-white">
                              <Plus
                                className="w-5 h-5 text-slate-400 mx-auto"
                                aria-hidden="true"
                              />
                              <p className="text-xs font-medium text-slate-700">
                                Tambah Destinasi #{selectedDestinations.length + slotIdx + 1}
                              </p>
                              <select
                                aria-label={`Pilih destinasi pembanding ke-${selectedDestinations.length + slotIdx + 1}`}
                                value=""
                                onChange={(e) => {
                                  if (e.target.value) {
                                    onAddDestination(e.target.value);
                                  }
                                }}
                                className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-teal-700"
                              >
                                <option value="">Pilih lokasi...</option>
                                {availableToAdd.map((item) => (
                                  <option key={item.id} value={item.id}>
                                    {item.title} ({item.city})
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : (
                            <p className="text-xs text-slate-400 text-center">
                              Semua destinasi sudah dipilih
                            </p>
                          )}
                        </th>
                      ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-200 text-sm">
                  {/* Cost Row */}
                  <tr>
                    <td className="p-4 font-semibold text-xs text-slate-700 bg-slate-50/40 align-top">
                      Estimasi Biaya / Hari
                    </td>
                    {selectedDestinations.map((dest) => {
                      const isCheapest =
                        lowestCost !== null && dest.estimatedCostIdr === lowestCost;
                      return (
                        <td key={dest.id} className="p-4 align-top">
                          <div className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                            {formatIdr(dest.estimatedCostIdr)}
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5">
                            Kategori: {getBudgetLabel(dest.budgetTier)}
                          </div>
                          {isCheapest && (
                            <div className="mt-1.5 text-xs font-semibold text-emerald-800 inline-flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              Paling Hemat
                            </div>
                          )}
                        </td>
                      );
                    })}
                    {emptySlotsCount > 0 &&
                      Array.from({length: emptySlotsCount}).map((_, i) => (
                        <td key={`empty-cost-${i}`} className="p-4 text-xs text-slate-400">
                          —
                        </td>
                      ))}
                  </tr>

                  {/* Estimated Duration Row */}
                  <tr>
                    <td className="p-4 font-semibold text-xs text-slate-700 bg-slate-50/40 align-top">
                      Estimasi Durasi Kunjungan
                    </td>
                    {selectedDestinations.map((dest) => (
                      <td key={`dur-${dest.id}`} className="p-4 align-top">
                        <div className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                          {dest.estimatedDurationDays || 1} Hari
                        </div>
                        <div className="text-xs text-slate-500">
                          Rekomendasi eksplorasi
                        </div>
                      </td>
                    ))}
                    {emptySlotsCount > 0 &&
                      Array.from({length: emptySlotsCount}).map((_, i) => (
                        <td key={`empty-dur-${i}`} className="p-4 text-xs text-slate-400">
                          —
                        </td>
                      ))}
                  </tr>

                  {/* Rating Row */}
                  <tr>
                    <td className="p-4 font-semibold text-xs text-slate-700 bg-slate-50/40 align-top">
                      Rating &amp; Ulasan
                    </td>
                    {selectedDestinations.map((dest) => {
                      const stat = reviewStats[dest.id];
                      const avg = stat?.avg ?? 0;
                      const count = stat?.count ?? 0;
                      const isTopRated =
                        highestRating !== null &&
                        count > 0 &&
                        Math.abs(avg - highestRating) < 0.001;
                      return (
                        <td key={dest.id} className="p-4 align-top">
                          {count > 0 ? (
                            <div className="space-y-1">
                              <div className="inline-flex items-center gap-1.5 font-mono text-base font-semibold text-slate-900 tabular-nums">
                                <Star
                                  className="w-4 h-4 fill-amber-500 text-amber-500"
                                  aria-hidden="true"
                                />
                                {avg.toFixed(1)}
                                <span className="font-sans text-xs font-normal text-slate-500">
                                  / 5.0 ({count} ulasan)
                                </span>
                              </div>
                              {isTopRated && (
                                <div className="text-xs font-semibold text-teal-800 flex items-center gap-1">
                                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                  Rating Tertinggi
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">
                              Belum ada ulasan
                            </span>
                          )}
                        </td>
                      );
                    })}
                    {emptySlotsCount > 0 &&
                      Array.from({length: emptySlotsCount}).map((_, i) => (
                        <td key={`empty-rating-${i}`} className="p-4 text-xs text-slate-400">
                          —
                        </td>
                      ))}
                  </tr>

                  {/* Activities Row */}
                  <tr>
                    <td className="p-4 font-semibold text-xs text-slate-700 bg-slate-50/40 align-top">
                      Pilihan Aktivitas
                    </td>
                    {selectedDestinations.map((dest) => (
                      <td key={dest.id} className="p-4 align-top">
                        <div className="text-xs font-mono text-slate-500 tabular-nums mb-2">
                          {dest.activities.length} aktivitas tersedia
                        </div>
                        <ul className="space-y-1.5 text-xs text-slate-700">
                          {dest.activities.map((act) => {
                            const isShared =
                              selectedDestinations.length >= 2 &&
                              (activityFrequency.get(act) ?? 0) > 1;
                            return (
                              <li key={act} className="flex items-start gap-1.5">
                                <span
                                  className={`font-semibold ${
                                    isShared ? 'text-teal-700' : 'text-slate-400'
                                  }`}
                                >
                                  ·
                                </span>
                                <span
                                  className={
                                    isShared ? 'font-semibold text-teal-900' : ''
                                  }
                                >
                                  {act}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      </td>
                    ))}
                    {emptySlotsCount > 0 &&
                      Array.from({length: emptySlotsCount}).map((_, i) => (
                        <td key={`empty-act-${i}`} className="p-4 text-xs text-slate-400">
                          —
                        </td>
                      ))}
                  </tr>

                  {/* Location & Open Hours */}
                  <tr>
                    <td className="p-4 font-semibold text-xs text-slate-700 bg-slate-50/40 align-top">
                      Lokasi &amp; Jam Buka
                    </td>
                    {selectedDestinations.map((dest) => (
                      <td key={dest.id} className="p-4 align-top space-y-2 text-xs text-slate-600">
                        <div className="flex items-start gap-1.5">
                          <MapPin
                            className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            {dest.city}, {dest.region}
                          </span>
                        </div>
                        <div className="flex items-start gap-1.5">
                          <Clock
                            className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{dest.openHours || 'Fleksibel'}</span>
                        </div>
                      </td>
                    ))}
                    {emptySlotsCount > 0 &&
                      Array.from({length: emptySlotsCount}).map((_, i) => (
                        <td key={`empty-loc-${i}`} className="p-4 text-xs text-slate-400">
                          —
                        </td>
                      ))}
                  </tr>

                  {/* Quick Actions Row */}
                  <tr>
                    <td className="p-4 font-semibold text-xs text-slate-700 bg-slate-50/40 align-top">
                      Tindakan Cepat
                    </td>
                    {selectedDestinations.map((dest) => {
                      const inItinerary = itineraryDestinationSet.has(dest.id);
                      return (
                        <td key={dest.id} className="p-4 align-top">
                          <div className="flex flex-col gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenDetail(dest);
                              }}
                              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                            >
                              Lihat Detail
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </button>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onFocusMap(dest);
                                }}
                                className="flex-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                              >
                                Peta
                              </button>
                              <button
                                type="button"
                                onClick={() => onQuickAddItinerary(dest.id)}
                                className={`flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                                  inItinerary
                                    ? 'bg-teal-50 border-teal-300 text-teal-800'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                                {inItinerary ? 'Di Itinerary' : 'Itinerary'}
                              </button>
                            </div>
                          </div>
                        </td>
                      );
                    })}
                    {emptySlotsCount > 0 &&
                      Array.from({length: emptySlotsCount}).map((_, i) => (
                        <td key={`empty-actions-${i}`} className="p-4 text-xs text-slate-400">
                          —
                        </td>
                      ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
