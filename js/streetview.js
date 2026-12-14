// Google Street View behind the room's window.
//
// The panorama is an ordinary Maps JavaScript API StreetViewPanorama in a layer under the
// 3D canvas. The room viewer leaves the glass transparent and reports where the camera is
// looking, and the panorama turns with it.
import { googleKey } from './config.js';

let mapsPromise = null;

function loadMaps(key, onAuthFailure) {
  if (!mapsPromise) {
    mapsPromise = new Promise((resolve, reject) => {
      const cb = `__limakMaps${Date.now()}`;
      window[cb] = () => resolve(window.google.maps);
      // Google calls this when the key is rejected (wrong key, API not enabled, bad referrer).
      window.gm_authFailure = () => onAuthFailure?.();
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=${cb}`;
      s.async = true;
      s.onerror = () => {
        mapsPromise = null;
        reject(Object.assign(new Error('Google Maps did not load'), { code: 'load' }));
      };
      document.head.append(s);
    });
  }
  return mapsPromise;
}

/** A Google Maps link that opens Street View at a place, looking along a compass heading. */
export function mapsUrl({ lat, lon, heading }) {
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lon.toFixed(6)}&heading=${Math.round(heading)}&pitch=0&fov=90`;
}

/** A Google Maps link to the satellite view of a place. */
export function satelliteUrl({ lat, lon }) {
  return `https://www.google.com/maps/@?api=1&map_action=map&center=${lat.toFixed(6)},${lon.toFixed(6)}&zoom=19&basemap=satellite`;
}

export function createStreetView(el, { onAuthFailure } = {}) {
  let pano = null;

  return {
    hasKey: () => !!googleKey(),

    /**
     * Show the nearest outdoor panorama to `geo` ({ lat, lon, heading }).
     * Rejects with an error whose `code` is 'no-key', 'load' or 'no-pano'.
     */
    async show(geo) {
      const key = googleKey();
      if (!key) throw Object.assign(new Error('No Google Maps key'), { code: 'no-key' });
      const maps = await loadMaps(key, onAuthFailure);
      await maps.importLibrary('streetView');
      const g = window.google.maps;
      let data;
      try {
        ({ data } = await new g.StreetViewService().getPanorama({
          location: { lat: geo.lat, lng: geo.lon },
          radius: 150,
          preference: g.StreetViewPreference.NEAREST,
          sources: [g.StreetViewSource.OUTDOOR],
        }));
      } catch (err) {
        throw Object.assign(new Error('No Street View imagery near this window'), { code: 'no-pano', cause: err });
      }
      el.hidden = false;
      if (!pano) {
        pano = new g.StreetViewPanorama(el, {
          disableDefaultUI: true,
          clickToGo: false,
          scrollwheel: false,
          linksControl: false,
          showRoadLabels: false,
          motionTracking: false,
          keyboardShortcuts: false,
        });
      }
      pano.setPano(data.location.pano);
      pano.setPov({ heading: geo.heading, pitch: 0 });
      pano.setVisible(true);
      return { where: data.location.description || '', date: data.imageDate || '', copyright: data.copyright || '© Google' };
    },

    /** Turn the panorama to match the room camera. hfov is the horizontal field of view in degrees. */
    setPov(heading, pitch, hfov) {
      if (!pano) return;
      pano.setPov({ heading, pitch });
      pano.setZoom(Math.log2(180 / Math.max(10, Math.min(170, hfov))));
    },

    hide() {
      el.hidden = true;
    },
  };
}
