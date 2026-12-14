import React from "react";

interface SpotterLogoProps {
  size?: number;
  showWordmark?: boolean;
}

export const SpotterLogo: React.FC<SpotterLogoProps> = ({
  size = 36,
  showWordmark = true,
}) => {
  return (
    <div className="flex items-center gap-3">
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border"
        style={{
          backgroundColor: "#091829",
          borderColor: "var(--border-subtle)",
        }}
      >
        <img
          src="/logo.svg"
          alt="Spotter Labs"
          width={size}
          height={size}
          onError={(e) => {
            const img = e.currentTarget;
            if (!img.dataset.fallback) {
              img.dataset.fallback = "1";
              img.src = "/logo.png";
            }
          }}
          className="block h-full w-full object-cover"
        />
      </div>

      {showWordmark && (
        <div className="leading-tight">
          <div className="flex items-center gap-2">
            <span
              className="text-sm font-bold tracking-tight"
              style={{ color: "var(--text-primary)" }}
            >
              Spotter Labs
            </span>
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
              style={{
                backgroundColor: "var(--brand-teal-soft)",
                color: "var(--brand-teal)",
              }}
            >
              Dispatch
            </span>
          </div>
          <p
            className="text-xs"
            style={{ color: "var(--text-secondary)" }}
          >
            Weather-Aware Truck Routing · 3-Corridor Risk &amp; 0–48h Forecast
          </p>
        </div>
      )}
    </div>
  );
};
