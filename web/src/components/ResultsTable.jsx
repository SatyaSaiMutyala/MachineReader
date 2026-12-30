import { isRecent, shortTime } from '../format.js';
import { Outcome, ResultStatus } from './Status.jsx';

// One column per test. The unit goes in the heading only when every result uses the same one.
function testColumns(results) {
  const units = new Map();
  for (const { param, unit } of results.flatMap((r) => r.readings)) {
    units.set(param, (units.get(param) ?? new Set()).add(unit));
  }
  return [...units].map(([param, set]) => ({ param, unit: set.size === 1 ? [...set][0] : null }));
}

// With `controls`, values are marked against the control's allowed range, not the machine's flags.
export default function ResultsTable({ results, onOpen, controls = false }) {
  // One column per test suits a machine that always runs the same few. Otherwise list each sample's tests.
  const listTests = results.some((r) => !r.panel);
  const columns = listTests ? [] : testColumns(results);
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
            <th>{controls ? 'Control ID' : listTests ? 'Sample ID' : 'Patient ID'}</th>
            <th>{controls ? 'Lot' : listTests ? 'Patient' : 'Name'}</th>
            {listTests && <th>Tests</th>}
            {columns.map(({ param, unit }) => (
              <th key={param} className="num" scope="col">{param}{unit && unit !== param && <small>{unit}</small>}</th>
            ))}
            <th className="when">Received</th>
            <th>{controls ? 'Outcome' : 'Status'}</th>
          </tr>
        </thead>
        <tbody>
          {results.map((result) => (
            <tr key={result.id} className={isRecent(result.received_at) ? 'fresh' : undefined} onClick={(event) => handleClick(event, result)}>
              <td><a className="row-link" href={`#/results/${result.id}`}>{result.sample_id || 'No ID'}</a></td>
              <td>
                {controls
                  ? result.control_lot || <span className="muted">Not set</span>
                  : result.patient_name || result.patient_id || <span className="muted">Not sent</span>}
              </td>
              {listTests && (
                <td className="tests">
                  {result.readings.map((reading) => {
                    const flag = controls ? reading.range_flag : reading.flag;
                    return (
                      <span key={reading.param} className={flag?.toLowerCase()}>
                        {reading.param}{' '}
                        {flag && <span className="arrow" role="img" aria-label={flag === 'HIGH' ? 'High' : 'Low'}>{flag === 'HIGH' ? '▲' : '▼'}</span>}
                        <span className="value">{reading.value}</span>
                        <small> {[reading.unit, reading.interpretation].filter(Boolean).join(' ')}</small>
                      </span>
                    );
                  })}
                  {!result.readings.length && <span className="muted">No values</span>}
                </td>
              )}
              {columns.map(({ param, unit }) => {
                const reading = result.readings.find((r) => r.param === param);
                const flag = controls ? reading?.range_flag : reading?.flag;
                return (
                  <td key={param} className={`num ${flag?.toLowerCase() ?? ''}`}>
                    {reading
                      ? (
                        <>
                          {flag && (
                            <span className="arrow" role="img" aria-label={flag === 'HIGH' ? 'High' : 'Low'}>
                              {flag === 'HIGH' ? '▲' : '▼'}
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
              <td>{controls ? <Outcome value={result.outcome} /> : result.status === 'ok' ? <span className="muted">Complete</span> : <ResultStatus status={result.status} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
