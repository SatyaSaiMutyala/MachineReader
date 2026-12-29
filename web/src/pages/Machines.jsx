import { useState } from 'react';
import { deleteMachine } from '../api.js';
import Icon from '../components/Icon.jsx';
import MachineDialog from '../components/MachineDialog.jsx';
import { ConnectionStatus } from '../components/Status.jsx';

export default function Machines({ machines, error: loadError, refresh }) {
  const [editing, setEditing] = useState(null); // null, 'new' or a machine
  const [error, setError] = useState('');

  async function handleDelete(machine) {
    if (!window.confirm(`Delete "${machine.name}"?`)) return;
    setError('');
    try {
      await deleteMachine(machine.id);
      refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <header className="page-head with-action">
        <div>
          <h1>Machines</h1>
          <p className="muted">Analyzers connected to this computer.</p>
        </div>
        <button type="button" onClick={() => setEditing('new')}>Add machine</button>
      </header>

      {(error || loadError) && <p className="alert" role="alert">{error || loadError}</p>}
      {!machines && !loadError && <p className="empty">Loading machines…</p>}
      {machines?.length === 0 && (
        <div className="empty">
          <h2>No machines yet</h2>
          <p>Plug in an analyzer and add it to start receiving results.</p>
        </div>
      )}
      {machines?.length > 0 && (
        <ul className="machines">
          {machines.map((machine) => (
            <li key={machine.id}>
              <div className="machine-name">
                <span className="machine-icon"><Icon name="machines" /></span>
                <div>
                  <h2>{machine.name}</h2>
                  <p className="muted">
                    {[machine.model, machine.location].filter(Boolean).join(', ') || 'No model or location'}
                  </p>
                </div>
              </div>
              <div className="machine-status">
                <ConnectionStatus connection={machine.connection} />
                <p className="muted">
                  {machine.connection.error || machine.com_port || 'Edit to choose a port'}
                </p>
              </div>
              <div className="machine-actions">
                {machine.driver && <a className="button secondary" href={`#/machines/${machine.id}`}>Live data</a>}
                <button type="button" className="secondary" onClick={() => setEditing(machine)}>Edit</button>
                <button type="button" className="secondary danger" onClick={() => handleDelete(machine)}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <MachineDialog
          machine={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); refresh(); }}
        />
      )}
    </>
  );
}
