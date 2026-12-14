// Settings you can change without touching the rest of the code.
//
// googleMapsApiKey: a Google Maps Platform browser key (console.cloud.google.com).
//   With "Maps JavaScript API" enabled, the room tour shows Google Street View through the window.
//   With "Map Tiles API" enabled, the ground in the 3D scenes uses Google satellite imagery.
//   Left empty, the ground uses Esri World Imagery and Street View opens in a Google Maps tab.
//   Restrict the key to your own site in the Google Cloud console before putting it online.
export const CONFIG = {
  googleMapsApiKey: '',
};

const STORE = 'limak.googleMapsApiKey';

/** The key from this file, or one saved in this browser from the tour's Street View panel. */
export function googleKey() {
  if (CONFIG.googleMapsApiKey) return CONFIG.googleMapsApiKey;
  try {
    return localStorage.getItem(STORE) || '';
  } catch {
    return '';
  }
}

export function saveGoogleKey(key) {
  try {
    if (key) localStorage.setItem(STORE, key);
    else localStorage.removeItem(STORE);
  } catch {
    // Private browsing: the key simply lasts for this page view.
  }
  CONFIG.googleMapsApiKey = key;
}
