import { Icon } from "./Icon";
import type { Tab } from "../lib/navStack";
import type { Screen } from "../types";

const TABS: [Tab, string][] = [
  ["home", "Home"],
  ["tokens", "Tokens"],
  ["activity", "Activity"],
  ["settings", "Settings"],
];

/** The place a screen belongs to, lit while it is open. */
function placeOf(screen: Screen): Screen {
  if (screen === "receive") return "home";
  return screen === "tokenDetail" ? "tokens" : screen;
}

/** The bottom bar. Scan, in the middle, is left out where there is no scanner. */
export default function TabBar({
  current,
  canScan,
  onTab,
  onScan,
}: {
  current: Screen;
  canScan: boolean;
  onTab: (tab: Tab) => void;
  onScan: () => void;
}) {
  const places = TABS.map(([tab, label]) => (
    <button
      key={tab}
      type="button"
      className="tab"
      data-tab={tab}
      aria-current={placeOf(current) === tab ? "page" : undefined}
      onClick={() => onTab(tab)}
    >
      <Icon name={tab} />
      {label}
    </button>
  ));
  return (
    <nav className="tabbar" aria-label="Main">
      {places.slice(0, 2)}
      {canScan && (
        <button type="button" className="tab-scan" data-tab="scan" aria-label="Scan" onClick={onScan}>
          <Icon name="scan" />
        </button>
      )}
      {places.slice(2)}
    </nav>
  );
}
