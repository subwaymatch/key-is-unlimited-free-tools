import { ConversionPage } from "@/components/ConversionPage";
import { ImagesToPdfApp } from "@/components/tools/ImagesToPdfApp";
import { conversionMetadata, requireConversion, variantOf } from "@/lib/conversions";

const conversion = requireConversion("jpg-to-pdf");

export const metadata = conversionMetadata(conversion.slug);

export default function Page() {
  return (
    <ConversionPage conversion={conversion}>
      <ImagesToPdfApp page={variantOf(conversion)} />
    </ConversionPage>
  );
}
