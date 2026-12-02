import { categoryIcons, storeColors } from "@/data/products";

/** Stock-photo placeholders (unsplash) don't match the product, so show a branded tile instead. */
function isRealPhoto(url: string) {
  return Boolean(url) && !url.includes("images.unsplash.com");
}

export function ProductImage({
  img,
  category,
  storeSlug,
  className,
}: {
  img: string;
  category: string;
  storeSlug: string;
  className: string;
}) {
  if (isRealPhoto(img)) {
    return <div className={className} style={{ backgroundImage: `url(${img})` }} />;
  }
  const color = storeColors[storeSlug] ?? "#3d5242";
  return (
    <div
      className={`${className} product-tile`}
      style={{ ["--tile" as string]: color }}
      role="img"
      aria-label={category}
    >
      <span className="product-tile-icon">{categoryIcons[category] ?? "📦"}</span>
      <span className="product-tile-cat">{category}</span>
    </div>
  );
}
