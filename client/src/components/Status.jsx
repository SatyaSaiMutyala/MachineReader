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

export function ResultStatus({ status }) {
  return status === 'ok'
    ? <span className="badge ok">Complete</span>
    : <span className="badge review">Needs review</span>;
}
