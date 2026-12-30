import { useEffect, useRef, useState } from 'react';
import { createControl, updateControl } from '../api.js';

// `control` may be partly filled in: a control that was run before its range was set has no id yet.
export default function ControlDialog({ control, machines, onClose, onSaved }) {
  const dialog = useRef(null);
  const [form, setForm] = useState({
    machine_id: String(control.machine_id ?? machines[0]?.id ?? ''),
    sample_id: control.sample_id ?? '',
    name: control.name ?? '',
    lot: control.lot ?? '',
  });
  const [ranges, setRanges] = useState(control.ranges ?? {});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [newTest, setNewTest] = useState('');
  const machine = machines.find((m) => String(m.id) === form.machine_id);
  const fixed = machine?.panel ? machine.tests : []; // other machines have too many tests to list
  const tests = [...new Set([...fixed, ...Object.keys(ranges)])];

  function addTest() {
    const name = newTest.trim();
    if (name && !tests.some((test) => test.toLowerCase() === name.toLowerCase())) {
      setRanges({ ...ranges, [name]: ['', ''] });
    }
    setNewTest('');
  }

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const body = { ...form, ranges };
    try {
      await (control.id ? updateControl(control.id, body) : createControl(body));
      onSaved({ machine_id: Number(form.machine_id), sample_id: form.sample_id.trim() });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const change = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const limit = (test, i, label) => (
    <td>
      <input
        inputMode="decimal"
        aria-label={`${test} ${label}`}
        value={ranges[test]?.[i] ?? ''}
        onChange={(event) => {
          const next = [...(ranges[test] ?? ['', ''])];
          next[i] = event.target.value;
          setRanges({ ...ranges, [test]: next });
        }}
      />
    </td>
  );

  return (
    <dialog ref={dialog} className="dialog-scroll" onClose={onClose} aria-labelledby="control-title">
      <form onSubmit={handleSubmit}>
        <h2 id="control-title">{control.id ? 'Edit control' : 'Set up control'}</h2>
        <div className="pair">
          <label>
            Machine
            <select value={form.machine_id} onChange={change('machine_id')} required>
              {machines.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label>
            Control ID
            <input value={form.sample_id} maxLength={50} required placeholder="QC1" onChange={change('sample_id')} />
          </label>
        </div>
        <p className="hint">Enter this ID on the machine as the patient or sample ID. Never use an ID a patient could have.</p>
        <div className="pair">
          <label>Level<input value={form.name} maxLength={100} placeholder="Normal" onChange={change('name')} /></label>
          <label>Lot number<input value={form.lot} maxLength={50} onChange={change('lot')} /></label>
        </div>
        {tests.length > 0 && <table className="ranges">
          <thead><tr><th>Test</th><th>Low</th><th>High</th></tr></thead>
          <tbody>
            {tests.map((test) => (
              <tr key={test}><th scope="row">{test}</th>{limit(test, 0, 'low')}{limit(test, 1, 'high')}</tr>
            ))}
          </tbody>
        </table>}
        {machine && !machine.panel && (
          <div className="add-test">
            <input
              aria-label="Test code"
              placeholder="Test code, such as TSH3"
              list="test-codes"
              maxLength={20}
              value={newTest}
              onChange={(event) => setNewTest(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addTest(); } }}
            />
            <datalist id="test-codes">{machine.tests.map((test) => <option key={test} value={test} />)}</datalist>
            <button type="button" className="secondary" onClick={addTest}>Add test</button>
          </div>
        )}
        <p className="hint">
          Copy the ranges from the sheet that came with this lot, in the units the machine shows. Leave a test empty if you do not use it.
          {control.id && ' Controls already checked keep their old range.'}
        </p>
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={() => dialog.current.close()}>Cancel</button>
          <button disabled={busy}>Save</button>
        </div>
      </form>
    </dialog>
  );
}
