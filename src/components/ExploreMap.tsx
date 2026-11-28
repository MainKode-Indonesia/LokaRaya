import React from 'react';
import type {TileTheme} from '../lib/tileProviders';
import type {Destination} from '../types/travel';
import {LokaRayaMap, type MapReviewAggregate} from './map/LokaRayaMap';

interface ExploreMapProps {
  destinations: Destination[];
  reviewStats?: Record<string, MapReviewAggregate>;
  selectedDestinationId?: string | null;
  onSelectDestination?: (destination: Destination) => void;
  pickMode?: boolean;
  pickedCoords?: {lat: number; lng: number} | null;
  onPickCoordinate?: (lat: number, lng: number) => void;
  heightClass?: string;
  enableClustering?: boolean;
  theme?: TileTheme;
  emptyTitle?: string;
  emptyDescription?: string;
  showUserLocationButton?: boolean;
  fitBoundsOnFilterChange?: boolean;
}

export const ExploreMap: React.FC<ExploreMapProps> = ({
  destinations,
  reviewStats = {},
  selectedDestinationId,
  onSelectDestination,
  pickMode = false,
  pickedCoords = null,
  onPickCoordinate,
  heightClass = 'h-[480px]',
  enableClustering = true,
  theme = 'light',
  emptyTitle,
  emptyDescription,
  showUserLocationButton = true,
  fitBoundsOnFilterChange = true,
}) => {
  return (
    <LokaRayaMap
      destinations={destinations}
      reviewStats={reviewStats}
      selectedDestinationId={selectedDestinationId}
      onSelectDestination={onSelectDestination}
      pickMode={pickMode}
      pickedCoords={pickedCoords}
      onPickCoordinate={onPickCoordinate}
      heightClass={heightClass}
      enableClustering={enableClustering}
      theme={theme}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      showUserLocationButton={showUserLocationButton}
      fitBoundsOnFilterChange={fitBoundsOnFilterChange}
    />
  );
};
