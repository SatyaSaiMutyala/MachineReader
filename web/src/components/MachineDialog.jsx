import { useEffect, useRef, useState } from 'react';
import { createMachine, getOptions, updateMachine } from '../api.js';

const FIELDS = ['name', 'model', 'location', 'driver', 'com_port'];

export default function MachineDialog({ machine, onClose, onSaved }) {
  const dialog = useRef(null);
  const [form, setForm] = useState(
    () => Object.fromEntries(FIELDS.map((key) => [key, machine?.[key] ?? ''])),
  );
  const [options, setOptions] = useState({ drivers: [], ports: [] });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    getOptions().then(setOptions).catch((err) => setError(err.message));
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await (machine ? updateMachine(machine.id, form) : createMachine(form));
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const change = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const field = (key, label, props) => (
    <label>
      {label}
      <input value={form[key]} maxLength={100} onChange={change(key)} {...props} />
    </label>
  );

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="dialog-title">
      <form onSubmit={handleSubmit}>
        <h2 id="dialog-title">{machine ? 'Edit machine' : 'Add machine'}</h2>
        {field('name', 'Name', { required: true, autoFocus: true })}
        <div className="pair">
          {field('model', 'Model')}
          {field('location', 'Location')}
        </div>
        <div className="pair">
          <label>
            Machine type
            <select value={form.driver} onChange={change('driver')}>
              <option value="">Not connected</option>
              {options.drivers.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          {field('com_port', 'Port', { list: 'ports', placeholder: 'COM3 or /dev/cu.…' })}
          <datalist id="ports">
            {options.ports.map(({ path, label }) => <option key={path} value={path}>{label}</option>)}
          </datalist>
        </div>
        <p className="hint">
          {options.ports.length
            ? `Found on this computer: ${options.ports.map((port) => port.path).join(', ')}`
            : 'No ports found on this computer. Check the cable and driver.'}
        </p>
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={() => dialog.current.close()}>Cancel</button>
          <button disabled={busy}>{machine ? 'Save changes' : 'Add machine'}</button>
        </div>
      </form>
    </dialog>
  );
}
