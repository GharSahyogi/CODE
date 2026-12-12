import { cityFromText } from './areas.js';

const cityKey = 'catalogueCity';
const localityKey = 'catalogueLocality';

function preference(key) {
  return localStorage.getItem(key) ?? sessionStorage.getItem(key) ?? '';
}

export const localityPreference = () => preference(localityKey) || preference(cityKey);
export const preferredArea = () => ({city:cityFromText(preference(cityKey)), locality:preference(localityKey).slice(0, 100)});

// These approximate city areas are used only to suggest a city after consent.
const metros = [
  ['Delhi NCR',28.61,77.21,38], ['Mumbai',19.08,72.88,23], ['Bengaluru',12.97,77.59,20],
  ['Hyderabad',17.39,78.49,20], ['Chennai',13.08,80.27,20], ['Kolkata',22.57,88.36,18],
  ['Pune',18.52,73.86,17]
];

function nearbyCity({latitude, longitude, accuracy}) {
  return metros.find(([,lat,lon,radius]) =>
    Math.hypot((latitude - lat) * 111, (longitude - lon) * 111 * Math.cos(lat * Math.PI / 180)) +
      accuracy / 1000 <= radius)?.[0] || '';
}

export function setupLocation(onSave) {
  const dialog = document.querySelector('#location-dialog');
  const trigger = document.querySelector('#choose-location');
  const form = document.querySelector('#location-form');
  const input = document.querySelector('#locality');
  const detect = document.querySelector('#detect-location');
  const status = document.querySelector('#location-status');
  const cities = [...document.querySelectorAll('#city-list button')];
  let draftCity = '';
  let revision = 0;

  function save(city, locality) {
    localStorage.setItem(cityKey, city);
    localStorage.setItem(localityKey, locality);
    updateLabel();
    onSave();
  }

  function updateLabel() {
    const value = localityPreference();
    trigger.querySelector('span').textContent = value || 'Set location';
    trigger.title = value || 'Choose locality or PIN code';
  }

  function updateCity(city) {
    draftCity = city;
    for (const button of cities) button.setAttribute('aria-pressed', String(button.textContent === city));
    form.querySelector('[type="submit"], #save-location').disabled = !city && !input.value.trim();
  }

  const cityFromLink = new URLSearchParams(location.search).get('city');
  if (cities.some(button => button.textContent === cityFromLink) && cityFromLink !== preference(cityKey)) {
    save(cityFromLink, '');
  }

  updateLabel();
  function open() {
    input.value = preference(localityKey);
    updateCity(preference(cityKey));
    status.textContent = '';
    dialog.showModal();
    input.focus({preventScroll:true});
  }
  trigger.onclick = open;
  dialog.addEventListener('close', () => {
    revision++;
    sessionStorage.setItem('locationPromptSeen', '1');
  });
  for (const button of cities) {
    button.onclick = () => {
      revision++;
      updateCity(button.textContent);
      status.textContent = '';
    };
  }
  input.oninput = () => {
    revision++;
    updateCity(draftCity);
    status.textContent = '';
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (!draftCity && !input.value.trim()) return;
    save(draftCity, input.value.trim());
    dialog.close();
  };
  document.querySelector('#clear-location').onclick = () => {
    save('', '');
    dialog.close();
  };
  detect.onclick = () => {
    if (!window.isSecureContext || !navigator.geolocation) {
      status.textContent = 'Location detection is unavailable. Enter your locality instead.';
      return;
    }
    const request = ++revision;
    detect.disabled = true;
    status.textContent = 'Finding your city…';
    function finish() {
      detect.disabled = false;
      return request === revision && dialog.open;
    }
    navigator.geolocation.getCurrentPosition(({coords}) => {
      if (!finish()) return;
      const city = nearbyCity(coords);
      if (!city) {
        status.textContent = 'We couldn’t match your location to a listed city. Enter a locality or PIN code.';
        return;
      }
      if (draftCity !== city) input.value = '';
      updateCity(city);
      status.textContent = `${city} detected. Add your locality if you know it, then save.`;
    }, error => {
      if (!finish()) return;
      status.textContent = error.code === 1
        ? 'Location permission was denied. Enter a locality or PIN code instead.'
        : 'We couldn’t detect your location. Try again or enter it manually.';
    }, {timeout:8000, enableHighAccuracy:false});
  };
  return () => {
    if (!localityPreference() && !sessionStorage.getItem('locationPromptSeen') && !dialog.open) open();
  };
}
