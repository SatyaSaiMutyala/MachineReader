import { useSyncExternalStore } from 'react';
import { listMachines } from './api.js';
import Icon from './components/Icon.jsx';
import { ConnectionStatus } from './components/Status.jsx';
import Calibrations from './pages/Calibrations.jsx';
import Controls from './pages/Controls.jsx';
import MachineLive from './pages/MachineLive.jsx';
import Machines from './pages/Machines.jsx';
import ResultDetail from './pages/ResultDetail.jsx';
import Results from './pages/Results.jsx';
import { usePolling } from './usePolling.js';

function subscribe(onChange) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export default function App() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const { data: machines, error, refresh } = usePolling(listMachines);
  const [, section, id] = hash.split('/');
  const onMachines = section === 'machines';

  let page;
  if (onMachines && id) page = <MachineLive key={id} id={id} />;
  else if (onMachines) page = <Machines machines={machines} error={error} refresh={refresh} />;
  else if (section === 'controls') page = <Controls machines={machines} />;
  else if (section === 'calibration') page = <Calibrations machines={machines} />;
  else if (id) page = <ResultDetail key={id} id={id} />;
  else page = <Results machines={machines} />;

  const link = (href, icon, label, active) => (
    <a href={href} aria-current={active ? 'page' : undefined}><Icon name={icon} /> {label}</a>
  );

  return (
    <div className="shell">
      <aside className="no-print">
        <a className="brand" href="#/results"><img src="/icon.svg" alt="" /> Machine Reader</a>
        <nav>
          {link('#/results', 'results', 'Results', !['machines', 'controls', 'calibration'].includes(section))}
          {link('#/controls', 'controls', 'Controls', section === 'controls')}
          {link('#/calibration', 'calibration', 'Calibration', section === 'calibration')}
          {link('#/machines', 'machines', 'Machines', onMachines)}
        </nav>
        {machines?.length > 0 && (
          <ul className="side-machines" aria-label="Machine status">
            {machines.map((machine) => (
              <li key={machine.id}>
                <span>{machine.name}</span>
                <ConnectionStatus connection={machine.connection} />
              </li>
            ))}
          </ul>
        )}
      </aside>
      <main>{page}</main>
    </div>
  );
}
