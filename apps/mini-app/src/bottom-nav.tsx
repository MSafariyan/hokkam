const destinations = [
  {
    id: "profile",
    label: "دربار",
    path: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9c0-5 3-8 8-8s8 3 8 8",
  },
  {
    id: "honors",
    label: "تالار افتخارات",
    path: "M8 3h8v6a4 4 0 0 1-8 0V3Zm0 2H4v3c0 3 2 4 5 4m7-7h4v3c0 3-2 4-5 4m-3 1v5m-5 3h10m-8-3h6",
  },
  { id: "home", label: "خانه", path: "M3 11l9-8 9 8m-16-1v11h5v-7h4v7h5V10" },
  { id: "support", label: "چاپارخانه", path: "M3 5h18v14H3V5Zm1 2 8 6 8-6" },
  {
    id: "settings",
    label: "تنظیمات",
    path: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm-2-5h4l1 3 3 1 3-1 2 4-2 2v2l2 2-2 4-3-1-3 1-1 3h-4l-1-3-3-1-3 1-2-4 2-2v-2L1 10l2-4 3 1 3-1 1-3Z",
  },
] as const;

export function BottomNav({
  onHome,
  onProfile,
  profileActive,
}: {
  onHome: () => void;
  onProfile: () => void;
  profileActive: boolean;
}) {
  return (
    <nav className="bottom-nav" aria-label="ناوبری اصلی" dir="rtl">
      {destinations.map(({ id, label, path }) => (
        <button
          key={id}
          type="button"
          className={
            (id === "home" && !profileActive) ||
            (id === "profile" && profileActive)
              ? "nav-current"
              : ""
          }
          aria-current={
            (id === "home" && !profileActive) ||
            (id === "profile" && profileActive)
              ? "page"
              : undefined
          }
          disabled={id !== "home" && id !== "profile"}
          aria-label={
            id === "home" || id === "profile" ? label : `${label}، به‌زودی`
          }
          title={
            id === "home" || id === "profile" ? label : `${label}، به‌زودی`
          }
          onClick={
            id === "home" ? onHome : id === "profile" ? onProfile : undefined
          }
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d={path} />
          </svg>
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
