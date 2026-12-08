// Enhance editable Spanish date fields with a reusable keyboard-friendly calendar.
(() => {
  const dialog = document.querySelector('[data-date-calendar]');
  if (!dialog || typeof dialog.showModal !== 'function') return;

  const monthLabel = dialog.querySelector('#calendar-month');
  const grid = dialog.querySelector('tbody');
  const title = dialog.querySelector('#date-calendar-title');
  const monthButtons = dialog.querySelectorAll('[data-calendar-month]');
  const monthFormat = new Intl.DateTimeFormat('es-NI', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dayFormat = new Intl.DateTimeFormat('es-NI', { dateStyle: 'full', timeZone: 'UTC' });
  const managuaDate = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Managua'
  });
  let trigger, field, selected, active, today;

  function makeDate(year, month, day) {
    const date = new Date(0);
    date.setUTCFullYear(year, month, day);
    return date;
  }

  function readDate(value) {
    const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
    if (!parts) return null;
    const [day, month, year] = parts.slice(1).map(Number);
    const date = makeDate(year, month - 1, day);
    return year > 0 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day ? date : null;
  }

  function offsetMonth(date, offset) {
    const month = date.getUTCMonth() + offset;
    const year = date.getUTCFullYear();
    const lastDay = makeDate(year, month + 1, 0).getUTCDate();
    return makeDate(year, month, Math.min(date.getUTCDate(), lastDay));
  }

  function supported(date) {
    return date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999;
  }

  function render() {
    const year = active.getUTCFullYear();
    const month = active.getUTCMonth();
    const first = makeDate(year, month, 1);
    const last = makeDate(year, month + 1, 0);
    const offset = first.getUTCDay();
    const monthText = monthFormat.format(active);
    if (monthLabel.textContent !== monthText) monthLabel.textContent = monthText;
    for (const button of monthButtons) {
      button.disabled = !supported(offsetMonth(active, Number(button.dataset.calendarMonth)));
    }
    grid.replaceChildren();
    let row;
    const slots = Math.ceil((offset + last.getUTCDate()) / 7) * 7;
    for (let slot = 0; slot < slots; slot++) {
      if (slot % 7 === 0) row = grid.insertRow();
      const cell = row.insertCell();
      const day = slot - offset + 1;
      if (day < 1 || day > last.getUTCDate()) continue;
      const date = makeDate(year, month, day);
      const picked = selected?.getTime() === date.getTime();
      const button = document.createElement('button');
      button.type = 'button';
      button.className = picked ? '' : 'secondary';
      button.dataset.day = day;
      button.tabIndex = day === active.getUTCDate() ? 0 : -1;
      button.textContent = day;
      button.setAttribute('aria-label', dayFormat.format(date));
      if (picked) cell.setAttribute('aria-selected', 'true');
      if (date.getTime() === today.getTime()) button.setAttribute('aria-current', 'date');
      cell.append(button);
    }
  }

  function focusDay() {
    grid.querySelector('button[tabindex="0"]').focus();
  }

  for (const button of document.querySelectorAll('[data-calendar-for]')) {
    button.hidden = false;
    button.addEventListener('click', () => {
      trigger = button;
      field = document.getElementById(button.dataset.calendarFor);
      today = new Date(managuaDate.format(new Date()) + 'T00:00:00Z');
      selected = readDate(field.value);
      active = selected ?? today;
      title.textContent = field.labels[0].textContent;
      render();
      dialog.showModal();
      focusDay();
    });
  }

  for (const button of monthButtons) {
    button.addEventListener('click', () => {
      active = offsetMonth(active, Number(button.dataset.calendarMonth));
      render();
      if (button.disabled) focusDay();
    });
  }

  grid.addEventListener('click', event => {
    const button = event.target.closest('[data-day]');
    if (!button) return;
    const date = makeDate(active.getUTCFullYear(), active.getUTCMonth(), Number(button.dataset.day));
    const [year, month, day] = date.toISOString().slice(0, 10).split('-');
    field.value = [day, month, year].join('/');
    dialog.close();
  });

  grid.addEventListener('keydown', event => {
    if (!event.target.matches('[data-day]')) return;
    const weekday = active.getUTCDay();
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
    let next;
    if (Object.hasOwn(offsets, event.key)) {
      next = makeDate(active.getUTCFullYear(), active.getUTCMonth(), active.getUTCDate() + offsets[event.key]);
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      const months = event.shiftKey ? 12 : 1;
      next = offsetMonth(active, event.key === 'PageUp' ? -months : months);
    } else {
      return;
    }
    event.preventDefault();
    if (!supported(next)) return;
    active = next;
    render();
    focusDay();
  });

  dialog.addEventListener('close', () => trigger.focus());
})();
