import { AudioExtractorApp } from "@/components/AudioExtractorApp";
import { ConversionPage } from "@/components/ConversionPage";
import { conversionMetadata, requireConversion, variantOf } from "@/lib/conversions";

const conversion = requireConversion("mp4-to-mp3");

export const metadata = conversionMetadata(conversion.slug);

export default function Page() {
  return (
    <ConversionPage conversion={conversion}>
      <AudioExtractorApp page={variantOf(conversion)} />
    </ConversionPage>
  );
}
