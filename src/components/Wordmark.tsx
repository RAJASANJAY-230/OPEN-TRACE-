import { Link } from 'react-router-dom';

/** OPEN TRACE wordmark: a traced path between three value nodes. */
export function Wordmark() {
  return (
    <Link to="/" className="wordmark" aria-label="OPEN TRACE home">
      <svg className="wordmark-glyph" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="7" fill="#0d1520" />
        <circle cx="16" cy="9" r="3.1" fill="#fbfbf9" />
        <circle cx="9" cy="22" r="2.7" fill="#8fb8cd" />
        <circle cx="23" cy="22" r="2.7" fill="#c9a35f" />
        <path d="M16 9 L9 22 M16 9 L23 22" stroke="#7c8fa3" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M9 22 L23 22" stroke="#3d5064" strokeWidth="1.1" strokeDasharray="2 2" strokeLinecap="round" />
      </svg>
      <span className="wordmark-text">
        <span className="wordmark-title">OPEN TRACE</span>
        <span className="wordmark-tagline">funding archaeology for open source</span>
      </span>
    </Link>
  );
}
