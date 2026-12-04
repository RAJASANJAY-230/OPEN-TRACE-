import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';

export function NotFound({
  title,
  body,
  actionHref,
  actionLabel,
}: {
  title: string;
  body: string;
  actionHref: string;
  actionLabel: string;
}) {
  return (
    <div className="container page page-narrow">
      <div className="card">
        <div className="empty-state" style={{ padding: '56px 24px' }}>
          <Compass size={24} color="var(--ink-300)" aria-hidden="true" />
          <div className="empty-state-title">{title}</div>
          <p className="empty-state-body">{body}</p>
          <Link to={actionHref} className="btn btn--primary">
            {actionLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
