import { useEffect, type ReactNode } from 'react';
import { IconClose } from './Icons';

export function Sheet(props: { title: ReactNode; onClose(): void; children: ReactNode; full?: boolean; actions?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [props]);
  return (
    <div className="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className={'sheet' + (props.full ? ' full' : '')} role="dialog">
        <div className="sheet-head">
          <h3>{props.title}</h3>
          {props.actions}
          <button className="btn icon sm" onClick={props.onClose} aria-label="閉じる">
            <IconClose />
          </button>
        </div>
        <div className="sheet-body">{props.children}</div>
      </div>
    </div>
  );
}
