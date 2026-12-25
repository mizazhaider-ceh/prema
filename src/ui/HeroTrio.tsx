/** Home hero picture: the owner's MIHx01 trio artwork (static analysis in purple, dynamic analysis in cyan,
    malware analysis in red). The picture only; the track links live lower on the page. */
import trio from "../assets/img/hero-trio.webp";

export function HeroTrio() {
  return (
    <div className="trio">
      <img
        className="trio-art"
        src={trio}
        width={1400}
        height={788}
        alt="Three masked analysts with the MIHx01 eagle. On the left, in purple, one holds a glowing code file. In the middle, in cyan, one holds a cube with a gear and a pulse line. On the right, in red, one holds a biohazard sign."
        decoding="async"
        draggable={false}
      />
    </div>
  );
}
