import { useEffect, useRef, useState } from 'react';
import { listCalibrations } from '../api.js';
import { ResultStatus } from '../components/Status.jsx';
import Time from '../components/Time.jsx';
import Trend from '../components/Trend.jsx';
import { shortTime } from '../format.js';
import { usePolling } from '../usePolling.js';

const TREND_RUNS = 30;

// The change since the same machine's previous calibration, with the decimals the machine sent.
function change(rows, index, param) {
  const row = rows[index];
  const now = row.slopes.find((s) => s.param === param)?.value;
  const before = rows.slice(index + 1).find((r) => r.machine_id === row.machine_id)
    ?.slopes.find((s) => s.param === param)?.value;
  if (now === undefined || before === undefined) return null;
  const difference = (Number(now) - Number(before)).toFixed(now.split('.')[1]?.length ?? 0);
  if (Number(difference) === 0) return '±0';
  return difference.startsWith('-') ? `−${difference.slice(1)}` : `+${difference}`;
}

function CalibrationDialog({ row, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="result-dialog" aria-label="Calibration" onClose={onClose}>
      <article className="sheet">
        <header className="sheet-head">
          <div><p className="muted">Calibration</p><h1>{row.machine}</h1></div>
          <ResultStatus status={row.status} />
          <button type="button" className="secondary close" aria-label="Close" onClick={() => dialog.current.close()}>✕</button>
        </header>
        {row.notes && <div className="alert"><ul>{row.notes.split('\n').map((note, i) => <li key={i}>{note}</li>)}</ul></div>}
        <dl className="facts">
          <div><dt>Time on machine</dt><dd><Time value={row.measured_at} /></dd></div>
          <div><dt>Received</dt><dd><Time value={row.received_at} /></dd></div>
        </dl>
        <h2>Original text from the machine</h2>
        <pre>{row.raw}</pre>
      </article>
    </dialog>
  );
}

export default function Calibrations({ machines }) {
  const [machine, setMachine] = useState('');
  const [opened, setOpened] = useState(null);
  const { data: rows, error } = usePolling(() => listCalibrations({ machine }), machine);
  const params = [...new Set(rows?.flatMap((r) => r.slopes.map((s) => s.param)))];
  const oneMachine = new Set(rows?.map((r) => r.machine_id)).size === 1;
  const recent = rows?.slice(0, TREND_RUNS).toReversed() ?? [];

  return (
    <>
      <header className="page-head">
        <h1>Calibration</h1>
        <p className="muted">
          Slope of each electrode, saved whenever the machine calibrates. A slope that keeps falling can mean the electrode is wearing out;
          compare it with the limits in the machine&apos;s user manual.
        </p>
      </header>

      {error && <p className="alert" role="alert">{error}</p>}
      {machines?.length > 1 && (
        <div className="toolbar">
          <div className="filters">
            <select aria-label="Machine" value={machine} onChange={(event) => setMachine(event.target.value)}>
              <option value="">All machines</option>
              {machines.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </div>
        </div>
      )}

      {!rows && !error && <p className="empty">Loading calibrations…</p>}
      {rows?.length === 0 && (
        <div className="empty">
          <h2>No calibrations yet</h2>
          <p>Run a calibration and it will appear here, if the machine sends it. Beckman machines are not expected to.</p>
        </div>
      )}
      {oneMachine && rows.length > 1 && (
        <div className="trends">
          {params.map((param) => {
            const points = recent.flatMap((row) => {
              const slope = row.slopes.find((s) => s.param === param);
              return slope ? [{ ...slope, time: row.received_at }] : [];
            });
            return points.length > 0 && <Trend key={param} title={param} unit={points.at(-1).unit} points={points} />;
          })}
        </div>
      )}
      {rows?.length > 0 && (
        <div className="table-wrap">
          <table className="results">
            <thead>
              <tr>
                <th>Received</th>
                <th>Machine</th>
                {params.map((param) => <th key={param} className="num" scope="col">{param}</th>)}
                <th className="when">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.id} onClick={() => setOpened(row)}>
                  <td><button type="button" className="link" onClick={() => setOpened(row)}>{shortTime(row.received_at)}</button></td>
                  <td>{row.machine}</td>
                  {params.map((param) => {
                    const slope = row.slopes.find((s) => s.param === param);
                    return (
                      <td key={param} className="num">
                        {slope ? <span className="value">{slope.value}</span> : <span className="muted">Not read</span>}
                        <span className="change">{change(rows, i, param)}</span>
                      </td>
                    );
                  })}
                  <td className="when">{row.status === 'ok' ? 'Complete' : <ResultStatus status={row.status} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows?.length > 0 && <p className="more">The small number is the change since the previous calibration.</p>}
      {opened && <CalibrationDialog row={opened} onClose={() => setOpened(null)} />}
    </>
  );
}
