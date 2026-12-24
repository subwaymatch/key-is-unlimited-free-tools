import { ConversionPage } from "@/components/ConversionPage";
import { ConvertImageApp } from "@/components/tools/ConvertImageApp";
import { conversionMetadata, requireConversion, variantOf } from "@/lib/conversions";

const conversion = requireConversion("webp-to-jpg");

export const metadata = conversionMetadata(conversion.slug);

export default function Page() {
  return (
    <ConversionPage conversion={conversion}>
      <ConvertImageApp page={variantOf(conversion)} />
    </ConversionPage>
  );
}
