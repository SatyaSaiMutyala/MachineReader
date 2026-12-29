import { getResult } from '../api.js';
import ResultSheet from '../components/ResultSheet.jsx';
import { usePolling } from '../usePolling.js';

export default function ResultDetail({ id }) {
  const { data: result, error } = usePolling(() => getResult(id), id, 10000);

  return (
    <>
      <a className="back no-print" href={result?.is_control ? '#/controls' : '#/results'}>
        ← {result?.is_control ? 'All controls' : 'All results'}
      </a>
      {error && <p className="alert" role="alert">{error}</p>}
      {!result && !error && <p className="empty">Loading result…</p>}
      {result && <ResultSheet result={result} />}
    </>
  );
}
