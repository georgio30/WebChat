import { Link } from "react-router-dom";

interface LogoProps {
  to?: string;
}

// The WebChat mark and name, used at the top of every page
export default function Logo({ to = "/" }: LogoProps) {
  return (
    <Link to={to} className="inline-flex items-center gap-2.5 rounded-md">
      <span
        aria-hidden="true"
        className="flex h-7 w-7 items-center justify-center rounded-md bg-ink text-sm font-semibold text-white"
      >
        W
      </span>
      <span className="text-[15px] font-semibold tracking-tight text-ink">WebChat</span>
    </Link>
  );
}
