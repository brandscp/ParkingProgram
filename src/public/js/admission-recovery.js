// Retain an uncertain confirmation in this browser until the authorized receipt is visible.
const pending = document.querySelector('#admission-pending');
const receipt = document.querySelector('[data-receipt]');
const { actor, lot } = (pending || receipt).dataset;
const prefix = 'parking.pendingAdmission.' + lot + '.' + actor + '.';
const legacyKey = 'parking.pendingAdmission.' + actor;

function load(receiptId) {
  try {
    const legacy = sessionStorage.getItem(legacyKey);
    if (legacy) {
      const old = JSON.parse(legacy);
      localStorage.setItem(prefix + old.key, legacy);
      sessionStorage.removeItem(legacyKey);
    }
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      const item = JSON.parse(localStorage.getItem(key));
      if (item && (!receiptId || item.receiptId === receiptId)) return item;
    }
  } catch {
    // A storage failure must prevent a new submission.
    if (pending) pending.dataset.storageUnavailable = 'true';
  }
  return null;
}

if (receipt) {
  const completed = load(receipt.dataset.receipt);
  if (completed) localStorage.removeItem(prefix + completed.key);
} else {
  const message = pending.querySelector('#pending-message');
  const details = pending.querySelector('#pending-details');
  const check = pending.querySelector('#check-admission');
  const retry = pending.querySelector('#retry-admission');
  const signIn = pending.querySelector('#sign-in-to-recover');
  const shift = pending.querySelector('#open-shift-to-retry');
  const revise = pending.querySelector('#revise-admission');
  const editable = document.querySelector('#admission-edit');
  const confirm = document.querySelector('#confirm-admission');
  let draft = load();
  let busy = false;

  function show(text, tone = 'warning') {
    pending.hidden = false;
    message.textContent = text;
    message.className = 'notice ' + tone;
    if (draft) {
      const tender = draft.input.tender.map(item =>
        [item.bank || 'Efectivo', item.currency, item.amount].join(' ')).join(', ');
      details.textContent = draft.vehicle + ' · C$' + draft.amount + ' · ' + tender;
    }
  }

  function goToReceipt(receiptId, recovered) {
    draft.receiptId = receiptId;
    localStorage.setItem(prefix + draft.key, JSON.stringify(draft));
    location.assign('/receipts/' + encodeURIComponent(receiptId) + (recovered ? '?recuperado=1' : ''));
  }

  function lock() {
    if (editable) editable.hidden = true;
    check.hidden = false;
    retry.hidden = true;
    show('Cobro sin confirmar. Verifique el resultado antes de volver a cobrar o dar vuelto.');
  }

  function clearForReview(text, quoteToken = draft.input.quoteToken, tone) {
    if (draft.visitId) {
      revise.action = '/visits/' + encodeURIComponent(draft.visitId) + '/exit-quotes';
      for (const name of ['vehicleId','quoteToken','tender']) revise.elements[name].disabled = true;
    } else {
      revise.elements.vehicleId.value = draft.input.vehicleId;
    }
    revise.elements.quoteToken.value = quoteToken;
    revise.elements.tender.value = JSON.stringify(draft.input.tender);
    show(text, tone);
    localStorage.removeItem(prefix + draft.key);
    draft = null;
    check.hidden = true;
    retry.hidden = true;
    revise.hidden = false;
  }

  async function request(mode) {
    if (busy || !draft) return;
    busy = true;
    check.disabled = retry.disabled = true;
    retry.hidden = true;
    signIn.hidden = shift.hidden = true;
    try {
      const submitting = mode === 'confirm';
      const signal = AbortSignal.timeout(10_000);
      const response = submitting ?
        await fetch(draft.visitId ? '/api/visits/' + encodeURIComponent(draft.visitId) + '/exits' : '/api/daily-admissions', { method: 'POST', signal,
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': draft.key,
            'X-CSRF-Token': pending.dataset.csrf }, body: JSON.stringify(draft.input) }) :
        await fetch('/api/operations/' + encodeURIComponent(draft.key), { signal });
      const result = await response.json();
      if (response.ok) {
        const id = submitting ? result.receiptId : result.resources.find(item => item.kind === 'receipt')?.id;
        if (!id) throw new Error('Missing receipt');
        const recovered = !submitting || (!draft.visitId && response.status === 200);
        goToReceipt(id, recovered);
        return;
      }
      if (editable) editable.hidden = true;
      if (!submitting && response.status === 404) {
        show('Todavía no hay un resultado registrado. Puede reintentar el mismo cobro.');
        retry.hidden = false;
      } else if (response.status === 401 || response.status === 403) {
        show('Inicie sesión con la misma cuenta y vuelva a verificar el resultado.');
        signIn.hidden = false;
      } else if (submitting && result.code === 'quote_changed' && result.revisedQuote) {
        clearForReview('La tarifa cambió de C$' + draft.amount + ' a C$' +
          result.revisedQuote.amountDueNio + '. Revise el vuelto antes de confirmar.', result.revisedQuote.quoteToken);
      } else if (submitting && result.code === 'invalid_tender') {
        clearForReview('El pago fue rechazado. Revise los importes antes de confirmar.', draft.input.quoteToken, 'error');
      } else if (result.code === 'operation_removed_by_restore' || result.code === 'idempotency_mismatch') {
        show('El cobro requiere revisión del administrador. Conserve esta referencia: ' + draft.key);
      } else if (submitting && result.code === 'shift_required') {
        show('Abra su turno antes de reintentar el mismo cobro.');
        shift.hidden = retry.hidden = false;
      } else if (submitting && ['admission_ineligible', 'vehicle_not_found', 'ineligible', 'not_found'].includes(result.code)) {
        show('La operación fue rechazada y este intento no registró un cobro. Revise el estado del vehículo.');
        localStorage.removeItem(prefix + draft.key);
        draft = null;
        check.hidden = true;
        const back = document.createElement('a');
        back.href = '/vehicles';
        back.textContent = 'Volver a buscar vehículos';
        pending.append(back);
      } else {
        lock();
      }
    } catch {
      lock();
    } finally {
      busy = false;
      check.disabled = retry.disabled = false;
    }
  }

  check.addEventListener('click', () => request('check'));
  retry.addEventListener('click', () => request('confirm'));

  if (draft) lock();
  confirm?.addEventListener('submit', event => {
    event.preventDefault();
    if (busy) return;
    draft = load();
    if (draft) return lock();
    if (pending.dataset.storageUnavailable) {
      show('Habilite el almacenamiento del navegador para conservar el resultado del cobro.');
      check.hidden = true;
      return;
    }
    const fields = confirm.elements;
    const next = { key: fields.requestId.value, amount: confirm.dataset.amount, vehicle: confirm.dataset.vehicle,
      visitId: confirm.dataset.visit,
      input: { ...(fields.vehicleId && { vehicleId: fields.vehicleId.value }), quoteToken: fields.quoteToken.value, tender: JSON.parse(fields.tender.value) } };
    try { localStorage.setItem(prefix + next.key, JSON.stringify(next)); }
    catch {
      show('Habilite el almacenamiento del navegador para conservar el resultado del cobro.');
      check.hidden = true;
      return;
    }
    draft = next;
    confirm.querySelector('button').textContent = 'Confirmando cobro…';
    if (editable) editable.inert = true;
    request('confirm');
  });
}
