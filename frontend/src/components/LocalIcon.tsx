type LocalIconName =
  | "brain"
  | "check"
  | "copy"
  | "database"
  | "external-link"
  | "pin"
  | "plus"
  | "refresh-cw"
  | "search"
  | "trash"
  | "x";

interface LocalIconProps {
  icon: LocalIconName;
  className: string;
}

export default function LocalIcon({ icon, className }: LocalIconProps) {
  const maskImage = `url("/icons/${icon}.svg")`;

  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 bg-current ${className}`}
      style={{
        maskImage,
        WebkitMaskImage: maskImage,
        maskRepeat: "no-repeat",
        WebkitMaskRepeat: "no-repeat",
        maskPosition: "center",
        WebkitMaskPosition: "center",
        maskSize: "contain",
        WebkitMaskSize: "contain",
      }}
    />
  );
}
