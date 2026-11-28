export type TileTheme = 'light' | 'dark';

export interface TileProviderConfig {
  id: string;
  name: string;
  url: string;
  attribution: string;
  minZoom: number;
  maxZoom: number;
  maxNativeZoom?: number;
  subdomains?: string | string[];
  detectRetina?: boolean;
  updateWhenIdle: boolean;
  updateWhenZooming: boolean;
  keepBuffer: number;
}

const OSM_STANDARD_CONFIG: TileProviderConfig = {
  id: 'osm-standard',
  name: 'OpenStreetMap Standard',
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
  minZoom: 3,
  maxZoom: 19,
  maxNativeZoom: 19,
  detectRetina: false,
  updateWhenIdle: true,
  updateWhenZooming: false,
  keepBuffer: 2,
};

const CARTO_DARK_MATTER_CONFIG: TileProviderConfig = {
  id: 'carto-dark',
  name: 'Carto Dark Matter (OSM)',
  url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>',
  minZoom: 3,
  maxZoom: 19,
  maxNativeZoom: 19,
  subdomains: ['a', 'b', 'c', 'd'],
  detectRetina: true,
  updateWhenIdle: true,
  updateWhenZooming: false,
  keepBuffer: 2,
};

export const TILE_PROVIDERS: Record<string, TileProviderConfig> = {
  'osm-standard': OSM_STANDARD_CONFIG,
  'carto-dark': CARTO_DARK_MATTER_CONFIG,
};

export function getTileProviderConfig(theme: TileTheme = 'light'): TileProviderConfig {
  const customUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_TILE_PROVIDER_URL
      ? import.meta.env.VITE_TILE_PROVIDER_URL.trim()
      : '';
  const customAttr =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_TILE_PROVIDER_ATTRIBUTION
      ? import.meta.env.VITE_TILE_PROVIDER_ATTRIBUTION.trim()
      : '';

  if (customUrl && theme === 'light') {
    return {
      ...OSM_STANDARD_CONFIG,
      id: 'custom-tile-provider',
      name: 'Custom Tile Provider',
      url: customUrl,
      attribution: customAttr || OSM_STANDARD_CONFIG.attribution,
    };
  }

  if (theme === 'dark') {
    return TILE_PROVIDERS['carto-dark'];
  }

  return TILE_PROVIDERS['osm-standard'];
}
