const PATHS = {
  results: 'M9 3h6v4l4.5 10.5A2.5 2.5 0 0 1 17.2 21H6.8a2.5 2.5 0 0 1-2.3-3.5L9 7V3M8 3h8M7 14h10',
  controls: 'M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6zM8.8 11.8l2.2 2.2 4.2-4.4',
  calibration: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  machines: 'M4 4h16v11H4zM8 20h8M12 15v5M7 10h2.5l1.5-3 2 5 1.5-2H17',
};

export default function Icon({ name }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
