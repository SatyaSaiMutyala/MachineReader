import { useEffect, useRef } from 'react';
import { getLive, getMachine } from '../api.js';
import { ConnectionStatus } from '../components/Status.jsx';
import { usePolling } from '../usePolling.js';

const load = async (id) => {
  const [machine, live] = await Promise.all([getMachine(id), getLive(id)]);
  return { machine, ...live };
};

export default function MachineLive({ id }) {
  const { data, error } = usePolling(() => load(id), id, 1000);
  const screen = useRef(null);
  const follow = useRef(true); // stop following new text while the user reads earlier lines
  const text = data?.lines.map((line) => line.text).join('\n') ?? '';

  useEffect(() => {
    if (screen.current && follow.current) screen.current.scrollTop = screen.current.scrollHeight;
  }, [text]);

  const handleScroll = ({ currentTarget: el }) => {
    follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  };

  return (
    <>
      <a className="back" href="#/machines">← All machines</a>
      {error && <p className="alert" role="alert">{error}</p>}
      {data && (
        <>
          <header className="page-head with-action">
            <div>
              <h1>{data.machine.name}</h1>
              <p className="muted">Exactly what the machine is sending. Use this to check a new connection.</p>
            </div>
            <ConnectionStatus connection={data.connection} />
          </header>
          {data.connection.error && <p className="alert">{data.connection.error}</p>}
          <pre className="live" ref={screen} onScroll={handleScroll} tabIndex={0} aria-label="Live data">
            {text || 'Nothing received yet. Run a sample on the machine.'}
          </pre>
        </>
      )}
    </>
  );
}
