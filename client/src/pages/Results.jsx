import { useState } from 'react';
import { listResults } from '../api.js';
import Flag from '../components/Flag.jsx';
import { ResultStatus } from '../components/Status.jsx';
import Time from '../components/Time.jsx';
import { isRecent } from '../format.js';
import { usePolling } from '../usePolling.js';

const PAGE = 50;
const MAX = 500;
const NO_FILTERS = { sample: '', date: '', machine: '' };

export default function Results({ machines }) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [status, setStatus] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const query = { ...filters, status, limit };
  const { data, error } = usePolling(() => listResults(query), JSON.stringify(query), 2000);

  const filtered = Object.values(filters).some(Boolean);
  const matching = status ? data?.review : data?.total;
  const change = (key) => (event) => {
    setFilters({ ...filters, [key]: event.target.value });
    setLimit(PAGE);
  };
  const tab = (value, label, count) => (
    <button
      type="button"
      className="tab"
      aria-pressed={status === value}
      onClick={() => { setStatus(value); setLimit(PAGE); }}
    >
      {label} {count !== undefined && <span className="count">{count}</span>}
    </button>
  );

  return (
    <>
      <header className="page-head">
        <h1>Results</h1>
        <p className="muted">New results appear here as soon as a machine sends them.</p>
      </header>

      {error && <p className="alert" role="alert">{error}. Showing the last results loaded.</p>}
      {data?.pending > 0 && (
        <p className="alert" role="alert">
          {data.pending} {data.pending === 1 ? 'result is' : 'results are'} safe on this computer, waiting for the database.
        </p>
      )}

      <div className="toolbar">
        <div className="tabs" role="group" aria-label="Status">
          {tab('', 'All', data?.total)}
          {tab('review', 'Needs review', data?.review)}
        </div>
        <div className="filters">
          <input type="search" aria-label="Sample ID" placeholder="Search sample ID" value={filters.sample} onChange={change('sample')} />
          <select aria-label="Machine" value={filters.machine} onChange={change('machine')}>
            <option value="">All machines</option>
            {machines?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
          <input type="date" aria-label="Date received" value={filters.date} onChange={change('date')} />
          {filtered && (
            <button type="button" className="link" onClick={() => setFilters(NO_FILTERS)}>Clear</button>
          )}
        </div>
      </div>

      {!data && !error && <p className="empty">Loading results…</p>}
      {data?.results.length === 0 && (
        <div className="empty">
          <h2>{filtered || status ? 'No matching results' : 'Waiting for the first result'}</h2>
          <p>
            {filtered || status
              ? 'Try a different sample ID, machine or date.'
              : <>Connect a machine on the <a href="#/machines">Machines</a> page, then run a sample.</>}
          </p>
        </div>
      )}
      {data?.results.length > 0 && (
        <table className="results">
          <thead>
            <tr>
              <th>Sample ID</th>
              <th>Readings</th>
              <th>Received</th>
              <th>Machine</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data.results.map((result) => (
              <tr key={result.id} className={isRecent(result.received_at) ? 'fresh' : ''}>
                <td>
                  <a className="row-link" href={`#/results/${result.id}`}>
                    {result.sample_id || 'No ID'}
                  </a>
                </td>
                <td>
                  <ul className="readings">
                    {result.readings.map((r) => (
                      <li key={r.param}>
                        <span className="param">{r.param} <small>{r.unit}</small></span>
                        <span className={r.flag ? `value ${r.flag.toLowerCase()}` : 'value'}>{r.value}</span>
                        <Flag value={r.flag} />
                      </li>
                    ))}
                    {!result.readings.length && <li className="muted">None</li>}
                  </ul>
                </td>
                <td><Time value={result.received_at} /></td>
                <td>{result.machine}</td>
                <td><ResultStatus status={result.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {matching > limit && (
        <p className="more">
          {limit < MAX
            ? <button type="button" className="secondary" onClick={() => setLimit(limit + PAGE)}>Show more</button>
            : `Showing the latest ${MAX} of ${matching}. Use the filters to find older results.`}
        </p>
      )}
    </>
  );
}
