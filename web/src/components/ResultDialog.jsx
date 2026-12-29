import { useEffect, useRef } from 'react';
import ResultSheet from './ResultSheet.jsx';

export default function ResultDialog({ result, onClose }) {
  const dialog = useRef(null);
  const close = () => dialog.current.close();

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="result-dialog"
      aria-label={`${result.is_control ? 'Control result' : 'Result'} for ${result.sample_id || 'no ID'}`}
      onClose={onClose}
      onClick={(event) => { if (event.target === dialog.current) close(); }}
    >
      <ResultSheet result={result} onClose={close} />
    </dialog>
  );
}
