import { ConversionPage } from "@/components/ConversionPage";
import { PdfToImagesApp } from "@/components/tools/PdfToImagesApp";
import { conversionMetadata, requireConversion, variantOf } from "@/lib/conversions";

const conversion = requireConversion("pdf-to-jpg");

export const metadata = conversionMetadata(conversion.slug);

export default function Page() {
  return (
    <ConversionPage conversion={conversion}>
      <PdfToImagesApp page={variantOf(conversion)} />
    </ConversionPage>
  );
}
