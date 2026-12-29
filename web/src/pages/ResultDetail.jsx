import { getResult } from '../api.js';
import ResultSheet from '../components/ResultSheet.jsx';
import { usePolling } from '../usePolling.js';

export default function ResultDetail({ id }) {
  const { data: result, error } = usePolling(() => getResult(id), id, 10000);

  return (
    <>
      <a className="back no-print" href="#/results">← All results</a>
      {error && <p className="alert" role="alert">{error}</p>}
      {!result && !error && <p className="empty">Loading result…</p>}
      {result && <ResultSheet result={result} />}
    </>
  );
}
