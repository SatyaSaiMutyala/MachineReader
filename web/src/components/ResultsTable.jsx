import { isRecent, shortTime } from '../format.js';
import { ResultStatus } from './Status.jsx';

// One column per test. The unit goes in the heading only when every result uses the same one.
function testColumns(results) {
  const units = new Map();
  for (const { param, unit } of results.flatMap((r) => r.readings)) {
    units.set(param, (units.get(param) ?? new Set()).add(unit));
  }
  return [...units].map(([param, set]) => ({ param, unit: set.size === 1 ? [...set][0] : null }));
}

export default function ResultsTable({ results, onOpen }) {
  const columns = testColumns(results);
  const handleClick = (event, result) => {
    // Ctrl or Cmd click on the ID still opens the result page in a new tab.
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    onOpen(result);
  };
  return (
    <div className="table-wrap">
      <table className="results">
        <thead>
          <tr>
            <th>Patient ID</th>
            <th>Name</th>
            {columns.map(({ param, unit }) => (
              <th key={param} className="num" scope="col">{param}{unit && unit !== param && <small>{unit}</small>}</th>
            ))}
            <th className="when">Received</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {results.map((result) => (
            <tr key={result.id} className={isRecent(result.received_at) ? 'fresh' : undefined} onClick={(event) => handleClick(event, result)}>
              <td><a className="row-link" href={`#/results/${result.id}`}>{result.sample_id || 'No ID'}</a></td>
              <td>{result.patient_name || <span className="muted">Not sent</span>}</td>
              {columns.map(({ param, unit }) => {
                const reading = result.readings.find((r) => r.param === param);
                return (
                  <td key={param} className={`num ${reading?.flag?.toLowerCase() ?? ''}`}>
                    {reading
                      ? (
                        <>
                          {reading.flag && (
                            <span className="arrow" role="img" aria-label={reading.flag === 'HIGH' ? 'High' : 'Low'}>
                              {reading.flag === 'HIGH' ? '▲' : '▼'}
                            </span>
                          )}
                          <span className="value">{reading.value}</span>{!unit && <small> {reading.unit}</small>}
                        </>
                      )
                      : <span className="muted">Not read</span>}
                  </td>
                );
              })}
              <td className="when">{shortTime(result.received_at)}</td>
              <td>{result.status === 'ok' ? <span className="muted">Complete</span> : <ResultStatus status={result.status} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
