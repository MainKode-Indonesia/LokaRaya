import React, {useState} from 'react';
import {CheckCircle2, MapPin, RotateCcw, Search} from 'lucide-react';
import {searchAdminGeocode, type GeocodingSuggestion} from '../lib/geocoding';
import {hasValidDestinationCoords} from '../lib/maps';
import {
  ACTIVITY_OPTIONS,
  BUDGET_OPTIONS,
  CATEGORY_OPTIONS,
  CURATED_COVER_IMAGES,
  type BudgetTier,
  type DestinationInput,
  type DestinationStatus,
  type HolidayCategory,
} from '../types/travel';
import {LokaRayaMap} from './map/LokaRayaMap';

export interface AdminDestinationEditorProps {
  editingId: string | null;
  formState: DestinationInput;
  setFormState: React.Dispatch<React.SetStateAction<DestinationInput>>;
  adminToken: string;
  saving: boolean;
  onSubmit: (e: React.FormEvent) => void | Promise<void>;
  onCancel: () => void;
  onFeedback: (feedback: {type: 'ok' | 'err'; text: string}) => void;
}

const AdminNominatimSearch: React.FC<{
  adminToken: string;
  onApplySuggestion: (suggestion: GeocodingSuggestion) => void;
  onError: (msg: string) => void;
}> = ({adminToken, onApplySuggestion, onError}) => {
  const [queryText, setQueryText] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<GeocodingSuggestion[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const handleSearch = async () => {
    const trimmed = queryText.trim();
    if (trimmed.length < 3) {
      onError('Masukkan minimal 3 karakter untuk mencari alamat.');
      return;
    }
    setLoading(true);
    setHasSearched(true);
    const {results: nextResults, error} = await searchAdminGeocode(
      trimmed,
      adminToken
    );
    setLoading(false);
    if (error) {
      onError(error);
      setResults([]);
      return;
    }
    setResults(nextResults);
  };

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor="admin-nominatim-search"
          className="text-xs font-semibold text-slate-900 block"
        >
          Pencarian Alamat Opsional (OpenStreetMap Nominatim)
        </label>
        <span className="text-[11px] text-slate-500">
          Opsional · Anda juga dapat klik langsung pada peta Leaflet di bawah
        </span>
      </div>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            id="admin-nominatim-search"
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSearch();
              }
            }}
            placeholder="Cari nama tempat atau alamat di Indonesia (mis. Candi Borobudur)..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
          />
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleSearch()}
          className="px-3.5 py-2 text-xs font-semibold text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
        >
          {loading ? 'Mencari...' : 'Cari Alamat'}
        </button>
      </div>

      {results.length > 0 && (
        <ul className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-56 overflow-y-auto">
          {results.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  onApplySuggestion(item);
                  setResults([]);
                  setHasSearched(false);
                }}
                className="w-full text-left px-3.5 py-2.5 text-xs hover:bg-teal-50 transition-colors cursor-pointer space-y-0.5"
              >
                <div className="font-semibold text-slate-900">{item.title}</div>
                <div className="text-slate-600 line-clamp-1">{item.displayName}</div>
                <div className="font-mono text-[11px] text-teal-800 tabular-nums">
                  {item.lat.toFixed(5)}, {item.lng.toFixed(5)}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!loading && hasSearched && results.length === 0 && (
        <p className="text-xs text-slate-500">
          Alamat tidak ditemukan. Klik langsung lokasi tujuan pada peta interaktif untuk mengisi Latitude dan Longitude otomatis.
        </p>
      )}
    </div>
  );
};

export const AdminDestinationEditor: React.FC<AdminDestinationEditorProps> = ({
  editingId,
  formState,
  setFormState,
  adminToken,
  saving,
  onSubmit,
  onCancel,
  onFeedback,
}) => {
  const hasValidCoords = hasValidDestinationCoords(formState);

  const handleToggleActivity = (act: string) => {
    setFormState((prev) => {
      const exists = prev.activities.includes(act);
      if (exists) {
        return {
          ...prev,
          activities:
            prev.activities.length > 1
              ? prev.activities.filter((item) => item !== act)
              : prev.activities,
        };
      }
      if (prev.activities.length >= 8) return prev;
      return {...prev, activities: [...prev.activities, act]};
    });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    if (!hasValidDestinationCoords(formState)) {
      e.preventDefault();
      onFeedback({
        type: 'err',
        text: 'Klik lokasi destinasi pada peta Leaflet terlebih dahulu agar Latitude dan Longitude terisi otomatis.',
      });
      return;
    }
    void onSubmit(e);
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
    >
      <div className="flex items-center justify-between border-b border-slate-200 pb-4">
        <div>
          <h3 className="text-lg font-bold text-slate-900">
            {editingId ? 'Edit Destinasi Wisata' : 'Form Tambah Destinasi Wisata Baru'}
          </h3>
          <p className="text-xs text-slate-500">
            Lengkapi informasi detail lokasi, estimasi biaya, gambar sampul, dan klik lokasi di peta Leaflet untuk mengisi koordinat otomatis.
          </p>
        </div>
      </div>

      <AdminNominatimSearch
        adminToken={adminToken}
        onApplySuggestion={(item) => {
          setFormState((prev) => ({
            ...prev,
            title: prev.title || item.title,
            address: item.address || prev.address,
            city: item.city || prev.city,
            region: item.region || prev.region,
            lat: Number(item.lat.toFixed(6)),
            lng: Number(item.lng.toFixed(6)),
          }));
          onFeedback({
            type: 'ok',
            text: `Koordinat lokasi "${item.title}" diterapkan otomatis dari OpenStreetMap Nominatim.`,
          });
        }}
        onError={(msg) => onFeedback({type: 'err', text: msg})}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Fields */}
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                Nama Destinasi *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={formState.title}
                onChange={(e) =>
                  setFormState((p) => ({...p, title: e.target.value}))
                }
                placeholder="mis. Candi Borobudur"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                Kota / Kabupaten *
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={formState.city}
                onChange={(e) =>
                  setFormState((p) => ({...p, city: e.target.value}))
                }
                placeholder="mis. Magelang"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                Provinsi / Kawasan *
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={formState.region}
                onChange={(e) =>
                  setFormState((p) => ({...p, region: e.target.value}))
                }
                placeholder="mis. Jawa Tengah"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                Alamat Lengkap *
              </label>
              <input
                type="text"
                required
                maxLength={240}
                value={formState.address}
                onChange={(e) =>
                  setFormState((p) => ({...p, address: e.target.value}))
                }
                placeholder="Jl. Badrawati, Borobudur"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                Kategori Liburan
              </label>
              <select
                value={formState.category}
                onChange={(e) =>
                  setFormState((p) => ({
                    ...p,
                    category: e.target.value as HolidayCategory,
                  }))
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
              >
                {CATEGORY_OPTIONS.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                Tier Budget
              </label>
              <select
                value={formState.budgetTier}
                onChange={(e) =>
                  setFormState((p) => ({
                    ...p,
                    budgetTier: e.target.value as BudgetTier,
                  }))
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
              >
                {BUDGET_OPTIONS.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                Estimasi Biaya / Hari (IDR) *
              </label>
              <input
                type="number"
                min={0}
                max={100000000}
                step={10000}
                required
                value={formState.estimatedCostIdr}
                onChange={(e) =>
                  setFormState((p) => ({
                    ...p,
                    estimatedCostIdr: Number(e.target.value),
                  }))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                Estimasi Durasi Kunjungan (Hari) *
              </label>
              <input
                type="number"
                min={1}
                max={30}
                step={1}
                required
                value={formState.estimatedDurationDays ?? 1}
                onChange={(e) =>
                  setFormState((p) => ({
                    ...p,
                    estimatedDurationDays: Math.max(
                      1,
                      Math.min(30, Math.round(Number(e.target.value) || 1))
                    ),
                  }))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700 block mb-1">
                Jam Operasional
              </label>
              <input
                type="text"
                maxLength={120}
                value={formState.openHours}
                onChange={(e) =>
                  setFormState((p) => ({...p, openHours: e.target.value}))
                }
                placeholder="07:00 – 18:00 WIB"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          <div>
            <span className="text-xs font-medium text-slate-700 block mb-1.5">
              Preferensi Kegiatan (pilih minimal 1)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {ACTIVITY_OPTIONS.map((act) => {
                const active = formState.activities.includes(act);
                return (
                  <button
                    key={act}
                    type="button"
                    onClick={() => handleToggleActivity(act)}
                    className={`px-3 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-teal-700 border-teal-700 text-white font-medium'
                        : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {act}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">
              Deskripsi Destinasi *
            </label>
            <textarea
              rows={4}
              required
              maxLength={2000}
              value={formState.description}
              onChange={(e) =>
                setFormState((p) => ({...p, description: e.target.value}))
              }
              placeholder="Jelaskan daya tarik utama, fasilitas, serta pengalaman yang ditawarkan..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">
              Tips Kunjungan
            </label>
            <input
              type="text"
              maxLength={600}
              value={formState.visitTips}
              onChange={(e) =>
                setFormState((p) => ({...p, visitTips: e.target.value}))
              }
              placeholder="Misal: Kunjungi antara April–September saat cuaca cerah."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>
        </div>

        {/* Right Interactive Leaflet Map Picker & Cover Image */}
        <div className="lg:col-span-5 space-y-4">
          <div className="space-y-2.5 bg-slate-50/80 border border-slate-200 rounded-xl p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                Pilih Titik Lokasi di Peta (Otomatis)
              </span>
              {hasValidCoords && (
                <button
                  type="button"
                  onClick={() => setFormState((p) => ({...p, lat: 0, lng: 0}))}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-rose-700 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Hapus Pin
                </button>
              )}
            </div>

            <LokaRayaMap
              destinations={[]}
              pickMode={true}
              pickedCoords={
                hasValidCoords ? {lat: formState.lat, lng: formState.lng} : null
              }
              onPickCoordinate={(lat, lng) =>
                setFormState((p) => ({...p, lat, lng}))
              }
              heightClass="h-[290px]"
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="admin-editor-lat"
                  className="text-[11px] font-medium text-slate-500 block mb-0.5"
                >
                  Latitude (Otomatis)
                </label>
                <input
                  id="admin-editor-lat"
                  type="text"
                  readOnly
                  aria-readonly="true"
                  value={hasValidCoords ? formState.lat.toFixed(6) : 'Belum dipilih'}
                  className={`w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-lg border select-all cursor-default focus:outline-none ${
                    hasValidCoords
                      ? 'bg-white border-teal-200 text-slate-900 font-semibold'
                      : 'bg-slate-100 border-slate-200 text-slate-400'
                  }`}
                />
              </div>
              <div>
                <label
                  htmlFor="admin-editor-lng"
                  className="text-[11px] font-medium text-slate-500 block mb-0.5"
                >
                  Longitude (Otomatis)
                </label>
                <input
                  id="admin-editor-lng"
                  type="text"
                  readOnly
                  aria-readonly="true"
                  value={hasValidCoords ? formState.lng.toFixed(6) : 'Belum dipilih'}
                  className={`w-full px-3 py-1.5 text-xs font-mono tabular-nums rounded-lg border select-all cursor-default focus:outline-none ${
                    hasValidCoords
                      ? 'bg-white border-teal-200 text-slate-900 font-semibold'
                      : 'bg-slate-100 border-slate-200 text-slate-400'
                  }`}
                />
              </div>
            </div>

            {hasValidCoords ? (
              <p className="text-[11px] text-emerald-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>
                  Koordinat terisi otomatis dari peta. Klik titik lain atau seret pin untuk menyesuaikan.
                </span>
              </p>
            ) : (
              <p className="text-[11px] text-amber-800">
                Tidak perlu input manual — klik lokasi tujuan pada peta di atas untuk mengisi Latitude &amp; Longitude otomatis.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-700 block">
              Foto Sampul Destinasi
            </label>
            <div className="grid grid-cols-5 gap-2">
              {CURATED_COVER_IMAGES.map((preset) => (
                <button
                  key={preset.url}
                  type="button"
                  title={preset.label}
                  onClick={() =>
                    setFormState((p) => ({...p, imageUrl: preset.url}))
                  }
                  className={`aspect-[4/3] rounded-lg overflow-hidden border-2 cursor-pointer ${
                    formState.imageUrl === preset.url
                      ? 'border-teal-700'
                      : 'border-slate-200 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={preset.url}
                    alt={preset.label}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
            <input
              type="text"
              maxLength={500}
              value={formState.imageUrl}
              onChange={(e) =>
                setFormState((p) => ({...p, imageUrl: e.target.value}))
              }
              placeholder="/src/assets/images/... atau URL gambar HTTPS"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700 block mb-1">
              Status Publikasi
            </label>
            <select
              value={formState.status}
              onChange={(e) =>
                setFormState((p) => ({
                  ...p,
                  status: e.target.value as DestinationStatus,
                }))
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-teal-700"
            >
              <option value="active">Aktif (Terbitkan ke Publik)</option>
              <option value="draft">Draft (Simpan Internal)</option>
            </select>
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
        >
          Batal
        </button>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
        >
          {saving
            ? 'Menyimpan...'
            : editingId
            ? 'Perbarui Destinasi'
            : 'Simpan Destinasi'}
        </button>
      </div>
    </form>
  );
};
