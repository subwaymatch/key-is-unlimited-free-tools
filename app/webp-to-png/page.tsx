import { ConversionPage } from "@/components/ConversionPage";
import { ConvertImageApp } from "@/components/tools/ConvertImageApp";
import { conversionMetadata, requireConversion, variantOf } from "@/lib/conversions";

const conversion = requireConversion("webp-to-png");

export const metadata = conversionMetadata(conversion.slug);

export default function Page() {
  return (
    <ConversionPage conversion={conversion}>
      <ConvertImageApp page={variantOf(conversion)} to="image/png" />
    </ConversionPage>
  );
}
