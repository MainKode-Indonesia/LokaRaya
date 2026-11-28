import type {Destination, HolidayCategory} from '../types/travel';
import {hasValidDestinationCoords} from './maps';

export type WeatherConditionCode =
  | 'cerah'
  | 'cerah-berawan'
  | 'berawan'
  | 'hujan-ringan'
  | 'hujan-sore';

export interface DayWeatherForecast {
  isoDate: string;
  dayLabel: string;
  dateLabel: string;
  weatherCode: number;
  condition: WeatherConditionCode;
  conditionLabel: string;
  tempMinC: number;
  tempMaxC: number;
  rainChancePct: number;
  humidityPct: number | null;
  windKmh: number;
  bestWindow: string;
}

export interface DestinationWeatherPreview {
  destinationId: string;
  locationLabel: string;
  timezoneLabel: string;
  sourceLabel: string;
  days: DayWeatherForecast[];
  timingAdvice: string;
}

export interface WeatherFetchResult {
  preview: DestinationWeatherPreview | null;
  error?: string;
  missingCoords?: boolean;
}

interface OpenMeteoForecastResponse {
  timezone?: string;
  timezone_abbreviation?: string;
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: (number | null)[];
    wind_speed_10m_max?: number[];
    relative_humidity_2m_mean?: (number | null)[];
  };
}

const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;
const weatherCache = new Map<
  string,
  {expiresAt: number; preview: DestinationWeatherPreview}
>();

function mapWmoWeatherCode(
  code: number,
  category: HolidayCategory
): {
  condition: WeatherConditionCode;
  label: string;
  bestWindow: string;
} {
  if (code === 0) {
    return {
      condition: 'cerah',
      label: 'Cerah',
      bestWindow:
        category === 'pantai' ? '06:00 – 10:00 & 15:30 – 18:00' : '07:00 – 17:00',
    };
  }
  if (code === 1 || code === 2) {
    return {
      condition: 'cerah-berawan',
      label: 'Cerah Berawan',
      bestWindow:
        category === 'pantai' ? '06:30 – 10:30 & 15:30 – 18:00' : '07:00 – 16:00',
    };
  }
  if (code === 3) {
    return {
      condition: 'berawan',
      label: 'Berawan',
      bestWindow: '08:00 – 15:30',
    };
  }
  if (code === 45 || code === 48) {
    return {
      condition: 'berawan',
      label: 'Berkabut',
      bestWindow: '09:00 – 14:30',
    };
  }
  if ((code >= 51 && code <= 57) || code === 61 || code === 80) {
    return {
      condition: 'hujan-ringan',
      label: code <= 57 ? 'Gerimis Ringan' : 'Hujan Ringan',
      bestWindow: '07:00 – 11:30',
    };
  }
  if (code === 63 || code === 81) {
    return {
      condition: 'hujan-ringan',
      label: 'Hujan Sedang',
      bestWindow: '07:00 – 11:00',
    };
  }
  if (code === 65 || code === 66 || code === 67 || code === 82) {
    return {
      condition: 'hujan-sore',
      label: 'Hujan Lebat',
      bestWindow: 'Pantau radar sebelum berangkat',
    };
  }
  if (code >= 95) {
    return {
      condition: 'hujan-sore',
      label: 'Hujan & Petir',
      bestWindow: 'Utamakan aktivitas dalam ruang',
    };
  }
  return {
    condition: 'cerah-berawan',
    label: 'Cerah Berawan',
    bestWindow: '07:30 – 15:30',
  };
}

function formatShortDateId(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return isoDate;
  }
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

function buildTimingAdvice(
  days: DayWeatherForecast[],
  category: HolidayCategory
): string {
  const bestDay = [...days].sort(
    (a, b) => a.rainChancePct - b.rainChancePct || a.windKmh - b.windKmh
  )[0];

  let advice = `${bestDay.dayLabel} (${bestDay.dateLabel}) menjadi waktu paling ideal berdasarkan prakiraan Open-Meteo (peluang hujan ${bestDay.rainChancePct}%, suhu ${bestDay.tempMinC}°–${bestDay.tempMaxC}°C).`;

  if (category === 'pegunungan') {
    advice +=
      ' Siapkan jaket hangat karena suhu dataran tinggi terasa sejuk pada pagi dan malam hari.';
  } else if (category === 'pantai') {
    advice +=
      ' Gunakan tabir surya dan pantau kecepatan angin untuk aktivitas pesisir atau perairan.';
  } else if (days.some((d) => d.rainChancePct >= 50)) {
    advice +=
      ' Bawa payung atau jas hujan ringan serta prioritaskan kunjungan luar ruang pada pagi hari.';
  }
  return advice;
}

export async function fetch3DayWeatherForecast(
  destination: Destination,
  options?: {signal?: AbortSignal; forceRefresh?: boolean}
): Promise<WeatherFetchResult> {
  if (!hasValidDestinationCoords(destination)) {
    return {
      preview: null,
      missingCoords: true,
      error:
        'Prakiraan cuaca 3 hari belum dapat dimuat karena destinasi ini belum memiliki koordinat peta.',
    };
  }

  const cacheKey = `${destination.id}_${destination.lat.toFixed(2)}_${destination.lng.toFixed(2)}`;
  const cached = weatherCache.get(cacheKey);
  if (!options?.forceRefresh && cached && cached.expiresAt > Date.now()) {
    return {preview: cached.preview};
  }

  try {
    const query = new URLSearchParams({
      lat: destination.lat.toFixed(4),
      lng: destination.lng.toFixed(4),
    });

    let res = await fetch(`/api/weather?${query.toString()}`, {
      signal: options?.signal,
    });

    // Direct fallback to Open-Meteo public CORS API if proxy route is unavailable
    if (res.status === 404) {
      const directParams = new URLSearchParams({
        latitude: destination.lat.toFixed(4),
        longitude: destination.lng.toFixed(4),
        daily: [
          'weather_code',
          'temperature_2m_max',
          'temperature_2m_min',
          'precipitation_probability_max',
          'wind_speed_10m_max',
          'relative_humidity_2m_mean',
        ].join(','),
        forecast_days: '3',
        timezone: 'auto',
      });
      res = await fetch(
        `https://api.open-meteo.com/v1/forecast?${directParams.toString()}`,
        {signal: options?.signal}
      );
    }

    if (!res.ok) {
      return {
        preview: null,
        error:
          'Layanan prakiraan cuaca Open-Meteo sementara tidak tersedia. Silakan coba muat ulang.',
      };
    }

    const data = (await res.json()) as OpenMeteoForecastResponse;
    const daily = data.daily;
    if (
      !daily?.time ||
      !daily.weather_code ||
      !daily.temperature_2m_min ||
      !daily.temperature_2m_max ||
      daily.time.length === 0
    ) {
      return {
        preview: null,
        error: 'Format data prakiraan cuaca Open-Meteo tidak lengkap.',
      };
    }

    const dayLabels = ['Hari Ini', 'Besok', 'Lusa'];
    const days: DayWeatherForecast[] = daily.time.slice(0, 3).map((isoDate, idx) => {
      const wmoCode = Number(daily.weather_code?.[idx] ?? 1);
      const resolved = mapWmoWeatherCode(wmoCode, destination.category);
      const tempMin = Math.round(Number(daily.temperature_2m_min?.[idx] ?? 24));
      const tempMax = Math.round(Number(daily.temperature_2m_max?.[idx] ?? 31));
      const rainRaw = daily.precipitation_probability_max?.[idx];
      const rainChancePct =
        typeof rainRaw === 'number' && Number.isFinite(rainRaw)
          ? Math.max(0, Math.min(100, Math.round(rainRaw)))
          : 0;
      const humidityRaw = daily.relative_humidity_2m_mean?.[idx];
      const humidityPct =
        typeof humidityRaw === 'number' && Number.isFinite(humidityRaw)
          ? Math.max(0, Math.min(100, Math.round(humidityRaw)))
          : null;
      const windKmh = Math.max(
        0,
        Math.round(Number(daily.wind_speed_10m_max?.[idx] ?? 10))
      );

      return {
        isoDate,
        dayLabel: dayLabels[idx] ?? `Hari +${idx}`,
        dateLabel: formatShortDateId(isoDate),
        weatherCode: wmoCode,
        condition: resolved.condition,
        conditionLabel: resolved.label,
        tempMinC: Math.min(tempMin, tempMax),
        tempMaxC: Math.max(tempMin, tempMax),
        rainChancePct,
        humidityPct,
        windKmh,
        bestWindow: resolved.bestWindow,
      };
    });

    const preview: DestinationWeatherPreview = {
      destinationId: destination.id,
      locationLabel: `${destination.city}, ${destination.region}`,
      timezoneLabel: data.timezone_abbreviation || data.timezone || 'Lokal',
      sourceLabel: 'Open-Meteo Open-Source Weather API',
      days,
      timingAdvice: buildTimingAdvice(days, destination.category),
    };

    weatherCache.set(cacheKey, {
      expiresAt: Date.now() + WEATHER_CACHE_TTL_MS,
      preview,
    });

    return {preview};
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      preview: null,
      error:
        'Gagal mengambil prakiraan cuaca 3 hari dari Open-Meteo karena gangguan koneksi.',
    };
  }
}
