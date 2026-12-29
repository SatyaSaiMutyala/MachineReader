const PATHS = {
  results: 'M9 3h6v4l4.5 10.5A2.5 2.5 0 0 1 17.2 21H6.8a2.5 2.5 0 0 1-2.3-3.5L9 7V3M8 3h8M7 14h10',
  machines: 'M4 4h16v11H4zM8 20h8M12 15v5M7 10h2.5l1.5-3 2 5 1.5-2H17',
};

export default function Icon({ name }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
