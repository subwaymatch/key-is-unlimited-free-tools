import { ConversionPage } from "@/components/ConversionPage";
import { ConvertAudioApp } from "@/components/tools/ConvertAudioApp";
import { conversionMetadata, requireConversion, variantOf } from "@/lib/conversions";

const conversion = requireConversion("m4a-to-mp3");

export const metadata = conversionMetadata(conversion.slug);

export default function Page() {
  return (
    <ConversionPage conversion={conversion}>
      <ConvertAudioApp page={variantOf(conversion)} />
    </ConversionPage>
  );
}
