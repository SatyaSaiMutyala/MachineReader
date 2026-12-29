import Flag from './Flag.jsx';
import { ResultStatus } from './Status.jsx';
import Time from './Time.jsx';

// Full details of one result, used by the popup and the result page.
export default function ResultSheet({ result, onClose }) {
  return (
    <article className="sheet">
      <header className="sheet-head">
        <div>
          <p className="muted">Patient ID</p>
          <h1>{result.sample_id || 'No ID'}</h1>
        </div>
        <ResultStatus status={result.status} />
        <button type="button" className="secondary no-print" onClick={() => window.print()}>Print</button>
        {onClose && <button type="button" className="secondary close no-print" aria-label="Close" onClick={onClose}>✕</button>}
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
            <tr key={r.param} className={r.flag ? r.flag.toLowerCase() : undefined}>
              <th scope="row">{r.param}</th>
              <td className="value">{r.value}</td>
              <td>{r.unit}</td>
              <td>{r.flag ? <Flag value={r.flag} /> : <span className="muted">None</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="facts">
        <div><dt>Name</dt><dd>{result.patient_name || <span className="muted">Not sent</span>}</dd></div>
        <div><dt>Age</dt><dd>{result.patient_age || <span className="muted">Not sent</span>}</dd></div>
        <div><dt>Gender</dt><dd>{result.patient_gender || <span className="muted">Not sent</span>}</dd></div>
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
  );
}
