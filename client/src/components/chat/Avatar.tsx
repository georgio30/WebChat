// Muted tints so avatars tell people apart without competing with the accent.
// Each text color is at least 4.5:1 on its background.
const COLORS = [
  "bg-[#e8eefb] text-[#1e40af]",
  "bg-[#f4ece2] text-[#8a4b12]",
  "bg-[#e5f2ea] text-[#17643a]",
  "bg-[#f6e8ea] text-[#9b2335]",
  "bg-[#eeeaf6] text-[#5b3a9e]",
  "bg-[#ebebe7] text-[#3f3f3b]",
];

const SIZES = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
};

interface AvatarProps {
  name: string;
  // Picks a stable color per user or conversation
  seed: number;
  size?: keyof typeof SIZES;
  // Shows a green dot when true. Offline has no dot, so the state isn't told by color alone.
  online?: boolean;
  // Background behind the avatar, so the presence dot gets a clean edge
  on?: "canvas" | "surface" | "active";
}

const DOT_RING = {
  canvas: "border-canvas",
  surface: "border-surface",
  active: "border-surface-active",
};

export default function Avatar({ name, seed, size = "md", online, on = "canvas" }: AvatarProps) {
  return (
    <div className="relative shrink-0" aria-hidden="true">
      <div
        className={`flex items-center justify-center rounded-full font-semibold ${SIZES[size]} ${
          COLORS[seed % COLORS.length]
        }`}
      >
        {name.charAt(0).toUpperCase()}
      </div>
      {online && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 bg-online ${DOT_RING[on]}`}
        />
      )}
    </div>
  );
}
