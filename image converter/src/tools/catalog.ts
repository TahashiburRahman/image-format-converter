export type ToolContext = { files: File[]; text: string; signal: AbortSignal };
export type ToolOutput = { name: string; blob: Blob; text?: string };
type Group = 'PDF' | 'Office & text' | 'Tables & data' | 'Images & codes';
type Handler = 'pdf' | 'office' | 'images' | 'extract';
export type Tool = {
  id: string; title: string; group: Group; handler: Handler; description: string;
  accept?: string; max?: number; more?: string; action?: string;
};
const raster = '.jpg,.jpeg,.png,.webp,.avif,.bmp,.gif,.heic,.heif,.tiff,.tif,.ico';
export const groups: Group[] = ['PDF', 'Office & text', 'Tables & data', 'Images & codes'];
export const tools: Tool[] = [
  {id:'image-to-pdf',title:'Image to PDF',group:'PDF',handler:'pdf',description:'Put images into one PDF in the order you choose.',accept:raster,max:12,more:'One image per page.'},
  {id:'merge-pdf',title:'Merge PDF',group:'PDF',handler:'pdf',description:'Join PDFs without sending them anywhere.',accept:'.pdf',max:8,more:'Page content only. Interactive form fields, links and annotations are not kept.'},
  {id:'pdf-to-jpg',title:'PDF to JPG',group:'PDF',handler:'pdf',description:'Download each page as a separate JPG.',accept:'.pdf',more:'Up to 24 pages.'},
  {id:'pdf-to-text',title:'PDF to Text',group:'PDF',handler:'pdf',description:'Copy or download the text stored in a PDF.',accept:'.pdf',more:'Image-only pages are identified, not transcribed here. Use PDF to JPG and Image to Text for scans.'},
  {id:'text-to-pdf',title:'Text to PDF',group:'PDF',handler:'pdf',description:'Turn pasted text into a paginated PDF.',more:'Bangla and other complex scripts may be rendered as an image rather than selectable text.'},
  {id:'pdf-to-html',title:'PDF to HTML',group:'PDF',handler:'pdf',description:'Export text-layer content in a simple HTML document.',accept:'.pdf',more:'Not a recreation of page layout, links or embedded media.'},
  {id:'html-to-pdf',title:'HTML to PDF',group:'PDF',handler:'office',description:'Reflow readable text from local HTML into a PDF.',accept:'.html,.htm',more:'Scripts and remote assets are not loaded. Layout and CSS are not preserved.'},

  {id:'text-to-word',title:'Text to Word',group:'Office & text',handler:'office',description:'Turn pasted text into an editable Word document.'},
  {id:'word-to-text',title:'Word to Text',group:'Office & text',handler:'office',description:'Extract readable text and table cells from a DOCX.',accept:'.docx'},
  {id:'jpg-to-word',title:'JPG to Word',group:'Office & text',handler:'extract',description:'Read text from an image and save an editable DOCX.',accept:raster,more:'Text-only reflow. Check handwritten, faint or tiny text against the image.'},
  {id:'pdf-to-word',title:'PDF to Word',group:'Office & text',handler:'extract',description:'Save editable text from a text-layer PDF as DOCX.',accept:'.pdf',more:'Reflowed text, not the original layout. Image-only scans are not supported here.'},
  {id:'word-to-pdf',title:'Word to PDF',group:'Office & text',handler:'office',description:'Make a readable PDF from the text in a DOCX.',accept:'.docx',more:'Image-based reflow; not searchable or a pixel-perfect Microsoft Word export.'},
  {id:'word-to-jpg',title:'Word to JPG',group:'Office & text',handler:'office',description:'Render a basic JPG preview of a DOCX’s content.',accept:'.docx',more:'Text reflow. Original styles, pagination and images may differ or be omitted.'},
  {id:'ppt-to-pdf',title:'PowerPoint to PDF',group:'Office & text',handler:'office',description:'Export the text of PPTX slides in order.',accept:'.pptx',more:'Image-based text reflow. Animations, graphics, fonts and slide layouts are not preserved.'},

  {id:'csv-to-excel',title:'CSV to Excel',group:'Tables & data',handler:'office',description:'Open a UTF-8 CSV as an editable XLSX.',accept:'.csv,.tsv',more:'Preserves values as text, including leading zeros.'},
  {id:'excel-to-csv',title:'Excel to CSV',group:'Tables & data',handler:'office',description:'Export visible worksheet values to CSV.',accept:'.xlsx',more:'Hidden sheets, rows and columns and formula results are omitted. Styling is not a redaction method.'},
  {id:'word-to-excel',title:'Word to Excel',group:'Tables & data',handler:'office',description:'Move top-level tables from a Word document into Excel.',accept:'.docx'},
  {id:'jpg-to-excel',title:'JPG to Excel',group:'Tables & data',handler:'extract',description:'Bring text and simple columns from an image into Excel.',accept:raster,more:'Column boundaries are estimated. Verify every important cell before using it.'},
  {id:'pdf-to-excel',title:'PDF to Excel',group:'Tables & data',handler:'extract',description:'Extract likely table rows from a text-layer PDF.',accept:'.pdf',more:'Layout is inferred. Check row and column boundaries. Does not read scans.'},
  {id:'pdf-to-csv',title:'PDF to CSV',group:'Tables & data',handler:'extract',description:'Export likely table rows from a text-layer PDF to CSV.',accept:'.pdf',more:'Layout is inferred. Does not read scans.'},
  {id:'excel-to-jpg',title:'Excel to JPG',group:'Tables & data',handler:'office',description:'Render visible worksheet values.',accept:'.xlsx',more:'Basic reflow. Hidden cells and formula results are omitted. Styling is not a redaction method.'},
  {id:'excel-to-pdf',title:'Excel to PDF',group:'Tables & data',handler:'office',description:'Make a PDF from visible worksheet values.',accept:'.xlsx',more:'Image-based reflow; hidden cells and formula results are omitted. Styling is not a redaction method.'},
  {id:'bank-statement',title:'Bank Statement to CSV',group:'Tables & data',handler:'extract',description:'Export rows from a supported text-based statement.',accept:'.pdf',more:'Only clearly structured statements are supported. Manually verify dates, amounts and balances before using the CSV.'},

  {id:'invert-image',title:'Invert Image',group:'Images & codes',handler:'images',description:'Invert the colors in one or more images.',accept:raster,max:8},
  {id:'text-to-image',title:'Text to Image',group:'Images & codes',handler:'images',description:'Turn English or বাংলা text into a PNG.'},
  {id:'image-to-html',title:'Image to HTML',group:'Images & codes',handler:'images',description:'Embed an image in a self-contained HTML file.',accept:raster,more:'Embeds the image. It does not recreate a screenshot as editable HTML.'},
  {id:'qr-generator',title:'QR Code Generator',group:'Images & codes',handler:'images',description:'Make a downloadable QR code from text or a URL.'},
  {id:'qr-scanner',title:'QR Code Scanner',group:'Images & codes',handler:'images',description:'Read a QR code from an image without opening its link.',accept:raster},
  {id:'barcode-scanner',title:'Barcode Scanner',group:'Images & codes',handler:'images',description:'Read a supported 1D barcode from an image.',accept:raster},
  {id:'wifi-qr-scanner',title:'Wi-Fi QR Code Scanner',group:'Images & codes',handler:'images',description:'Read Wi-Fi details from a QR image.',accept:raster,more:'It does not join the network. The downloaded TXT may contain the Wi-Fi password in plain text.'},
];
export function findTool(id: string) { return tools.find(tool => tool.id === id); }
export async function runTool(tool: Tool, ctx: ToolContext): Promise<ToolOutput[]> {
  if (tool.handler === 'pdf') return (await import('./pdfTools')).runPdfTool(tool.id,ctx);
  if (tool.handler === 'office') return (await import('./officeTools')).runOfficeTool(tool.id,ctx);
  if (tool.handler === 'images') return (await import('./imageTools')).runImageTool(tool.id,ctx);
  return (await import('./extractionTools')).runExtractionTool(tool.id,ctx);
}
