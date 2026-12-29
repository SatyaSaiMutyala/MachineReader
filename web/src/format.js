const day = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

// Times arrive as "YYYY-MM-DD HH:MM:SS" with no time zone; keep the clock time unchanged.
export function splitTime(value) {
  if (!value) return null;
  const [date, time] = value.split(' ');
  const [y, m, d] = date.split('-').map(Number);
  return { date: day.format(new Date(y, m - 1, d)), time };
}

export const isRecent = (value) => Date.now() - new Date(value.replace(' ', 'T')).getTime() < 10000;

export function shortTime(value) {
  const { date, time } = splitTime(value);
  return `${date}, ${time.slice(0, 5)}`;
}
