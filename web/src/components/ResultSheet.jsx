import Flag from './Flag.jsx';
import { Outcome, ResultStatus } from './Status.jsx';
import Time from './Time.jsx';

// Full details of one result, used by the popup and the result page.
export default function ResultSheet({ result, onClose }) {
  const control = Boolean(result.is_control);
  const references = !control && result.readings.some((r) => r.reference);
  const notes = result.notes?.split('\n') ?? [];
  if (control && result.missing.length) notes.push(`No value for ${result.missing.join(', ')}`);
  const fact = (label, value, empty = 'Not sent') => (
    <div><dt>{label}</dt><dd>{value || <span className="muted">{empty}</span>}</dd></div>
  );
  return (
    <article className="sheet">
      <header className="sheet-head">
        <div>
          <p className="muted">{control ? 'Control ID' : result.panel ? 'Patient ID' : 'Sample ID'}</p>
          <h1>{result.sample_id || 'No ID'}</h1>
        </div>
        {control ? <Outcome value={result.outcome} /> : <ResultStatus status={result.status} />}
        <button type="button" className="secondary no-print" onClick={() => window.print()}>Print</button>
        {onClose && <button type="button" className="secondary close no-print" aria-label="Close" onClick={onClose}>✕</button>}
      </header>

      {notes.length > 0 && (
        <div className="alert">
          <strong>Check this result on the machine before using it.</strong>
          <ul>{notes.map((note, i) => <li key={i}>{note}</li>)}</ul>
        </div>
      )}

      <table className="detail">
        <thead>
          <tr><th>Test</th><th>Result</th><th>Unit</th>{references && <th>Normal range</th>}<th>{control ? 'Allowed range' : 'Machine flag'}</th></tr>
        </thead>
        <tbody>
          {result.readings.map((r) => {
            const flag = control ? r.range_flag : r.flag;
            return (
              <tr key={r.param} className={flag ? flag.toLowerCase() : undefined}>
                <th scope="row">{r.param}</th>
                <td className="value">{r.value}{r.interpretation && ` ${r.interpretation}`}</td>
                <td>{r.unit}</td>
                {references && <td>{r.reference}</td>}
                <td>
                  {control && (r.range ? `${r.range[0]} to ${r.range[1]} ` : <span className="muted">Not set</span>)}
                  {flag ? <Flag value={flag} /> : !control && <span className="muted">None</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <dl className="facts">
        {control ? fact('Lot', result.control_lot, 'Not set') : (
          <>
            {!result.panel && fact('Patient ID', result.patient_id)}
            {result.panel && fact('Name', result.patient_name)}
            {result.panel && fact('Age', result.patient_age)}
            {result.panel && fact('Gender', result.patient_gender)}
          </>
        )}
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
