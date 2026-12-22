import { useState } from 'react';
import { Details, Facts } from './Details';
import { clock } from './format';
import { rewind, type Report } from './report';

export function ReportView({ report, onClose }: { report: Report; onClose: () => void }) {
  const last = Math.max(0, report.connection.history.length - 1);
  const [index, setIndex] = useState(last);
  const sample = report.connection.history[index];
  return (
    <>
      <section className="panel">
        <div className="title">
          <h2>Saved report</h2>
          <button type="button" className="button" onClick={onClose}>
            Close report
          </button>
        </div>
        <p className="muted">
          Saved {new Date(report.createdAt).toLocaleString()}. This is not a live call.
          {!report.includesAddresses && ' IP addresses were hidden by the person who saved it.'}
        </p>
        {sample && last > 0 && (
          <label className="slider">
            <span>
              Showing values at <b>{clock(sample.at)}</b>. Move to see earlier moments.
            </span>
            <input type="range" min={0} max={last} value={index} aria-valuetext={clock(sample.at)} onChange={(e) => setIndex(Number(e.target.value))} />
          </label>
        )}
        {!sample && <p>This report has no audio, video or network values. It was saved before any arrived.</p>}
      </section>
      <Details connection={rewind(report.connection, index)} fullHistory={report.connection.history} />
      <section className="panel">
        <h3>Browser used for the call</h3>
        <Facts facts={report.browser} />
      </section>
    </>
  );
}
