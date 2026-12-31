import { cityFromText, pinProblem, tidyLocality } from './areas.js';

const cityKey = 'catalogueCity';
const localityKey = 'catalogueLocality';

function preference(key) {
  return localStorage.getItem(key) ?? sessionStorage.getItem(key) ?? '';
}

// A PIN code saved before they were checked is ignored if it can't be right.
const savedLocality = () => tidyLocality(preference(localityKey)) ?? '';
export const localityPreference = () => savedLocality() || preference(cityKey);
export const preferredArea = () => ({city:cityFromText(preference(cityKey)), locality:savedLocality().slice(0, 100)});

// These approximate city areas are used only to suggest a city when the area's name can't be looked up.
const metros = [
  ['Delhi NCR',28.61,77.21,38], ['Mumbai',19.08,72.88,23], ['Bengaluru',12.97,77.59,20],
  ['Hyderabad',17.39,78.49,20], ['Chennai',13.08,80.27,20], ['Kolkata',22.57,88.36,18],
  ['Pune',18.52,73.86,17]
];

function nearbyCity({latitude, longitude, accuracy}) {
  if (accuracy > 25000) return '';
  return metros.find(([,lat,lon,radius]) =>
    Math.hypot((latitude - lat) * 111, (longitude - lon) * 111 * Math.cos(lat * Math.PI / 180)) <= radius)?.[0] || '';
}

// A position this rough (in metres) can name the city, but not the locality.
const roughly = 5000;
const position = options => new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, options));
// Precise first. Indoors that can time out, so then take what Wi-Fi or the network gives.
const locate = () => position({enableHighAccuracy:true, timeout:8000}).catch(error => {
  if (error.code === 1) throw error;
  return position({enableHighAccuracy:false, timeout:8000, maximumAge:600000});
});

export function setupLocation(api, onSave) {
  const dialog = document.querySelector('#location-dialog');
  const trigger = document.querySelector('#choose-location');
  const form = document.querySelector('#location-form');
  const input = document.querySelector('#locality');
  const detect = document.querySelector('#detect-location');
  const status = document.querySelector('#location-status');
  const problem = document.querySelector('#locality-error');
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
    trigger.querySelector('span').textContent = value || 'Set your area';
    trigger.title = value || 'Choose locality or PIN code';
  }

  function showProblem(text) {
    problem.textContent = text;
    problem.hidden = !text;
    if (text) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  }

  function updateCity(city) {
    draftCity = city;
    for (const button of cities) button.setAttribute('aria-pressed', String(button.dataset.city === city));
    form.querySelector('[type="submit"], #save-location').disabled = !city && !input.value.trim();
  }

  const cityFromLink = new URLSearchParams(location.search).get('city');
  if (cities.some(button => button.dataset.city === cityFromLink) && cityFromLink !== preference(cityKey)) {
    save(cityFromLink, '');
  }

  updateLabel();
  function open() {
    input.value = savedLocality();
    showProblem('');
    updateCity(preference(cityKey));
    status.textContent = '';
    dialog.showModal();
    input.focus({preventScroll:true});
    if (!input.value) void detectArea();
  }
  trigger.onclick = open;
  dialog.addEventListener('close', () => {
    revision++;
    sessionStorage.setItem('locationPromptSeen', '1');
  });
  for (const button of cities) {
    button.onclick = () => {
      revision++;
      updateCity(button.dataset.city);
      status.textContent = '';
    };
  }
  input.oninput = () => {
    revision++;
    updateCity(draftCity);
    showProblem('');
    status.textContent = '';
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (!draftCity && !input.value.trim()) return;
    const locality = tidyLocality(input.value);
    if (locality === null) {
      showProblem(pinProblem);
      input.focus();
      return;
    }
    save(draftCity, locality);
    dialog.close();
  };
  document.querySelector('#clear-location').onclick = () => {
    save('', '');
    dialog.close();
  };
  // Fills in the field, and leaves saving to the person. Anything they type or choose meanwhile wins.
  async function detectArea() {
    if (!window.isSecureContext || !navigator.geolocation) {
      status.textContent = 'Location detection is unavailable. Enter your locality instead.';
      return;
    }
    const request = ++revision;
    const current = () => request === revision && dialog.open;
    detect.disabled = true;
    status.textContent = 'Finding your area…';
    try {
      const {coords} = await locate();
      if (!current()) return;
      const {latitude, longitude, accuracy} = coords;
      const found = await api('area/find', {latitude, longitude}, {signal:AbortSignal.timeout(12000)}).catch(() => null);
      if (!current()) return;
      const city = found?.city || nearbyCity(coords);
      const locality = accuracy <= roughly && found?.locality || '';
      if (!city && !locality) {
        status.textContent = 'We couldn’t match your location to a listed city. Enter a locality or PIN code.';
        return;
      }
      if (locality || draftCity !== city) input.value = locality;
      showProblem('');
      updateCity(city);
      status.textContent = locality ? `We found ${found.label}. Change it if it’s not right, then save.`
        : `${city} detected. Add your locality if you know it, then save.`;
    } catch (error) {
      if (!current()) return;
      status.textContent = error.code === 1
        ? 'Location permission was denied. Enter a locality or PIN code instead.'
        : 'We couldn’t detect your location. Try again or enter it manually.';
    } finally {
      detect.disabled = false;
    }
  }
  detect.onclick = detectArea;
  return () => {
    if (!localityPreference() && !sessionStorage.getItem('locationPromptSeen') && !dialog.open) open();
  };
}
