export default function Flag({ value }) {
  if (!value) return null;
  const high = value === 'HIGH';
  return <span className={high ? 'flag high' : 'flag low'}>{high ? '▲ High' : '▼ Low'}</span>;
}
