import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

type Props = {
  variant?: "dark" | "light";
  className?: string;
  href?: string;
};

export function BrandLogo({ variant = "dark", className, href = "/" }: Props) {
  const markSrc = variant === "light" ? "/logo-mark-light.png" : "/logo-mark.png";
  const wordSrc = variant === "light" ? "/logo-wordmark-ru-white.png" : "/logo-wordmark.png";

  return (
    <Link
      href={href}
      className={cn("inline-flex items-center gap-2", className)}
      aria-label="РУСИНВЕСТ — на главную"
    >
      <Image
        src={markSrc}
        alt=""
        width={34}
        height={50}
        className="h-8 w-auto shrink-0"
        priority
      />
      <Image
        src={wordSrc}
        alt="РУСИНВЕСТ"
        width={148}
        height={20}
        className="h-[1.05rem] w-auto md:h-[1.15rem]"
        priority
      />
    </Link>
  );
}
