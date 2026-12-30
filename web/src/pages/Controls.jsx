import { useState } from 'react';
import { deleteControl, listControlRuns, listControls } from '../api.js';
import ControlDialog from '../components/ControlDialog.jsx';
import ResultDialog from '../components/ResultDialog.jsx';
import ResultsTable from '../components/ResultsTable.jsx';
import Trend from '../components/Trend.jsx';
import { usePolling } from '../usePolling.js';

const TREND_RUNS = 30;
const keyOf = (c) => `${c.machine_id}/${c.sample_id.toUpperCase()}`;

function trends(runs) {
  const recent = runs.slice(0, TREND_RUNS).reverse();
  const tests = [...new Set(recent.flatMap((run) => run.readings.map((r) => r.param)))];
  return tests.map((param) => {
    const points = recent.flatMap((run) => {
      const r = run.readings.find((x) => x.param === param);
      return r && Number.isFinite(Number(r.value)) ? [{ value: r.value, unit: r.unit, time: run.received_at, range: r.range, outside: Boolean(r.range_flag) }] : [];
    });
    return { param, unit: points.at(-1)?.unit, points };
  }).filter(({ points }) => points.some((p) => p.range)); // tests with no range are not in use
}

export default function Controls({ machines }) {
  const [selected, setSelected] = useState(''); // '' is all controls
  const [date, setDate] = useState('');
  const [editing, setEditing] = useState(null);
  const [opened, setOpened] = useState(null);
  const [error, setError] = useState('');
  const setup = usePolling(listControls);
  const known = [...(setup.data?.controls ?? []), ...(setup.data?.unset ?? [])];
  const current = known.find((c) => keyOf(c) === selected);
  const query = { limit: 200, date, ...(current && { machine: current.machine_id, control: current.sample_id }) };
  const key = JSON.stringify(query);
  // Keep the query with its answer, so one control's history is never shown under another's name.
  const runs = usePolling(async () => ({ key, ...(await listControlRuns(query)) }), key, 2000);
  const results = runs.data?.key === key ? runs.data.results : null;
  const problem = error || setup.error || runs.error;

  async function handleDelete() {
    if (!window.confirm(`Remove the setup for "${current.sample_id}"? Its past results stay.`)) return;
    setError('');
    try {
      await deleteControl(current.id);
      setSelected('');
      setup.refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  const tab = (value, label) => (
    <button key={value} type="button" className="tab" aria-pressed={(current ? selected : '') === value} onClick={() => setSelected(value)}>
      {label}
    </button>
  );
  const severalMachines = new Set(known.map((c) => c.machine_id)).size > 1;

  return (
    <>
      <header className="page-head with-action">
        <div>
          <h1>Controls</h1>
          <p className="muted">Samples with known values, run to check the machine before testing patients.</p>
        </div>
        <button type="button" disabled={!machines?.length} onClick={() => setEditing({})}>Set up control</button>
      </header>

      {problem && <p className="alert" role="alert">{problem}</p>}

      <div className="toolbar">
        <div className="tabs" role="group" aria-label="Control">
          {tab('', 'All')}
          {known.map((c) => tab(keyOf(c), severalMachines ? `${c.sample_id}, ${c.machine}` : c.sample_id))}
        </div>
        <div className="filters">
          <input type="date" aria-label="Date received" value={date} onChange={(event) => setDate(event.target.value)} />
          {date && <button type="button" className="link" onClick={() => setDate('')}>Clear</button>}
        </div>
      </div>

      {current?.id && (
        <div className="setup">
          <p className="muted">
            {[current.name, current.lot && `Lot ${current.lot}`].filter(Boolean).join(', ') || 'No level or lot entered'}
          </p>
          <button type="button" className="secondary" onClick={() => setEditing(current)}>Edit range or lot</button>
          <button type="button" className="secondary danger" onClick={handleDelete}>Remove</button>
        </div>
      )}
      {setup.data?.unset.filter((c) => !current || c === current).map((c) => (
        <div key={keyOf(c)} className="alert setup">
          <p>{c.sample_id} on {c.machine} has no allowed range, so it cannot be checked.</p>
          <button type="button" className="secondary" onClick={() => setEditing(c)}>Set range</button>
        </div>
      ))}

      {current && results?.length > 0 && (
        <div className="trends">
          {trends(results).map(({ param, ...trend }) => <Trend key={param} title={param} {...trend} />)}
        </div>
      )}

      {!results && !problem && <p className="empty">Loading controls…</p>}
      {results?.length === 0 && (
        <div className="empty">
          <h2>No control results{date ? ' on this date' : ' yet'}</h2>
          <p>Enter the control ID, such as QC1, as the PATIENT ID on the machine, then run the control.</p>
        </div>
      )}
      {results?.length > 0 && <ResultsTable controls results={results} onOpen={setOpened} />}
      {runs.data?.key === key && runs.data.total > results.length && (
        <p className="more">Showing the latest {results.length} of {runs.data.total}. Choose a date to find older ones.</p>
      )}

      {opened && <ResultDialog result={opened} onClose={() => setOpened(null)} />}
      {editing && (
        <ControlDialog
          control={editing}
          machines={machines}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            setSelected(keyOf(saved));
            setup.refresh();
            runs.refresh();
          }}
        />
      )}
    </>
  );
}
