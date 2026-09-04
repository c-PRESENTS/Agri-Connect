import plantLogo from "@assets/agriconnect-logo.png";

interface AgriConnectLogoProps {
  className?: string;
  imageClassName?: string;
}

export function AgriConnectLogo({
  className = "",
  imageClassName = "",
}: AgriConnectLogoProps) {
  return (
    <span className={`inline-flex items-center justify-center overflow-hidden ${className}`}>
      <img
        src={plantLogo}
        alt="AgriConnect"
        className={`h-full w-full object-contain mix-blend-multiply ${imageClassName}`}
      />
    </span>
  );
}