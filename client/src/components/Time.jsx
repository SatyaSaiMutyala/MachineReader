import { splitTime } from '../format.js';

export default function Time({ value }) {
  const parts = splitTime(value);
  if (!parts) return <span className="muted">Not sent</span>;
  return (
    <time dateTime={value.replace(' ', 'T')}>
      {parts.time} <span className="muted">{parts.date}</span>
    </time>
  );
}
