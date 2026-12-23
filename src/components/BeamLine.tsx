import { useState } from "react";
import type { LineState } from "../lib/lineState";

/** The line of light. Its words stand beside it, see lineWords. */
export default function BeamLine({ state, pulse = 0 }: {
  state: LineState;
  /** Counts the payments that landed. The line pulses once when it changes, not for those before it was drawn. */
  pulse?: number;
}) {
  const [played, setPlayed] = useState(pulse);
  return (
    <div
      key={pulse} // a new element each time, so that its animation starts again
      className={`beam ${state.kind}${pulse === played ? "" : " pulse"}`}
      onAnimationEnd={() => setPlayed(pulse)}
      aria-hidden="true"
    />
  );
}
