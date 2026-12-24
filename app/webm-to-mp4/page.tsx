import { ConversionPage } from "@/components/ConversionPage";
import { ConvertVideoApp } from "@/components/tools/ConvertVideoApp";
import { conversionMetadata, requireConversion, variantOf } from "@/lib/conversions";

const conversion = requireConversion("webm-to-mp4");

export const metadata = conversionMetadata(conversion.slug);

export default function Page() {
  return (
    <ConversionPage conversion={conversion}>
      <ConvertVideoApp page={variantOf(conversion)} />
    </ConversionPage>
  );
}
