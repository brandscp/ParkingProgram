const form = document.querySelector('#vehicle-search');
const input = form.elements.search;
const results = document.querySelector('#vehicle-results');
const status = document.querySelector('#vehicle-search-status');
let timer;
let request;

function showStatus(message = '') {
  status.textContent = message;
}

function showVehicles(vehicles, search) {
  if (!vehicles.length) return showStatus('No se encontraron vehículos.');
  showStatus(vehicles.length === 1 ? '1 vehículo encontrado' : vehicles.length + ' vehículos encontrados');
  const list = document.createElement('ul');
  list.className = 'result-list';
  const query = '?' + new URLSearchParams({ search });
  for (const { vehicleId, details } of vehicles) {
    const link = document.createElement('a');
    link.className = 'result-link';
    link.href = '/vehicles/' + encodeURIComponent(vehicleId) + query;
    const label = document.createElement('strong');
    label.textContent = details.plate || (details.plateStatus === 'pending' ? 'En trámite' : 'Sin placa');
    const summary = document.createElement('span');
    summary.className = 'muted meta';
    summary.textContent = [details.driver, details.plate ? null : details.cedula,
      details.make, details.color, details.description].filter(Boolean).join(' · ');
    const text = document.createElement('span');
    text.append(label, summary);
    link.append(text);
    const item = document.createElement('li');
    item.append(link);
    list.append(item);
  }
  results.replaceChildren(list);
}

input.addEventListener('input', () => {
  clearTimeout(timer);
  request?.abort();
  results.replaceChildren();
  showStatus();
  const search = input.value.trim();
  if (!search) {
    results.setAttribute('aria-busy', 'false');
    return;
  }
  const controller = new AbortController();
  request = controller;
  results.setAttribute('aria-busy', 'true');
  timer = setTimeout(async () => {
    showStatus('Buscando vehículos…');
    try {
      const response = await fetch('/api/vehicles?' + new URLSearchParams({ search }),
        { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (response.status === 429) return showStatus('Demasiadas búsquedas. Espere un momento antes de volver a intentar.');
      if (!response.ok) throw new Error('Search failed');
      const vehicles = await response.json();
      if (!controller.signal.aborted) showVehicles(vehicles, search);
    } catch {
      if (!controller.signal.aborted) showStatus('No se pudo buscar. Use el botón Buscar para reintentar.');
    } finally {
      if (!controller.signal.aborted) results.setAttribute('aria-busy', 'false');
    }
  }, 250);
});
