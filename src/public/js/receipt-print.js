const printReceipt = document.querySelector('[data-print-receipt]');
printReceipt.hidden = false;
printReceipt.addEventListener('click', () => window.print());
