const locale = 'es-NI';
const timeZone = 'America/Managua';
const dateTimeFormat = new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'short', timeStyle: 'short' });
const dateFormat = new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'long' });
const timeFormat = new Intl.DateTimeFormat(locale, { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function number(value) {
  const fraction = String(value).split('.')[1]?.length ?? 0;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: fraction,
    maximumFractionDigits: fraction
  }).format(value);
}

module.exports = {
  number,
  money: (value, currency = 'NIO') => (currency === 'NIO' ? 'C$' : 'USD') + '\u00a0' + number(value),
  dateTime: value => dateTimeFormat.format(new Date(value)),
  date: value => dateFormat.format(new Date(value)),
  inputDate: value => value ? value.split('-').reverse().join('/') : '',
  period(from, until) {
    return [...new Set([from, until])].map(day => dateFormat.format(new Date(day + 'T12:00:00Z'))).join(' a ');
  },
  schedule(start, end) {
    const opens = new Date(start);
    const closes = new Date(end);
    const nextDay = dateFormat.format(opens) !== dateFormat.format(closes);
    return timeFormat.format(opens) + '–' + timeFormat.format(closes) + (nextDay ? ' (día siguiente)' : '');
  },
  tenderLabel: item => item.method === 'cash' ? 'Efectivo' : ['Transferencia', item.bank].filter(Boolean).join(' ')
};
