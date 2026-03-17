let stylesInjected = false;
let styleElement: HTMLStyleElement | null = null;

const PAGE_EXTENSION_CSS = `
.Page {
  background: #ffffff;
  margin: 0 auto 20mm auto;
  box-shadow:
    0 0.3mm 0.8mm rgba(15, 23, 42, 0.12),
    0 2.5mm 5mm rgba(15, 23, 42, 0.12);
  position: relative;
  border-radius: 2px;
  border: 1px solid #cbd5e1;
}

.Page .footer {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding-bottom: 6pt;
  font-size: 10pt;
  color: #64748b;
  font-family: "Times New Roman", Times, serif;
}

.Page .header {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 6pt;
  font-size: 10pt;
  color: #64748b;
  font-family: "Times New Roman", Times, serif;
}

page {
  display: block;
}

page:last-child .Page {
  margin-bottom: 0;
}

.PageContent {
  line-height: 1.5;
  font-family: "Times New Roman", Times, serif;
  font-size: 12pt;
  color: #111827;
  min-height: 100%;
  overflow: hidden;
}

.PageContent p {
  margin: 0 0 6pt 0;
}

@media print {
  .Page {
    margin-bottom: 0;
    box-shadow: none;
    border: none;
    border-radius: 0;
  }

  page {
    break-after: page;
  }

  page:last-child {
    break-after: auto;
  }
}
`;

export function injectPageExtensionStyles(): void {
  if (stylesInjected) {
    return;
  }

  try {
    styleElement = document.createElement('style');
    styleElement.id = 'page-extension-styles';
    styleElement.textContent = PAGE_EXTENSION_CSS;
    document.head.appendChild(styleElement);
    stylesInjected = true;
  } catch (error) {
    console.error('Failed to inject page extension styles:', error);
  }
}

export function removePageExtensionStyles(): void {
  if (!stylesInjected || !styleElement) {
    return;
  }

  try {
    if (styleElement.parentNode) {
      styleElement.parentNode.removeChild(styleElement);
    }

    styleElement = null;
    stylesInjected = false;
  } catch (error) {
    console.error('Failed to remove page extension styles:', error);
  }
}

export function areStylesInjected(): boolean {
  return stylesInjected;
}
