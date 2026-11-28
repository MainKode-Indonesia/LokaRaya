import type {Destination, HolidayCategory} from '../types/travel';

export type WeatherConditionCode =
  | 'cerah'
  | 'cerah-berawan'
  | 'berawan'
  | 'hujan-ringan'
  | 'hujan-sore';

export interface DayWeatherForecast {
  dayLabel: string;
  dateLabel: string;
  condition: WeatherConditionCode;
  conditionLabel: string;
  tempMinC: number;
  tempMaxC: number;
  rainChancePct: number;
  humidityPct: number;
  windKmh: number;
  bestWindow: string;
}

export interface DestinationWeatherPreview {
  destinationId: string;
  locationLabel: string;
  days: DayWeatherForecast[];
  timingAdvice: string;
}

const weatherCache = new Map<string, DestinationWeatherPreview>();

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getBaseClimateByCategory(category: HolidayCategory): {
  minBase: number;
  maxBase: number;
  humidityBase: number;
  windBase: number;
  rainBias: number;
} {
  switch (category) {
    case 'pegunungan':
      return {minBase: 15, maxBase: 23, humidityBase: 78, windBase: 14, rainBias: 20};
    case 'pantai':
      return {minBase: 26, maxBase: 32, humidityBase: 72, windBase: 18, rainBias: 5};
    case 'petualangan':
      return {minBase: 21, maxBase: 29, humidityBase: 75, windBase: 13, rainBias: 15};
    case 'budaya':
      return {minBase: 24, maxBase: 31, humidityBase: 70, windBase: 10, rainBias: 10};
    case 'kuliner':
      return {minBase: 24, maxBase: 32, humidityBase: 71, windBase: 9, rainBias: 10};
    case 'keluarga':
    default:
      return {minBase: 23, maxBase: 30, humidityBase: 73, windBase: 11, rainBias: 12};
  }
}

function resolveCondition(
  rainChancePct: number,
  category: HolidayCategory
): {
  condition: WeatherConditionCode;
  label: string;
  bestWindow: string;
} {
  if (rainChancePct >= 55) {
    return {
      condition: 'hujan-sore',
      label: 'Hujan Ringan Sore',
      bestWindow: '07:00 – 11:30 WIB',
    };
  }
  if (rainChancePct >= 35) {
    return {
      condition: 'hujan-ringan',
      label: category === 'pegunungan' ? 'Berkabut & Gerimis' : 'Berawan, Peluang Gerimis',
      bestWindow: '07:30 – 12:00 WIB',
    };
  }
  if (rainChancePct >= 22) {
    return {
      condition: 'berawan',
      label: 'Berawan Sejuk',
      bestWindow: '08:00 – 15:00 WIB',
    };
  }
  if (rainChancePct >= 12) {
    return {
      condition: 'cerah-berawan',
      label: 'Cerah Berawan',
      bestWindow:
        category === 'pantai' ? '06:30 – 10:30 & 16:00 – 18:00' : '07:00 – 16:00 WIB',
    };
  }
  return {
    condition: 'cerah',
    label: 'Cerah Sepanjang Hari',
    bestWindow:
      category === 'pantai' ? '06:00 – 10:00 & 15:30 – 18:00' : '07:00 – 17:00 WIB',
  };
}

function formatShortDateId(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
}

export async function fetchMock3DayWeather(
  destination: Destination
): Promise<DestinationWeatherPreview> {
  const now = new Date();
  const dateStamp = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  const cacheKey = `${destination.id}_${dateStamp}`;

  const cached = weatherCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  // Simulasikan latensi singkat layanan API cuaca
  await new Promise((resolve) => window.setTimeout(resolve, 180));

  const climate = getBaseClimateByCategory(destination.category);
  const seedBase = hashString(
    `${destination.id}:${destination.city}:${destination.lat.toFixed(2)}:${dateStamp}`
  );

  const dayLabels = ['Hari Ini', 'Besok', 'Lusa'];
  const days: DayWeatherForecast[] = dayLabels.map((dayLabel, offset) => {
    const targetDate = new Date(now);
    targetDate.setDate(now.getDate() + offset);

    const daySeed = hashString(`${seedBase}:day:${offset}`);
    const tempDelta = (daySeed % 3) - 1; // -1, 0, +1
    const tempMinC = climate.minBase + tempDelta;
    const tempMaxC = climate.maxBase + ((daySeed >> 3) % 3) - 1;
    const rawRain = ((daySeed >> 6) % 52) + climate.rainBias;
    const rainChancePct = Math.max(5, Math.min(80, Math.round(rawRain / 5) * 5));
    const humidityPct = Math.max(
      58,
      Math.min(92, climate.humidityBase + ((daySeed >> 10) % 13) - 6)
    );
    const windKmh = Math.max(
      5,
      Math.min(32, climate.windBase + ((daySeed >> 14) % 9) - 4)
    );

    const resolved = resolveCondition(rainChancePct, destination.category);

    return {
      dayLabel,
      dateLabel: formatShortDateId(targetDate),
      condition: resolved.condition,
      conditionLabel: resolved.label,
      tempMinC,
      tempMaxC: Math.max(tempMinC + 3, tempMaxC),
      rainChancePct,
      humidityPct,
      windKmh,
      bestWindow: resolved.bestWindow,
    };
  });

  const bestDay = [...days].sort((a, b) => a.rainChancePct - b.rainChancePct)[0];
  let timingAdvice = `${bestDay.dayLabel} (${bestDay.dateLabel}) memiliki peluang cuaca paling bersahabat (peluang hujan ${bestDay.rainChancePct}%) — ideal berkunjung pukul ${bestDay.bestWindow}.`;
  if (destination.category === 'pegunungan') {
    timingAdvice += ' Bawa jaket hangat karena suhu pagi dan sore dapat turun cukup sejuk.';
  } else if (destination.category === 'pantai') {
    timingAdvice += ' Gunakan tabir surya dan nikmati aktivitas air di pagi atau menjelang senja.';
  } else if (days.some((d) => d.rainChancePct >= 45)) {
    timingAdvice += ' Siapkan payung atau jas hujan ringan untuk mengantisipasi hujan sore.';
  }

  const preview: DestinationWeatherPreview = {
    destinationId: destination.id,
    locationLabel: `${destination.city}, ${destination.region}`,
    days,
    timingAdvice,
  };

  weatherCache.set(cacheKey, preview);
  return preview;
}
