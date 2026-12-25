/** Banner track cards. The banners are the owner's MIHx01 artwork. */
import { lessonsOfTrack } from "../lib/content";
import { trackMeta } from "../lib/tracks";
import { TRACK_ART, artAlt } from "../lib/trackArt";
import { trackCompletion, type ProgressState } from "../lib/progress";
import { Bar } from "./bits";

function hoursOf(trackId: string): string {
  const min = lessonsOfTrack(trackId).reduce((s, l) => s + l.minutes, 0);
  const h = Math.round(min / 6) / 10;
  return `${h} ${h === 1 ? "hour" : "hours"}`;
}

/** A banner card for one track, used on the home page. */
export function TrackBannerCard({ trackId, state, headingLevel = 3 }: { trackId: string; state: ProgressState; headingLevel?: 2 | 3 }) {
  const t = trackMeta(trackId);
  const art = TRACK_ART[trackId];
  const c = trackCompletion(state, trackId);
  const n = lessonsOfTrack(trackId).length;
  const H = headingLevel === 2 ? "h2" : "h3";
  return (
    <a href={`#/track/${trackId}`} className="tbc" style={{ ["--glow" as string]: art?.glow ?? "var(--accent)" }}>
      <span className="tbc-art">
        {art ? <img src={art.src} alt={artAlt(trackId, t.title)} width={1280} height={720} loading="lazy" decoding="async" draggable={false} /> : null}
      </span>
      <span className="tbc-body">
        <H className="tbc-title">{t.title}</H>
        <span className="tbc-desc">{t.description}</span>
        <span className="tbc-foot">
          <span className="tbc-facts tnum">{n} lessons, {hoursOf(trackId)}</span>
          <span className="tbc-progress">
            <Bar percent={c.percent} color="var(--glow)" label={`${t.title}: ${c.percent}% complete`} />
            <span className="tnum">{c.done}/{c.total}</span>
          </span>
        </span>
      </span>
    </a>
  );
}
