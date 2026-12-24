// The short reading version of guide.html as a phone-sized PDF.  node tools/guide_pdf.js wadeea-steps.pdf   (needs playwright)
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 430, height: 860 } });
  await page.goto('file://' + path.resolve(__dirname, '../guide.html') + '?print');
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({ path: process.argv[2] || 'wadeea-steps.pdf', width: '430px', height: '860px', printBackground: true,
    margin: { top: '30px', bottom: '44px', left: '0', right: '0' }, displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;text-align:center;font-size:8px;color:#4F4A63"><span class="pageNumber"></span></div>' });
  await browser.close();
})();
