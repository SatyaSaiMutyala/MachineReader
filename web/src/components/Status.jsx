const LABELS = {
  connected: 'Connected',
  connecting: 'Connecting',
  disconnected: 'Disconnected',
  'not set up': 'Not set up',
};

export function ConnectionStatus({ connection }) {
  return (
    <span className={`status ${connection.status.replaceAll(' ', '-')}`}>
      {LABELS[connection.status] ?? connection.status}
    </span>
  );
}

const OUTCOMES = {
  pass: ['ok', '✓ Pass'],
  fail: ['fail', '✕ Fail'],
  review: ['review', 'Needs review'],
  'no range': ['review', 'No range set'],
};

export function Outcome({ value }) {
  const [style, label] = OUTCOMES[value];
  return <span className={`badge ${style}`}>{label}</span>;
}

export function ResultStatus({ status }) {
  return status === 'ok'
    ? <span className="badge ok">Complete</span>
    : <span className="badge review">Needs review</span>;
}
