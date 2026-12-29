import { getResult } from '../api.js';
import Flag from '../components/Flag.jsx';
import { ResultStatus } from '../components/Status.jsx';
import Time from '../components/Time.jsx';
import { usePolling } from '../usePolling.js';

export default function ResultDetail({ id }) {
  const { data: result, error } = usePolling(() => getResult(id), id, 10000);

  return (
    <>
      <a className="back no-print" href="#/results">← All results</a>
      {error && <p className="alert" role="alert">{error}</p>}
      {!result && !error && <p className="empty">Loading result…</p>}
      {result && (
        <article className="sheet">
          <header className="sheet-head">
            <div>
              <p className="muted">Sample ID</p>
              <h1>{result.sample_id || 'No ID'}</h1>
            </div>
            <ResultStatus status={result.status} />
            <button type="button" className="secondary no-print" onClick={() => window.print()}>Print</button>
          </header>

          {result.notes && (
            <div className="alert">
              <strong>Check this result on the machine before using it.</strong>
              <ul>{result.notes.split('\n').map((note, i) => <li key={i}>{note}</li>)}</ul>
            </div>
          )}

          <table className="detail">
            <thead>
              <tr><th>Test</th><th>Result</th><th>Unit</th><th>Machine flag</th></tr>
            </thead>
            <tbody>
              {result.readings.map((r) => (
                <tr key={r.param}>
                  <th scope="row">{r.param}</th>
                  <td className={r.flag ? `value ${r.flag.toLowerCase()}` : 'value'}>{r.value}</td>
                  <td>{r.unit}</td>
                  <td>{r.flag ? <Flag value={r.flag} /> : <span className="muted">None</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <dl className="facts">
            <div><dt>Machine</dt><dd>{[result.machine, result.machine_model].filter(Boolean).join(', ')}</dd></div>
            <div><dt>Location</dt><dd>{result.machine_location || <span className="muted">Not set</span>}</dd></div>
            <div><dt>Time on machine</dt><dd><Time value={result.measured_at} /></dd></div>
            <div><dt>Received</dt><dd><Time value={result.received_at} /></dd></div>
          </dl>

          <details className="no-print">
            <summary>Original text from the machine</summary>
            <pre>{result.raw}</pre>
          </details>
        </article>
      )}
    </>
  );
}
