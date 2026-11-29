import 'dotenv/config';
import crypto from 'crypto';
import express, {type Request, type Response} from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI, Type} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface TravelTipsRequestBody {
  title?: unknown;
  city?: unknown;
  region?: unknown;
  category?: unknown;
  budgetTier?: unknown;
  estimatedCostIdr?: unknown;
  activities?: unknown;
  description?: unknown;
}

interface LocalTravelTipsPayload {
  bestTimeToVisit: string;
  localCustoms: string[];
  practicalTips: string[];
  hiddenGemNote: string;
}

interface ClaimedAdminCredential {
  username: string;
  salt: string;
  passwordHash: string;
}

interface AdminTokenPayload {
  sub: string;
  role: 'admin';
  exp: number;
}

const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET?.trim() ||
  crypto.randomBytes(32).toString('hex');

let claimedAdmin: ClaimedAdminCredential | null = null;
const loginAttempts = new Map<string, {count: number; resetAt: number}>();

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function verifyScryptPassword(
  password: string,
  saltHex: string,
  expectedHashHex: string
): boolean {
  const derived = crypto.scryptSync(password, saltHex, 64);
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signAdminToken(username: string): {
  token: string;
  expiresAt: number;
} {
  const expiresAt = Date.now() + ADMIN_SESSION_TTL_MS;
  const payload: AdminTokenPayload = {
    sub: username,
    role: 'admin',
    exp: expiresAt,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return {token: `${encoded}.${signature}`, expiresAt};
}

function verifyAdminToken(token: string): AdminTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as AdminTokenPayload;
    if (
      parsed.role !== 'admin' ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function getEnvAdminCredentials(): {
  configured: boolean;
  username: string;
  password: string;
} {
  const envPassword = process.env.ADMIN_PASSWORD?.trim() ?? '';
  const envUsername = process.env.ADMIN_USERNAME?.trim() || 'admin';
  return {
    configured: envPassword.length > 0,
    username: envUsername,
    password: envPassword,
  };
}

function checkLoginRateLimit(clientKey: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(clientKey, {count: 1, resetAt: now + 5 * 60 * 1000});
    return true;
  }
  if (entry.count >= 10) {
    return false;
  }
  entry.count += 1;
  return true;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3003;

  app.disable('x-powered-by');
  app.use(express.json({limit: '32kb'}));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({status: 'ok'});
  });

  // --- Admin Username & Password Authentication Routes ---
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const envCreds = getEnvAdminCredentials();
    res.json({
      configuredViaEnv: envCreds.configured,
      setupRequired: !envCreds.configured && claimedAdmin === null,
    });
  });

  app.post('/api/admin/setup', (req: Request, res: Response) => {
    const envCreds = getEnvAdminCredentials();
    if (envCreds.configured || claimedAdmin !== null) {
      res.status(409).json({
        error: 'Kredensial admin sudah diatur. Silakan masuk dengan username dan kata sandi Anda.',
      });
      return;
    }

    const body = (req.body ?? {}) as {username?: unknown; password?: unknown};
    const rawUsername =
      typeof body.username === 'string' ? body.username.trim() : '';
    const rawPassword = typeof body.password === 'string' ? body.password : '';

    if (
      rawUsername.length < 3 ||
      rawUsername.length > 40 ||
      !/^[a-zA-Z0-9._-]+$/.test(rawUsername)
    ) {
      res.status(400).json({
        error:
          'Username harus 3–40 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).',
      });
      return;
    }

    if (rawPassword.length < 8 || rawPassword.length > 128) {
      res.status(400).json({
        error: 'Kata sandi admin minimal 8 karakter dan maksimal 128 karakter.',
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(rawPassword, salt);
    claimedAdmin = {
      username: rawUsername,
      salt,
      passwordHash,
    };

    const {token, expiresAt} = signAdminToken(claimedAdmin.username);
    res.status(201).json({
      token,
      username: claimedAdmin.username,
      expiresAt,
    });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const clientKey = req.ip || 'unknown';
    if (!checkLoginRateLimit(clientKey)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan masuk. Tunggu beberapa menit sebelum mencoba lagi.',
      });
      return;
    }

    const body = (req.body ?? {}) as {username?: unknown; password?: unknown};
    const username =
      typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username || !password) {
      res.status(400).json({
        error: 'Username dan kata sandi wajib diisi.',
      });
      return;
    }

    const envCreds = getEnvAdminCredentials();
    if (envCreds.configured) {
      const userMatch = constantTimeStringEqual(
        username.toLowerCase(),
        envCreds.username.toLowerCase()
      );
      const passMatch = constantTimeStringEqual(password, envCreds.password);
      if (!userMatch || !passMatch) {
        res.status(401).json({
          error: 'Username atau kata sandi admin tidak sesuai.',
        });
        return;
      }
      loginAttempts.delete(clientKey);
      const {token, expiresAt} = signAdminToken(envCreds.username);
      res.json({token, username: envCreds.username, expiresAt});
      return;
    }

    if (!claimedAdmin) {
      res.status(400).json({
        error: 'Akun admin belum diatur. Lengkapi pengaturan awal terlebih dahulu.',
      });
      return;
    }

    const userMatch = constantTimeStringEqual(
      username.toLowerCase(),
      claimedAdmin.username.toLowerCase()
    );
    const passMatch = verifyScryptPassword(
      password,
      claimedAdmin.salt,
      claimedAdmin.passwordHash
    );

    if (!userMatch || !passMatch) {
      res.status(401).json({
        error: 'Username atau kata sandi admin tidak sesuai.',
      });
      return;
    }

    loginAttempts.delete(clientKey);
    const {token, expiresAt} = signAdminToken(claimedAdmin.username);
    res.json({token, username: claimedAdmin.username, expiresAt});
  });

  app.get('/api/admin/session', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    const token =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';

    const payload = token ? verifyAdminToken(token) : null;
    if (!payload) {
      res.status(401).json({authenticated: false});
      return;
    }

    res.json({
      authenticated: true,
      username: payload.sub,
      expiresAt: payload.exp,
    });
  });

  app.post('/api/travel-tips', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(500).json({
        error:
          'GEMINI_API_KEY belum dikonfigurasi di lingkungan server. Tambahkan secret GEMINI_API_KEY terlebih dahulu.',
      });
      return;
    }

    const body = (req.body ?? {}) as TravelTipsRequestBody;
    const title = sanitizeText(body.title, 120);
    const city = sanitizeText(body.city, 80);
    const region = sanitizeText(body.region, 80);
    const category = sanitizeText(body.category, 40);
    const budgetTier = sanitizeText(body.budgetTier, 30);
    const description = sanitizeText(body.description, 500);
    const estimatedCost =
      typeof body.estimatedCostIdr === 'number' && Number.isFinite(body.estimatedCostIdr)
        ? Math.max(0, Math.min(100000000, Math.round(body.estimatedCostIdr)))
        : 0;
    const activities = Array.isArray(body.activities)
      ? body.activities
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 8)
      : [];

    if (title.length < 2 || city.length < 2) {
      res.status(400).json({
        error: 'Data destinasi (nama dan kota) wajib diisi dengan valid.',
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const prompt = [
        `Susun panduan "Tips Perjalanan Lokal" yang akurat, ringkas, dan praktis dalam bahasa Indonesia untuk destinasi wisata berikut:`,
        `- Nama Destinasi: ${title}`,
        `- Kota / Kabupaten: ${city}`,
        region ? `- Provinsi / Kawasan: ${region}` : '',
        category ? `- Kategori Liburan: ${category}` : '',
        budgetTier ? `- Kategori Budget: ${budgetTier} (estimasi Rp ${estimatedCost.toLocaleString('id-ID')}/hari)` : '',
        activities.length > 0 ? `- Aktivitas Utama: ${activities.join(', ')}` : '',
        description ? `- Konteks Singkat: ${description}` : '',
        '',
        'Berikan saran spesifik untuk lokasi tersebut (hindari kalimat terlalu umum): waktu/musim dan jam kunjungan terbaik, etika/adat lokal yang harus dihormati wisatawan, tips logistik praktis (transportasi, pembayaran tunai/QRIS, perlengkapan), serta satu catatan pengalaman lokal autentik di sekitarnya.',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'Anda adalah kurator perjalanan profesional Indonesia. Berikan informasi yang factual, sopan terhadap budaya lokal, ringkas, dan langsung dapat dipraktikkan oleh wisatawan.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              bestTimeToVisit: {
                type: Type.STRING,
                description:
                  'Rekomendasi musim/bulan dan jam kunjungan terbaik beserta alasannya (2-3 kalimat).',
              },
              localCustoms: {
                type: Type.ARRAY,
                items: {type: Type.STRING},
                description:
                  'Daftar 2-4 poin adat istiadat, tata krama, aturan berpakaian, atau etika budaya lokal.',
              },
              practicalTips: {
                type: Type.ARRAY,
                items: {type: Type.STRING},
                description:
                  'Daftar 3-4 tips logistik praktis seputar akses jalan, pembayaran tunai/QRIS, sinyal, atau perlengkapan.',
              },
              hiddenGemNote: {
                type: Type.STRING,
                description:
                  'Satu catatan pengalaman lokal autentik atau waktu hening terbaik di sekitar lokasi (1-2 kalimat).',
              },
            },
            required: [
              'bestTimeToVisit',
              'localCustoms',
              'practicalTips',
              'hiddenGemNote',
            ],
          },
        },
      });

      const rawText = response.text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'Model Gemini tidak mengembalikan konten tips perjalanan.',
        });
        return;
      }

      const parsed = JSON.parse(rawText) as Partial<LocalTravelTipsPayload>;
      const tips: LocalTravelTipsPayload = {
        bestTimeToVisit:
          typeof parsed.bestTimeToVisit === 'string' ? parsed.bestTimeToVisit.trim() : '',
        localCustoms: Array.isArray(parsed.localCustoms)
          ? parsed.localCustoms
              .filter((s): s is string => typeof s === 'string')
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 5)
          : [],
        practicalTips: Array.isArray(parsed.practicalTips)
          ? parsed.practicalTips
              .filter((s): s is string => typeof s === 'string')
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 5)
          : [],
        hiddenGemNote:
          typeof parsed.hiddenGemNote === 'string' ? parsed.hiddenGemNote.trim() : '',
      };

      res.json({tips});
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('Gemini API error (/api/travel-tips):', message);

      if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error:
            'Batas permintaan Gemini API sedang tercapai. Silakan coba lagi beberapa saat lagi.',
        });
        return;
      }
      if (message.includes('401') || message.includes('403') || message.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'Kunci GEMINI_API_KEY tidak valid atau tidak memiliki izin akses.',
        });
        return;
      }

      res.status(500).json({
        error: 'Gagal menghasilkan Tips Perjalanan Lokal dari Gemini API.',
      });
    }
  });

  // --- Open-Source Mapping Stack Backend Proxies (Routing & Admin Geocoding) ---
  const routeCache = new Map<
    string,
    {
      expiresAt: number;
      route: {
        provider: 'openrouteservice';
        distanceMeters: number;
        durationMillis: number;
        coordinates: [number, number][];
        legs: {
          fromTitle: string;
          toTitle: string;
          distanceMeters: number;
          durationMillis: number;
        }[];
      };
    }
  >();
  const routingRateLimits = new Map<string, {count: number; resetAt: number}>();

  const geocodeCache = new Map<
    string,
    {
      expiresAt: number;
      results: {
        id: string;
        displayName: string;
        title: string;
        address: string;
        city: string;
        region: string;
        lat: number;
        lng: number;
      }[];
    }
  >();
  let lastNominatimRequestAt = 0;

  function checkRoutingRateLimit(clientKey: string): boolean {
    const now = Date.now();
    const entry = routingRateLimits.get(clientKey);
    if (!entry || entry.resetAt <= now) {
      routingRateLimits.set(clientKey, {count: 1, resetAt: now + 60 * 1000});
      return true;
    }
    if (entry.count >= 30) {
      return false;
    }
    entry.count += 1;
    return true;
  }

  function isValidStopCoord(lat: unknown, lng: unknown): boolean {
    if (typeof lat !== 'number' || typeof lng !== 'number') return false;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
    if (lat === 0 && lng === 0) return false;
    return true;
  }

  app.post('/api/routing', async (req: Request, res: Response) => {
    const clientKey = req.ip || 'unknown';
    if (!checkRoutingRateLimit(clientKey)) {
      res.status(429).json({
        errorCode: 'QUOTA_EXCEEDED',
        error:
          'Batas permintaan perhitungan rute sementara tercapai. Tunggu 1 menit lalu coba kembali.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      profile?: unknown;
      stops?: unknown;
    };

    const allowedProfiles = new Set([
      'driving-car',
      'cycling-regular',
      'foot-walking',
    ]);
    const profile =
      typeof body.profile === 'string' && allowedProfiles.has(body.profile)
        ? body.profile
        : null;

    if (!profile) {
      res.status(400).json({
        errorCode: 'UNSUPPORTED_MODE',
        error: 'Profil transportasi routing tidak valid atau belum didukung.',
      });
      return;
    }

    if (!Array.isArray(body.stops) || body.stops.length < 2 || body.stops.length > 15) {
      res.status(400).json({
        errorCode: 'INVALID_STOPS',
        error: 'Perhitungan rute memerlukan antara 2 hingga 15 titik destinasi.',
      });
      return;
    }

    const stops: {title: string; lat: number; lng: number}[] = [];
    for (const rawStop of body.stops) {
      const s = (rawStop ?? {}) as {title?: unknown; lat?: unknown; lng?: unknown};
      if (!isValidStopCoord(s.lat, s.lng)) {
        res.status(400).json({
          errorCode: 'INVALID_STOPS',
          error: 'Terdapat destinasi dengan koordinat peta yang tidak valid atau belum diisi.',
        });
        return;
      }
      stops.push({
        title: sanitizeText(s.title, 120) || 'Titik Destinasi',
        lat: s.lat as number,
        lng: s.lng as number,
      });
    }

    const orsApiKey = (
      process.env.ORS_API_KEY ||
      process.env.VITE_ORS_API_KEY ||
      ''
    ).trim();

    if (!orsApiKey) {
      res.status(503).json({
        errorCode: 'NOT_CONFIGURED',
        error:
          'Layanan routing OpenRouteService belum dikonfigurasi (ORS_API_KEY). Marker lokasi dan urutan itinerary tetap dapat digunakan.',
      });
      return;
    }

    const cacheKey = `${profile}::${stops
      .map((s) => `${s.lat.toFixed(5)},${s.lng.toFixed(5)}`)
      .join('|')}`;
    const cached = routeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({route: cached.route});
      return;
    }

    try {
      const orsRes = await fetch(
        `https://api.openrouteservice.org/v2/directions/${profile}/geojson`,
        {
          method: 'POST',
          headers: {
            Authorization: orsApiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json, application/geo+json',
          },
          body: JSON.stringify({
            coordinates: stops.map((s) => [s.lng, s.lat]),
            instructions: false,
          }),
        }
      );

      if (orsRes.status === 429) {
        res.status(429).json({
          errorCode: 'QUOTA_EXCEEDED',
          error:
            'Kuota harian OpenRouteService sementara tercapai. Marker dan urutan itinerary tetap berfungsi.',
        });
        return;
      }

      if (orsRes.status === 401 || orsRes.status === 403) {
        res.status(503).json({
          errorCode: 'NOT_CONFIGURED',
          error:
            'Kunci API OpenRouteService tidak valid atau belum aktif. Marker dan urutan itinerary tetap berfungsi.',
        });
        return;
      }

      const orsData = (await orsRes.json()) as {
        features?: {
          geometry?: {coordinates?: [number, number][]};
          properties?: {
            summary?: {distance?: number; duration?: number};
            segments?: {distance?: number; duration?: number}[];
          };
        }[];
        error?: {code?: number; message?: string};
      };

      if (!orsRes.ok || !orsData.features?.[0]) {
        const orsCode = orsData.error?.code;
        const isNoRoute =
          orsRes.status === 404 ||
          orsRes.status === 400 ||
          orsCode === 2003 ||
          orsCode === 2009 ||
          orsCode === 2010;
        res.status(isNoRoute ? 422 : 502).json({
          errorCode: isNoRoute ? 'NO_ROUTE_FOUND' : 'PROVIDER_ERROR',
          error: isNoRoute
            ? 'Rute jalan tidak ditemukan di antara titik ini (kemungkinan melintasi laut atau area tanpa akses jalan).'
            : 'Perhitungan rute sementara tidak tersedia. Marker dan urutan itinerary tetap berfungsi.',
        });
        return;
      }

      const feature = orsData.features[0];
      const rawCoords = feature.geometry?.coordinates ?? [];
      const coordinates: [number, number][] = rawCoords
        .filter(
          (pair): pair is [number, number] =>
            Array.isArray(pair) &&
            pair.length >= 2 &&
            typeof pair[0] === 'number' &&
            typeof pair[1] === 'number'
        )
        .map(([lng, lat]) => [lat, lng]);

      const segments = feature.properties?.segments ?? [];
      const legs = stops.slice(0, -1).map((stop, idx) => {
        const next = stops[idx + 1];
        const seg = segments[idx];
        return {
          fromTitle: stop.title,
          toTitle: next.title,
          distanceMeters: Math.round(seg?.distance ?? 0),
          durationMillis: Math.round((seg?.duration ?? 0) * 1000),
        };
      });

      const summary = feature.properties?.summary;
      const routePayload = {
        provider: 'openrouteservice' as const,
        distanceMeters: Math.round(
          summary?.distance ??
            legs.reduce((sum, leg) => sum + leg.distanceMeters, 0)
        ),
        durationMillis: Math.round(
          summary?.duration !== undefined
            ? summary.duration * 1000
            : legs.reduce((sum, leg) => sum + leg.durationMillis, 0)
        ),
        coordinates,
        legs,
      };

      if (routeCache.size > 200) {
        const oldestKey = routeCache.keys().next().value;
        if (oldestKey) routeCache.delete(oldestKey);
      }
      routeCache.set(cacheKey, {
        expiresAt: Date.now() + 15 * 60 * 1000,
        route: routePayload,
      });

      res.json({route: routePayload});
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Routing proxy error (/api/routing):', msg);
      res.status(502).json({
        errorCode: 'PROVIDER_ERROR',
        error:
          'Perhitungan rute sementara tidak tersedia. Marker dan urutan itinerary tetap dapat digunakan.',
      });
    }
  });

  app.get('/api/geocode', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    const token =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const adminPayload = token ? verifyAdminToken(token) : null;
    if (!adminPayload) {
      res.status(401).json({
        error: 'Sesi admin diperlukan untuk menggunakan pencarian alamat geocoding.',
      });
      return;
    }

    const q = sanitizeText(req.query.q, 120);
    if (q.length < 3) {
      res.status(400).json({
        error: 'Masukkan minimal 3 karakter untuk mencari alamat atau nama tempat.',
      });
      return;
    }

    const cacheKey = q.toLowerCase();
    const cached = geocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({results: cached.results});
      return;
    }

    // Respect Nominatim usage policy: max ~1 request/second
    const now = Date.now();
    const elapsed = now - lastNominatimRequestAt;
    if (elapsed < 1100) {
      await new Promise((resolve) => setTimeout(resolve, 1100 - elapsed));
    }
    lastNominatimRequestAt = Date.now();

    try {
      const params = new URLSearchParams({
        format: 'jsonv2',
        addressdetails: '1',
        countrycodes: 'id',
        limit: '5',
        q,
      });
      const nomRes = await fetch(
        `https://nominatim.openstreetmap.org/search?${params.toString()}`,
        {
          headers: {
            'User-Agent': 'LokaRaya/1.0 (admin-curation-geocoder)',
            Accept: 'application/json',
            'Accept-Language': 'id,en',
          },
        }
      );

      if (!nomRes.ok) {
        res.status(nomRes.status === 429 ? 429 : 502).json({
          error:
            nomRes.status === 429
              ? 'Layanan geocoding Nominatim sedang sibuk. Gunakan klik peta secara langsung.'
              : 'Gagal mengambil hasil geocoding dari OpenStreetMap Nominatim.',
        });
        return;
      }

      const items = (await nomRes.json()) as {
        place_id?: number;
        display_name?: string;
        name?: string;
        lat?: string;
        lon?: string;
        address?: Record<string, string | undefined>;
      }[];

      const results = (Array.isArray(items) ? items : [])
        .map((item, idx) => {
          const lat = Number(item.lat);
          const lng = Number(item.lon);
          if (!isValidStopCoord(lat, lng)) return null;
          const addr = item.address ?? {};
          const city =
            addr.city ||
            addr.town ||
            addr.regency ||
            addr.county ||
            addr.municipality ||
            '';
          const region = addr.state || addr.province || addr.region || '';
          const displayName = (item.display_name || '').trim();
          const title = (
            item.name ||
            displayName.split(',')[0] ||
            q
          ).trim();
          return {
            id: String(item.place_id ?? idx),
            displayName,
            title: title.slice(0, 120),
            address: displayName.slice(0, 240),
            city: city.slice(0, 80),
            region: region.slice(0, 80),
            lat,
            lng,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (geocodeCache.size > 200) {
        const oldestKey = geocodeCache.keys().next().value;
        if (oldestKey) geocodeCache.delete(oldestKey);
      }
      geocodeCache.set(cacheKey, {
        expiresAt: Date.now() + 10 * 60 * 1000,
        results,
      });

      res.json({results});
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Geocoding proxy error (/api/geocode):', msg);
      res.status(502).json({
        error:
          'Layanan geocoding sementara tidak tersedia. Anda tetap dapat memilih koordinat langsung di peta.',
      });
    }
  });

  // --- Open-Meteo Open-Source Weather Forecast Proxy (15-min TTL Cache) ---
  const weatherCache = new Map<
    string,
    {expiresAt: number; payload: Record<string, unknown>}
  >();

  app.get('/api/weather', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);

    if (!isValidStopCoord(lat, lng)) {
      res.status(400).json({
        error: 'Koordinat lokasi tidak valid untuk mengambil prakiraan cuaca.',
      });
      return;
    }

    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const cached = weatherCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      const params = new URLSearchParams({
        latitude: lat.toFixed(4),
        longitude: lng.toFixed(4),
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

      const meteoRes = await fetch(
        `https://api.open-meteo.com/v1/forecast?${params.toString()}`,
        {
          headers: {Accept: 'application/json'},
          signal: AbortSignal.timeout(6000),
        }
      );

      if (!meteoRes.ok) {
        res.status(502).json({
          error: 'Layanan prakiraan cuaca Open-Meteo sedang sibuk. Coba lagi sesaat lagi.',
        });
        return;
      }

      const data = (await meteoRes.json()) as Record<string, unknown>;
      if (weatherCache.size > 250) {
        const oldestKey = weatherCache.keys().next().value;
        if (oldestKey) weatherCache.delete(oldestKey);
      }
      weatherCache.set(cacheKey, {
        expiresAt: Date.now() + 15 * 60 * 1000,
        payload: data,
      });

      res.json(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Weather proxy error (/api/weather):', msg);
      res.status(502).json({
        error: 'Gagal terhubung ke layanan prakiraan cuaca Open-Meteo.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.use(async (req: Request, res: Response) => {
      try {
        const templatePath = path.resolve(__dirname, 'index.html');
        const template = fs.readFileSync(templatePath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({'Content-Type': 'text/html'}).end(html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        res.status(500).end((err as Error).message);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`LokaRaya server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
