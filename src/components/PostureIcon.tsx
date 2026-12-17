export type DeskPosture = "sitting" | "standing";

/** Small line-art figures for the Current Height card. */
export default function PostureIcon({
  posture,
  size = 16,
}: {
  posture: DeskPosture;
  size?: number;
}) {
  if (posture === "standing") {
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="12" cy="4.2" r="2.1" />
        <path d="M12 6.6v6.7" />
        <path d="M8.1 9.3 12 10.7l3.9-1.4" />
        <path d="M9.5 21v-7.7h5V21" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="10" cy="4.4" r="2.1" />
      <path d="M10 6.8v8.3h7.4V21" />
      <path d="M10 9.3 14.2 11" />
      <path d="M5.8 8.4v6.7" />
      <path d="M5.8 15.1h11.6" />
      <path d="M5.8 15.1V21" />
    </svg>
  );
}
