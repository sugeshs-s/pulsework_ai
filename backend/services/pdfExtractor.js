import { PDFParse } from "pdf-parse";

function createHttpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export function isPdfBuffer(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-";
}

/**
 * Extracts plain text from an uploaded PDF buffer after validating its magic header.
 */
export async function extractPDFText(pdfBuffer) {
  if (!isPdfBuffer(pdfBuffer)) {
    throw createHttpError("Upload a valid PDF file.", 400);
  }

  const parser = new PDFParse({ data: pdfBuffer });
  try {
    const result = await parser.getText();
    const text = (result?.text ?? "").trim();
    if (!text) {
      throw createHttpError("No readable text was found in the uploaded PDF.", 400);
    }
    return text;
  } catch (error) {
    if (error?.status) throw error;
    throw createHttpError("The uploaded PDF could not be read. Upload a valid text-based PDF.", 400);
  } finally {
    await parser.destroy();
  }
}

export default extractPDFText;
