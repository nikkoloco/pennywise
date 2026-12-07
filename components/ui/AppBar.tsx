import Image from "next/image";
import { type ThemeId, iconPath } from "@/lib/theme";

/**
 * The app's logo and name, above every tabbed screen. It owns the top safe
 * area, so the page headers beneath it do not pad for the notch themselves.
 */
export function AppBar({ theme }: { theme: ThemeId }) {
  return (
    <div className="safe-top flex items-center gap-2 px-6 pt-4">
      <Image
        src={iconPath(theme, "svg")}
        alt=""
        width={28}
        height={28}
        priority
        className="rounded-lg"
      />
      <span className="text-sm font-bold tracking-[0.15em] text-paper uppercase">
        Pennywise
      </span>
    </div>
  );
}
