// Convert an editable Spanish date to the ISO format used by report operations.
function formDate(value) {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (!parts) return text;
  const [,day,month,year] = parts;
  return year + '-' + month.padStart(2,'0') + '-' + day.padStart(2,'0');
}

module.exports = { formDate };
