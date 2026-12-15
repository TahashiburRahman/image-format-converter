LocalConvert Receipt Scanner 2.5.6
Developed by Tahashibur Rahman

1. Extract this entire ZIP to a folder.
2. Open chrome://extensions/ or edge://extensions/.
3. Turn on Developer mode and choose Load unpacked.
4. Choose the extracted folder containing manifest.json, then click the
   LocalConvert toolbar icon to open the popup without opening a new tab.

Choose, drop, or paste a JPG, PNG, or WebP payment screenshot.
On Windows, Take a screenshot asks Windows to open Snipping Tool in
Rectangle mode. If Windows does not open it, use Win + Shift + S and choose
Rectangle. Select only the receipt area. Reopen the scanner and Ctrl + V,
or enable Auto-paste next copied image and reopen the scanner within 75 seconds.
An image saved to disk without copying must be selected through Choose image file.
OCR reads Bangla and English locally. Compare any detected Transaction ID
or Reference Number with the screenshot before copying it into a form.
When OCR readings differ, compare their exact characters (including case)
against the zoomed screenshot. Use a reading or type the exact ID yourself,
then check the confirmation box to enable Copy ID. An extracted ID does not
verify the underlying transaction.

Arrange receipt makes a separate draft using local rules. It groups labeled
Bangla and English fields without translating or changing their values.
Other lines keep their original order. The original OCR text stays editable.

Auto-paste needs optional Chrome clipboard access. It checks image content
only while the scanner is focused and a short session is armed, skips an
unchanged image, and never reads clipboard text. There is no folder watching,
website or tab access, full-screen capture, tracking, or server upload.
Closing the popup clears results; only a hash and the short wait remain.
