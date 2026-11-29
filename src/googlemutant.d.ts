declare module 'leaflet.gridlayer.googlemutant/src/Leaflet.GoogleMutant.mjs' {
  import type { GridLayer, GridLayerOptions } from 'leaflet';

  export interface GoogleMutantOptions extends GridLayerOptions {
    type?: 'roadmap' | 'satellite' | 'terrain' | 'hybrid';
    styles?: google.maps.MapTypeStyle[];
  }

  export default class GoogleMutant extends GridLayer {
    constructor(options?: GoogleMutantOptions);
    addGoogleLayer(name: 'TrafficLayer' | 'TransitLayer' | 'BicyclingLayer', options?: object): this;
    removeGoogleLayer(name: string): this;
  }
}
