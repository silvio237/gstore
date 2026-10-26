export default function Logo({ onDark = false, height = 38, className = "" }) {
  return (
    <span className={`inline-flex items-center ${className}`} style={{ gap: Math.round(height * 0.3) }}>
      <img src="/aurora-icon.png" alt="" style={{ height, width: height, borderRadius: height * 0.235, boxShadow: onDark ? "0 0 0 1px rgba(255,255,255,0.4)" : "none" }} />
      <img
        src={onDark ? "/aurora-wordmark-light.png" : "/aurora-wordmark-dark.png"}
        alt="Aurora"
        style={{ height: Math.round(height * 0.52), width: "auto" }}
      />
    </span>
  );
}