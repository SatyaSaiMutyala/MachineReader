// MySQL refuses dates such as 45 March, which would stop the result being saved.
export function isRealTime(year, month, day, time) {
  const [h, m, s] = time.split(':').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth && h < 24 && m < 60 && s < 60;
}
