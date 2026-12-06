import { useRef } from 'react';
import { midiNoteName, mod12 } from '../lib/music/theory';

const BLACK = new Set([1, 3, 6, 8, 10]);

export function Keyboard(props: {
  low: number;
  high: number;
  highlight?: number[];
  highlightPcs?: number[];
  scalePcs?: number[];
  onNote(midi: number): void;
}) {
  const downRef = useRef<Map<number, number>>(new Map());
  const keys: number[] = [];
  for (let m = props.low; m <= props.high; m++) keys.push(m);
  const whites = keys.filter((m) => !BLACK.has(mod12(m)));
  const W = 40;
  const hl = new Set(props.highlight ?? []);
  const hlPc = new Set(props.highlightPcs ?? []);
  const sc = new Set(props.scalePcs ?? []);

  const press = (m: number, e: React.PointerEvent) => {
    e.preventDefault();
    downRef.current.set(e.pointerId, m);
    (e.currentTarget as HTMLElement).classList.add('down');
    props.onNote(m);
  };
  const release = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).classList.remove('down');
    downRef.current.delete(e.pointerId);
  };

  return (
    <div className="kbd-wrap">
      <div className="kbd" style={{ width: whites.length * W }}>
        {whites.map((m) => (
          <div
            key={m}
            className={'w' + (hl.has(m) || hlPc.has(mod12(m)) ? ' hl' : '') + (sc.has(mod12(m)) ? ' scale' : '')}
            onPointerDown={(e) => press(m, e)}
            onPointerUp={release}
            onPointerLeave={release}
            onPointerCancel={release}
          >
            {mod12(m) === 0 ? midiNoteName(m) : ''}
          </div>
        ))}
        {keys
          .filter((m) => BLACK.has(mod12(m)))
          .map((m) => {
            const whiteIdx = whites.filter((w) => w < m).length;
            return (
              <div
                key={m}
                className={'b' + (hl.has(m) || hlPc.has(mod12(m)) ? ' hl' : '')}
                style={{ left: whiteIdx * W - 13 }}
                onPointerDown={(e) => press(m, e)}
                onPointerUp={release}
                onPointerLeave={release}
                onPointerCancel={release}
              />
            );
          })}
      </div>
    </div>
  );
}
