// Update the required fields when the operator selects a plate status.
(() => {
  const form = document.querySelector('.registration-card');
  const plateStatus = form.elements.namedItem('plateStatus');
  const conditionalFields = form.querySelectorAll('[data-required-for]');

  function updateRequiredFields() {
    const status = plateStatus.value;
    for (const label of conditionalFields) {
      const input = label.querySelector('input');
      const required = label.dataset.requiredFor.split(' ').includes(status);
      input.required = required;
      label.querySelector('.registration-required').hidden = !required;
    }
    form.elements.namedItem('plate').disabled = status === 'none' || status === 'pending';
  }

  updateRequiredFields();
  plateStatus.addEventListener('change', updateRequiredFields);
  window.addEventListener('pageshow', updateRequiredFields);
})();
