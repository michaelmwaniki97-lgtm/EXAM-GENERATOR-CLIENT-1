import type { PrintableVisualImage } from "@/lib/exam-document/visual-assets";

/** Only server-hydrated PNG bytes may enter the image element; URLs and SVG are rejected. */
export function SourceVisualImage({image,alt}:{image:PrintableVisualImage;alt:string}) {
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image.dataUri) || image.dataUri.length > 3_000_000 || !Number.isFinite(image.width) || !Number.isFinite(image.height) || image.width < 1 || image.height < 1) return null;
  return <img src={image.dataUri} alt={alt} className="max-h-80 max-w-full object-contain"/>;
}
