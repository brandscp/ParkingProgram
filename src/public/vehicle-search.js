const input = document.querySelector('#vehicle-search input');
const results = document.querySelector('#vehicle-results');
let timer;
let request;

input.addEventListener('input', () => {
  clearTimeout(timer);
  request?.abort();
  results.replaceChildren();
  const search = input.value.trim();
  if (!search) return;
  const controller = new AbortController();
  request = controller;
  timer = setTimeout(async () => {
    try {
      const response = await fetch('/api/vehicles?' + new URLSearchParams({ search }),
        { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (response.status === 429) {
        results.textContent = 'Demasiadas búsquedas. Espere un momento antes de volver a intentar.';
        return;
      }
      if (!response.ok) throw new Error('Search failed');
      const vehicles = await response.json();
      if (controller.signal.aborted) return;
      if (!vehicles.length) {
        results.textContent = 'No se encontraron vehículos.';
        return;
      }
      const list = document.createElement('ul');
      for (const { vehicleId, details } of vehicles) {
        const link = document.createElement('a');
        link.href = '/vehicles/' + encodeURIComponent(vehicleId);
        link.textContent = [details.plate || (details.plateStatus === 'pending' ? 'En trámite' : 'Sin placa'),
          details.driver, details.cedula, details.make, details.color, details.description].filter(Boolean).join(' · ');
        const item = document.createElement('li');
        item.append(link);
        list.append(item);
      }
      results.replaceChildren(list);
    } catch {
      if (!controller.signal.aborted) results.textContent = 'No se pudo buscar. Use el botón Buscar para reintentar.';
    }
  }, 250);
});
